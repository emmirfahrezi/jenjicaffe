import * as dotenv from 'dotenv';
dotenv.config();

import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import { seedPositions } from './data/position.seed';
import { seedPermissions } from './data/permission.seed';
import { seedUsers } from './data/user.seed';
import { seedCafeMaster } from './data/cafe-master.seed';

const connectionString = process.env.DIRECT_URL || process.env.DATABASE_URL;
const isLocalHost =
  !connectionString ||
  connectionString.includes('localhost') ||
  connectionString.includes('127.0.0.1');
const schema = (() => {
  if (!connectionString) return undefined;
  try {
    return new URL(connectionString).searchParams.get('schema') || undefined;
  } catch {
    return undefined;
  }
})();
const pool = new Pool({
  connectionString,
  ssl: isLocalHost ? undefined : { rejectUnauthorized: false },
});
const adapter = new PrismaPg(pool as any, schema ? { schema } : undefined);
const prisma = new PrismaClient({ adapter });

async function main() {
  console.log('🌱 Starting Jenji Cafe database seeding...\n');

  // Clear existing data in strict FK dependency order
  console.log('🗑️  Clearing existing data...');
  await prisma.auditLog.deleteMany();
  await prisma.aiStockAlert.deleteMany();
  await prisma.cashFlowEntry.deleteMany();
  await prisma.purchaseOrderItem.deleteMany();
  await prisma.purchaseOrder.deleteMany();
  await prisma.voidLog.deleteMany();
  await prisma.payment.deleteMany();
  await prisma.orderItem.deleteMany();
  await prisma.order.deleteMany();
  await prisma.cashierShift.deleteMany();
  await prisma.stockLedger.deleteMany();
  await prisma.rawMaterial.deleteMany();
  await prisma.menuItem.deleteMany();
  await prisma.menuCategory.deleteMany();
  await prisma.cafeTable.deleteMany();
  await prisma.zone.deleteMany();
  await prisma.systemSetting.deleteMany();
  await prisma.refreshToken.deleteMany();
  await prisma.positionPermission.deleteMany();
  await prisma.user.deleteMany();
  await prisma.permission.deleteMany();
  await prisma.position.deleteMany();

  // Run seeders
  const {
    ownerPosition,
    managementPosition,
    headKitchenPosition,
    headBarPosition,
    staffPosition,
  } = await seedPositions(prisma);

  const positionIds = {
    ownerId: ownerPosition.id,
    managementId: managementPosition.id,
    headKitchenId: headKitchenPosition.id,
    headBarId: headBarPosition.id,
    staffId: staffPosition.id,
  };

  await seedPermissions(prisma, positionIds);
  const {
    ownerUser,
    managementUser,
    headKitchenUser,
    headBarUser,
    staffUser,
    defaultPassword,
  } = await seedUsers(prisma, positionIds);

  await seedCafeMaster(prisma, ownerUser.id);

  // Summary
  console.log('\n✨ Database seeding completed!\n');
  console.log('📊 Summary:');
  console.log(`   - Positions: ${await prisma.position.count()}`);
  console.log(`   - Permissions: ${await prisma.permission.count()}`);
  console.log(`   - Users: ${await prisma.user.count()}`);
  console.log(`   - Zones: ${await prisma.zone.count()}`);
  console.log(`   - Tables: ${await prisma.cafeTable.count()}`);
  console.log(`   - Menu Items: ${await prisma.menuItem.count()}`);
  console.log(`   - Raw Materials: ${await prisma.rawMaterial.count()}`);
  console.log(`   - System Settings: ${await prisma.systemSetting.count()}\n`);

  console.log('🔑 Default Accounts (password: ' + defaultPassword + '):');
  console.log(`   - Owner:        ${ownerUser.email} (PIN: 111111)`);
  console.log(`   - Manajemen:    ${managementUser.email} (PIN: 222222)`);
  console.log(`   - Head Kitchen: ${headKitchenUser.email} (PIN: 333333)`);
  console.log(`   - Head Bar:     ${headBarUser.email} (PIN: 444444)`);
  console.log(`   - Kasir/Staff:  ${staffUser.email} (No Void PIN)\n`);
}

main()
  .catch((e) => {
    console.error('❌ Error seeding database:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
    await pool.end();
  });
