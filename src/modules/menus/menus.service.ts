import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { InventoryItemType, Prisma, Station, StockMovementType } from '@prisma/client';
import { PrismaService } from '@common/prisma/prisma.service';
import { AuditService } from '@modules/audit/audit.service';
import { JwtPayload } from '@modules/auth/core/interfaces/jwt-payload.interface';
import {
  CreateMenuCategoryDto,
  CreateMenuItemDto,
  RestockMenuItemDto,
  RestockMode,
  UpdateMenuCategoryDto,
  UpdateMenuItemDto,
} from './core/dto/menu.dto';

export type MenuAvailabilityStatus = 'AVAILABLE' | 'LIMITED' | 'SOLD_OUT';

@Injectable()
export class MenusService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  static computeAvailabilityStatus(item: {
    is_available: boolean;
    is_limited_stock: boolean;
    current_stock: number;
    low_stock_threshold: number;
  }): MenuAvailabilityStatus {
    if (!item.is_available) {
      return 'SOLD_OUT';
    }
    if (!item.is_limited_stock) {
      return 'AVAILABLE';
    }
    if (item.current_stock <= 0) {
      return 'SOLD_OUT';
    }
    if (item.current_stock <= item.low_stock_threshold) {
      return 'LIMITED';
    }
    return 'AVAILABLE';
  }

  private serializeMenuItem<
    T extends {
      is_available: boolean;
      is_limited_stock: boolean;
      current_stock: number;
      low_stock_threshold: number;
    },
  >(item: T) {
    return {
      ...item,
      availability_status: MenusService.computeAvailabilityStatus(item),
    };
  }

  // ============================================
  // Categories
  // ============================================

  async findAllCategories(onlyActive = false) {
    return this.prisma.menuCategory.findMany({
      where: onlyActive ? { is_active: true } : undefined,
      orderBy: [{ sort_order: 'asc' }, { name: 'asc' }],
      include: {
        _count: { select: { menu_items: true } },
      },
    });
  }

  async createCategory(dto: CreateMenuCategoryDto, actorId: number) {
    const dup = await this.prisma.menuCategory.findUnique({ where: { slug: dto.slug } });
    if (dup) throw new ConflictException(`Category slug "${dto.slug}" already exists`);

    const category = await this.prisma.menuCategory.create({ data: dto });
    await this.auditService.record({
      actor_id: actorId,
      action: 'MENU_CATEGORY_CREATE',
      entity_type: 'MENU_CATEGORY',
      entity_id: category.id,
      after_data: category,
    });
    return category;
  }

  async updateCategory(id: string, dto: UpdateMenuCategoryDto, actorId: number) {
    const existing = await this.prisma.menuCategory.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException(`Menu category ${id} not found`);

    const updated = await this.prisma.menuCategory.update({ where: { id }, data: dto });
    await this.auditService.record({
      actor_id: actorId,
      action: 'MENU_CATEGORY_UPDATE',
      entity_type: 'MENU_CATEGORY',
      entity_id: id,
      before_data: existing,
      after_data: updated,
    });
    return updated;
  }

  // ============================================
  // Menu Items & Limited Item Stock
  // ============================================

  async findAllMenuItems(filters?: {
    category_id?: string;
    station?: Station;
    is_limited_stock?: boolean;
    search?: string;
    only_active_category?: boolean;
  }) {
    const where: Prisma.MenuItemWhereInput = {
      deleted_at: null,
      ...(filters?.category_id ? { category_id: filters.category_id } : {}),
      ...(filters?.station ? { station: filters.station } : {}),
      ...(filters?.is_limited_stock !== undefined
        ? { is_limited_stock: filters.is_limited_stock }
        : {}),
      ...(filters?.only_active_category ? { category: { is_active: true } } : {}),
      ...(filters?.search
        ? {
            OR: [
              { name: { contains: filters.search, mode: 'insensitive' } },
              { sku: { contains: filters.search, mode: 'insensitive' } },
              { description: { contains: filters.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const items = await this.prisma.menuItem.findMany({
      where,
      orderBy: [{ category: { sort_order: 'asc' } }, { name: 'asc' }],
      include: {
        category: { select: { id: true, name: true, slug: true, station: true } },
      },
    });

    return items.map((item) => this.serializeMenuItem(item));
  }

  async findBySlug(slug: string) {
    const item = await this.prisma.menuItem.findFirst({
      where: { slug, deleted_at: null },
      include: {
        category: { select: { id: true, name: true, slug: true, station: true } },
      },
    });

    if (!item) {
      throw new NotFoundException(`Menu "${slug}" not found`);
    }
    return this.serializeMenuItem(item);
  }

  async createMenuItem(dto: CreateMenuItemDto, actorId: number) {
    const category = await this.prisma.menuCategory.findUnique({ where: { id: dto.category_id } });
    if (!category) throw new BadRequestException('Invalid category_id');

    const dup = await this.prisma.menuItem.findFirst({
      where: { OR: [{ sku: dto.sku }, { slug: dto.slug }] },
    });
    if (dup) throw new ConflictException('Menu SKU or slug already exists');

    const item = await this.prisma.$transaction(async (tx) => {
      const created = await tx.menuItem.create({
        data: {
          ...dto,
          seo_meta: dto.seo_meta ?? Prisma.JsonNull,
        },
        include: { category: { select: { id: true, name: true, slug: true, station: true } } },
      });

      if (created.is_limited_stock && created.current_stock > 0) {
        await tx.stockLedger.create({
          data: {
            item_type: InventoryItemType.MENU_ITEM,
            menu_item_id: created.id,
            movement_type: StockMovementType.MANUAL_RESTOCK,
            quantity_delta: created.current_stock,
            balance_after: created.current_stock,
            reference_type: 'MENU_INIT',
            reference_id: created.id,
            notes: 'Initial limited item stock',
            actor_id: actorId,
          },
        });
      }

      await this.auditService.record(
        {
          actor_id: actorId,
          action: 'MENU_ITEM_CREATE',
          entity_type: 'MENU_ITEM',
          entity_id: created.id,
          after_data: created,
        },
        tx,
      );

      return created;
    });

    return this.serializeMenuItem(item);
  }

  async updateMenuItem(id: string, dto: UpdateMenuItemDto, actorId: number) {
    const existing = await this.prisma.menuItem.findFirst({
      where: { id, deleted_at: null },
    });
    if (!existing) throw new NotFoundException(`Menu item ${id} not found`);

    const updated = await this.prisma.menuItem.update({
      where: { id },
      data: {
        ...dto,
        ...(dto.seo_meta !== undefined ? { seo_meta: dto.seo_meta } : {}),
      },
      include: { category: { select: { id: true, name: true, slug: true, station: true } } },
    });

    await this.auditService.record({
      actor_id: actorId,
      action: dto.price !== undefined && dto.price !== existing.price
        ? 'MENU_PRICE_UPDATE'
        : 'MENU_ITEM_UPDATE',
      entity_type: 'MENU_ITEM',
      entity_id: id,
      before_data: existing,
      after_data: updated,
    });

    return this.serializeMenuItem(updated);
  }

  async softDeleteMenuItem(id: string, actorId: number) {
    const existing = await this.prisma.menuItem.findFirst({
      where: { id, deleted_at: null },
    });
    if (!existing) throw new NotFoundException(`Menu item ${id} not found`);

    await this.prisma.menuItem.update({
      where: { id },
      data: { deleted_at: new Date(), is_available: false },
    });

    await this.auditService.record({
      actor_id: actorId,
      action: 'MENU_ITEM_DELETE',
      entity_type: 'MENU_ITEM',
      entity_id: id,
      before_data: existing,
    });
  }

  /**
   * Station-scoped restock for Limited Item menus (Head Kitchen -> KITCHEN, Head Bar -> BAR, Owner/Management -> ALL).
   */
  async restockMenuItem(id: string, dto: RestockMenuItemDto, actor: JwtPayload) {
    const existing = await this.prisma.menuItem.findFirst({
      where: { id, deleted_at: null },
    });
    if (!existing) throw new NotFoundException(`Menu item ${id} not found`);

    if (actor.station !== Station.ALL && actor.station !== existing.station) {
      throw new ForbiddenException(
        `Station mismatch: ${actor.station} cannot restock ${existing.station} item "${existing.name}"`,
      );
    }

    const nextStock =
      dto.mode === RestockMode.ADD ? existing.current_stock + dto.quantity : dto.quantity;
    const delta = nextStock - existing.current_stock;

    const updated = await this.prisma.$transaction(async (tx) => {
      const item = await tx.menuItem.update({
        where: { id },
        data: {
          is_limited_stock: true,
          current_stock: nextStock,
        },
        include: { category: { select: { id: true, name: true, slug: true, station: true } } },
      });

      await tx.stockLedger.create({
        data: {
          item_type: InventoryItemType.MENU_ITEM,
          menu_item_id: id,
          movement_type: StockMovementType.MANUAL_RESTOCK,
          quantity_delta: delta,
          balance_after: nextStock,
          reference_type: 'RESTOCK',
          reference_id: id,
          notes: dto.notes ?? `Restock (${dto.mode})`,
          actor_id: actor.userId,
        },
      });

      await this.auditService.record(
        {
          actor_id: actor.userId,
          action: 'MENU_STOCK_RESTOCK',
          entity_type: 'MENU_ITEM',
          entity_id: id,
          before_data: { current_stock: existing.current_stock },
          after_data: { current_stock: nextStock, delta, mode: dto.mode },
        },
        tx,
      );

      return item;
    });

    return this.serializeMenuItem(updated);
  }
}
