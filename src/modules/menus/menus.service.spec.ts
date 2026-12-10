import { ForbiddenException } from '@nestjs/common';
import { Station } from '@prisma/client';
import { MenusService } from './menus.service';
import { RestockMode } from './core/dto/menu.dto';

describe('MenusService (Limited Stock & Station Scope)', () => {
  let service: MenusService;
  let prisma: any;
  let auditService: any;

  beforeEach(() => {
    prisma = {
      menuItem: {
        findFirst: jest.fn(),
        update: jest.fn(),
      },
      stockLedger: {
        create: jest.fn(),
      },
      $transaction: jest.fn((cb) => cb(prisma)),
    };
    auditService = {
      record: jest.fn(),
    };
    service = new MenusService(prisma, auditService);
  });

  it('computes AVAILABLE, LIMITED, and SOLD_OUT badges accurately', () => {
    expect(
      MenusService.computeAvailabilityStatus({
        is_available: true,
        is_limited_stock: false,
        current_stock: 0,
        low_stock_threshold: 5,
      }),
    ).toBe('AVAILABLE');

    expect(
      MenusService.computeAvailabilityStatus({
        is_available: true,
        is_limited_stock: true,
        current_stock: 10,
        low_stock_threshold: 3,
      }),
    ).toBe('AVAILABLE');

    expect(
      MenusService.computeAvailabilityStatus({
        is_available: true,
        is_limited_stock: true,
        current_stock: 3,
        low_stock_threshold: 3,
      }),
    ).toBe('LIMITED');

    expect(
      MenusService.computeAvailabilityStatus({
        is_available: true,
        is_limited_stock: true,
        current_stock: 0,
        low_stock_threshold: 3,
      }),
    ).toBe('SOLD_OUT');
  });

  it('blocks Head Bar from restocking a KITCHEN limited item', async () => {
    prisma.menuItem.findFirst.mockResolvedValue({
      id: 'menu-croissant',
      name: 'Butter Croissant',
      station: Station.KITCHEN,
      is_limited_stock: true,
      current_stock: 2,
      low_stock_threshold: 3,
      is_available: true,
    });

    await expect(
      service.restockMenuItem(
        'menu-croissant',
        { mode: RestockMode.ADD, quantity: 10 },
        {
          userId: 4,
          email: 'headbar@jenjicafe.com',
          positionId: 4,
          positionCode: 'HEAD_BAR',
          positionName: 'Head Bar',
          station: Station.BAR,
          permissions: [],
        },
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('allows Head Kitchen to restock a KITCHEN limited item and records StockLedger + AuditLog', async () => {
    prisma.menuItem.findFirst.mockResolvedValue({
      id: 'menu-croissant',
      name: 'Butter Croissant',
      station: Station.KITCHEN,
      is_limited_stock: true,
      current_stock: 2,
      low_stock_threshold: 3,
      is_available: true,
    });

    prisma.menuItem.update.mockResolvedValue({
      id: 'menu-croissant',
      name: 'Butter Croissant',
      station: Station.KITCHEN,
      is_limited_stock: true,
      current_stock: 12,
      low_stock_threshold: 3,
      is_available: true,
    });

    const result = await service.restockMenuItem(
      'menu-croissant',
      { mode: RestockMode.ADD, quantity: 10, notes: 'Fresh bake' },
      {
        userId: 3,
        email: 'headkitchen@jenjicafe.com',
        positionId: 3,
        positionCode: 'HEAD_KITCHEN',
        positionName: 'Head Kitchen',
        station: Station.KITCHEN,
        permissions: [],
      },
    );

    expect(result.current_stock).toBe(12);
    expect(result.availability_status).toBe('AVAILABLE');
    expect(prisma.stockLedger.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          quantity_delta: 10,
          balance_after: 12,
        }),
      }),
    );
    expect(auditService.record).toHaveBeenCalled();
  });
});
