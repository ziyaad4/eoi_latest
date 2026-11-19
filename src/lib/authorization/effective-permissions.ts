import "server-only";

import { prisma } from "@/src/lib/prisma";
import { can, type Permission } from "@/src/lib/permissions";
import { isProtectedPermission } from "./protected-permissions";
import { resolveStaffPermissionDecision } from "./decisions";

type EffectivePermissionOptions = {
  staffId: string;
  permission: Permission;
  projectId?: string;
};

export async function getEffectivePermissionMap(
  staffId: string,
  permission: Permission,
  projectIds: readonly string[],
): Promise<Map<string, boolean>> {
  const ids = [...new Set(projectIds)];
  if (ids.length === 0) return new Map();

  const staff = await prisma.staffUser.findFirst({
    where: { id: staffId, isActive: true },
    select: { role: true, additionalRoles: { select: { role: true } } },
  });

  if (!staff) return new Map(ids.map((id) => [id, false]));

  const effectiveRoles = [...new Set([staff.role, ...staff.additionalRoles.map((item) => item.role)])];
  const basePermission = can(effectiveRoles, permission);
  const protectedPermission = isProtectedPermission(permission);

  if (staff.role === "ADMIN" || protectedPermission) {
    return new Map(ids.map((id) => [
      id,
      resolveStaffPermissionDecision(
        staff.role,
        basePermission,
        protectedPermission,
        [],
      ),
    ]));
  }

  const now = new Date();
  const overrides = await prisma.staffPermissionOverride.findMany({
    where: {
      staffId,
      permission,
      OR: [
        { expiresAt: null },
        { expiresAt: { gt: now } },
      ],
      AND: [
        {
          OR: [
            { projectId: null },
            { projectId: { in: ids } },
          ],
        },
      ],
    },
    select: {
      effect: true,
      projectId: true,
    },
  });

  const globalEffects = overrides
    .filter((override) => override.projectId === null)
    .map((override) => override.effect);
  const projectEffects = new Map<string, typeof globalEffects>();

  for (const override of overrides) {
    if (!override.projectId) continue;
    const current = projectEffects.get(override.projectId) ?? [];
    current.push(override.effect);
    projectEffects.set(override.projectId, current);
  }

  return new Map(ids.map((projectId) => [
    projectId,
    resolveStaffPermissionDecision(
      staff.role,
      basePermission,
      false,
      [...globalEffects, ...(projectEffects.get(projectId) ?? [])],
    ),
  ]));
}

export async function hasEffectivePermission({
  staffId,
  permission,
  projectId,
}: EffectivePermissionOptions): Promise<boolean> {
  if (projectId) {
    const permissions = await getEffectivePermissionMap(staffId, permission, [projectId]);
    return permissions.get(projectId) ?? false;
  }

  const staff = await prisma.staffUser.findFirst({
    where: { id: staffId, isActive: true },
    select: { role: true, additionalRoles: { select: { role: true } } },
  });

  if (!staff) return false;

  const effectiveRoles = [...new Set([staff.role, ...staff.additionalRoles.map((item) => item.role)])];
  const basePermission = can(effectiveRoles, permission);
  const protectedPermission = isProtectedPermission(permission);

  if (staff.role === "ADMIN" || protectedPermission) {
    return resolveStaffPermissionDecision(
      staff.role,
      basePermission,
      protectedPermission,
      [],
    );
  }

  const now = new Date();
  const overrides = await prisma.staffPermissionOverride.findMany({
    where: {
      staffId,
      permission,
      projectId: null,
      OR: [
        { expiresAt: null },
        { expiresAt: { gt: now } },
      ],
    },
    select: { effect: true },
  });

  return resolveStaffPermissionDecision(
    staff.role,
    basePermission,
    false,
    overrides.map((override) => override.effect),
  );
}
