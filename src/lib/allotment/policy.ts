import type { StaffRole } from "@/src/generated/prisma/client";
import { can, type Permission } from "@/src/lib/permissions";
import { prisma } from "@/src/lib/prisma";

export type AllotmentActor = { id: string; role: StaffRole };

export async function hasProjectAccess(staff: AllotmentActor, projectId: string, requireManage = false): Promise<boolean> {
  if (staff.role === "ADMIN") return true;
  const mapping = await prisma.projectStaffAccess.findUnique({
    where: { projectId_staffId: { projectId, staffId: staff.id } },
    select: { canManage: true },
  });
  if (!mapping) return false;
  return !requireManage || mapping.canManage;
}

export async function requireProjectPermission(
  staff: AllotmentActor,
  projectId: string,
  permission: Permission,
  options: { requireManage?: boolean } = {},
) {
  if (!can(staff.role, permission)) throw new Error("FORBIDDEN");
  const allowed = await hasProjectAccess(staff, projectId, options.requireManage ?? false);
  if (!allowed) throw new Error("PROJECT_ACCESS_DENIED");
}
