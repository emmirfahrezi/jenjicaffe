import {
  Injectable,
  NotFoundException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { InventoryItemType, Prisma, Station, StockMovementType } from '@prisma/client';
import { PrismaService } from '@common/prisma/prisma.service';
import { AuditService } from '@modules/audit/audit.service';
import { AiAlertsService } from '@modules/ai-alerts/ai-alerts.service';
import { JwtPayload } from '@modules/auth/core/interfaces/jwt-payload.interface';
import {
  AdjustRawMaterialDto,
  CreateRawMaterialDto,
  MaterialAdjustMode,
  UpdateRawMaterialDto,
} from './core/dto/inventory.dto';

@Injectable()
export class InventoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly aiAlertsService: AiAlertsService,
  ) {}

  private serializeMaterial(mat: any) {
    const current = Number(mat.current_stock);
    const threshold = Number(mat.min_stock_threshold);
    return {
      ...mat,
      current_stock: current,
      min_stock_threshold: threshold,
      is_low_stock: current <= threshold,
    };
  }

  private assertStationAuthority(actor: JwtPayload, targetStation: Station) {
    if (actor.station !== Station.ALL && actor.station !== targetStation) {
      throw new ForbiddenException(
        `Station mismatch: ${actor.station} cannot modify ${targetStation} inventory`,
      );
    }
  }

  async findAllMaterials(query: { station?: Station; low_stock_only?: boolean }, user: JwtPayload) {
    const stationScope = user.station !== Station.ALL ? user.station : query.station;

    const materials = await this.prisma.rawMaterial.findMany({
      where: {
        is_active: true,
        ...(stationScope ? { station: stationScope } : {}),
      },
      orderBy: [{ station: 'asc' }, { name: 'asc' }],
    });

    const serialized = materials.map((m) => this.serializeMaterial(m));
    return query.low_stock_only ? serialized.filter((m) => m.is_low_stock) : serialized;
  }

  async createMaterial(dto: CreateRawMaterialDto, user: JwtPayload) {
    this.assertStationAuthority(user, dto.station);

    const dup = await this.prisma.rawMaterial.findUnique({ where: { sku: dto.sku } });
    if (dup) throw new ConflictException(`Raw material SKU "${dto.sku}" already exists`);

    const created = await this.prisma.$transaction(async (tx) => {
      const mat = await tx.rawMaterial.create({ data: dto });

      if (Number(mat.current_stock) > 0) {
        await tx.stockLedger.create({
          data: {
            item_type: InventoryItemType.RAW_MATERIAL,
            raw_material_id: mat.id,
            movement_type: StockMovementType.MANUAL_RESTOCK,
            quantity_delta: mat.current_stock,
            balance_after: mat.current_stock,
            unit_cost_snapshot: mat.last_unit_cost,
            reference_type: 'MATERIAL_INIT',
            reference_id: mat.id,
            notes: 'Initial raw material stock',
            actor_id: user.userId,
          },
        });
      }

      await this.auditService.record(
        {
          actor_id: user.userId,
          action: 'RAW_MATERIAL_CREATE',
          entity_type: 'RAW_MATERIAL',
          entity_id: mat.id,
          after_data: this.serializeMaterial(mat),
        },
        tx,
      );

      return mat;
    });

    return this.serializeMaterial(created);
  }

  async updateMaterial(id: string, dto: UpdateRawMaterialDto, user: JwtPayload) {
    const existing = await this.prisma.rawMaterial.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException(`Raw material ${id} not found`);

    this.assertStationAuthority(user, existing.station);

    const updated = await this.prisma.rawMaterial.update({ where: { id }, data: dto });
    await this.auditService.record({
      actor_id: user.userId,
      action: 'RAW_MATERIAL_UPDATE',
      entity_type: 'RAW_MATERIAL',
      entity_id: id,
      before_data: this.serializeMaterial(existing),
      after_data: this.serializeMaterial(updated),
    });

    return this.serializeMaterial(updated);
  }

  async adjustMaterialStock(id: string, dto: AdjustRawMaterialDto, user: JwtPayload) {
    const existing = await this.prisma.rawMaterial.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException(`Raw material ${id} not found`);

    this.assertStationAuthority(user, existing.station);

    const prevStock = Number(existing.current_stock);
    let nextStock: number;
    if (dto.mode === MaterialAdjustMode.USAGE) {
      nextStock = Math.max(0, Number((prevStock - dto.quantity).toFixed(2)));
    } else if (dto.mode === MaterialAdjustMode.ADD) {
      nextStock = Number((prevStock + dto.quantity).toFixed(2));
    } else {
      nextStock = Number(dto.quantity.toFixed(2));
    }
    const delta = Number((nextStock - prevStock).toFixed(2));

    const updated = await this.prisma.$transaction(async (tx) => {
      const mat = await tx.rawMaterial.update({
        where: { id },
        data: { current_stock: nextStock },
      });

      await tx.stockLedger.create({
        data: {
          item_type: InventoryItemType.RAW_MATERIAL,
          raw_material_id: id,
          movement_type: StockMovementType.STOCK_OPNAME,
          quantity_delta: delta,
          balance_after: nextStock,
          unit_cost_snapshot: existing.last_unit_cost,
          reference_type: 'OPNAME',
          reference_id: id,
          notes: dto.notes ?? `Material adjustment (${dto.mode})`,
          actor_id: user.userId,
        },
      });

      await this.auditService.record(
        {
          actor_id: user.userId,
          action: 'RAW_MATERIAL_ADJUST',
          entity_type: 'RAW_MATERIAL',
          entity_id: id,
          before_data: { current_stock: prevStock },
          after_data: { current_stock: nextStock, delta, mode: dto.mode },
        },
        tx,
      );

      return mat;
    });

    // Trigger non-blocking AI stock check if stock crossed or is below threshold
    if (nextStock <= Number(existing.min_stock_threshold)) {
      this.aiAlertsService.triggerAsyncCheck(existing.station);
    }

    return this.serializeMaterial(updated);
  }

  async findLedgers(
    query: {
      page?: number;
      limit?: number;
      item_type?: InventoryItemType;
      menu_item_id?: string;
      raw_material_id?: string;
    },
    user: JwtPayload,
  ) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 30;
    const skip = (page - 1) * limit;

    const where: Prisma.StockLedgerWhereInput = {
      ...(query.item_type ? { item_type: query.item_type } : {}),
      ...(query.menu_item_id ? { menu_item_id: query.menu_item_id } : {}),
      ...(query.raw_material_id ? { raw_material_id: query.raw_material_id } : {}),
      ...(user.station !== Station.ALL
        ? {
            OR: [
              { menu_item: { station: user.station } },
              { raw_material: { station: user.station } },
            ],
          }
        : {}),
    };

    const [rows, total] = await Promise.all([
      this.prisma.stockLedger.findMany({
        where,
        skip,
        take: limit,
        orderBy: { created_at: 'desc' },
        include: {
          menu_item: { select: { id: true, sku: true, name: true, station: true } },
          raw_material: { select: { id: true, sku: true, name: true, unit: true, station: true } },
          actor: { select: { id: true, first_name: true, last_name: true } },
        },
      }),
      this.prisma.stockLedger.count({ where }),
    ]);

    return {
      data: rows.map((r) => ({
        ...r,
        quantity_delta: Number(r.quantity_delta),
        balance_after: Number(r.balance_after),
      })),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }
}
