import { ConflictException } from '@nestjs/common';
import { TableStatus, ZoneType } from '@prisma/client';
import { TablesService } from './tables.service';

describe('TablesService (Non-Smoking Availability & Status Guard)', () => {
  let service: TablesService;
  let prisma: any;
  let auditService: any;

  beforeEach(() => {
    prisma = {
      zone: { findMany: jest.fn() },
      cafeTable: { findUnique: jest.fn(), update: jest.fn() },
      order: { findFirst: jest.fn() },
    };
    auditService = { record: jest.fn() };
    service = new TablesService(prisma, auditService);
  });

  it('summarizes available tables & seats grouped by Non-Smoking and Smoking zones', async () => {
    prisma.zone.findMany.mockResolvedValue([
      {
        id: 'z-ns',
        name: 'Area Non-Smoking Indoor',
        type: ZoneType.NON_SMOKING,
        description: 'AC',
        tables: [
          { id: 't1', code: 'NS-01', capacity: 2, status: TableStatus.AVAILABLE },
          { id: 't2', code: 'NS-02', capacity: 4, status: TableStatus.OCCUPIED },
        ],
      },
      {
        id: 'z-sm',
        name: 'Area Smoking Outdoor',
        type: ZoneType.SMOKING,
        description: 'Outdoor',
        tables: [
          { id: 't3', code: 'SM-01', capacity: 4, status: TableStatus.AVAILABLE },
        ],
      },
    ]);

    const res = await service.getPublicAvailability();
    expect(res.total_tables).toBe(3);
    expect(res.total_available_tables).toBe(2);
    expect(res.zones[0].zone_type).toBe(ZoneType.NON_SMOKING);
    expect(res.zones[0].available_tables).toBe(1);
    expect(res.zones[0].available_seats).toBe(2);
  });

  it('prevents marking a table AVAILABLE while an Open Bill is still active', async () => {
    prisma.cafeTable.findUnique.mockResolvedValue({
      id: 't2',
      code: 'NS-02',
      status: TableStatus.OCCUPIED,
    });
    prisma.order.findFirst.mockResolvedValue({
      id: 'ord-1',
      order_number: 'INV-20261211-0001',
    });

    await expect(
      service.updateTableStatus('t2', TableStatus.AVAILABLE, 5),
    ).rejects.toThrow(ConflictException);
  });
});
