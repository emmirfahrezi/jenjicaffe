import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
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
  Prisma,
  ShiftStatus,
  StockMovementType,
  SyncStatus,
  TableStatus,
} from '@prisma/client';
import * as crypto from 'crypto';
import { PrismaService } from '@common/prisma/prisma.service';
import { CafeUtil } from '@common/utils/cafe.util';
import { AuditService } from '@modules/audit/audit.service';
import { PaymentsService } from '@modules/payments/payments.service';
import { JwtPayload } from '@modules/auth/core/interfaces/jwt-payload.interface';
import {
  AddOrderItemsDto,
  CreatePosOrderDto,
  CreatePublicQrOrderDto,
  PayOrderDto,
} from './core/dto/order.dto';

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly paymentsService: PaymentsService,
  ) {}

  private generateOrderNumber(date: Date = new Date()): string {
    const wib = new Date(date.getTime() + CafeUtil.WIB_OFFSET_MS);
    const y = wib.getUTCFullYear();
    const m = String(wib.getUTCMonth() + 1).padStart(2, '0');
    const d = String(wib.getUTCDate()).padStart(2, '0');
    const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
    return `INV-${y}${m}${d}-${rand}`;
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

  static computeTotals(params: {
    subtotal: number;
    discountAmount: number;
    taxPercent: number;
    servicePercent: number;
  }) {
    const taxableBase = Math.max(0, params.subtotal - params.discountAmount);
    const serviceCharge = Math.round((taxableBase * params.servicePercent) / 100);
    const taxAmount = Math.round(((taxableBase + serviceCharge) * params.taxPercent) / 100);
    const grandTotal = taxableBase + serviceCharge + taxAmount;
    return {
      subtotal: params.subtotal,
      discount_amount: params.discountAmount,
      service_charge: serviceCharge,
      tax_amount: taxAmount,
      grand_total: grandTotal,
    };
  }

  serializeOrder(order: any) {
    return {
      ...order,
      subtotal: CafeUtil.toNumber(order.subtotal),
      discount_amount: CafeUtil.toNumber(order.discount_amount),
      tax_amount: CafeUtil.toNumber(order.tax_amount),
      service_charge: CafeUtil.toNumber(order.service_charge),
      grand_total: CafeUtil.toNumber(order.grand_total),
      order_items: order.order_items?.map((item: any) => ({
        ...item,
        subtotal: CafeUtil.toNumber(item.subtotal),
      })),
      payments: order.payments?.map((p: any) => ({
        ...p,
        amount: CafeUtil.toNumber(p.amount),
        cash_received: CafeUtil.toNullableNumber(p.cash_received),
        change_amount: CafeUtil.toNullableNumber(p.change_amount),
      })),
      void_logs: order.void_logs?.map((v: any) => ({
        ...v,
        amount_voided: CafeUtil.toNumber(v.amount_voided),
      })),
    };
  }

  // ============================================
  // 1. Create POS Order (Pay First & Open Bill)
  // ============================================

  async createPosOrder(dto: CreatePosOrderDto, user: JwtPayload, deviceId?: string) {
    // Idempotency check
    if (dto.client_order_id) {
      const existing = await this.prisma.order.findUnique({
        where: { client_order_id: dto.client_order_id },
        include: { order_items: true, payments: true, table: true },
      });
      if (existing) {
        return this.serializeOrder(existing);
      }
    }

    // Require an OPEN shift for cashier
    const activeShift = await this.prisma.cashierShift.findFirst({
      where: { cashier_id: user.userId, status: ShiftStatus.OPEN },
    });
    if (!activeShift) {
      throw new BadRequestException(
        'SHIFT_NOT_OPEN: Kasir wajib melakukan Open Shift (Modal Rp 200.000) sebelum membuat transaksi',
      );
    }

    if (dto.billing_mode === BillingMode.PAY_FIRST && !dto.payment) {
      throw new BadRequestException('Payment details are required for PAY_FIRST orders');
    }

    if (dto.order_type === OrderType.DINE_IN && dto.billing_mode === BillingMode.OPEN_BILL && !dto.table_id) {
      throw new BadRequestException('table_id is required for DINE_IN Open Bill orders');
    }

    const rates = await this.getTaxAndServiceRates();
    const clientOrderId = dto.client_order_id ?? crypto.randomUUID();
    const orderNumber = this.generateOrderNumber();
    const now = new Date();

    const isPayFirstDynamicQris =
      dto.billing_mode === BillingMode.PAY_FIRST &&
      dto.payment?.method === PaymentMethod.QRIS_DYNAMIC;

    const createdOrder = await this.prisma.$transaction(async (tx) => {
      // Validate table if provided
      if (dto.table_id) {
        const table = await tx.cafeTable.findUnique({ where: { id: dto.table_id } });
        if (!table || !table.is_active) {
          throw new BadRequestException('Invalid or inactive table_id');
        }
      }

      // Lock & validate menu items + deduct Limited Item stock atomically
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

      let subtotal = 0;

      for (const reqItem of dto.items) {
        const locked = await tx.$queryRaw<
          Array<{
            id: string;
            name: string;
            price: number;
            station: any;
            is_available: boolean;
            is_limited_stock: boolean;
            current_stock: number;
            deleted_at: Date | null;
          }>
        >`SELECT id, name, price, station, is_available, is_limited_stock, current_stock, deleted_at FROM menu_items WHERE id = ${reqItem.menu_item_id} FOR UPDATE`;

        const menu = locked[0];
        if (!menu || menu.deleted_at || !menu.is_available) {
          throw new BadRequestException(`Menu item ${reqItem.menu_item_id} is unavailable`);
        }

        if (menu.is_limited_stock && menu.current_stock < reqItem.quantity) {
          throw new BadRequestException(
            `INSUFFICIENT_STOCK: Stok "${menu.name}" tidak mencukupi (tersisa ${menu.current_stock})`,
          );
        }

        const lineSubtotal = menu.price * reqItem.quantity;
        subtotal += lineSubtotal;

        preparedItems.push({
          menu_item_id: menu.id,
          menu_name_snapshot: menu.name,
          station_snapshot: menu.station,
          unit_price_snapshot: menu.price,
          quantity: reqItem.quantity,
          subtotal: BigInt(lineSubtotal),
          notes: reqItem.notes ?? null,
          is_limited_stock: menu.is_limited_stock,
          next_stock: menu.is_limited_stock ? menu.current_stock - reqItem.quantity : 0,
        });
      }

      const totals = OrdersService.computeTotals({
        subtotal,
        discountAmount: dto.discount_amount ?? 0,
        taxPercent: rates.taxPercent,
        servicePercent: rates.servicePercent,
      });

      let initialStatus: OrderStatus = OrderStatus.OPEN;
      if (dto.billing_mode === BillingMode.PAY_FIRST) {
        initialStatus = isPayFirstDynamicQris ? OrderStatus.PENDING_PAYMENT : OrderStatus.PAID;
      }

      // Validate cash received if immediate CASH payment
      let cashReceivedBigInt: bigint | null = null;
      let changeBigInt: bigint | null = null;
      if (
        dto.billing_mode === BillingMode.PAY_FIRST &&
        dto.payment &&
        dto.payment.method === PaymentMethod.CASH
      ) {
        const received = dto.payment.cash_received ?? 0;
        if (received < totals.grand_total) {
          throw new BadRequestException(
            `Uang tunai kurang (diterima Rp ${received}, total Rp ${totals.grand_total})`,
          );
        }
        cashReceivedBigInt = BigInt(received);
        changeBigInt = BigInt(received - totals.grand_total);
      }

      const order = await tx.order.create({
        data: {
          client_order_id: clientOrderId,
          order_number: orderNumber,
          shift_id: activeShift.id,
          table_id: dto.table_id ?? null,
          cashier_id: user.userId,
          customer_name: dto.customer_name ?? null,
          order_source: OrderSource.POS,
          order_type: dto.order_type,
          billing_mode: dto.billing_mode,
          status: initialStatus,
          subtotal: BigInt(totals.subtotal),
          discount_amount: BigInt(totals.discount_amount),
          tax_amount: BigInt(totals.tax_amount),
          service_charge: BigInt(totals.service_charge),
          grand_total: BigInt(totals.grand_total),
          is_offline_order: false,
          sync_status: SyncStatus.ONLINE,
          notes: dto.notes ?? null,
          client_created_at: now,
          paid_at: initialStatus === OrderStatus.PAID ? now : null,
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
        include: { order_items: true, table: true },
      });

      // Deduct limited stocks & write immutable StockLedger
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
              movement_type: StockMovementType.ORDER_DEDUCT,
              quantity_delta: -item.quantity,
              balance_after: item.next_stock,
              reference_type: 'ORDER',
              reference_id: order.id,
              notes: `POS Order ${order.order_number}`,
              actor_id: user.userId,
            },
          });
        }
      }

      // Mark table OCCUPIED if dine-in
      if (dto.table_id) {
        await tx.cafeTable.update({
          where: { id: dto.table_id },
          data: { status: TableStatus.OCCUPIED },
        });
      }

      // Settle immediate non-dynamic-QRIS payment
      if (initialStatus === OrderStatus.PAID && dto.payment) {
        await tx.payment.create({
          data: {
            client_payment_id: dto.payment.client_payment_id ?? crypto.randomUUID(),
            order_id: order.id,
            shift_id: activeShift.id,
            method: dto.payment.method,
            status: PaymentStatus.PAID,
            amount: BigInt(totals.grand_total),
            cash_received: cashReceivedBigInt,
            change_amount: changeBigInt,
            paid_at: now,
          },
        });

        await tx.cashierShift.update({
          where: { id: activeShift.id },
          data:
            dto.payment.method === PaymentMethod.CASH
              ? { total_cash_sales: { increment: BigInt(totals.grand_total) } }
              : { total_non_cash_sales: { increment: BigInt(totals.grand_total) } },
        });

        await tx.cashFlowEntry.create({
          data: {
            entry_date: CafeUtil.getWibDateOnly(now),
            type: CashFlowType.CASH_IN,
            category: CashFlowCategory.SALES,
            amount: BigInt(totals.grand_total),
            payment_method: dto.payment.method,
            reference_type: 'ORDER',
            reference_id: order.id,
            shift_id: activeShift.id,
            description: `POS Sales ${order.order_number}`,
            created_by_id: user.userId,
          },
        });
      }

      await this.auditService.record(
        {
          actor_id: user.userId,
          action: 'ORDER_CREATE',
          entity_type: 'ORDER',
          entity_id: order.id,
          device_id: deviceId ?? null,
          after_data: {
            order_number: order.order_number,
            billing_mode: order.billing_mode,
            status: order.status,
            grand_total: totals.grand_total,
          },
        },
        tx,
      );

      return order;
    });

    // If PAY_FIRST with Midtrans QRIS Dynamic, charge outside DB transaction
    if (isPayFirstDynamicQris) {
      const qrisPayment = await this.paymentsService.createDynamicQrisPayment({
        orderId: createdOrder.id,
        orderNumber: createdOrder.order_number,
        grandTotal: CafeUtil.toNumber(createdOrder.grand_total),
        customerName: createdOrder.customer_name,
        shiftId: activeShift.id,
        clientPaymentId: dto.payment?.client_payment_id,
      });

      return this.serializeOrder({
        ...createdOrder,
        payments: [qrisPayment],
      });
    }

    const full = await this.prisma.order.findUnique({
      where: { id: createdOrder.id },
      include: { order_items: true, payments: true, table: true },
    });
    return this.serializeOrder(full);
  }

  // ============================================
  // 2. Open Bill: Add Items (Next Batch) & Move Table & Pay
  // ============================================

  async addItemsToOpenBill(orderId: string, dto: AddOrderItemsDto, user: JwtPayload) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: { order_items: true },
    });
    if (!order) throw new NotFoundException(`Order ${orderId} not found`);
    if (order.status !== OrderStatus.OPEN) {
      throw new BadRequestException('Can only add items to an OPEN bill');
    }

    const rates = await this.getTaxAndServiceRates();
    const maxBatch = order.order_items.reduce((m, i) => Math.max(m, i.batch_number), 0);
    const nextBatch = maxBatch + 1;

    const updated = await this.prisma.$transaction(async (tx) => {
      let addedSubtotal = 0;

      for (const reqItem of dto.items) {
        const locked = await tx.$queryRaw<
          Array<{
            id: string;
            name: string;
            price: number;
            station: any;
            is_available: boolean;
            is_limited_stock: boolean;
            current_stock: number;
            deleted_at: Date | null;
          }>
        >`SELECT id, name, price, station, is_available, is_limited_stock, current_stock, deleted_at FROM menu_items WHERE id = ${reqItem.menu_item_id} FOR UPDATE`;

        const menu = locked[0];
        if (!menu || menu.deleted_at || !menu.is_available) {
          throw new BadRequestException(`Menu item ${reqItem.menu_item_id} is unavailable`);
        }
        if (menu.is_limited_stock && menu.current_stock < reqItem.quantity) {
          throw new BadRequestException(
            `INSUFFICIENT_STOCK: Stok "${menu.name}" tidak mencukupi (tersisa ${menu.current_stock})`,
          );
        }

        const lineSubtotal = menu.price * reqItem.quantity;
        addedSubtotal += lineSubtotal;

        await tx.orderItem.create({
          data: {
            order_id: orderId,
            menu_item_id: menu.id,
            menu_name_snapshot: menu.name,
            station_snapshot: menu.station,
            unit_price_snapshot: menu.price,
            quantity: reqItem.quantity,
            subtotal: BigInt(lineSubtotal),
            notes: reqItem.notes ?? null,
            batch_number: nextBatch,
          },
        });

        if (menu.is_limited_stock) {
          const nextStock = menu.current_stock - reqItem.quantity;
          await tx.menuItem.update({
            where: { id: menu.id },
            data: { current_stock: nextStock },
          });
          await tx.stockLedger.create({
            data: {
              item_type: InventoryItemType.MENU_ITEM,
              menu_item_id: menu.id,
              movement_type: StockMovementType.ORDER_DEDUCT,
              quantity_delta: -reqItem.quantity,
              balance_after: nextStock,
              reference_type: 'ORDER',
              reference_id: orderId,
              notes: `Open Bill batch #${nextBatch} (${order.order_number})`,
              actor_id: user.userId,
            },
          });
        }
      }

      const newSubtotal = CafeUtil.toNumber(order.subtotal) + addedSubtotal;
      const totals = OrdersService.computeTotals({
        subtotal: newSubtotal,
        discountAmount: CafeUtil.toNumber(order.discount_amount),
        taxPercent: rates.taxPercent,
        servicePercent: rates.servicePercent,
      });

      const nextOrder = await tx.order.update({
        where: { id: orderId },
        data: {
          subtotal: BigInt(totals.subtotal),
          tax_amount: BigInt(totals.tax_amount),
          service_charge: BigInt(totals.service_charge),
          grand_total: BigInt(totals.grand_total),
        },
        include: { order_items: true, payments: true, table: true },
      });

      await this.auditService.record(
        {
          actor_id: user.userId,
          action: 'ORDER_ADD_ITEMS',
          entity_type: 'ORDER',
          entity_id: orderId,
          after_data: { batch_number: nextBatch, added_subtotal: addedSubtotal, grand_total: totals.grand_total },
        },
        tx,
      );

      return nextOrder;
    });

    return this.serializeOrder(updated);
  }

  async moveTable(orderId: string, targetTableId: string, user: JwtPayload) {
    const order = await this.prisma.order.findUnique({ where: { id: orderId } });
    if (!order) throw new NotFoundException(`Order ${orderId} not found`);
    if (order.status !== OrderStatus.OPEN) {
      throw new BadRequestException('Only OPEN orders can move tables');
    }

    const targetTable = await this.prisma.cafeTable.findUnique({ where: { id: targetTableId } });
    if (!targetTable || !targetTable.is_active) {
      throw new BadRequestException('Target table not found or inactive');
    }
    if (targetTable.status !== TableStatus.AVAILABLE) {
      throw new ConflictException(`TABLE_NOT_AVAILABLE: Meja ${targetTable.code} sedang ${targetTable.status}`);
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const oldTableId = order.table_id;

      const movedOrder = await tx.order.update({
        where: { id: orderId },
        data: { table_id: targetTableId },
        include: { order_items: true, table: true },
      });

      await tx.cafeTable.update({
        where: { id: targetTableId },
        data: { status: TableStatus.OCCUPIED },
      });

      if (oldTableId && oldTableId !== targetTableId) {
        const remainingOpen = await tx.order.count({
          where: { table_id: oldTableId, status: OrderStatus.OPEN },
        });
        if (remainingOpen === 0) {
          await tx.cafeTable.update({
            where: { id: oldTableId },
            data: { status: TableStatus.AVAILABLE },
          });
        }
      }

      await this.auditService.record(
        {
          actor_id: user.userId,
          action: 'ORDER_MOVE_TABLE',
          entity_type: 'ORDER',
          entity_id: orderId,
          before_data: { table_id: oldTableId },
          after_data: { table_id: targetTableId },
        },
        tx,
      );

      return movedOrder;
    });

    return this.serializeOrder(updated);
  }

  async payOpenBill(orderId: string, dto: PayOrderDto, user: JwtPayload, deviceId?: string) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: { payments: true },
    });
    if (!order) throw new NotFoundException(`Order ${orderId} not found`);
    if (!([OrderStatus.OPEN, OrderStatus.PENDING_PAYMENT] as OrderStatus[]).includes(order.status)) {
      throw new BadRequestException(`Order ${order.order_number} cannot be paid (status: ${order.status})`);
    }

    const activeShift = await this.prisma.cashierShift.findFirst({
      where: { cashier_id: user.userId, status: ShiftStatus.OPEN },
    });
    if (!activeShift) {
      throw new BadRequestException('SHIFT_NOT_OPEN: Buka shift kasir terlebih dahulu');
    }

    const grandTotal = CafeUtil.toNumber(order.grand_total);

    if (dto.method === PaymentMethod.QRIS_DYNAMIC) {
      if (order.table_id) {
        await this.prisma.cafeTable.update({
          where: { id: order.table_id },
          data: { status: TableStatus.BILLING },
        });
      }
      await this.prisma.order.update({
        where: { id: orderId },
        data: { status: OrderStatus.PENDING_PAYMENT },
      });

      const qrisPayment = await this.paymentsService.createDynamicQrisPayment({
        orderId: order.id,
        orderNumber: order.order_number,
        grandTotal,
        customerName: order.customer_name,
        shiftId: activeShift.id,
        clientPaymentId: dto.client_payment_id,
      });

      return {
        order_id: order.id,
        order_number: order.order_number,
        status: OrderStatus.PENDING_PAYMENT,
        grand_total: grandTotal,
        payment: qrisPayment,
      };
    }

    let cashReceived: bigint | null = null;
    let changeAmount: bigint | null = null;
    if (dto.method === PaymentMethod.CASH) {
      const received = dto.cash_received ?? 0;
      if (received < grandTotal) {
        throw new BadRequestException(
          `Uang tunai kurang (diterima Rp ${received}, total Rp ${grandTotal})`,
        );
      }
      cashReceived = BigInt(received);
      changeAmount = BigInt(received - grandTotal);
    }

    const now = new Date();
    const settled = await this.prisma.$transaction(async (tx) => {
      await tx.payment.create({
        data: {
          client_payment_id: dto.client_payment_id ?? crypto.randomUUID(),
          order_id: order.id,
          shift_id: activeShift.id,
          method: dto.method,
          status: PaymentStatus.PAID,
          amount: BigInt(grandTotal),
          cash_received: cashReceived,
          change_amount: changeAmount,
          paid_at: now,
        },
      });

      const updatedOrder = await tx.order.update({
        where: { id: order.id },
        data: {
          status: OrderStatus.PAID,
          paid_at: now,
        },
        include: { order_items: true, payments: true, table: true },
      });

      if (order.table_id) {
        await tx.cafeTable.update({
          where: { id: order.table_id },
          data: { status: TableStatus.CLEANING },
        });
      }

      await tx.cashierShift.update({
        where: { id: activeShift.id },
        data:
          dto.method === PaymentMethod.CASH
            ? { total_cash_sales: { increment: BigInt(grandTotal) } }
            : { total_non_cash_sales: { increment: BigInt(grandTotal) } },
      });

      await tx.cashFlowEntry.create({
        data: {
          entry_date: CafeUtil.getWibDateOnly(now),
          type: CashFlowType.CASH_IN,
          category: CashFlowCategory.SALES,
          amount: BigInt(grandTotal),
          payment_method: dto.method,
          reference_type: 'ORDER',
          reference_id: order.id,
          shift_id: activeShift.id,
          description: `Open Bill Paid ${order.order_number}`,
          created_by_id: user.userId,
        },
      });

      await this.auditService.record(
        {
          actor_id: user.userId,
          action: 'ORDER_PAID',
          entity_type: 'ORDER',
          entity_id: order.id,
          device_id: deviceId ?? null,
          after_data: { method: dto.method, grand_total: grandTotal },
        },
        tx,
      );

      return updatedOrder;
    });

    return this.serializeOrder(settled);
  }

  // ============================================
  // 3. Public QR Self-Order + Midtrans QRIS Dinamis
  // ============================================

  async createPublicQrOrder(qrToken: string, dto: CreatePublicQrOrderDto) {
    const table = await this.prisma.cafeTable.findUnique({
      where: { qr_token: qrToken },
      include: { zone: true },
    });
    if (!table || !table.is_active) {
      throw new NotFoundException('QR meja tidak valid atau tidak aktif');
    }

    const rates = await this.getTaxAndServiceRates();
    const menuIds = dto.items.map((i) => i.menu_item_id);
    const menus = await this.prisma.menuItem.findMany({
      where: { id: { in: menuIds }, deleted_at: null },
    });
    const menuMap = new Map(menus.map((m) => [m.id, m]));

    let subtotal = 0;
    const itemCreates: Prisma.OrderItemCreateWithoutOrderInput[] = [];

    for (const reqItem of dto.items) {
      const menu = menuMap.get(reqItem.menu_item_id);
      if (!menu || !menu.is_available) {
        throw new BadRequestException(`Menu ${reqItem.menu_item_id} sedang tidak tersedia`);
      }
      if (menu.is_limited_stock && menu.current_stock < reqItem.quantity) {
        throw new BadRequestException(
          `INSUFFICIENT_STOCK: Stok "${menu.name}" tersisa ${menu.current_stock}`,
        );
      }
      const lineSubtotal = menu.price * reqItem.quantity;
      subtotal += lineSubtotal;
      itemCreates.push({
        menu_item: { connect: { id: menu.id } },
        menu_name_snapshot: menu.name,
        station_snapshot: menu.station,
        unit_price_snapshot: menu.price,
        quantity: reqItem.quantity,
        subtotal: BigInt(lineSubtotal),
        notes: reqItem.notes ?? null,
        batch_number: 1,
      });
    }

    const totals = OrdersService.computeTotals({
      subtotal,
      discountAmount: 0,
      taxPercent: rates.taxPercent,
      servicePercent: rates.servicePercent,
    });

    const orderNumber = this.generateOrderNumber();
    const order = await this.prisma.order.create({
      data: {
        client_order_id: crypto.randomUUID(),
        order_number: orderNumber,
        table_id: table.id,
        customer_name: dto.customer_name ?? null,
        order_source: OrderSource.QR_SELF_ORDER,
        order_type: OrderType.DINE_IN,
        billing_mode: BillingMode.PAY_FIRST,
        status: OrderStatus.PENDING_PAYMENT,
        subtotal: BigInt(totals.subtotal),
        discount_amount: 0n,
        tax_amount: BigInt(totals.tax_amount),
        service_charge: BigInt(totals.service_charge),
        grand_total: BigInt(totals.grand_total),
        notes: dto.notes ?? null,
        order_items: { create: itemCreates },
      },
      include: { order_items: true },
    });

    const qrisPayment = await this.paymentsService.createDynamicQrisPayment({
      orderId: order.id,
      orderNumber: order.order_number,
      grandTotal: totals.grand_total,
      customerName: order.customer_name,
    });

    return {
      order_id: order.id,
      order_number: order.order_number,
      table: { code: table.code, name: table.name, zone_type: table.zone.type },
      status: order.status,
      subtotal: totals.subtotal,
      tax_amount: totals.tax_amount,
      service_charge: totals.service_charge,
      grand_total: totals.grand_total,
      payment: {
        method: qrisPayment.method,
        qris_url: qrisPayment.qris_url,
        qris_string: qrisPayment.qris_string,
        expired_at: qrisPayment.expired_at,
      },
    };
  }

  async getPublicOrderPaymentStatus(orderId: string) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: {
        payments: {
          orderBy: { created_at: 'desc' },
          take: 1,
        },
      },
    });
    if (!order) throw new NotFoundException('Order not found');

    const latestPayment = order.payments[0] ?? null;
    return {
      order_id: order.id,
      order_number: order.order_number,
      order_status: order.status,
      grand_total: CafeUtil.toNumber(order.grand_total),
      payment_status: latestPayment?.status ?? null,
      paid_at: order.paid_at,
      expired_at: latestPayment?.expired_at ?? null,
    };
  }

  // ============================================
  // 4. Query & Detail
  // ============================================

  async findAllOrders(query: {
    page?: number;
    limit?: number;
    status?: OrderStatus;
    sync_status?: SyncStatus;
    shift_id?: string;
    table_id?: string;
    search?: string;
  }) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Prisma.OrderWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.sync_status ? { sync_status: query.sync_status } : {}),
      ...(query.shift_id ? { shift_id: query.shift_id } : {}),
      ...(query.table_id ? { table_id: query.table_id } : {}),
      ...(query.search
        ? {
            OR: [
              { order_number: { contains: query.search, mode: 'insensitive' } },
              { local_order_number: { contains: query.search, mode: 'insensitive' } },
              { customer_name: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [orders, total] = await Promise.all([
      this.prisma.order.findMany({
        where,
        skip,
        take: limit,
        orderBy: { created_at: 'desc' },
        include: {
          table: { select: { id: true, code: true, name: true } },
          cashier: { select: { id: true, first_name: true, last_name: true } },
          payments: { select: { id: true, method: true, status: true, amount: true, paid_at: true } },
        },
      }),
      this.prisma.order.count({ where }),
    ]);

    return {
      data: orders.map((o) => this.serializeOrder(o)),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  async findOneOrder(id: string) {
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: {
        table: { include: { zone: true } },
        cashier: { select: { id: true, first_name: true, last_name: true, email: true } },
        order_items: { orderBy: [{ batch_number: 'asc' }, { created_at: 'asc' }] },
        payments: { orderBy: { created_at: 'asc' } },
        void_logs: {
          include: {
            requested_by: { select: { id: true, first_name: true, last_name: true } },
            approved_by: { select: { id: true, first_name: true, last_name: true } },
          },
        },
      },
    });

    if (!order) throw new NotFoundException(`Order ${id} not found`);
    return this.serializeOrder(order);
  }
}
