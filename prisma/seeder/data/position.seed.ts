import { PrismaClient, Station } from '@prisma/client';
import { POSITION_CODES } from '../../../src/common/constants/permissions.constant';

export const seedPositions = async (prisma: PrismaClient) => {
  console.log('📋 Seeding cafe positions...');

  const ownerPosition = await prisma.position.create({
    data: {
      code: POSITION_CODES.OWNER,
      name: 'Owner',
      description: 'Pemilik cafe dengan akses penuh, approval budget over-limit, dan otorisasi void semua area',
      default_station: Station.ALL,
    },
  });

  const managementPosition = await prisma.position.create({
    data: {
      code: POSITION_CODES.MANAGEMENT,
      name: 'Manajemen',
      description: 'Jajaran manajemen atas dengan akses laporan, audit trail, dan otorisasi operasional penuh',
      default_station: Station.ALL,
    },
  });

  const headKitchenPosition = await prisma.position.create({
    data: {
      code: POSITION_CODES.HEAD_KITCHEN,
      name: 'Head Kitchen',
      description: 'Kepala dapur: kelola stok & purchasing divisi Kitchen serta otorisasi PIN void item Kitchen',
      default_station: Station.KITCHEN,
    },
  });

  const headBarPosition = await prisma.position.create({
    data: {
      code: POSITION_CODES.HEAD_BAR,
      name: 'Head Bar',
      description: 'Kepala bar: kelola stok & purchasing divisi Bar serta otorisasi PIN void item Bar',
      default_station: Station.BAR,
    },
  });

  const staffPosition = await prisma.position.create({
    data: {
      code: POSITION_CODES.STAFF,
      name: 'Pegawai / Kasir',
      description: 'Kasir dan pelayan operasional POS, shift kasir, manajemen meja, dan request void',
      default_station: Station.NONE,
    },
  });

  console.log('✅ 5 cafe positions seeded');
  return {
    ownerPosition,
    managementPosition,
    headKitchenPosition,
    headBarPosition,
    staffPosition,
  };
};
