import { BadRequestException } from '@nestjs/common';
import { BillingMode, OrderType, PaymentMethod, Station } from '@prisma/client';
import { OrdersService } from './orders.service';

describe('OrdersService (POS Pay First, Open Bill & Totals)', () => {
  let service: OrdersService;
  let prisma: any;
  let auditService: any;
  let paymentsService: any;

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
      order: { findUnique: jest.fn() },
      cashierShift: { findFirst: jest.fn() },
    };
    auditService = { record: jest.fn() };
    paymentsService = { createDynamicQrisPayment: jest.fn() };
    service = new OrdersService(prisma, auditService, paymentsService);
  });

  it('computes integer IDR subtotal, service charge, PB1 tax & grand total accurately', () => {
    const totals = OrdersService.computeTotals({
      subtotal: 100000,
      discountAmount: 10000,
      servicePercent: 5,
      taxPercent: 10,
    });

    // Taxable base = 90.000; Service (5%) = 4.500; Tax (10% of 94.500) = 9.450; Grand = 103.950
    expect(totals.service_charge).toBe(4500);
    expect(totals.tax_amount).toBe(9450);
    expect(totals.grand_total).toBe(103950);
  });

  it('blocks POS order creation when cashier has not opened a shift (SHIFT_NOT_OPEN)', async () => {
    prisma.order.findUnique.mockResolvedValue(null);
    prisma.cashierShift.findFirst.mockResolvedValue(null);

    await expect(
      service.createPosOrder(
        {
          order_type: OrderType.DINE_IN,
          billing_mode: BillingMode.PAY_FIRST,
          items: [{ menu_item_id: 'menu-1', quantity: 1 }],
          payment: { method: PaymentMethod.CASH, cash_received: 50000 },
        },
        cashierUser,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('returns existing order idempotently when client_order_id already exists', async () => {
    prisma.order.findUnique.mockResolvedValue({
      id: 'ord-existing',
      client_order_id: 'uuid-dup-1',
      order_number: 'INV-20261211-AAA111',
      subtotal: 50000n,
      discount_amount: 0n,
      tax_amount: 5000n,
      service_charge: 0n,
      grand_total: 55000n,
      order_items: [],
      payments: [],
    });

    const res = await service.createPosOrder(
      {
        client_order_id: 'uuid-dup-1',
        order_type: OrderType.TAKEAWAY,
        billing_mode: BillingMode.PAY_FIRST,
        items: [{ menu_item_id: 'menu-1', quantity: 1 }],
        payment: { method: PaymentMethod.CASH, cash_received: 60000 },
      },
      cashierUser,
    );

    expect(res.id).toBe('ord-existing');
    expect(res.grand_total).toBe(55000);
    expect(prisma.cashierShift.findFirst).not.toHaveBeenCalled();
  });
});
