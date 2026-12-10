import { Injectable, BadRequestException } from '@nestjs/common';
import {
  AlertStatus,
  CashFlowType,
  OrderStatus,
  PaymentStatus,
  PurchaseOrderStatus,
  Station,
  SyncStatus,
  TableStatus,
  VoidStockAction,
} from '@prisma/client';
import { PrismaService } from '@common/prisma/prisma.service';
import { CafeUtil } from '@common/utils/cafe.util';
import { PurchasingService } from '@modules/purchasing/purchasing.service';
import { JwtPayload } from '@modules/auth/core/interfaces/jwt-payload.interface';

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly purchasingService: PurchasingService,
  ) {}

  /**
   * Parses a YYYY-MM-DD business date string in Asia/Jakarta (WIB, UTC+7) into exact UTC [start, end) bounds.
   */
  static getWibDayBounds(dateStr?: string): { dateLabel: string; startUtc: Date; endUtc: Date } {
    let year: number;
    let month: number;
    let day: number;

    if (dateStr) {
      const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
      if (!match) {
        throw new BadRequestException('Invalid date format. Expected YYYY-MM-DD');
      }
      year = Number(match[1]);
      month = Number(match[2]);
      day = Number(match[3]);
    } else {
      const wibNow = new Date(Date.now() + CafeUtil.WIB_OFFSET_MS);
      year = wibNow.getUTCFullYear();
      month = wibNow.getUTCMonth() + 1;
      day = wibNow.getUTCDate();
    }

    const startUtc = new Date(Date.UTC(year, month - 1, day) - CafeUtil.WIB_OFFSET_MS);
    const endUtc = new Date(startUtc.getTime() + 24 * 60 * 60 * 1000);
    const dateLabel = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

    return { dateLabel, startUtc, endUtc };
  }

  private escapeCsv(val: any): string {
    const str = val === null || val === undefined ? '' : String(val);
    if (/[",\r\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  // ============================================
  // 1. Dashboard Summary (Role / Station Aware)
  // ============================================

  async getDashboardSummary(user: JwtPayload) {
    const { dateLabel, startUtc, endUtc } = ReportsService.getWibDayBounds();
    const stationScope = user.station !== Station.ALL ? user.station : undefined;

    const [
      todayOrders,
      tables,
      openAiAlerts,
      todayVoidsCount,
      syncConflictsCount,
      budgetSummary,
    ] = await Promise.all([
      user.station === Station.ALL
        ? this.prisma.order.findMany({
            where: {
              created_at: { gte: startUtc, lt: endUtc },
              status: OrderStatus.PAID,
            },
            select: { grand_total: true },
          })
        : Promise.resolve([]),
      this.prisma.cafeTable.findMany({
        where: { is_active: true },
        select: { status: true },
      }),
      this.prisma.aiStockAlert.count({
        where: {
          status: AlertStatus.OPEN,
          ...(stationScope ? { station: stationScope } : {}),
        },
      }),
      this.prisma.voidLog.count({
        where: {
          created_at: { gte: startUtc, lt: endUtc },
          ...(stationScope ? { order_item: { station_snapshot: stationScope } } : {}),
        },
      }),
      this.prisma.order.count({
        where: { sync_status: SyncStatus.SYNCED_WITH_CONFLICT },
      }),
      this.purchasingService.getBudgetSummary(),
    ]);

    const todayRevenue = todayOrders.reduce((s, o) => s + CafeUtil.toNumber(o.grand_total), 0);
    const todayTxCount = todayOrders.length;
    const avgOrderValue = todayTxCount > 0 ? Math.round(todayRevenue / todayTxCount) : 0;

    return {
      date_wib: dateLabel,
      scope_station: user.station,
      sales_today:
        user.station === Station.ALL
          ? {
              net_revenue: todayRevenue,
              transaction_count: todayTxCount,
              average_order_value: avgOrderValue,
            }
          : null,
      tables: {
        total: tables.length,
        available: tables.filter((t) => t.status === TableStatus.AVAILABLE).length,
        occupied_or_billing: tables.filter(
          (t) => t.status === TableStatus.OCCUPIED || t.status === TableStatus.BILLING,
        ).length,
      },
      alerts: {
        open_ai_stock_alerts: openAiAlerts,
        voids_today: todayVoidsCount,
        unresolved_sync_conflicts: user.station === Station.ALL ? syncConflictsCount : null,
      },
      purchasing_budget: budgetSummary,
    };
  }

  // ============================================
  // 2. Daily Closing Report (Laporan Harian)
  // ============================================

  async getDailyClosingReport(dateStr?: string) {
    const { dateLabel, startUtc, endUtc } = ReportsService.getWibDayBounds(dateStr);

    const [orders, payments, shifts, voidLogs, receivedPos] = await Promise.all([
      this.prisma.order.findMany({
        where: {
          created_at: { gte: startUtc, lt: endUtc },
        },
        include: {
          order_items: true,
        },
      }),
      this.prisma.payment.findMany({
        where: {
          paid_at: { gte: startUtc, lt: endUtc },
          status: PaymentStatus.PAID,
        },
      }),
      this.prisma.cashierShift.findMany({
        where: {
          opened_at: { gte: startUtc, lt: endUtc },
        },
        include: {
          cashier: { select: { id: true, first_name: true, last_name: true } },
        },
      }),
      this.prisma.voidLog.findMany({
        where: {
          created_at: { gte: startUtc, lt: endUtc },
        },
      }),
      this.prisma.purchaseOrder.findMany({
        where: {
          received_at: { gte: startUtc, lt: endUtc },
          status: PurchaseOrderStatus.RECEIVED,
        },
      }),
    ]);

    const paidOrders = orders.filter((o) => o.status === OrderStatus.PAID);
    const grossSales = paidOrders.reduce((s, o) => s + CafeUtil.toNumber(o.subtotal), 0);
    const totalDiscounts = paidOrders.reduce((s, o) => s + CafeUtil.toNumber(o.discount_amount), 0);
    const totalTax = paidOrders.reduce((s, o) => s + CafeUtil.toNumber(o.tax_amount), 0);
    const totalService = paidOrders.reduce((s, o) => s + CafeUtil.toNumber(o.service_charge), 0);
    const netSales = paidOrders.reduce((s, o) => s + CafeUtil.toNumber(o.grand_total), 0);

    // Breakdown by payment method
    const paymentBreakdown: Record<string, { count: number; amount: number }> = {};
    for (const p of payments) {
      if (!paymentBreakdown[p.method]) {
        paymentBreakdown[p.method] = { count: 0, amount: 0 };
      }
      paymentBreakdown[p.method].count += 1;
      paymentBreakdown[p.method].amount += CafeUtil.toNumber(p.amount);
    }

    // Void & Waste summary
    const totalVoidAmount = voidLogs.reduce((s, v) => s + CafeUtil.toNumber(v.amount_voided), 0);
    const wasteLogs = voidLogs.filter((v) => v.stock_action === VoidStockAction.WASTE);
    const totalWasteLoss = wasteLogs.reduce((s, v) => s + CafeUtil.toNumber(v.amount_voided), 0);

    // Purchasing received today
    const totalPurchasingToday = receivedPos.reduce(
      (s, po) => s + CafeUtil.toNumber(po.total_amount),
      0,
    );

    // Top Selling Menus
    const menuStats = new Map<
      string,
      { menu_item_id: string; name: string; station: string; qty_sold: number; revenue: number }
    >();
    for (const order of paidOrders) {
      for (const item of order.order_items) {
        const netQty = item.quantity - item.voided_quantity;
        if (netQty <= 0) continue;
        const prev = menuStats.get(item.menu_item_id) ?? {
          menu_item_id: item.menu_item_id,
          name: item.menu_name_snapshot,
          station: item.station_snapshot,
          qty_sold: 0,
          revenue: 0,
        };
        prev.qty_sold += netQty;
        prev.revenue += CafeUtil.toNumber(item.subtotal);
        menuStats.set(item.menu_item_id, prev);
      }
    }
    const topMenus = Array.from(menuStats.values())
      .sort((a, b) => b.qty_sold - a.qty_sold)
      .slice(0, 10);

    return {
      date_wib: dateLabel,
      sales_summary: {
        paid_order_count: paidOrders.length,
        voided_order_count: orders.filter((o) => o.status === OrderStatus.VOIDED).length,
        open_order_count: orders.filter((o) => o.status === OrderStatus.OPEN).length,
        gross_sales: grossSales,
        total_discounts: totalDiscounts,
        total_service_charge: totalService,
        total_tax: totalTax,
        net_sales: netSales,
      },
      payment_breakdown: paymentBreakdown,
      shifts_reconciliation: shifts.map((s) => ({
        shift_id: s.id,
        cashier_name: `${s.cashier.first_name} ${s.cashier.last_name}`.trim(),
        status: s.status,
        opening_cash: CafeUtil.toNumber(s.opening_cash),
        total_cash_sales: CafeUtil.toNumber(s.total_cash_sales),
        total_non_cash_sales: CafeUtil.toNumber(s.total_non_cash_sales),
        total_cash_out: CafeUtil.toNumber(s.total_cash_out),
        expected_closing_cash: CafeUtil.toNullableNumber(s.expected_closing_cash),
        actual_closing_cash: CafeUtil.toNullableNumber(s.actual_closing_cash),
        variance: CafeUtil.toNullableNumber(s.variance),
        notes: s.notes,
      })),
      void_and_waste: {
        void_count: voidLogs.length,
        total_void_amount: totalVoidAmount,
        waste_count: wasteLogs.length,
        total_waste_loss: totalWasteLoss,
      },
      purchasing_today: {
        po_received_count: receivedPos.length,
        total_purchasing_amount: totalPurchasingToday,
      },
      top_menus: topMenus,
    };
  }

  // ============================================
  // 3. Cash Flow Report (Finance Dasar)
  // ============================================

  async getCashFlowReport(fromStr?: string, toStr?: string) {
    const fromBounds = ReportsService.getWibDayBounds(fromStr);
    const toBounds = ReportsService.getWibDayBounds(toStr ?? fromBounds.dateLabel);

    const fromDateOnly = new Date(`${fromBounds.dateLabel}T00:00:00.000Z`);
    const toDateOnly = new Date(`${toBounds.dateLabel}T00:00:00.000Z`);

    const entries = await this.prisma.cashFlowEntry.findMany({
      where: {
        entry_date: {
          gte: fromDateOnly,
          lte: toDateOnly,
        },
      },
      orderBy: [{ entry_date: 'asc' }, { created_at: 'asc' }],
    });

    let totalCashIn = 0;
    let totalCashOut = 0;
    const byCategory: Record<string, { type: string; amount: number; count: number }> = {};

    const serialized = entries.map((e) => {
      const amount = CafeUtil.toNumber(e.amount);
      if (e.type === CashFlowType.CASH_IN) totalCashIn += amount;
      else totalCashOut += amount;

      const catKey = `${e.type}_${e.category}`;
      if (!byCategory[catKey]) {
        byCategory[catKey] = { type: e.type, amount: 0, count: 0 };
      }
      byCategory[catKey].amount += amount;
      byCategory[catKey].count += 1;

      return {
        ...e,
        amount,
      };
    });

    return {
      period: { from: fromBounds.dateLabel, to: toBounds.dateLabel },
      summary: {
        total_cash_in: totalCashIn,
        total_cash_out: totalCashOut,
        net_cash_flow: totalCashIn - totalCashOut,
      },
      by_category: byCategory,
      entries: serialized,
    };
  }

  // ============================================
  // 4. Export Excel-Ready UTF-8 BOM CSV
  // ============================================

  async exportReportCsv(
    type: 'daily' | 'transactions' | 'cashflow',
    fromStr?: string,
    toStr?: string,
  ): Promise<{ filename: string; content: string }> {
    const fromBounds = ReportsService.getWibDayBounds(fromStr);
    const toBounds = ReportsService.getWibDayBounds(toStr ?? fromBounds.dateLabel);

    const lines: string[] = [];

    if (type === 'cashflow') {
      const report = await this.getCashFlowReport(fromBounds.dateLabel, toBounds.dateLabel);
      lines.push('Date,Type,Category,PaymentMethod,Amount(IDR),ReferenceType,Description');
      for (const e of report.entries) {
        lines.push(
          [
            e.entry_date.toISOString().slice(0, 10),
            e.type,
            e.category,
            e.payment_method ?? '',
            e.amount,
            e.reference_type ?? '',
            e.description ?? '',
          ]
            .map((v) => this.escapeCsv(v))
            .join(','),
        );
      }
      return {
        filename: `jenjicafe-cashflow-${fromBounds.dateLabel}-to-${toBounds.dateLabel}.csv`,
        content: `\uFEFF${lines.join('\r\n')}`,
      };
    }

    if (type === 'transactions') {
      const orders = await this.prisma.order.findMany({
        where: { created_at: { gte: fromBounds.startUtc, lt: toBounds.endUtc } },
        orderBy: { created_at: 'asc' },
        include: { table: true, payments: true },
      });
      lines.push(
        'OrderNumber,LocalOrderNumber,CreatedAt,Source,BillingMode,Status,TableCode,Subtotal,Discount,Tax,GrandTotal,PaymentMethod,SyncStatus',
      );
      for (const o of orders) {
        lines.push(
          [
            o.order_number,
            o.local_order_number ?? '',
            o.created_at.toISOString(),
            o.order_source,
            o.billing_mode,
            o.status,
            o.table?.code ?? '',
            CafeUtil.toNumber(o.subtotal),
            CafeUtil.toNumber(o.discount_amount),
            CafeUtil.toNumber(o.tax_amount),
            CafeUtil.toNumber(o.grand_total),
            o.payments.map((p) => p.method).join('|'),
            o.sync_status,
          ]
            .map((v) => this.escapeCsv(v))
            .join(','),
        );
      }
      return {
        filename: `jenjicafe-transactions-${fromBounds.dateLabel}-to-${toBounds.dateLabel}.csv`,
        content: `\uFEFF${lines.join('\r\n')}`,
      };
    }

    // Default: daily closing summary CSV
    const daily = await this.getDailyClosingReport(fromBounds.dateLabel);
    lines.push('Metric,Value');
    lines.push(`Date (WIB),${daily.date_wib}`);
    lines.push(`Paid Orders,${daily.sales_summary.paid_order_count}`);
    lines.push(`Voided Orders,${daily.sales_summary.voided_order_count}`);
    lines.push(`Gross Sales (IDR),${daily.sales_summary.gross_sales}`);
    lines.push(`Total Discounts (IDR),${daily.sales_summary.total_discounts}`);
    lines.push(`Total Tax PB1 (IDR),${daily.sales_summary.total_tax}`);
    lines.push(`Net Sales (IDR),${daily.sales_summary.net_sales}`);
    lines.push(`Total Void Amount (IDR),${daily.void_and_waste.total_void_amount}`);
    lines.push(`Total Waste Loss (IDR),${daily.void_and_waste.total_waste_loss}`);
    lines.push(`Purchasing Received Today (IDR),${daily.purchasing_today.total_purchasing_amount}`);

    return {
      filename: `jenjicafe-daily-report-${daily.date_wib}.csv`,
      content: `\uFEFF${lines.join('\r\n')}`,
    };
  }
}
