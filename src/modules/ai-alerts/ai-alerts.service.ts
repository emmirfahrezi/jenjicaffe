import { Injectable, Logger, NotFoundException, ForbiddenException } from '@nestjs/common';
import {
  AlertStatus,
  InventoryItemType,
  Prisma,
  PurchaseOrderStatus,
  Station,
  StockMovementType,
} from '@prisma/client';
import { PrismaService } from '@common/prisma/prisma.service';
import { CafeUtil } from '@common/utils/cafe.util';
import { AuditService } from '@modules/audit/audit.service';
import { JwtPayload } from '@modules/auth/core/interfaces/jwt-payload.interface';
import { GeminiStockAdapter } from './gemini-stock.adapter';

@Injectable()
export class AiAlertsService {
  private readonly logger = new Logger(AiAlertsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly geminiAdapter: GeminiStockAdapter,
    private readonly auditService: AuditService,
  ) {}

  private serializeAlert(alert: any) {
    return {
      ...alert,
      current_stock_snapshot: Number(alert.current_stock_snapshot),
      avg_daily_usage: Number(alert.avg_daily_usage),
      estimated_days_left: Number(alert.estimated_days_left),
      recommended_restock_qty: Number(alert.recommended_restock_qty),
    };
  }

  private async getRemainingMonthlyBudgetIdr(): Promise<number> {
    const budgetMonth = CafeUtil.getWibBudgetMonth();
    const [setting, agg] = await Promise.all([
      this.prisma.systemSetting.findUnique({ where: { key: 'MONTHLY_PURCHASING_BUDGET' } }),
      this.prisma.purchaseOrder.aggregate({
        where: {
          budget_month: budgetMonth,
          status: { in: [PurchaseOrderStatus.APPROVED, PurchaseOrderStatus.RECEIVED] },
        },
        _sum: { total_amount: true },
      }),
    ]);

    const limit = typeof setting?.value === 'number' ? setting.value : 5000000;
    const used = CafeUtil.toNumber(agg._sum.total_amount);
    return Math.max(0, limit - used);
  }

  private async getAvgDailyUsage(
    itemType: InventoryItemType,
    itemId: string,
    days = 14,
  ): Promise<number> {
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const ledgers = await this.prisma.stockLedger.findMany({
      where: {
        item_type: itemType,
        ...(itemType === InventoryItemType.MENU_ITEM
          ? { menu_item_id: itemId }
          : { raw_material_id: itemId }),
        created_at: { gte: since },
        movement_type: {
          in: [
            StockMovementType.ORDER_DEDUCT,
            StockMovementType.STOCK_OPNAME,
            StockMovementType.SYNC_ADJUSTMENT,
          ],
        },
      },
      select: { quantity_delta: true },
    });

    const totalUsed = ledgers.reduce((sum, l) => {
      const val = Number(l.quantity_delta);
      return val < 0 ? sum + Math.abs(val) : sum;
    }, 0);

    return Number((totalUsed / days).toFixed(2));
  }

  /**
   * Non-blocking async trigger (safe to invoke right after stock deductions/adjustments
   * without adding latency to POS or inventory endpoints).
   */
  triggerAsyncCheck(stationFilter?: Station) {
    setImmediate(() => {
      this.evaluateLowStockItems(stationFilter).catch((err) => {
        this.logger.error(`Async AI stock check failed: ${err?.message}`);
      });
    });
  }

  /**
   * Scans all low-stock Limited Items & Raw Materials, queries Gemini AI (with rule-based fallback),
   * and persists actionable AiStockAlert entries.
   */
  async evaluateLowStockItems(stationFilter?: Station) {
    const remainingBudget = await this.getRemainingMonthlyBudgetIdr();
    const cooldownSince = new Date(Date.now() - 12 * 60 * 60 * 1000);

    const [limitedMenus, rawMaterials] = await Promise.all([
      this.prisma.menuItem.findMany({
        where: {
          deleted_at: null,
          is_limited_stock: true,
          ...(stationFilter && stationFilter !== Station.ALL ? { station: stationFilter } : {}),
        },
      }),
      this.prisma.rawMaterial.findMany({
        where: {
          is_active: true,
          ...(stationFilter && stationFilter !== Station.ALL ? { station: stationFilter } : {}),
        },
      }),
    ]);

    const lowMenus = limitedMenus.filter((m) => m.current_stock <= m.low_stock_threshold);
    const lowMaterials = rawMaterials.filter(
      (r) => Number(r.current_stock) <= Number(r.min_stock_threshold),
    );

    const createdAlerts: any[] = [];

    for (const menu of lowMenus) {
      const existingRecent = await this.prisma.aiStockAlert.findFirst({
        where: {
          item_type: InventoryItemType.MENU_ITEM,
          menu_item_id: menu.id,
          status: AlertStatus.OPEN,
          created_at: { gte: cooldownSince },
        },
      });
      if (existingRecent) continue;

      const avgDailyUsage = await this.getAvgDailyUsage(InventoryItemType.MENU_ITEM, menu.id);
      const analysis = await this.geminiAdapter.analyzeStock({
        itemType: InventoryItemType.MENU_ITEM,
        itemName: menu.name,
        station: menu.station,
        unit: 'porsi',
        currentStock: menu.current_stock,
        minThreshold: menu.low_stock_threshold,
        avgDailyUsage,
        remainingMonthlyBudgetIdr: remainingBudget,
      });

      const alert = await this.prisma.aiStockAlert.create({
        data: {
          item_type: InventoryItemType.MENU_ITEM,
          menu_item_id: menu.id,
          station: menu.station,
          urgency: analysis.urgency,
          current_stock_snapshot: menu.current_stock,
          avg_daily_usage: avgDailyUsage,
          estimated_days_left: analysis.estimated_days_left,
          recommended_restock_qty: analysis.recommended_restock_qty,
          ai_summary: analysis.ai_summary,
          source: analysis.source,
          status: AlertStatus.OPEN,
        },
      });
      createdAlerts.push(this.serializeAlert(alert));
    }

    for (const mat of lowMaterials) {
      const existingRecent = await this.prisma.aiStockAlert.findFirst({
        where: {
          item_type: InventoryItemType.RAW_MATERIAL,
          raw_material_id: mat.id,
          status: AlertStatus.OPEN,
          created_at: { gte: cooldownSince },
        },
      });
      if (existingRecent) continue;

      const avgDailyUsage = await this.getAvgDailyUsage(InventoryItemType.RAW_MATERIAL, mat.id);
      const analysis = await this.geminiAdapter.analyzeStock({
        itemType: InventoryItemType.RAW_MATERIAL,
        itemName: mat.name,
        station: mat.station,
        unit: mat.unit,
        currentStock: Number(mat.current_stock),
        minThreshold: Number(mat.min_stock_threshold),
        avgDailyUsage,
        remainingMonthlyBudgetIdr: remainingBudget,
        lastUnitCostIdr: mat.last_unit_cost,
      });

      const alert = await this.prisma.aiStockAlert.create({
        data: {
          item_type: InventoryItemType.RAW_MATERIAL,
          raw_material_id: mat.id,
          station: mat.station,
          urgency: analysis.urgency,
          current_stock_snapshot: mat.current_stock,
          avg_daily_usage: avgDailyUsage,
          estimated_days_left: analysis.estimated_days_left,
          recommended_restock_qty: analysis.recommended_restock_qty,
          ai_summary: analysis.ai_summary,
          source: analysis.source,
          status: AlertStatus.OPEN,
        },
      });
      createdAlerts.push(this.serializeAlert(alert));
    }

    return {
      evaluated_limited_menus: lowMenus.length,
      evaluated_raw_materials: lowMaterials.length,
      created_count: createdAlerts.length,
      alerts: createdAlerts,
    };
  }

  async findAll(query: { status?: AlertStatus; station?: Station }, user: JwtPayload) {
    const stationScope =
      user.station !== Station.ALL ? user.station : query.station;

    const where: Prisma.AiStockAlertWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(stationScope ? { station: stationScope } : {}),
    };

    const alerts = await this.prisma.aiStockAlert.findMany({
      where,
      orderBy: [{ status: 'asc' }, { created_at: 'desc' }],
      take: 50,
      include: {
        menu_item: { select: { id: true, sku: true, name: true, current_stock: true } },
        raw_material: { select: { id: true, sku: true, name: true, unit: true, current_stock: true } },
        acknowledged_by: { select: { id: true, first_name: true, last_name: true } },
      },
    });

    return alerts.map((a) => this.serializeAlert(a));
  }

  async acknowledge(id: string, user: JwtPayload) {
    const alert = await this.prisma.aiStockAlert.findUnique({ where: { id } });
    if (!alert) throw new NotFoundException(`AI Stock Alert ${id} not found`);

    if (user.station !== Station.ALL && alert.station !== user.station) {
      throw new ForbiddenException('You can only acknowledge alerts for your own station');
    }

    const updated = await this.prisma.aiStockAlert.update({
      where: { id },
      data: {
        status: AlertStatus.ACKNOWLEDGED,
        acknowledged_by_id: user.userId,
        acknowledged_at: new Date(),
      },
    });

    await this.auditService.record({
      actor_id: user.userId,
      action: 'AI_ALERT_ACKNOWLEDGE',
      entity_type: 'AI_STOCK_ALERT',
      entity_id: id,
      after_data: { status: AlertStatus.ACKNOWLEDGED },
    });

    return this.serializeAlert(updated);
  }
}
