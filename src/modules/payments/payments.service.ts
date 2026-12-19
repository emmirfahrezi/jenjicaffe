import {
  Injectable,
  NotFoundException,
  UnauthorizedException,
  Logger,
} from '@nestjs/common';
import {
  BillingMode,
  CashFlowCategory,
  CashFlowType,
  InventoryItemType,
  OrderSource,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  StockMovementType,
  SyncStatus,
  TableStatus,
} from '@prisma/client';
import * as crypto from 'crypto';
import { PrismaService } from '../../common/prisma/prisma.service';
import { CafeUtil } from '../../common/utils/cafe.util';
import { AuditService } from '../audit/audit.service';
import { MidtransService } from './midtrans.service';
import { MidtransWebhookDto } from './core/dto/midtrans-webhook.dto';

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly midtransService: MidtransService,
    private readonly auditService: AuditService,
  ) {}

  /**
   * Generates a Midtrans Dynamic QRIS payment record for an Order.
   */
  async createDynamicQrisPayment(params: {
    orderId: string;
    orderNumber: string;
    grandTotal: number;
    customerName?: string | null;
    shiftId?: string | null;
    clientPaymentId?: string;
  }) {
    const midtransOrderId = `${params.orderNumber}-${Date.now().toString().slice(-4)}`;
    const charge = await this.midtransService.chargeDynamicQris({
      midtransOrderId,
      grossAmount: params.grandTotal,
      customerName: params.customerName,
      expiryMinutes: 15,
    });

    const payment = await this.prisma.payment.create({
      data: {
        client_payment_id: params.clientPaymentId ?? crypto.randomUUID(),
        order_id: params.orderId,
        shift_id: params.shiftId ?? null,
        method: PaymentMethod.QRIS_DYNAMIC,
        status: PaymentStatus.PENDING,
        amount: BigInt(params.grandTotal),
        midtrans_order_id: charge.midtrans_order_id,
        midtrans_transaction_id: charge.midtrans_transaction_id,
        qris_url: charge.qris_url,
        qris_string: charge.qris_string,
        expired_at: charge.expired_at,
        raw_webhook_payload: charge.raw_response,
      },
    });

    return {
      ...payment,
      amount: CafeUtil.toNumber(payment.amount),
    };
  }

  /**
   * Idempotent Midtrans Webhook handler with SHA-512 signature verification.
   */
  async handleMidtransWebhook(dto: MidtransWebhookDto) {
    const isValidSignature = this.midtransService.verifyWebhookSignature({
      order_id: dto.order_id,
      status_code: dto.status_code,
      gross_amount: dto.gross_amount,
      signature_key: dto.signature_key,
    });

    if (!isValidSignature) {
      this.logger.warn(`Rejected Midtrans webhook with invalid signature for ${dto.order_id}`);
      throw new UnauthorizedException('Invalid Midtrans webhook signature');
    }

    const payment = await this.prisma.payment.findUnique({
      where: { midtrans_order_id: dto.order_id },
      include: {
        order: {
          include: { order_items: true },
        },
      },
    });

    if (!payment) {
      throw new NotFoundException(`Payment with midtrans_order_id ${dto.order_id} not found`);
    }

    const txStatus = dto.transaction_status;

    // 1. Handle SETTLEMENT / CAPTURE (Paid)
    if (txStatus === 'settlement' || (txStatus === 'capture' && dto.fraud_status !== 'deny')) {
      // Idempotency guard: if already PAID, return 200 OK immediately
      if (payment.status === PaymentStatus.PAID) {
        return { idempotent: true, status: PaymentStatus.PAID, order_id: payment.order_id };
      }

      const now = new Date();
      await this.prisma.$transaction(async (tx) => {
        await tx.payment.update({
          where: { id: payment.id },
          data: {
            status: PaymentStatus.PAID,
            midtrans_transaction_id: dto.transaction_id ?? payment.midtrans_transaction_id,
            raw_webhook_payload: dto as any,
            paid_at: now,
          },
        });

        let stockShortageNotes: string[] = [];

        // For QR_SELF_ORDER, stock is deducted upon settlement so abandoned QRIS never locks stock
        if (payment.order.order_source === OrderSource.QR_SELF_ORDER) {
          for (const item of payment.order.order_items) {
            const lockedRows = await tx.$queryRaw<
              Array<{ id: string; is_limited_stock: boolean; current_stock: number; name: string }>
            >`SELECT id, is_limited_stock, current_stock, name FROM menu_items WHERE id = ${item.menu_item_id} FOR UPDATE`;

            const menu = lockedRows[0];
            if (menu && menu.is_limited_stock) {
              const nextStock = menu.current_stock - item.quantity;
              if (nextStock < 0) {
                stockShortageNotes.push(
                  `${menu.name} (dibeli ${item.quantity}, stok tersisa ${menu.current_stock})`,
                );
              }

              await tx.menuItem.update({
                where: { id: menu.id },
                data: { current_stock: nextStock },
              });

              await tx.stockLedger.create({
                data: {
                  item_type: InventoryItemType.MENU_ITEM,
                  menu_item_id: menu.id,
                  movement_type: StockMovementType.ORDER_DEDUCT,
                  quantity_delta: -item.quantity,
                  balance_after: nextStock,
                  reference_type: 'ORDER',
                  reference_id: payment.order_id,
                  notes: `QR Self-Order settled (${payment.order.order_number})`,
                },
              });
            }
          }
        }

        await tx.order.update({
          where: { id: payment.order_id },
          data: {
            status: OrderStatus.PAID,
            paid_at: now,
            ...(stockShortageNotes.length > 0
              ? {
                  sync_status: SyncStatus.SYNCED_WITH_CONFLICT,
                  sync_conflict_note: `NEEDS_STAFF_ATTENTION: Stok habis saat jeda QRIS: ${stockShortageNotes.join('; ')}`,
                }
              : {}),
          },
        });

        // Update dining table status
        if (payment.order.table_id) {
          const nextTableStatus =
            payment.order.billing_mode === BillingMode.OPEN_BILL
              ? TableStatus.CLEANING
              : TableStatus.OCCUPIED;
          await tx.cafeTable.update({
            where: { id: payment.order.table_id },
            data: { status: nextTableStatus },
          });
        }

        // Update shift non-cash sales counter if tied to a shift
        if (payment.shift_id) {
          await tx.cashierShift.update({
            where: { id: payment.shift_id },
            data: { total_non_cash_sales: { increment: payment.amount } },
          });
        }

        // Record CashFlowEntry (CASH_IN)
        await tx.cashFlowEntry.create({
          data: {
            entry_date: CafeUtil.getWibDateOnly(now),
            type: CashFlowType.CASH_IN,
            category: CashFlowCategory.SALES,
            amount: payment.amount,
            payment_method: PaymentMethod.QRIS_DYNAMIC,
            reference_type: 'ORDER',
            reference_id: payment.order_id,
            shift_id: payment.shift_id,
            description: `QRIS Midtrans Paid ${payment.order.order_number}`,
          },
        });

        await this.auditService.record(
          {
            action:
              stockShortageNotes.length > 0
                ? 'QRIS_PAID_STOCK_SHORTAGE'
                : 'PAYMENT_MIDTRANS_SETTLED',
            entity_type: 'PAYMENT',
            entity_id: payment.id,
            after_data: {
              order_id: payment.order_id,
              amount: CafeUtil.toNumber(payment.amount),
              midtrans_order_id: dto.order_id,
              stock_shortage: stockShortageNotes,
            },
          },
          tx,
        );
      });

      return { idempotent: false, status: PaymentStatus.PAID, order_id: payment.order_id };
    }

    // 2. Handle EXPIRE / CANCEL / DENY
    if (['expire', 'cancel', 'deny'].includes(txStatus)) {
      if (payment.status === PaymentStatus.PAID) {
        return { idempotent: true, status: PaymentStatus.PAID, order_id: payment.order_id };
      }

      const nextPaymentStatus =
        txStatus === 'expire' ? PaymentStatus.EXPIRED : PaymentStatus.FAILED;

      await this.prisma.$transaction(async (tx) => {
        await tx.payment.update({
          where: { id: payment.id },
          data: {
            status: nextPaymentStatus,
            raw_webhook_payload: dto as any,
          },
        });

        if (payment.order.status === OrderStatus.PENDING_PAYMENT) {
          await tx.order.update({
            where: { id: payment.order_id },
            data: { status: OrderStatus.EXPIRED },
          });
        }
      });

      return { idempotent: false, status: nextPaymentStatus, order_id: payment.order_id };
    }

    return { ignored: true, transaction_status: txStatus };
  }
}
