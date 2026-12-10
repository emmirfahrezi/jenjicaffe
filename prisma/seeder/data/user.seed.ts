import { PrismaClient, Station } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { PinUtil } from '../../../src/common/utils/pin.util';

interface SeededPositionIds {
  ownerId: number;
  managementId: number;
  headKitchenId: number;
  headBarId: number;
  staffId: number;
}

export const seedUsers = async (
  prisma: PrismaClient,
  positionIds: SeededPositionIds,
) => {
  console.log('👥 Seeding cafe users...');

  const defaultPassword = 'password123';
  const hashedPassword = await bcrypt.hash(defaultPassword, 10);

  const ownerPin = await PinUtil.hashPin('111111');
  const managementPin = await PinUtil.hashPin('222222');
  const headKitchenPin = await PinUtil.hashPin('333333');
  const headBarPin = await PinUtil.hashPin('444444');

  const ownerUser = await prisma.user.create({
    data: {
      email: 'owner@jenjicafe.com',
      password: hashedPassword,
      first_name: 'Owner',
      last_name: 'Jenji Cafe',
      position_id: positionIds.ownerId,
      station: Station.ALL,
      ...ownerPin,
      pin_updated_at: new Date(),
      is_active: true,
    },
  });

  const managementUser = await prisma.user.create({
    data: {
      email: 'manajemen@jenjicafe.com',
      password: hashedPassword,
      first_name: 'Manager',
      last_name: 'Operasional',
      position_id: positionIds.managementId,
      station: Station.ALL,
      ...managementPin,
      pin_updated_at: new Date(),
      is_active: true,
    },
  });

  const headKitchenUser = await prisma.user.create({
    data: {
      email: 'headkitchen@jenjicafe.com',
      password: hashedPassword,
      first_name: 'Chef',
      last_name: 'Kitchen',
      position_id: positionIds.headKitchenId,
      station: Station.KITCHEN,
      ...headKitchenPin,
      pin_updated_at: new Date(),
      is_active: true,
    },
  });

  const headBarUser = await prisma.user.create({
    data: {
      email: 'headbar@jenjicafe.com',
      password: hashedPassword,
      first_name: 'Head',
      last_name: 'Barista',
      position_id: positionIds.headBarId,
      station: Station.BAR,
      ...headBarPin,
      pin_updated_at: new Date(),
      is_active: true,
    },
  });

  const staffUser = await prisma.user.create({
    data: {
      email: 'kasir@jenjicafe.com',
      password: hashedPassword,
      first_name: 'Kasir',
      last_name: 'Satu',
      position_id: positionIds.staffId,
      station: Station.NONE,
      is_active: true,
    },
  });

  console.log('✅ 5 cafe users seeded (with approver PINs)');

  return {
    ownerUser,
    managementUser,
    headKitchenUser,
    headBarUser,
    staffUser,
    defaultPassword,
  };
};
