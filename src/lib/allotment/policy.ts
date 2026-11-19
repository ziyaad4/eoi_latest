import "server-only";

import type { StaffRole } from "@/src/generated/prisma/client";
import { hasEffectivePermission } from "@/src/lib/authorization/effective-permissions";
import { resolveProjectAccessDecision } from "@/src/lib/authorization/decisions";
import type { Permission } from "@/src/lib/permissions";
import { prisma } from "@/src/lib/prisma";

export type AllotmentActor = { id: string; role: StaffRole };

export async function hasProjectAccess(
  staff: AllotmentActor,
  projectId: string,
  requireManage = false
): Promise<boolean> {
  const activeStaff = await prisma.staffUser.findFirst({
    where: { id: staff.id, isActive: true },
    select: { role: true },
  });

  if (!activeStaff) return false;
  if (activeStaff.role === "ADMIN") return true;

  const [mapping, globalAccess] = await Promise.all([
    prisma.projectStaffAccess.findUnique({
      where: { projectId_staffId: { projectId, staffId: staff.id } },
      select: { canManage: true },
    }),
    prisma.staffGlobalProjectAccess.findFirst({
      where: { staffId: staff.id, revokedAt: null },
      select: { id: true },
    }),
  ]);

  return resolveProjectAccessDecision({
    isActive: true,
    role: activeStaff.role,
    hasProjectAssignment: Boolean(mapping),
    canManageProject: Boolean(mapping?.canManage),
    hasGlobalProjectAccess: Boolean(globalAccess),
    requireManage,
  });
}

export async function getProjectAccessMap(
  staff: AllotmentActor,
  projectIds: readonly string[],
  requireManage = false,
): Promise<Map<string, boolean>> {
  const ids = [...new Set(projectIds)];
  if (ids.length === 0) return new Map();

  const activeStaff = await prisma.staffUser.findFirst({
    where: { id: staff.id, isActive: true },
    select: { role: true },
  });

  if (!activeStaff) return new Map(ids.map((id) => [id, false]));
  if (activeStaff.role === "ADMIN") return new Map(ids.map((id) => [id, true]));

  const [mappings, globalAccess] = await Promise.all([
    prisma.projectStaffAccess.findMany({
      where: { staffId: staff.id, projectId: { in: ids } },
      select: { projectId: true, canManage: true },
    }),
    prisma.staffGlobalProjectAccess.findFirst({
      where: { staffId: staff.id, revokedAt: null },
      select: { id: true },
    }),
  ]);

  const mappingByProject = new Map(mappings.map((mapping) => [mapping.projectId, mapping]));
  return new Map(ids.map((projectId) => {
    const mapping = mappingByProject.get(projectId);
    return [
      projectId,
      resolveProjectAccessDecision({
        isActive: true,
        role: activeStaff.role,
        hasProjectAssignment: Boolean(mapping),
        canManageProject: Boolean(mapping?.canManage),
        hasGlobalProjectAccess: Boolean(globalAccess),
        requireManage,
      }),
    ];
  }));
}

/**
 * Returns null when the active staff member has access to all active projects
 * (Admin or an explicit global-access record). Otherwise returns assigned IDs.
 */
export async function getAccessibleProjectIds(
  staff: AllotmentActor
): Promise<string[] | null> {
  const activeStaff = await prisma.staffUser.findFirst({
    where: { id: staff.id, isActive: true },
    select: { role: true },
  });

  if (!activeStaff) return [];
  if (activeStaff.role === "ADMIN") return null;

  const globalAccess = await prisma.staffGlobalProjectAccess.findFirst({
    where: { staffId: staff.id, revokedAt: null },
    select: { id: true },
  });

  if (globalAccess) return null;

  const mappings = await prisma.projectStaffAccess.findMany({
    where: { staffId: staff.id },
    select: { projectId: true },
  });

  return mappings.map((mapping) => mapping.projectId);
}

export async function requireProjectPermission(
  staff: AllotmentActor,
  projectId: string,
  permission: Permission,
  options: { requireManage?: boolean } = {}
) {
  const allowedPermission = await hasEffectivePermission({
    staffId: staff.id,
    permission,
    projectId,
  });

  if (!allowedPermission) {
    throw new Error("FORBIDDEN");
  }

  const allowedProject = await hasProjectAccess(
    staff,
    projectId,
    options.requireManage ?? false
  );

  if (!allowedProject) {
    throw new Error("PROJECT_ACCESS_DENIED");
  }
}
