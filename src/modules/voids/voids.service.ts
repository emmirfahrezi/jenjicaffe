import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import {
  CashFlowCategory,
  CashFlowType,
  InventoryItemType,
  OrderItemStatus,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  Prisma,
  Station,
  StockMovementType,
  TableStatus,
  VoidScope,
  VoidStockAction,
} from '@prisma/client';
import * as crypto from 'crypto';
import { PrismaService } from '@common/prisma/prisma.service';
import { CafeUtil } from '@common/utils/cafe.util';
import { AuthService } from '@modules/auth/auth.service';
import { AuditService } from '@modules/audit/audit.service';
import { OrdersService } from '@modules/orders/orders.service';
import { JwtPayload } from '@modules/auth/core/interfaces/jwt-payload.interface';
import { ExecuteVoidDto } from './core/dto/void.dto';

@Injectable()
export class VoidsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authService: AuthService,
    private readonly auditService: AuditService,
  ) {}

  private serializeVoidLog(log: any) {
    return {
      ...log,
      amount_voided: CafeUtil.toNumber(log.amount_voided),
    };
  }

  private async getTaxAndServiceRates(): Promise<{ taxPercent: number; servicePercent: number }> {
    const settings = await this.prisma.systemSetting.findMany({
      where: { key: { in: ['TAX_PERCENT', 'SERVICE_CHARGE_PERCENT'] } },
    });
    const map = Object.fromEntries(settings.map((s) => [s.key, s.value]));
    return {
      taxPercent: typeof map['TAX_PERCENT'] === 'number' ? map['TAX_PERCENT'] : 10,
      servicePercent:
        typeof map['SERVICE_CHARGE_PERCENT'] === 'number' ? map['SERVICE_CHARGE_PERCENT'] : 0,
    };
  }

  async executeVoid(
    orderId: string,
    dto: ExecuteVoidDto,
    user: JwtPayload,
    deviceId?: string,
  ) {
    // 1. Idempotency check
    if (dto.client_void_id) {
      const existing = await this.prisma.voidLog.findUnique({
        where: { client_void_id: dto.client_void_id },
      });
      if (existing) {
        return this.serializeVoidLog(existing);
      }
    }

    // 2. Load order & validate voidability
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: {
        order_items: { include: { menu_item: true } },
        payments: true,
      },
    });
    if (!order) {
      throw new NotFoundException(`Order ${orderId} not found`);
    }
    if (!([OrderStatus.OPEN, OrderStatus.PAID] as OrderStatus[]).includes(order.status)) {
      throw new BadRequestException(
        `Order ${order.order_number} cannot be voided in status ${order.status}`,
      );
    }

    // 3. Determine required authorization station & verify supervisor PIN
    let targetItem: (typeof order.order_items)[number] | undefined;
    let requiredStation: Station = Station.ALL;

    if (dto.void_scope === VoidScope.ITEM) {
      if (!dto.order_item_id || !dto.quantity_voided) {
        throw new BadRequestException(
          'order_item_id and quantity_voided are required when void_scope is ITEM',
        );
      }
      targetItem = order.order_items.find((i) => i.id === dto.order_item_id);
      if (!targetItem) {
        throw new NotFoundException(`OrderItem ${dto.order_item_id} not found in this order`);
      }

      const activeQty = targetItem.quantity - targetItem.voided_quantity;
      if (activeQty <= 0 || dto.quantity_voided > activeQty) {
        throw new BadRequestException(
          `Invalid quantity_voided (${dto.quantity_voided}); remaining active quantity is ${activeQty}`,
        );
      }

      // Station authority: KITCHEN -> Head Kitchen/Owner; BAR -> Head Bar/Owner; GENERAL -> Owner/Management
      requiredStation =
        targetItem.station_snapshot === Station.KITCHEN ||
        targetItem.station_snapshot === Station.BAR
          ? targetItem.station_snapshot
          : Station.ALL;
    } else {
      // FULL_ORDER void requires Owner / Management (Station.ALL)
      requiredStation = Station.ALL;
    }

    const verifiedApprover = await this.authService.verifyApproverPin(
      dto.approver_pin,
      requiredStation,
    );

    const rates = await this.getTaxAndServiceRates();
    const clientVoidId = dto.client_void_id ?? crypto.randomUUID();
    const now = new Date();

    const voidLog = await this.prisma.$transaction(async (tx) => {
      let amountVoided = 0;

      const applyStockAction = async (
        menuItemId: string,
        isLimitedStock: boolean,
        qty: number,
        unitPriceSnapshot: number,
        menuName: string,
      ) => {
        if (!isLimitedStock || dto.stock_action === VoidStockAction.NOT_APPLICABLE) {
          return;
        }

        if (dto.stock_action === VoidStockAction.RETURN_STOCK) {
          const updatedMenu = await tx.menuItem.update({
            where: { id: menuItemId },
            data: { current_stock: { increment: qty } },
          });
          await tx.stockLedger.create({
            data: {
              item_type: InventoryItemType.MENU_ITEM,
              menu_item_id: menuItemId,
              movement_type: StockMovementType.VOID_RETURN,
              quantity_delta: qty,
              balance_after: updatedMenu.current_stock,
              reference_type: 'VOID_LOG',
              reference_id: clientVoidId,
              notes: `Void return: ${menuName} (${dto.reason_category})`,
              actor_id: verifiedApprover.approver_id,
            },
          });
        } else if (dto.stock_action === VoidStockAction.WASTE) {
          const currentMenu = await tx.menuItem.findUnique({ where: { id: menuItemId } });
          await tx.stockLedger.create({
            data: {
              item_type: InventoryItemType.MENU_ITEM,
              menu_item_id: menuItemId,
              movement_type: StockMovementType.WASTE_LOSS,
              quantity_delta: 0, // Stock already deducted on order; does NOT return to inventory
              balance_after: currentMenu?.current_stock ?? 0,
              unit_cost_snapshot: unitPriceSnapshot * qty,
              reference_type: 'VOID_LOG',
              reference_id: clientVoidId,
              notes: `Waste loss (${qty} pcs): ${menuName} — ${dto.reason_notes ?? dto.reason_category}`,
              actor_id: verifiedApprover.approver_id,
            },
          });
        }
      };

      if (dto.void_scope === VoidScope.ITEM && targetItem) {
        const qtyVoided = dto.quantity_voided!;
        const nextVoidedQty = targetItem.voided_quantity + qtyVoided;
        const remainingQty = targetItem.quantity - nextVoidedQty;
        const nextItemStatus =
          remainingQty === 0 ? OrderItemStatus.VOIDED : OrderItemStatus.PARTIALLY_VOIDED;
        const nextItemSubtotal = remainingQty * targetItem.unit_price_snapshot;
        amountVoided = qtyVoided * targetItem.unit_price_snapshot;

        await tx.orderItem.update({
          where: { id: targetItem.id },
          data: {
            voided_quantity: nextVoidedQty,
            subtotal: BigInt(nextItemSubtotal),
            status: nextItemStatus,
          },
        });

        await applyStockAction(
          targetItem.menu_item_id,
          targetItem.menu_item.is_limited_stock,
          qtyVoided,
          targetItem.unit_price_snapshot,
          targetItem.menu_name_snapshot,
        );

        // Recalculate order subtotal & totals
        const refreshedItems = await tx.orderItem.findMany({ where: { order_id: orderId } });
        const newSubtotal = refreshedItems.reduce(
          (sum, i) => sum + CafeUtil.toNumber(i.subtotal),
          0,
        );
        const allVoided = refreshedItems.every((i) => i.status === OrderItemStatus.VOIDED);

        const totals = OrdersService.computeTotals({
          subtotal: newSubtotal,
          discountAmount: allVoided ? 0 : CafeUtil.toNumber(order.discount_amount),
          taxPercent: rates.taxPercent,
          servicePercent: rates.servicePercent,
        });

        await tx.order.update({
          where: { id: orderId },
          data: {
            subtotal: BigInt(totals.subtotal),
            discount_amount: BigInt(totals.discount_amount),
            tax_amount: BigInt(totals.tax_amount),
            service_charge: BigInt(totals.service_charge),
            grand_total: BigInt(totals.grand_total),
            ...(allVoided ? { status: OrderStatus.VOIDED } : {}),
          },
        });
      } else {
        // FULL_ORDER void
        amountVoided = CafeUtil.toNumber(order.grand_total);

        for (const item of order.order_items) {
          const activeQty = item.quantity - item.voided_quantity;
          if (activeQty > 0) {
            await tx.orderItem.update({
              where: { id: item.id },
              data: {
                voided_quantity: item.quantity,
                subtotal: 0n,
                status: OrderItemStatus.VOIDED,
              },
            });

            await applyStockAction(
              item.menu_item_id,
              item.menu_item.is_limited_stock,
              activeQty,
              item.unit_price_snapshot,
              item.menu_name_snapshot,
            );
          }
        }

        await tx.order.update({
          where: { id: orderId },
          data: { status: OrderStatus.VOIDED },
        });

        // If full order was already PAID, mark payments refunded & adjust cash flow / shift
        if (order.status === OrderStatus.PAID) {
          for (const payment of order.payments) {
            if (payment.status === PaymentStatus.PAID) {
              await tx.payment.update({
                where: { id: payment.id },
                data: { status: PaymentStatus.REFUNDED },
              });

              await tx.cashFlowEntry.create({
                data: {
                  entry_date: CafeUtil.getWibDateOnly(now),
                  type: CashFlowType.CASH_OUT,
                  category: CashFlowCategory.REFUND,
                  amount: payment.amount,
                  payment_method: payment.method,
                  reference_type: 'VOID_REFUND',
                  reference_id: order.id,
                  shift_id: payment.shift_id,
                  description: `Refund Full Void ${order.order_number}`,
                  created_by_id: verifiedApprover.approver_id,
                },
              });

              if (payment.method === PaymentMethod.CASH && payment.shift_id) {
                await tx.cashierShift.update({
                  where: { id: payment.shift_id },
                  data: { total_cash_out: { increment: payment.amount } },
                });
              }
            }
          }
        }

        // Release dining table if assigned
        if (order.table_id) {
          await tx.cafeTable.update({
            where: { id: order.table_id },
            data: { status: TableStatus.AVAILABLE },
          });
        }
      }

      const createdVoid = await tx.voidLog.create({
        data: {
          client_void_id: clientVoidId,
          order_id: orderId,
          order_item_id: targetItem?.id ?? null,
          void_scope: dto.void_scope,
          quantity_voided: dto.void_scope === VoidScope.ITEM ? dto.quantity_voided : null,
          amount_voided: BigInt(amountVoided),
          stock_action: dto.stock_action,
          reason_category: dto.reason_category,
          reason_notes: dto.reason_notes ?? null,
          requested_by_id: user.userId,
          approved_by_id: verifiedApprover.approver_id,
          approved_offline: false,
        },
        include: {
          requested_by: { select: { id: true, first_name: true, last_name: true } },
          approved_by: { select: { id: true, first_name: true, last_name: true, station: true } },
        },
      });

      await this.auditService.record(
        {
          actor_id: user.userId,
          approver_id: verifiedApprover.approver_id,
          action: 'ORDER_VOID',
          entity_type: 'ORDER',
          entity_id: orderId,
          device_id: deviceId ?? null,
          before_data: {
            status: order.status,
            grand_total: CafeUtil.toNumber(order.grand_total),
          },
          after_data: {
            void_log_id: createdVoid.id,
            void_scope: dto.void_scope,
            stock_action: dto.stock_action,
            amount_voided: amountVoided,
            reason_category: dto.reason_category,
            approver: verifiedApprover.full_name,
          },
        },
        tx,
      );

      return createdVoid;
    });

    return this.serializeVoidLog(voidLog);
  }

  async findAllVoids(
    query: { page?: number; limit?: number; stock_action?: VoidStockAction },
    user: JwtPayload,
  ) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Prisma.VoidLogWhereInput = {
      ...(query.stock_action ? { stock_action: query.stock_action } : {}),
      // Head Kitchen / Head Bar only see voids from their own station
      ...(user.station !== Station.ALL
        ? {
            order_item: {
              station_snapshot: user.station,
            },
          }
        : {}),
    };

    const [logs, total] = await Promise.all([
      this.prisma.voidLog.findMany({
        where,
        skip,
        take: limit,
        orderBy: { created_at: 'desc' },
        include: {
          order: { select: { id: true, order_number: true } },
          order_item: { select: { id: true, menu_name_snapshot: true, station_snapshot: true } },
          requested_by: { select: { id: true, first_name: true, last_name: true } },
          approved_by: { select: { id: true, first_name: true, last_name: true, station: true } },
        },
      }),
      this.prisma.voidLog.count({ where }),
    ]);

    return {
      data: logs.map((l) => this.serializeVoidLog(l)),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }
}
