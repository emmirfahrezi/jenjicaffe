import {
  OrderItemStatus,
  OrderStatus,
  Station,
  StockMovementType,
  VoidReasonCategory,
  VoidScope,
  VoidStockAction,
} from '@prisma/client';
import { VoidsService } from './voids.service';

describe('VoidsService (PIN Auth per Station & Void Stock Return vs Waste)', () => {
  let service: VoidsService;
  let prisma: any;
  let authService: any;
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
      voidLog: { findUnique: jest.fn(), create: jest.fn() },
      order: { findUnique: jest.fn(), update: jest.fn() },
      orderItem: { update: jest.fn(), findMany: jest.fn() },
      menuItem: { update: jest.fn(), findUnique: jest.fn() },
      stockLedger: { create: jest.fn() },
      systemSetting: { findMany: jest.fn().mockResolvedValue([]) },
      $transaction: jest.fn((cb) => cb(prisma)),
    };
    authService = { verifyApproverPin: jest.fn() };
    auditService = { record: jest.fn() };
    service = new VoidsService(prisma, authService, auditService);
  });

  it('requires BAR station PIN for BAR item void and restores stock on RETURN_STOCK', async () => {
    prisma.voidLog.findUnique.mockResolvedValue(null);
    prisma.order.findUnique.mockResolvedValue({
      id: 'ord-1',
      order_number: 'INV-001',
      status: OrderStatus.OPEN,
      discount_amount: 0n,
      grand_total: 68000n,
      payments: [],
      order_items: [
        {
          id: 'item-bar-1',
          menu_item_id: 'menu-latte',
          menu_name_snapshot: 'Blue Statement Latte',
          station_snapshot: Station.BAR,
          unit_price_snapshot: 34000,
          quantity: 2,
          voided_quantity: 0,
          subtotal: 68000n,
          menu_item: { is_limited_stock: true, current_stock: 10 },
        },
      ],
    });
    authService.verifyApproverPin.mockResolvedValue({
      approver_id: 4,
      full_name: 'Head Barista',
      email: 'headbar@jenjicafe.com',
      position_code: 'HEAD_BAR',
      station: Station.BAR,
    });
    prisma.menuItem.update.mockResolvedValue({ id: 'menu-latte', current_stock: 11 });
    prisma.orderItem.findMany.mockResolvedValue([
      { id: 'item-bar-1', subtotal: 34000n, status: OrderItemStatus.PARTIALLY_VOIDED },
    ]);
    prisma.voidLog.create.mockResolvedValue({
      id: 'void-1',
      amount_voided: 34000n,
      stock_action: VoidStockAction.RETURN_STOCK,
    });

    const res = await service.executeVoid(
      'ord-1',
      {
        void_scope: VoidScope.ITEM,
        order_item_id: 'item-bar-1',
        quantity_voided: 1,
        stock_action: VoidStockAction.RETURN_STOCK,
        reason_category: VoidReasonCategory.CUSTOMER_CANCEL,
        approver_pin: '444444',
      },
      cashierUser,
    );

    expect(authService.verifyApproverPin).toHaveBeenCalledWith('444444', Station.BAR);
    expect(prisma.menuItem.update).toHaveBeenCalledWith({
      where: { id: 'menu-latte' },
      data: { current_stock: { increment: 1 } },
    });
    expect(prisma.stockLedger.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          movement_type: StockMovementType.VOID_RETURN,
          quantity_delta: 1,
        }),
      }),
    );
    expect(res.amount_voided).toBe(34000);
  });

  it('does NOT restore stock on WASTE and records WASTE_LOSS in StockLedger', async () => {
    prisma.voidLog.findUnique.mockResolvedValue(null);
    prisma.order.findUnique.mockResolvedValue({
      id: 'ord-2',
      order_number: 'INV-002',
      status: OrderStatus.OPEN,
      discount_amount: 0n,
      grand_total: 26000n,
      payments: [],
      order_items: [
        {
          id: 'item-kit-1',
          menu_item_id: 'menu-croissant',
          menu_name_snapshot: 'Butter Croissant',
          station_snapshot: Station.KITCHEN,
          unit_price_snapshot: 26000,
          quantity: 1,
          voided_quantity: 0,
          subtotal: 26000n,
          menu_item: { is_limited_stock: true, current_stock: 5 },
        },
      ],
    });
    authService.verifyApproverPin.mockResolvedValue({
      approver_id: 3,
      full_name: 'Chef Kitchen',
      email: 'headkitchen@jenjicafe.com',
      position_code: 'HEAD_KITCHEN',
      station: Station.KITCHEN,
    });
    prisma.menuItem.findUnique.mockResolvedValue({ id: 'menu-croissant', current_stock: 5 });
    prisma.orderItem.findMany.mockResolvedValue([
      { id: 'item-kit-1', subtotal: 0n, status: OrderItemStatus.VOIDED },
    ]);
    prisma.voidLog.create.mockResolvedValue({
      id: 'void-2',
      amount_voided: 26000n,
      stock_action: VoidStockAction.WASTE,
    });

    await service.executeVoid(
      'ord-2',
      {
        void_scope: VoidScope.ITEM,
        order_item_id: 'item-kit-1',
        quantity_voided: 1,
        stock_action: VoidStockAction.WASTE,
        reason_category: VoidReasonCategory.QUALITY_ISSUE,
        reason_notes: 'Jatuh di dapur',
        approver_pin: '333333',
      },
      cashierUser,
    );

    expect(authService.verifyApproverPin).toHaveBeenCalledWith('333333', Station.KITCHEN);
    expect(prisma.menuItem.update).not.toHaveBeenCalled();
    expect(prisma.stockLedger.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          movement_type: StockMovementType.WASTE_LOSS,
          quantity_delta: 0,
          unit_cost_snapshot: 26000,
        }),
      }),
    );
  });
});
