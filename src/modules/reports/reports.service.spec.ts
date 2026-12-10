import { CashFlowCategory, CashFlowType } from '@prisma/client';
import { ReportsService } from './reports.service';

describe('ReportsService (WIB Day Bounds & Cash Flow)', () => {
  it('calculates exact UTC boundaries for a WIB (UTC+7) business day', () => {
    const bounds = ReportsService.getWibDayBounds('2026-12-11');
    expect(bounds.dateLabel).toBe('2026-12-11');
    expect(bounds.startUtc.toISOString()).toBe('2026-12-10T17:00:00.000Z');
    expect(bounds.endUtc.toISOString()).toBe('2026-12-11T17:00:00.000Z');
  });

  it('aggregates CASH_IN vs CASH_OUT and net cash flow accurately', async () => {
    const prisma: any = {
      cashFlowEntry: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'cf-1',
            entry_date: new Date('2026-12-11T00:00:00.000Z'),
            type: CashFlowType.CASH_IN,
            category: CashFlowCategory.SALES,
            amount: 2500000n,
          },
          {
            id: 'cf-2',
            entry_date: new Date('2026-12-11T00:00:00.000Z'),
            type: CashFlowType.CASH_OUT,
            category: CashFlowCategory.PURCHASING,
            amount: 800000n,
          },
          {
            id: 'cf-3',
            entry_date: new Date('2026-12-11T00:00:00.000Z'),
            type: CashFlowType.CASH_OUT,
            category: CashFlowCategory.PETTY_CASH_EXPENSE,
            amount: 50000n,
          },
        ]),
      },
    };

    const service = new ReportsService(prisma, {} as any);
    const report = await service.getCashFlowReport('2026-12-11', '2026-12-11');

    expect(report.summary.total_cash_in).toBe(2500000);
    expect(report.summary.total_cash_out).toBe(850000);
    expect(report.summary.net_cash_flow).toBe(1650000);
  });
});
