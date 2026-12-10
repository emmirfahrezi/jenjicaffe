import { Injectable } from '@nestjs/common';
import {
  BillingMode,
  CashFlowCategory,
  CashFlowType,
  InventoryItemType,
  OrderSource,
  OrderStatus,
  OrderType,
  PaymentMethod,
  PaymentStatus,
  ShiftStatus,
  StockMovementType,
  SyncStatus,
  VoidReasonCategory,
  VoidScope,
  VoidStockAction,
} from '@prisma/client';
import * as crypto from 'crypto';
import { PrismaService } from '@common/prisma/prisma.service';
import { CafeUtil } from '@common/utils/cafe.util';
import { AuthService } from '@modules/auth/auth.service';
import { AuditService } from '@modules/audit/audit.service';
import { MenusService } from '@modules/menus/menus.service';
import { TablesService } from '@modules/tables/tables.service';
import { OrdersService } from '@modules/orders/orders.service';
import { JwtPayload } from '@modules/auth/core/interfaces/jwt-payload.interface';
import { SyncBatchDto, SyncEventDto, SyncEventResult, SyncEventType } from './core/dto/sync.dto';

@Injectable()
export class SyncService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authService: AuthService,
    private readonly auditService: AuditService,
    private readonly menusService: MenusService,
    private readonly tablesService: TablesService,
  ) {}

  /**
   * Returns a single master-data snapshot for POS PWA IndexedDB caching so the cashier
   * can keep taking orders and verifying supervisor PINs seamlessly when internet drops.
   */
  async getBootstrapData() {
    const [zones, tables, categories, menus, settingsRows, offlineApprovers] =
      await Promise.all([
        this.tablesService.findAllZones(true),
        this.tablesService.findAllTables(),
        this.menusService.findAllCategories(true),
        this.menusService.findAllMenuItems({ only_active_category: true }),
        this.prisma.systemSetting.findMany(),
        this.authService.getOfflineApprovers(),
      ]);

    const settings = Object.fromEntries(settingsRows.map((s) => [s.key, s.value]));

    return {
      server_time: new Date().toISOString(),
      settings,
      zones,
      tables,
      categories,
      menus,
      offline_approvers: offlineApprovers,
    };
  }

  /**
   * Processes queued offline POS events strictly in FIFO order with full idempotency
   * and "Never Drop Revenue" conflict handling (eliminating "menu nyangkut" issues).
   */
  async processBatch(dto: SyncBatchDto, user: JwtPayload): Promise<{ results: SyncEventResult[] }> {
    const results: SyncEventResult[] = [];

    for (const event of dto.events) {
      try {
        switch (event.type) {
          case SyncEventType.SHIFT_OPEN:
            results.push(await this.handleShiftOpen(event, dto.device_id, user));
            break;
          case SyncEventType.ORDER_CREATE:
            results.push(await this.handleOrderCreate(event, dto.device_id, user));
            break;
          case SyncEventType.ORDER_VOID:
            results.push(await this.handleOrderVoid(event, dto.device_id, user));
            break;
          case SyncEventType.SHIFT_CLOSE:
            results.push(await this.handleShiftClose(event, dto.device_id, user));
            break;
          default:
            results.push({
              event_id: event.event_id,
              type: event.type,
              status: 'FAILED',
              server_id: null,
              error: `Unsupported sync event type: ${event.type}`,
            });
        }
      } catch (err: any) {
        results.push({
          event_id: event.event_id,
          type: event.type,
          status: 'FAILED',
          server_id: null,
          error: err?.message ?? 'Unknown sync error',
        });
      }
    }

    return { results };
  }

  private async handleShiftOpen(
    event: SyncEventDto,
    deviceId: string,
    user: JwtPayload,
  ): Promise<SyncEventResult> {
    const clientShiftId = event.payload.client_shift_id;
    if (!clientShiftId) {
      throw new Error('client_shift_id is required for SHIFT_OPEN');
    }

    const existing = await this.prisma.cashierShift.findUnique({
      where: { client_shift_id: clientShiftId },
    });
    if (existing) {
      return {
        event_id: event.event_id,
        type: event.type,
        status: 'ALREADY_SYNCED',
        server_id: existing.id,
      };
    }

    const openingCash = Number(event.payload.opening_cash ?? 200000);
    const created = await this.prisma.$transaction(async (tx) => {
      const shift = await tx.cashierShift.create({
        data: {
          client_shift_id: clientShiftId,
          cashier_id: user.userId,
          device_id: deviceId,
          status: ShiftStatus.OPEN,
          opening_cash: BigInt(openingCash),
          notes: event.payload.notes ?? null,
          opened_at: new Date(event.client_created_at),
        },
      });

      await this.auditService.record(
        {
          actor_id: user.userId,
          action: 'SHIFT_OPEN',
          entity_type: 'CASHIER_SHIFT',
          entity_id: shift.id,
          device_id: deviceId,
          is_offline_event: true,
          after_data: { opening_cash: openingCash, client_shift_id: clientShiftId },
        },
        tx,
      );

      return shift;
    });

    return {
      event_id: event.event_id,
      type: event.type,
      status: 'SYNCED',
      server_id: created.id,
    };
  }

  private async handleOrderCreate(
    event: SyncEventDto,
    deviceId: string,
    user: JwtPayload,
  ): Promise<SyncEventResult> {
    const p = event.payload;
    const clientOrderId: string = p.client_order_id;
    if (!clientOrderId) {
      throw new Error('client_order_id is required for ORDER_CREATE');
    }

    // 1. Idempotency check
    const existing = await this.prisma.order.findUnique({
      where: { client_order_id: clientOrderId },
    });
    if (existing) {
      return {
        event_id: event.event_id,
        type: event.type,
        status: 'ALREADY_SYNCED',
        server_id: existing.id,
        order_number: existing.order_number,
      };
    }

    if (p.payment?.method === PaymentMethod.QRIS_DYNAMIC) {
      throw new Error('QRIS_DYNAMIC_NOT_ALLOWED_OFFLINE: Gunakan Cash/EDC/QRIS Statis saat offline');
    }

    // Resolve shift by client_shift_id if provided
    let shiftId: string | null = null;
    if (p.shift_client_id) {
      const shift = await this.prisma.cashierShift.findUnique({
        where: { client_shift_id: p.shift_client_id },
      });
      shiftId = shift?.id ?? null;
    }

    const clientCreatedAt = new Date(event.client_created_at);
    const wib = new Date(clientCreatedAt.getTime() + CafeUtil.WIB_OFFSET_MS);
    const orderNumber = `INV-${wib.getUTCFullYear()}${String(wib.getUTCMonth() + 1).padStart(2, '0')}${String(wib.getUTCDate()).padStart(2, '0')}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    const settings = await this.prisma.systemSetting.findMany({
      where: { key: { in: ['TAX_PERCENT', 'SERVICE_CHARGE_PERCENT'] } },
    });
    const settingsMap = Object.fromEntries(settings.map((s) => [s.key, s.value]));
    const taxPercent = typeof settingsMap['TAX_PERCENT'] === 'number' ? settingsMap['TAX_PERCENT'] : 10;
    const servicePercent =
      typeof settingsMap['SERVICE_CHARGE_PERCENT'] === 'number'
        ? settingsMap['SERVICE_CHARGE_PERCENT']
        : 0;

    const result = await this.prisma.$transaction(async (tx) => {
      const itemsInput: Array<{ menu_item_id: string; quantity: number; notes?: string }> =
        Array.isArray(p.items) ? p.items : [];
      if (itemsInput.length === 0) {
        throw new Error('ORDER_CREATE requires at least one item');
      }

      const conflicts: string[] = [];
      let subtotal = 0;
      const preparedItems: Array<{
        menu_item_id: string;
        menu_name_snapshot: string;
        station_snapshot: any;
        unit_price_snapshot: number;
        quantity: number;
        subtotal: bigint;
        notes: string | null;
        is_limited_stock: boolean;
        next_stock: number;
      }> = [];

      for (const reqItem of itemsInput) {
        const locked = await tx.$queryRaw<
          Array<{
            id: string;
            name: string;
            price: number;
            station: any;
            is_limited_stock: boolean;
            current_stock: number;
          }>
        >`SELECT id, name, price, station, is_limited_stock, current_stock FROM menu_items WHERE id = ${reqItem.menu_item_id} FOR UPDATE`;

        const menu = locked[0];
        if (!menu) {
          throw new Error(`Menu item ${reqItem.menu_item_id} not found`);
        }

        const lineSubtotal = menu.price * reqItem.quantity;
        subtotal += lineSubtotal;

        let nextStock = menu.current_stock;
        if (menu.is_limited_stock) {
          nextStock = menu.current_stock - reqItem.quantity;
          if (nextStock < 0) {
            conflicts.push(
              `Stok "${menu.name}" minus saat sync (butuh ${reqItem.quantity}, tersisa ${menu.current_stock})`,
            );
          }
        }

        preparedItems.push({
          menu_item_id: menu.id,
          menu_name_snapshot: menu.name,
          station_snapshot: menu.station,
          unit_price_snapshot: menu.price,
          quantity: reqItem.quantity,
          subtotal: BigInt(lineSubtotal),
          notes: reqItem.notes ?? null,
          is_limited_stock: menu.is_limited_stock,
          next_stock: nextStock,
        });
      }

      const totals = OrdersService.computeTotals({
        subtotal,
        discountAmount: Number(p.discount_amount ?? 0),
        taxPercent,
        servicePercent,
      });

      const billingMode: BillingMode = p.billing_mode ?? BillingMode.PAY_FIRST;
      const hasPayment = Boolean(p.payment);
      const orderStatus =
        billingMode === BillingMode.PAY_FIRST || hasPayment
          ? OrderStatus.PAID
          : OrderStatus.OPEN;

      const syncStatus =
        conflicts.length > 0 ? SyncStatus.SYNCED_WITH_CONFLICT : SyncStatus.SYNCED;
      const conflictNote = conflicts.length > 0 ? conflicts.join('; ') : null;

      const order = await tx.order.create({
        data: {
          client_order_id: clientOrderId,
          order_number: orderNumber,
          local_order_number: p.local_order_number ?? null,
          shift_id: shiftId,
          table_id: p.table_id ?? null,
          cashier_id: user.userId,
          customer_name: p.customer_name ?? null,
          order_source: OrderSource.POS,
          order_type: p.order_type ?? OrderType.DINE_IN,
          billing_mode: billingMode,
          status: orderStatus,
          subtotal: BigInt(totals.subtotal),
          discount_amount: BigInt(totals.discount_amount),
          tax_amount: BigInt(totals.tax_amount),
          service_charge: BigInt(totals.service_charge),
          grand_total: BigInt(totals.grand_total),
          is_offline_order: true,
          sync_status: syncStatus,
          sync_conflict_note: conflictNote,
          notes: p.notes ?? null,
          client_created_at: clientCreatedAt,
          paid_at: orderStatus === OrderStatus.PAID ? clientCreatedAt : null,
          order_items: {
            create: preparedItems.map((i) => ({
              menu_item_id: i.menu_item_id,
              menu_name_snapshot: i.menu_name_snapshot,
              station_snapshot: i.station_snapshot,
              unit_price_snapshot: i.unit_price_snapshot,
              quantity: i.quantity,
              subtotal: i.subtotal,
              notes: i.notes,
              batch_number: 1,
            })),
          },
        },
      });

      // Deduct limited stock (never drops revenue even if stock goes temporarily negative)
      for (const item of preparedItems) {
        if (item.is_limited_stock) {
          await tx.menuItem.update({
            where: { id: item.menu_item_id },
            data: { current_stock: item.next_stock },
          });

          await tx.stockLedger.create({
            data: {
              item_type: InventoryItemType.MENU_ITEM,
              menu_item_id: item.menu_item_id,
              movement_type:
                item.next_stock < 0
                  ? StockMovementType.SYNC_ADJUSTMENT
                  : StockMovementType.ORDER_DEDUCT,
              quantity_delta: -item.quantity,
              balance_after: item.next_stock,
              reference_type: 'ORDER',
              reference_id: order.id,
              notes: `Offline Sync Order ${order.order_number} (${p.local_order_number ?? 'offline'})`,
              actor_id: user.userId,
            },
          });
        }
      }

      // Record offline payment if included
      if (hasPayment) {
        const payMethod: PaymentMethod = p.payment.method ?? PaymentMethod.CASH;
        const paidAmount = BigInt(totals.grand_total);
        const cashReceived =
          payMethod === PaymentMethod.CASH
            ? BigInt(p.payment.cash_received ?? totals.grand_total)
            : null;
        const changeAmount =
          cashReceived !== null && cashReceived >= paidAmount ? cashReceived - paidAmount : 0n;

        await tx.payment.create({
          data: {
            client_payment_id: p.payment.client_payment_id ?? crypto.randomUUID(),
            order_id: order.id,
            shift_id: shiftId,
            method: payMethod,
            status: PaymentStatus.PAID,
            amount: paidAmount,
            cash_received: cashReceived,
            change_amount: payMethod === PaymentMethod.CASH ? changeAmount : null,
            paid_at: clientCreatedAt,
          },
        });

        if (shiftId) {
          await tx.cashierShift.update({
            where: { id: shiftId },
            data:
              payMethod === PaymentMethod.CASH
                ? { total_cash_sales: { increment: paidAmount } }
                : { total_non_cash_sales: { increment: paidAmount } },
          });
        }

        await tx.cashFlowEntry.create({
          data: {
            entry_date: CafeUtil.getWibDateOnly(clientCreatedAt),
            type: CashFlowType.CASH_IN,
            category: CashFlowCategory.SALES,
            amount: paidAmount,
            payment_method: payMethod,
            reference_type: 'ORDER',
            reference_id: order.id,
            shift_id: shiftId,
            description: `Offline Sync Sales ${order.order_number}`,
            created_by_id: user.userId,
          },
        });
      }

      await this.auditService.record(
        {
          actor_id: user.userId,
          action: conflicts.length > 0 ? 'SYNC_CONFLICT' : 'OFFLINE_ORDER_SYNCED',
          entity_type: 'ORDER',
          entity_id: order.id,
          device_id: deviceId,
          is_offline_event: true,
          after_data: {
            order_number: order.order_number,
            local_order_number: p.local_order_number ?? null,
            grand_total: totals.grand_total,
            conflict_note: conflictNote,
          },
        },
        tx,
      );

      return { order, syncStatus, conflictNote };
    });

    return {
      event_id: event.event_id,
      type: event.type,
      status:
        result.syncStatus === SyncStatus.SYNCED_WITH_CONFLICT
          ? 'SYNCED_WITH_CONFLICT'
          : 'SYNCED',
      server_id: result.order.id,
      order_number: result.order.order_number,
      conflict_note: result.conflictNote,
    };
  }

  private async handleOrderVoid(
    event: SyncEventDto,
    deviceId: string,
    user: JwtPayload,
  ): Promise<SyncEventResult> {
    const p = event.payload;
    const clientVoidId: string = p.client_void_id;
    if (!clientVoidId || !p.order_client_id || !p.approved_by_id) {
      throw new Error('client_void_id, order_client_id, and approved_by_id are required');
    }

    const existing = await this.prisma.voidLog.findUnique({
      where: { client_void_id: clientVoidId },
    });
    if (existing) {
      return {
        event_id: event.event_id,
        type: event.type,
        status: 'ALREADY_SYNCED',
        server_id: existing.id,
      };
    }

    const order = await this.prisma.order.findUnique({
      where: { client_order_id: p.order_client_id },
    });
    if (!order) {
      throw new Error(`Order with client_order_id ${p.order_client_id} not found`);
    }

    const approver = await this.prisma.user.findUnique({
      where: { id: Number(p.approved_by_id) },
    });
    const isApproverInactive = !approver || !approver.is_active || Boolean(approver.deleted_at);
    const conflictNote = isApproverInactive
      ? `Offline void approver #${p.approved_by_id} was inactive/revoked`
      : null;

    const voidLog = await this.prisma.$transaction(async (tx) => {
      const created = await tx.voidLog.create({
        data: {
          client_void_id: clientVoidId,
          order_id: order.id,
          void_scope: p.void_scope ?? VoidScope.FULL_ORDER,
          quantity_voided: p.quantity_voided ?? null,
          amount_voided: BigInt(p.amount_voided ?? CafeUtil.toNumber(order.grand_total)),
          stock_action: p.stock_action ?? VoidStockAction.WASTE,
          reason_category: p.reason_category ?? VoidReasonCategory.OTHER,
          reason_notes: p.reason_notes ?? null,
          requested_by_id: user.userId,
          approved_by_id: approver ? approver.id : user.userId,
          approved_offline: true,
        },
      });

      if ((p.void_scope ?? VoidScope.FULL_ORDER) === VoidScope.FULL_ORDER) {
        await tx.order.update({
          where: { id: order.id },
          data: {
            status: OrderStatus.VOIDED,
            ...(conflictNote
              ? { sync_status: SyncStatus.SYNCED_WITH_CONFLICT, sync_conflict_note: conflictNote }
              : {}),
          },
        });
      }

      await this.auditService.record(
        {
          actor_id: user.userId,
          approver_id: approver?.id ?? null,
          action: conflictNote ? 'SYNC_CONFLICT' : 'OFFLINE_VOID_SYNCED',
          entity_type: 'VOID_LOG',
          entity_id: created.id,
          device_id: deviceId,
          is_offline_event: true,
          after_data: {
            order_id: order.id,
            stock_action: created.stock_action,
            approved_offline: true,
            conflict_note: conflictNote,
          },
        },
        tx,
      );

      return created;
    });

    return {
      event_id: event.event_id,
      type: event.type,
      status: conflictNote ? 'SYNCED_WITH_CONFLICT' : 'SYNCED',
      server_id: voidLog.id,
      conflict_note: conflictNote,
    };
  }

  private async handleShiftClose(
    event: SyncEventDto,
    deviceId: string,
    user: JwtPayload,
  ): Promise<SyncEventResult> {
    const p = event.payload;
    if (!p.client_shift_id) {
      throw new Error('client_shift_id is required for SHIFT_CLOSE');
    }

    const shift = await this.prisma.cashierShift.findUnique({
      where: { client_shift_id: p.client_shift_id },
    });
    if (!shift) {
      throw new Error(`Shift ${p.client_shift_id} not found`);
    }
    if (shift.status === ShiftStatus.CLOSED) {
      return {
        event_id: event.event_id,
        type: event.type,
        status: 'ALREADY_SYNCED',
        server_id: shift.id,
      };
    }

    const expectedClosing = shift.opening_cash + shift.total_cash_sales - shift.total_cash_out;
    const actualClosing = BigInt(Number(p.actual_closing_cash ?? 0));
    const variance = actualClosing - expectedClosing;

    await this.prisma.$transaction(async (tx) => {
      await tx.cashierShift.update({
        where: { id: shift.id },
        data: {
          status: ShiftStatus.CLOSED,
          expected_closing_cash: expectedClosing,
          actual_closing_cash: actualClosing,
          variance,
          notes: p.notes ?? shift.notes,
          closed_at: new Date(event.client_created_at),
        },
      });

      await this.auditService.record(
        {
          actor_id: user.userId,
          action: 'SHIFT_CLOSE',
          entity_type: 'CASHIER_SHIFT',
          entity_id: shift.id,
          device_id: deviceId,
          is_offline_event: true,
          after_data: {
            expected_closing_cash: CafeUtil.toNumber(expectedClosing),
            actual_closing_cash: CafeUtil.toNumber(actualClosing),
            variance: CafeUtil.toNumber(variance),
          },
        },
        tx,
      );
    });

    return {
      event_id: event.event_id,
      type: event.type,
      status: 'SYNCED',
      server_id: shift.id,
    };
  }
}
