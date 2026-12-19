import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { OrderStatus, TableStatus, ZoneType } from '@prisma/client';
import * as crypto from 'crypto';
import { PrismaService } from '../../common/prisma/prisma.service';
import { CafeUtil } from '../../common/utils/cafe.util';
import { AuditService } from '../audit/audit.service';
import { CreateZoneDto, UpdateZoneDto } from './core/dto/zone.dto';
import { CreateTableDto, UpdateTableDto } from './core/dto/table.dto';

@Injectable()
export class TablesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  // ============================================
  // Zones (Smoking / Non-Smoking / VIP / Outdoor)
  // ============================================

  async findAllZones(onlyActive = false) {
    return this.prisma.zone.findMany({
      where: onlyActive ? { is_active: true } : undefined,
      orderBy: [{ sort_order: 'asc' }, { name: 'asc' }],
      include: {
        _count: {
          select: { tables: true },
        },
      },
    });
  }

  async createZone(dto: CreateZoneDto, actorId: number) {
    const existing = await this.prisma.zone.findUnique({ where: { name: dto.name } });
    if (existing) {
      throw new ConflictException(`Zone "${dto.name}" already exists`);
    }

    const zone = await this.prisma.zone.create({ data: dto });
    await this.auditService.record({
      actor_id: actorId,
      action: 'ZONE_CREATE',
      entity_type: 'ZONE',
      entity_id: zone.id,
      after_data: zone,
    });
    return zone;
  }

  async updateZone(id: string, dto: UpdateZoneDto, actorId: number) {
    const existing = await this.prisma.zone.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException(`Zone ${id} not found`);
    }

    const updated = await this.prisma.zone.update({
      where: { id },
      data: dto,
    });

    await this.auditService.record({
      actor_id: actorId,
      action: 'ZONE_UPDATE',
      entity_type: 'ZONE',
      entity_id: id,
      before_data: existing,
      after_data: updated,
    });
    return updated;
  }

  // ============================================
  // Tables & Floor Plan
  // ============================================

  async findAllTables(filters?: { zone_id?: string; zone_type?: ZoneType; status?: TableStatus }) {
    const tables = await this.prisma.cafeTable.findMany({
      where: {
        is_active: true,
        ...(filters?.zone_id ? { zone_id: filters.zone_id } : {}),
        ...(filters?.status ? { status: filters.status } : {}),
        ...(filters?.zone_type ? { zone: { type: filters.zone_type } } : {}),
      },
      orderBy: [{ zone: { sort_order: 'asc' } }, { code: 'asc' }],
      include: {
        zone: {
          select: { id: true, name: true, type: true },
        },
        orders: {
          where: {
            status: { in: [OrderStatus.OPEN, OrderStatus.PENDING_PAYMENT] },
          },
          orderBy: { created_at: 'desc' },
          take: 1,
          select: {
            id: true,
            order_number: true,
            customer_name: true,
            billing_mode: true,
            status: true,
            grand_total: true,
            created_at: true,
          },
        },
      },
    });

    return tables.map((table) => {
      const activeOrder = table.orders[0] ?? null;
      return {
        id: table.id,
        zone_id: table.zone_id,
        zone: table.zone,
        code: table.code,
        name: table.name,
        capacity: table.capacity,
        pos_x: table.pos_x,
        pos_y: table.pos_y,
        qr_token: table.qr_token,
        status: table.status,
        is_active: table.is_active,
        active_order: activeOrder
          ? {
              ...activeOrder,
              grand_total: CafeUtil.toNumber(activeOrder.grand_total),
            }
          : null,
      };
    });
  }

  async createTable(dto: CreateTableDto, actorId: number) {
    const zone = await this.prisma.zone.findUnique({ where: { id: dto.zone_id } });
    if (!zone) {
      throw new BadRequestException('Invalid zone_id');
    }

    const existingCode = await this.prisma.cafeTable.findUnique({ where: { code: dto.code } });
    if (existingCode) {
      throw new ConflictException(`Table code "${dto.code}" already exists`);
    }

    const table = await this.prisma.cafeTable.create({
      data: dto,
      include: { zone: { select: { id: true, name: true, type: true } } },
    });

    await this.auditService.record({
      actor_id: actorId,
      action: 'TABLE_CREATE',
      entity_type: 'TABLE',
      entity_id: table.id,
      after_data: table,
    });
    return table;
  }

  async updateTable(id: string, dto: UpdateTableDto, actorId: number) {
    const existing = await this.prisma.cafeTable.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException(`Table ${id} not found`);
    }

    if (dto.zone_id) {
      const zone = await this.prisma.zone.findUnique({ where: { id: dto.zone_id } });
      if (!zone) throw new BadRequestException('Invalid zone_id');
    }

    if (dto.code && dto.code !== existing.code) {
      const dup = await this.prisma.cafeTable.findUnique({ where: { code: dto.code } });
      if (dup) throw new ConflictException(`Table code "${dto.code}" already exists`);
    }

    const updated = await this.prisma.cafeTable.update({
      where: { id },
      data: dto,
      include: { zone: { select: { id: true, name: true, type: true } } },
    });

    await this.auditService.record({
      actor_id: actorId,
      action: 'TABLE_UPDATE',
      entity_type: 'TABLE',
      entity_id: id,
      before_data: existing,
      after_data: updated,
    });
    return updated;
  }

  async updateTableStatus(id: string, status: TableStatus, actorId: number) {
    const existing = await this.prisma.cafeTable.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException(`Table ${id} not found`);
    }

    if (status === TableStatus.AVAILABLE) {
      const openOrder = await this.prisma.order.findFirst({
        where: { table_id: id, status: OrderStatus.OPEN },
        select: { id: true, order_number: true },
      });
      if (openOrder) {
        throw new ConflictException(
          `Cannot mark table AVAILABLE while Open Bill ${openOrder.order_number} is still active`,
        );
      }
    }

    const updated = await this.prisma.cafeTable.update({
      where: { id },
      data: { status },
      include: { zone: { select: { id: true, name: true, type: true } } },
    });

    await this.auditService.record({
      actor_id: actorId,
      action: 'TABLE_STATUS_UPDATE',
      entity_type: 'TABLE',
      entity_id: id,
      before_data: { status: existing.status },
      after_data: { status: updated.status },
    });

    return updated;
  }

  async regenerateQrToken(id: string, actorId: number) {
    const existing = await this.prisma.cafeTable.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException(`Table ${id} not found`);
    }

    const updated = await this.prisma.cafeTable.update({
      where: { id },
      data: { qr_token: crypto.randomUUID() },
    });

    await this.auditService.record({
      actor_id: actorId,
      action: 'TABLE_QR_REGENERATE',
      entity_type: 'TABLE',
      entity_id: id,
      before_data: { qr_token: existing.qr_token },
      after_data: { qr_token: updated.qr_token },
    });
    return updated;
  }

  // ============================================
  // Public Endpoints Helpers (Web Cafe & QR Meja)
  // ============================================

  async getPublicAvailability() {
    const zones = await this.prisma.zone.findMany({
      where: { is_active: true },
      orderBy: [{ sort_order: 'asc' }, { name: 'asc' }],
      include: {
        tables: {
          where: { is_active: true },
          select: { id: true, code: true, capacity: true, status: true },
        },
      },
    });

    const summary = zones.map((zone) => {
      const totalTables = zone.tables.length;
      const availableTables = zone.tables.filter((t) => t.status === TableStatus.AVAILABLE);
      const totalSeatsAvailable = availableTables.reduce((sum, t) => sum + t.capacity, 0);

      return {
        zone_id: zone.id,
        zone_name: zone.name,
        zone_type: zone.type,
        description: zone.description,
        total_tables: totalTables,
        available_tables: availableTables.length,
        occupied_tables: totalTables - availableTables.length,
        available_seats: totalSeatsAvailable,
      };
    });

    return {
      total_tables: summary.reduce((s, z) => s + z.total_tables, 0),
      total_available_tables: summary.reduce((s, z) => s + z.available_tables, 0),
      zones: summary,
    };
  }

  async resolveByQrToken(qrToken: string) {
    const table = await this.prisma.cafeTable.findUnique({
      where: { qr_token: qrToken },
      include: {
        zone: {
          select: { id: true, name: true, type: true, description: true },
        },
      },
    });

    if (!table || !table.is_active) {
      throw new NotFoundException('QR meja tidak valid atau meja sedang non-aktif');
    }

    return {
      table_id: table.id,
      code: table.code,
      name: table.name,
      capacity: table.capacity,
      status: table.status,
      zone: table.zone,
      self_order_enabled: true,
    };
  }
}
