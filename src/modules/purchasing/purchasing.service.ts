import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import {
  AlertStatus,
  CashFlowCategory,
  CashFlowType,
  InventoryItemType,
  PaymentMethod,
  Prisma,
  PurchaseOrderStatus,
  Station,
  StockMovementType,
} from '@prisma/client';
import * as crypto from 'crypto';
import { PrismaService } from '@common/prisma/prisma.service';
import { CafeUtil } from '@common/utils/cafe.util';
import { AuditService } from '@modules/audit/audit.service';
import { JwtPayload } from '@modules/auth/core/interfaces/jwt-payload.interface';
import {
  ApprovePurchaseOrderDto,
  CreatePurchaseOrderDto,
  PoApprovalDecision,
  ReceivePurchaseOrderDto,
} from './core/dto/purchasing.dto';

@Injectable()
export class PurchasingService {
  static readonly DEFAULT_MONTHLY_BUDGET = 5000000;
  static readonly DEFAULT_WARNING_PERCENT = 80;

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  private serializePo(po: any) {
    return {
      ...po,
      total_amount: CafeUtil.toNumber(po.total_amount),
      items: po.items?.map((i: any) => ({
        ...i,
        quantity: Number(i.quantity),
        subtotal: CafeUtil.toNumber(i.subtotal),
      })),
    };
  }

  private generatePoNumber(budgetMonth: string): string {
    const compact = budgetMonth.replace('-', '');
    const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
    return `PO-${compact}-${rand}`;
  }

  async getBudgetSummary(budgetMonth?: string) {
    const month = budgetMonth || CafeUtil.getWibBudgetMonth();

    const [settings, usedAgg, pendingAgg] = await Promise.all([
      this.prisma.systemSetting.findMany({
        where: { key: { in: ['MONTHLY_PURCHASING_BUDGET', 'PURCHASING_WARNING_PERCENT'] } },
      }),
      this.prisma.purchaseOrder.aggregate({
        where: {
          budget_month: month,
          status: { in: [PurchaseOrderStatus.APPROVED, PurchaseOrderStatus.RECEIVED] },
        },
        _sum: { total_amount: true },
      }),
      this.prisma.purchaseOrder.aggregate({
        where: {
          budget_month: month,
          status: PurchaseOrderStatus.PENDING_OWNER_APPROVAL,
        },
        _sum: { total_amount: true },
      }),
    ]);

    const map = Object.fromEntries(settings.map((s) => [s.key, s.value]));
    const budgetLimit =
      typeof map['MONTHLY_PURCHASING_BUDGET'] === 'number'
        ? map['MONTHLY_PURCHASING_BUDGET']
        : PurchasingService.DEFAULT_MONTHLY_BUDGET;
    const warningPercent =
      typeof map['PURCHASING_WARNING_PERCENT'] === 'number'
        ? map['PURCHASING_WARNING_PERCENT']
        : PurchasingService.DEFAULT_WARNING_PERCENT;

    const usedAmount = CafeUtil.toNumber(usedAgg._sum.total_amount);
    const pendingApprovalAmount = CafeUtil.toNumber(pendingAgg._sum.total_amount);
    const remainingAmount = Math.max(0, budgetLimit - usedAmount);
    const usagePercent =
      budgetLimit > 0 ? Number(((usedAmount / budgetLimit) * 100).toFixed(2)) : 0;

    return {
      budget_month: month,
      budget_limit: budgetLimit,
      used_amount: usedAmount,
      pending_approval_amount: pendingApprovalAmount,
      remaining_amount: remainingAmount,
      usage_percent: usagePercent,
      warning_threshold_percent: warningPercent,
      is_warning: usagePercent >= warningPercent && usedAmount <= budgetLimit,
      is_over_budget: usedAmount > budgetLimit,
    };
  }

  async createPurchaseOrder(dto: CreatePurchaseOrderDto, user: JwtPayload) {
    if (user.station !== Station.ALL && user.station !== dto.station) {
      throw new ForbiddenException(
        `Station mismatch: ${user.station} cannot create Purchase Order for ${dto.station}`,
      );
    }

    const budgetMonth = CafeUtil.getWibBudgetMonth();
    const budget = await this.getBudgetSummary(budgetMonth);

    // Resolve item snapshots & compute total
    let totalAmount = 0;
    const preparedItems: Array<{
      raw_material_id: string | null;
      menu_item_id: string | null;
      item_name_snapshot: string;
      quantity: number;
      unit: string;
      unit_price: number;
      subtotal: bigint;
    }> = [];

    for (const item of dto.items) {
      let itemName = item.item_name;

      if (item.raw_material_id) {
        const mat = await this.prisma.rawMaterial.findUnique({
          where: { id: item.raw_material_id },
        });
        if (!mat) throw new BadRequestException(`Raw material ${item.raw_material_id} not found`);
        itemName = itemName || mat.name;
      } else if (item.menu_item_id) {
        const menu = await this.prisma.menuItem.findUnique({
          where: { id: item.menu_item_id },
        });
        if (!menu) throw new BadRequestException(`Menu item ${item.menu_item_id} not found`);
        itemName = itemName || menu.name;
      }

      if (!itemName) {
        throw new BadRequestException('Each PO item must provide raw_material_id, menu_item_id, or item_name');
      }

      const subtotal = Math.round(item.quantity * item.unit_price);
      totalAmount += subtotal;

      preparedItems.push({
        raw_material_id: item.raw_material_id ?? null,
        menu_item_id: item.menu_item_id ?? null,
        item_name_snapshot: itemName,
        quantity: item.quantity,
        unit: item.unit,
        unit_price: item.unit_price,
        subtotal: BigInt(subtotal),
      });
    }

    // Server-side Rp 5.000.000/month Budget Guardrail
    const projectedUsed = budget.used_amount + totalAmount;
    const isOverBudget = projectedUsed > budget.budget_limit;
    const projectedPercent =
      budget.budget_limit > 0
        ? Number(((projectedUsed / budget.budget_limit) * 100).toFixed(2))
        : 0;
    const isBudgetWarning = projectedPercent >= budget.warning_threshold_percent;

    const initialStatus = isOverBudget
      ? PurchaseOrderStatus.PENDING_OWNER_APPROVAL
      : PurchaseOrderStatus.APPROVED;

    const po = await this.prisma.$transaction(async (tx) => {
      const created = await tx.purchaseOrder.create({
        data: {
          po_number: this.generatePoNumber(budgetMonth),
          budget_month: budgetMonth,
          station: dto.station,
          supplier_name: dto.supplier_name,
          total_amount: BigInt(totalAmount),
          status: initialStatus,
          is_over_budget: isOverBudget,
          notes: dto.notes ?? null,
          created_by_id: user.userId,
          approved_by_id: initialStatus === PurchaseOrderStatus.APPROVED ? user.userId : null,
          approved_at: initialStatus === PurchaseOrderStatus.APPROVED ? new Date() : null,
          items: {
            create: preparedItems,
          },
        },
        include: { items: true },
      });

      await this.auditService.record(
        {
          actor_id: user.userId,
          action: isOverBudget ? 'PO_CREATE_OVER_BUDGET' : 'PO_CREATE',
          entity_type: 'PURCHASE_ORDER',
          entity_id: created.id,
          after_data: {
            po_number: created.po_number,
            total_amount: totalAmount,
            budget_month: budgetMonth,
            projected_used: projectedUsed,
            budget_limit: budget.budget_limit,
            status: initialStatus,
            is_over_budget: isOverBudget,
          },
        },
        tx,
      );

      return created;
    });

    return {
      ...this.serializePo(po),
      budget_check: {
        budget_month: budgetMonth,
        budget_limit: budget.budget_limit,
        projected_used: projectedUsed,
        projected_percent: projectedPercent,
        is_warning: isBudgetWarning,
        is_over_budget: isOverBudget,
      },
    };
  }

  async approveOverBudgetPo(id: string, dto: ApprovePurchaseOrderDto, user: JwtPayload) {
    const po = await this.prisma.purchaseOrder.findUnique({ where: { id } });
    if (!po) throw new NotFoundException(`Purchase Order ${id} not found`);

    if (po.status !== PurchaseOrderStatus.PENDING_OWNER_APPROVAL) {
      throw new BadRequestException(
        `Purchase Order ${po.po_number} is not awaiting approval (status: ${po.status})`,
      );
    }

    const nextStatus =
      dto.decision === PoApprovalDecision.APPROVE
        ? PurchaseOrderStatus.APPROVED
        : PurchaseOrderStatus.REJECTED;

    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.purchaseOrder.update({
        where: { id },
        data: {
          status: nextStatus,
          approved_by_id: user.userId,
          approved_at: new Date(),
          notes: dto.notes ? `${po.notes ? po.notes + ' | ' : ''}[Owner]: ${dto.notes}` : po.notes,
        },
        include: { items: true },
      });

      await this.auditService.record(
        {
          actor_id: user.userId,
          approver_id: user.userId,
          action: dto.decision === PoApprovalDecision.APPROVE ? 'PO_APPROVE' : 'PO_REJECT',
          entity_type: 'PURCHASE_ORDER',
          entity_id: id,
          before_data: { status: po.status },
          after_data: { status: nextStatus, notes: dto.notes ?? null },
        },
        tx,
      );

      return saved;
    });

    return this.serializePo(updated);
  }

  async receivePurchaseOrder(id: string, dto: ReceivePurchaseOrderDto, user: JwtPayload) {
    const po = await this.prisma.purchaseOrder.findUnique({
      where: { id },
      include: { items: true },
    });
    if (!po) throw new NotFoundException(`Purchase Order ${id} not found`);

    if (user.station !== Station.ALL && user.station !== po.station) {
      throw new ForbiddenException('You can only receive Purchase Orders for your own station');
    }

    if (po.status !== PurchaseOrderStatus.APPROVED) {
      throw new BadRequestException(
        `Purchase Order ${po.po_number} must be APPROVED before receiving (current status: ${po.status})`,
      );
    }

    const now = new Date();
    const received = await this.prisma.$transaction(async (tx) => {
      const updatedPo = await tx.purchaseOrder.update({
        where: { id },
        data: {
          status: PurchaseOrderStatus.RECEIVED,
          received_by_id: user.userId,
          received_at: now,
          receipt_image_url: dto.receipt_image_url ?? po.receipt_image_url,
          notes: dto.notes ? `${po.notes ? po.notes + ' | ' : ''}[Received]: ${dto.notes}` : po.notes,
        },
        include: { items: true },
      });

      for (const item of po.items) {
        const qty = Number(item.quantity);

        if (item.raw_material_id) {
          const mat = await tx.rawMaterial.update({
            where: { id: item.raw_material_id },
            data: {
              current_stock: { increment: qty },
              last_unit_cost: item.unit_price,
            },
          });

          await tx.stockLedger.create({
            data: {
              item_type: InventoryItemType.RAW_MATERIAL,
              raw_material_id: item.raw_material_id,
              movement_type: StockMovementType.PURCHASE_IN,
              quantity_delta: qty,
              balance_after: mat.current_stock,
              unit_cost_snapshot: item.unit_price,
              reference_type: 'PURCHASE_ORDER',
              reference_id: po.id,
              notes: `PO Received ${po.po_number}`,
              actor_id: user.userId,
            },
          });

          // Auto-resolve any active AI stock warnings for this restocked material
          await tx.aiStockAlert.updateMany({
            where: {
              raw_material_id: item.raw_material_id,
              status: { in: [AlertStatus.OPEN, AlertStatus.ACKNOWLEDGED] },
            },
            data: { status: AlertStatus.RESOLVED },
          });
        } else if (item.menu_item_id) {
          const intQty = Math.round(qty);
          const menu = await tx.menuItem.update({
            where: { id: item.menu_item_id },
            data: { current_stock: { increment: intQty } },
          });

          await tx.stockLedger.create({
            data: {
              item_type: InventoryItemType.MENU_ITEM,
              menu_item_id: item.menu_item_id,
              movement_type: StockMovementType.PURCHASE_IN,
              quantity_delta: intQty,
              balance_after: menu.current_stock,
              unit_cost_snapshot: item.unit_price,
              reference_type: 'PURCHASE_ORDER',
              reference_id: po.id,
              notes: `PO Received ${po.po_number}`,
              actor_id: user.userId,
            },
          });

          await tx.aiStockAlert.updateMany({
            where: {
              menu_item_id: item.menu_item_id,
              status: { in: [AlertStatus.OPEN, AlertStatus.ACKNOWLEDGED] },
            },
            data: { status: AlertStatus.RESOLVED },
          });
        }
      }

      // Record CashFlowEntry (CASH_OUT for Purchasing)
      await tx.cashFlowEntry.create({
        data: {
          entry_date: CafeUtil.getWibDateOnly(now),
          type: CashFlowType.CASH_OUT,
          category: CashFlowCategory.PURCHASING,
          amount: po.total_amount,
          payment_method: PaymentMethod.BANK_TRANSFER,
          reference_type: 'PURCHASE_ORDER',
          reference_id: po.id,
          description: `Purchasing ${po.po_number} (${po.supplier_name})`,
          created_by_id: user.userId,
        },
      });

      await this.auditService.record(
        {
          actor_id: user.userId,
          action: 'PO_RECEIVE',
          entity_type: 'PURCHASE_ORDER',
          entity_id: po.id,
          after_data: {
            po_number: po.po_number,
            total_amount: CafeUtil.toNumber(po.total_amount),
            receipt_image_url: dto.receipt_image_url ?? null,
          },
        },
        tx,
      );

      return updatedPo;
    });

    return this.serializePo(received);
  }

  async findAll(
    query: { page?: number; limit?: number; budget_month?: string; status?: PurchaseOrderStatus },
    user: JwtPayload,
  ) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Prisma.PurchaseOrderWhereInput = {
      ...(query.budget_month ? { budget_month: query.budget_month } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(user.station !== Station.ALL ? { station: user.station } : {}),
    };

    const [rows, total] = await Promise.all([
      this.prisma.purchaseOrder.findMany({
        where,
        skip,
        take: limit,
        orderBy: { created_at: 'desc' },
        include: {
          items: true,
          created_by: { select: { id: true, first_name: true, last_name: true } },
          approved_by: { select: { id: true, first_name: true, last_name: true } },
          received_by: { select: { id: true, first_name: true, last_name: true } },
        },
      }),
      this.prisma.purchaseOrder.count({ where }),
    ]);

    return {
      data: rows.map((r) => this.serializePo(r)),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }
}
