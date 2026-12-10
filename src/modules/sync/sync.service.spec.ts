import { PaymentMethod, Station } from '@prisma/client';
import { SyncService } from './sync.service';
import { SyncEventType } from './core/dto/sync.dto';

describe('SyncService (Offline FIFO Batch, Idempotency & Never Drop Revenue)', () => {
  let service: SyncService;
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
      order: { findUnique: jest.fn(), create: jest.fn() },
      cashierShift: { findUnique: jest.fn(), update: jest.fn() },
      systemSetting: { findMany: jest.fn().mockResolvedValue([]) },
      menuItem: { update: jest.fn() },
      stockLedger: { create: jest.fn() },
      payment: { create: jest.fn() },
      cashFlowEntry: { create: jest.fn() },
      $queryRaw: jest.fn(),
      $transaction: jest.fn((cb) => cb(prisma)),
    };
    auditService = { record: jest.fn() };
    service = new SyncService(prisma, {} as any, auditService, {} as any, {} as any);
  });

  it('returns ALREADY_SYNCED when replaying an already synced client_order_id', async () => {
    prisma.order.findUnique.mockResolvedValue({
      id: 'srv-ord-1',
      order_number: 'INV-20261211-XYZ',
    });

    const res = await service.processBatch(
      {
        device_id: 'POS-TAB-01',
        events: [
          {
            event_id: 'evt-1',
            type: SyncEventType.ORDER_CREATE,
            client_created_at: '2026-12-11T04:00:00.000Z',
            payload: { client_order_id: 'dup-order-uuid', items: [] },
          },
        ],
      },
      cashierUser,
    );

    expect(res.results[0].status).toBe('ALREADY_SYNCED');
    expect(res.results[0].server_id).toBe('srv-ord-1');
  });

  it('keeps offline revenue and flags SYNCED_WITH_CONFLICT when limited stock ran out offline', async () => {
    prisma.order.findUnique.mockResolvedValue(null);
    prisma.$queryRaw.mockResolvedValue([
      {
        id: 'menu-croissant',
        name: 'Butter Croissant',
        price: 26000,
        station: Station.KITCHEN,
        is_limited_stock: true,
        current_stock: 1, // Only 1 left on server, cashier sold 2 offline
      },
    ]);
    prisma.order.create.mockResolvedValue({
      id: 'srv-ord-conflict',
      order_number: 'INV-20261211-CONF01',
    });

    const res = await service.processBatch(
      {
        device_id: 'POS-TAB-01',
        events: [
          {
            event_id: 'evt-2',
            type: SyncEventType.ORDER_CREATE,
            client_created_at: '2026-12-11T04:10:00.000Z',
            payload: {
              client_order_id: 'offline-ord-uuid',
              local_order_number: 'OFF-TAB01-001',
              items: [{ menu_item_id: 'menu-croissant', quantity: 2 }],
              payment: { method: PaymentMethod.CASH, cash_received: 60000 },
            },
          },
        ],
      },
      cashierUser,
    );

    expect(res.results[0].status).toBe('SYNCED_WITH_CONFLICT');
    expect(res.results[0].conflict_note).toContain('Butter Croissant');
    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'SYNC_CONFLICT',
        is_offline_event: true,
      }),
      prisma,
    );
  });

  it('rejects QRIS_DYNAMIC inside offline sync event cleanly without crashing batch', async () => {
    prisma.order.findUnique.mockResolvedValue(null);

    const res = await service.processBatch(
      {
        device_id: 'POS-TAB-01',
        events: [
          {
            event_id: 'evt-qris-offline',
            type: SyncEventType.ORDER_CREATE,
            client_created_at: '2026-12-11T04:12:00.000Z',
            payload: {
              client_order_id: 'offline-qris-uuid',
              items: [{ menu_item_id: 'menu-1', quantity: 1 }],
              payment: { method: PaymentMethod.QRIS_DYNAMIC },
            },
          },
        ],
      },
      cashierUser,
    );

    expect(res.results[0].status).toBe('FAILED');
    expect(res.results[0].error).toContain('QRIS_DYNAMIC_NOT_ALLOWED_OFFLINE');
  });
});
