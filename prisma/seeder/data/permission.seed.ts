import { PrismaClient } from '@prisma/client';
import { PERMISSIONS } from '../../../src/common/constants/permissions.constant';

interface SeededPositionIds {
  ownerId: number;
  managementId: number;
  headKitchenId: number;
  headBarId: number;
  staffId: number;
}

export const seedPermissions = async (
  prisma: PrismaClient,
  positionIds: SeededPositionIds,
) => {
  console.log('🔐 Seeding permissions...');

  const permissionsData: Array<{
    name: string;
    resource: string;
    action: string;
    description: string;
  }> = [];

  for (const [resource, actions] of Object.entries(PERMISSIONS)) {
    for (const [action, name] of Object.entries(actions)) {
      permissionsData.push({
        name,
        resource,
        action,
        description: `${action} access for ${resource}`,
      });
    }
  }

  await prisma.permission.createMany({ data: permissionsData });
  const allPermissions = await prisma.permission.findMany();
  const permByName = new Map(allPermissions.map((p) => [p.name, p.id]));

  console.log(`✅ ${allPermissions.length} permissions seeded`);

  const linkPermissions = async (positionId: number, permNames: string[]) => {
    const rows = permNames
      .map((name) => permByName.get(name))
      .filter((id): id is number => id !== undefined)
      .map((permission_id) => ({
        position_id: positionId,
        permission_id,
      }));

    if (rows.length > 0) {
      await prisma.positionPermission.createMany({
        data: rows,
        skipDuplicates: true,
      });
    }
  };

  const allPermissionNames = allPermissions.map((p) => p.name);

  // OWNER & MANAGEMENT: Full access
  await linkPermissions(positionIds.ownerId, allPermissionNames);
  await linkPermissions(positionIds.managementId, allPermissionNames);

  // Common operational permissions for Head Kitchen & Head Bar
  const headBasePermissions = [
    PERMISSIONS.TABLE.VIEW,
    PERMISSIONS.MENU.VIEW,
    PERMISSIONS.MENU.MANAGE_STOCK,
    PERMISSIONS.ORDER.VIEW,
    PERMISSIONS.VOID.REQUEST,
    PERMISSIONS.VOID.VIEW,
    PERMISSIONS.INVENTORY.VIEW,
    PERMISSIONS.INVENTORY.ADD,
    PERMISSIONS.INVENTORY.ADJUST,
    PERMISSIONS.INVENTORY.VIEW_LEDGER,
    PERMISSIONS.AI_ALERT.VIEW,
    PERMISSIONS.AI_ALERT.TRIGGER,
    PERMISSIONS.AI_ALERT.ACKNOWLEDGE,
    PERMISSIONS.PURCHASING.VIEW,
    PERMISSIONS.PURCHASING.CREATE,
    PERMISSIONS.PURCHASING.RECEIVE,
    PERMISSIONS.REPORT.VIEW_DASHBOARD,
  ];

  // HEAD_KITCHEN
  await linkPermissions(positionIds.headKitchenId, [
    ...headBasePermissions,
    PERMISSIONS.VOID.APPROVE_KITCHEN,
  ]);

  // HEAD_BAR
  await linkPermissions(positionIds.headBarId, [
    ...headBasePermissions,
    PERMISSIONS.VOID.APPROVE_BAR,
  ]);

  // STAFF (Kasir / Waiter)
  await linkPermissions(positionIds.staffId, [
    PERMISSIONS.TABLE.VIEW,
    PERMISSIONS.TABLE.UPDATE_STATUS,
    PERMISSIONS.MENU.VIEW,
    PERMISSIONS.SHIFT.OPEN,
    PERMISSIONS.SHIFT.CLOSE,
    PERMISSIONS.SHIFT.PETTY_CASH,
    PERMISSIONS.ORDER.VIEW,
    PERMISSIONS.ORDER.CREATE,
    PERMISSIONS.ORDER.UPDATE,
    PERMISSIONS.ORDER.PAY,
    PERMISSIONS.ORDER.SYNC_OFFLINE,
    PERMISSIONS.VOID.REQUEST,
  ]);

  console.log('✅ Permissions assigned to all 5 cafe positions');
};
