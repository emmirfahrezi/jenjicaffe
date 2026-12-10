import { ForbiddenException } from '@nestjs/common';
import {
  AlertStatus,
  CashFlowCategory,
  CashFlowType,
  PurchaseOrderStatus,
  Station,
  StockMovementType,
} from '@prisma/client';
import { PurchasingService } from './purchasing.service';

describe('PurchasingService (Rp 5.000.000/Month Budget Guardrail)', () => {
  let service: PurchasingService;
  let prisma: any;
  let auditService: any;

  const headBarUser = {
    userId: 4,
    email: 'headbar@jenjicafe.com',
    positionId: 4,
    positionCode: 'HEAD_BAR',
    positionName: 'Head Bar',
    station: Station.BAR,
    permissions: [],
  };

  beforeEach(() => {
    prisma = {
      systemSetting: {
        findMany: jest.fn().mockResolvedValue([
          { key: 'MONTHLY_PURCHASING_BUDGET', value: 5000000 },
          { key: 'PURCHASING_WARNING_PERCENT', value: 80 },
        ]),
      },
      purchaseOrder: {
        aggregate: jest.fn(),
        create: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      rawMaterial: {
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      stockLedger: { create: jest.fn() },
      aiStockAlert: { updateMany: jest.fn() },
      cashFlowEntry: { create: jest.fn() },
      $transaction: jest.fn((cb) => cb(prisma)),
    };
    auditService = { record: jest.fn() };
    service = new PurchasingService(prisma, auditService);
  });

  it('auto-approves PO within Rp 5.000.000 monthly budget and sets budget warning at >=80%', async () => {
    prisma.purchaseOrder.aggregate
      .mockResolvedValueOnce({ _sum: { total_amount: 3500000n } }) // used
      .mockResolvedValueOnce({ _sum: { total_amount: 0n } }); // pending
    prisma.rawMaterial.findUnique.mockResolvedValue({ id: 'rm-1', name: 'Biji Kopi' });
    prisma.purchaseOrder.create.mockResolvedValue({
      id: 'po-1',
      po_number: 'PO-202612-AA01',
      total_amount: 1000000n,
      status: PurchaseOrderStatus.APPROVED,
      is_over_budget: false,
      items: [],
    });

    const res = await service.createPurchaseOrder(
      {
        station: Station.BAR,
        supplier_name: 'PT Roastery',
        items: [{ raw_material_id: 'rm-1', quantity: 4, unit: 'kg', unit_price: 250000 }],
      },
      headBarUser,
    );

    expect(res.status).toBe(PurchaseOrderStatus.APPROVED);
    expect(res.budget_check.is_over_budget).toBe(false);
    expect(res.budget_check.is_warning).toBe(true); // 4.5M / 5M = 90% >= 80%
  });

  it('forces PENDING_OWNER_APPROVAL when PO exceeds Rp 5.000.000 monthly budget', async () => {
    prisma.purchaseOrder.aggregate
      .mockResolvedValueOnce({ _sum: { total_amount: 4500000n } }) // used
      .mockResolvedValueOnce({ _sum: { total_amount: 0n } }); // pending
    prisma.rawMaterial.findUnique.mockResolvedValue({ id: 'rm-1', name: 'Biji Kopi' });
    prisma.purchaseOrder.create.mockResolvedValue({
      id: 'po-over',
      po_number: 'PO-202612-OVER',
      total_amount: 1000000n,
      status: PurchaseOrderStatus.PENDING_OWNER_APPROVAL,
      is_over_budget: true,
      items: [],
    });

    const res = await service.createPurchaseOrder(
      {
        station: Station.BAR,
        supplier_name: 'PT Roastery',
        items: [{ raw_material_id: 'rm-1', quantity: 4, unit: 'kg', unit_price: 250000 }],
      },
      headBarUser,
    );

    expect(prisma.purchaseOrder.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: PurchaseOrderStatus.PENDING_OWNER_APPROVAL,
          is_over_budget: true,
        }),
      }),
    );
    expect(res.budget_check.is_over_budget).toBe(true);
    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'PO_CREATE_OVER_BUDGET' }),
      prisma,
    );
  });

  it('blocks Head Bar from creating a KITCHEN Purchase Order', async () => {
    await expect(
      service.createPurchaseOrder(
        {
          station: Station.KITCHEN,
          supplier_name: 'Supplier Ayam',
          items: [{ item_name: 'Ayam Fillet', quantity: 5, unit: 'kg', unit_price: 60000 }],
        },
        headBarUser,
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('increments stock, resolves AI alerts, and records CASH_OUT on receivePurchaseOrder', async () => {
    prisma.purchaseOrder.findUnique.mockResolvedValue({
      id: 'po-1',
      po_number: 'PO-202612-AA01',
      station: Station.BAR,
      supplier_name: 'PT Roastery',
      total_amount: 1000000n,
      status: PurchaseOrderStatus.APPROVED,
      items: [
        {
          id: 'poi-1',
          raw_material_id: 'rm-1',
          menu_item_id: null,
          quantity: 4,
          unit_price: 250000,
        },
      ],
    });
    prisma.purchaseOrder.update.mockResolvedValue({
      id: 'po-1',
      po_number: 'PO-202612-AA01',
      total_amount: 1000000n,
      status: PurchaseOrderStatus.RECEIVED,
      items: [],
    });
    prisma.rawMaterial.update.mockResolvedValue({ id: 'rm-1', current_stock: 9 });

    const res = await service.receivePurchaseOrder(
      'po-1',
      { receipt_image_url: 'https://example.com/nota.jpg' },
      headBarUser,
    );

    expect(res.status).toBe(PurchaseOrderStatus.RECEIVED);
    expect(prisma.stockLedger.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          movement_type: StockMovementType.PURCHASE_IN,
          quantity_delta: 4,
        }),
      }),
    );
    expect(prisma.aiStockAlert.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { status: AlertStatus.RESOLVED },
      }),
    );
    expect(prisma.cashFlowEntry.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          type: CashFlowType.CASH_OUT,
          category: CashFlowCategory.PURCHASING,
          amount: 1000000n,
        }),
      }),
    );
  });
});
