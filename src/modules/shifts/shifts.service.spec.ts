import { BadRequestException, ConflictException } from '@nestjs/common';
import { PaymentMethod, ShiftStatus, Station } from '@prisma/client';
import { ShiftsService } from './shifts.service';

describe('ShiftsService (Modal Rp 200.000 & Cash Reconciliation)', () => {
  let service: ShiftsService;
  let prisma: any;
  let auditService: any;

  const cashierUser = {
    userId: 5,
    email: 'kasir@jenjicafe.com',
    positionId: 5,
    positionCode: 'STAFF',
    positionName: 'Pegawai / Kasir',
    station: Station.NONE,
    permissions: [],
  };

  beforeEach(() => {
    prisma = {
      systemSetting: { findUnique: jest.fn() },
      cashierShift: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      order: { count: jest.fn() },
      payment: { findMany: jest.fn() },
      cashFlowEntry: { create: jest.fn() },
      $transaction: jest.fn((cb) => cb(prisma)),
    };
    auditService = { record: jest.fn() };
    service = new ShiftsService(prisma, auditService);
  });

  it('opens shift with default Modal Awal Rp 200.000 when opening_cash is omitted', async () => {
    prisma.cashierShift.findFirst.mockResolvedValue(null);
    prisma.systemSetting.findUnique.mockResolvedValue({
      key: 'DEFAULT_OPENING_CASH',
      value: 200000,
    });
    prisma.cashierShift.create.mockResolvedValue({
      id: 'shift-1',
      client_shift_id: 'client-shift-1',
      cashier_id: 5,
      status: ShiftStatus.OPEN,
      opening_cash: 200000n,
      total_cash_sales: 0n,
      total_non_cash_sales: 0n,
      total_cash_out: 0n,
      expected_closing_cash: null,
      actual_closing_cash: null,
      variance: null,
    });

    const result = await service.openShift({}, cashierUser, 'POS-TAB-01');

    expect(result.opening_cash).toBe(200000);
    expect(result.expected_closing_cash).toBe(200000);
    expect(prisma.cashFlowEntry.create).not.toHaveBeenCalled(); // Float is NOT revenue!
    expect(auditService.record).toHaveBeenCalled();
  });

  it('rejects opening a second shift while one is already OPEN', async () => {
    prisma.cashierShift.findFirst.mockResolvedValue({ id: 'shift-1', status: ShiftStatus.OPEN });

    await expect(service.openShift({}, cashierUser)).rejects.toThrow(ConflictException);
  });

  it('reconciles expected cash = modal 200rb + cash sales - petty cash out, and requires note on variance', async () => {
    prisma.cashierShift.findUnique.mockResolvedValue({
      id: 'shift-1',
      cashier_id: 5,
      status: ShiftStatus.OPEN,
      opening_cash: 200000n,
      total_cash_sales: 0n,
      total_non_cash_sales: 0n,
      total_cash_out: 20000n,
      notes: null,
    });
    prisma.order.count.mockResolvedValue(0);
    prisma.payment.findMany.mockResolvedValue([
      { method: PaymentMethod.CASH, amount: 300000n },
      { method: PaymentMethod.QRIS_DYNAMIC, amount: 450000n },
    ]);

    // Expected closing cash = 200.000 + 300.000 - 20.000 = 480.000
    // Actual = 475.000 (variance -5.000) WITHOUT notes -> must reject!
    await expect(
      service.closeShift('shift-1', { actual_closing_cash: 475000 }, cashierUser),
    ).rejects.toThrow(BadRequestException);

    // With exact actual_closing_cash = 480.000 -> succeeds with variance 0
    prisma.cashierShift.update.mockResolvedValue({
      id: 'shift-1',
      status: ShiftStatus.CLOSED,
      opening_cash: 200000n,
      total_cash_sales: 300000n,
      total_non_cash_sales: 450000n,
      total_cash_out: 20000n,
      expected_closing_cash: 480000n,
      actual_closing_cash: 480000n,
      variance: 0n,
    });

    const closed = await service.closeShift(
      'shift-1',
      { actual_closing_cash: 480000 },
      cashierUser,
    );
    expect(closed.expected_closing_cash).toBe(480000);
    expect(closed.total_non_cash_sales).toBe(450000);
    expect(closed.variance).toBe(0);
  });
});
