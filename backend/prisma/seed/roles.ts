import { PrismaClient } from '@prisma/client';
import { ROLE_KEYS, ROLE_LABELS, ROLE_PERMISSIONS, PERMISSIONS } from '../../src/modules/identity/domain/permissions';

/** Idempotent: seeds the 8 system roles + permission set from Foundation
 * Document §9.1, and wires RolePermission from ROLE_PERMISSIONS. The single
 * source of truth for both lives in src/modules/identity/domain/permissions.ts —
 * this file only persists it. */
export async function seedRolesAndPermissions(prisma: PrismaClient): Promise<Record<string, string>> {
  const roleIdByKey: Record<string, string> = {};

  for (const key of ROLE_KEYS) {
    const role = await prisma.role.upsert({
      where: { key },
      update: { name: ROLE_LABELS[key] },
      create: { key, name: ROLE_LABELS[key], isSystem: true },
    });
    roleIdByKey[key] = role.id;
  }

  const permissionIdByKey: Record<string, string> = {};
  for (const key of PERMISSIONS) {
    const permission = await prisma.permission.upsert({
      where: { key },
      update: {},
      create: { key },
    });
    permissionIdByKey[key] = permission.id;
  }

  for (const key of ROLE_KEYS) {
    for (const permissionKey of ROLE_PERMISSIONS[key]) {
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId: roleIdByKey[key], permissionId: permissionIdByKey[permissionKey] } },
        update: {},
        create: { roleId: roleIdByKey[key], permissionId: permissionIdByKey[permissionKey] },
      });
    }
  }

  return roleIdByKey;
}
