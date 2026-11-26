"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { PermissionOverrideEffect, StaffRole } from "@/src/generated/prisma/client";
import { getCurrentStaff } from "@/src/lib/current-staff";
import { can, permissions, type Permission } from "@/src/lib/permissions";
import { isProtectedPermission } from "@/src/lib/authorization/protected-permissions";
import { prisma } from "@/src/lib/prisma";

async function requireAccessAdmin() {
  const staff = await getCurrentStaff();
  if (!staff || !can(staff.roles, "staff:manage")) {
    throw new Error("FORBIDDEN");
  }
  return staff;
}

function getText(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function validateReason(reason: string) {
  return reason.length >= 5 && reason.length <= 500;
}

function overrideSnapshot(value: {
  effect: PermissionOverrideEffect;
  projectId: string | null;
  reason: string;
  expiresAt: Date | null;
}) {
  return {
    effect: value.effect,
    projectId: value.projectId,
    reason: value.reason,
    expiresAt: value.expiresAt?.toISOString() ?? null,
  };
}


const assignableRoles = [
  StaffRole.SALES_EXECUTIVE,
  StaffRole.SALES_MANAGER,
  StaffRole.GRE,
  StaffRole.SITE_HEAD,
  StaffRole.RSH,
  StaffRole.FINANCE,
] as const;

export async function saveStaffRoleAssignments(formData: FormData) {
  const actor = await requireAccessAdmin();
  const staffId = getText(formData, "staffId");
  const reason = getText(formData, "reason");
  const requested = [...new Set(
    formData.getAll("assignedRoles").filter((value): value is string => typeof value === "string"),
  )];

  if (!staffId || !validateReason(reason) || requested.some((role) => !assignableRoles.includes(role as typeof assignableRoles[number]))) {
    redirect("/admin/access?error=invalid-role-assignment");
  }

  const target = await prisma.staffUser.findFirst({
    where: { id: staffId, isActive: true },
    select: { id: true, role: true },
  });
  if (!target) redirect("/admin/access?error=staff-not-found");
  if (target.role === StaffRole.ADMIN) redirect("/admin/access?error=admin-target-protected");

  const additionalRoles = requested
    .map((role) => role as StaffRole)
    .filter((role) => role !== target.role);

  await prisma.$transaction(async (tx) => {
    const existing = await tx.staffRoleAssignment.findMany({
      where: { staffId },
      select: { id: true, role: true, reason: true },
    });
    const beforeRoles = existing.map((item) => item.role);
    const removed = existing.filter((item) => !additionalRoles.includes(item.role as typeof additionalRoles[number]));
    const added = additionalRoles.filter((role) => !beforeRoles.includes(role));

    if (removed.length) {
      await tx.staffRoleAssignment.deleteMany({
        where: { staffId, role: { in: removed.map((item) => item.role) } },
      });
    }
    if (added.length) {
      await tx.staffRoleAssignment.createMany({
        data: added.map((role) => ({
          staffId,
          role,
          reason,
          assignedById: actor.id,
        })),
      });
    }

    if (removed.length || added.length) {
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: "STAFF_ROLE_ACCESS_UPDATED",
          entityType: "StaffRoleAssignment",
          entityId: staffId,
          before: { primaryRole: target.role, additionalRoles: beforeRoles },
          after: { primaryRole: target.role, additionalRoles, reason },
        },
      });
    }
  });

  revalidatePath("/admin/access");
  revalidatePath("/", "layout");
  redirect("/admin/access?success=role-access-saved");
}

export async function savePermissionOverride(formData: FormData) {
  const actor = await requireAccessAdmin();

  const staffId = getText(formData, "staffId");
  const permissionValue = getText(formData, "permission");
  const effectValue = getText(formData, "effect");
  const scope = getText(formData, "scope");
  const submittedProjectId = getText(formData, "projectId");
  const reason = getText(formData, "reason");
  const expiresAtValue = getText(formData, "expiresAt");

  if (
    !staffId ||
    !permissions.includes(permissionValue as Permission) ||
    !["GRANT", "DENY", "INHERIT"].includes(effectValue) ||
    !["GLOBAL", "PROJECT"].includes(scope) ||
    (effectValue !== "INHERIT" && !validateReason(reason))
  ) {
    redirect("/admin/access?error=invalid-override");
  }

  const permission = permissionValue as Permission;
  if (isProtectedPermission(permission)) {
    redirect("/admin/access?error=protected-permission");
  }

  const projectId = scope === "PROJECT" ? submittedProjectId : null;
  if (scope === "PROJECT" && !projectId) {
    redirect("/admin/access?error=project-required");
  }

  let expiresAt: Date | null = null;
  if (expiresAtValue) {
    expiresAt = new Date(`${expiresAtValue}+05:30`);
    if (Number.isNaN(expiresAt.getTime()) || expiresAt <= new Date()) {
      redirect("/admin/access?error=invalid-expiry");
    }
  }

  const [targetStaff, targetProject] = await Promise.all([
    prisma.staffUser.findFirst({
      where: { id: staffId, isActive: true },
      select: { id: true, role: true },
    }),
    projectId
      ? prisma.project.findFirst({
          where: { id: projectId, status: "ACTIVE" },
          select: { id: true },
        })
      : Promise.resolve(null),
  ]);

  if (!targetStaff) redirect("/admin/access?error=staff-not-found");
  if (targetStaff.role === "ADMIN") redirect("/admin/access?error=admin-target-protected");
  if (projectId && !targetProject) redirect("/admin/access?error=project-not-found");

  const scopeKey = projectId ? `PROJECT:${projectId}` : "GLOBAL";
  const effect = effectValue as PermissionOverrideEffect;

  await prisma.$transaction(async (tx) => {
    const uniqueKey = {
      staffId_permission_scopeKey: {
        staffId,
        permission,
        scopeKey,
      },
    };

    const existing = await tx.staffPermissionOverride.findUnique({
      where: uniqueKey,
    });

    if (effectValue === "INHERIT") {
      if (existing) {
        await tx.staffPermissionOverride.delete({ where: { id: existing.id } });
        await tx.auditLog.create({
          data: {
            projectId,
            actorId: actor.id,
            action: "STAFF_PERMISSION_OVERRIDE_DELETED",
            entityType: "StaffPermissionOverride",
            entityId: existing.id,
            before: overrideSnapshot(existing),
            after: { deleted: true, resetToRoleDefault: true },
          },
        });
      }
      return;
    }

    const saved = await tx.staffPermissionOverride.upsert({
      where: uniqueKey,
      create: {
        staffId,
        permission,
        effect,
        projectId,
        scopeKey,
        reason,
        expiresAt,
        createdById: actor.id,
      },
      update: {
        effect,
        reason,
        expiresAt,
      },
    });

    await tx.auditLog.create({
      data: {
        projectId,
        actorId: actor.id,
        action: existing ? "STAFF_PERMISSION_OVERRIDE_UPDATED" : "STAFF_PERMISSION_OVERRIDE_CREATED",
        entityType: "StaffPermissionOverride",
        entityId: saved.id,
        before: existing ? overrideSnapshot(existing) : undefined,
        after: overrideSnapshot(saved),
      },
    });
  });

  revalidatePath("/admin/access");
  redirect("/admin/access?success=override-saved");
}

export async function saveStaffPermissionMatrix(formData: FormData) {
  const actor = await requireAccessAdmin();
  const staffId = getText(formData, "staffId");
  const scope = getText(formData, "scope");
  const submittedProjectId = getText(formData, "projectId");
  const reason = getText(formData, "reason");
  const selectedPermissions = new Set(
    formData.getAll("grantedPermissions").filter((value): value is string => typeof value === "string")
  );

  if (!staffId || !["GLOBAL", "PROJECT"].includes(scope) || !validateReason(reason)) {
    redirect("/admin/access?error=invalid-override");
  }

  const projectId = scope === "PROJECT" ? submittedProjectId : null;
  if (scope === "PROJECT" && !projectId) {
    redirect("/admin/access?error=project-required");
  }

  const [targetStaff, targetProject] = await Promise.all([
    prisma.staffUser.findFirst({
      where: { id: staffId, isActive: true },
      select: { id: true, role: true },
    }),
    projectId
      ? prisma.project.findFirst({ where: { id: projectId, status: "ACTIVE" }, select: { id: true } })
      : Promise.resolve(null),
  ]);

  if (!targetStaff) redirect("/admin/access?error=staff-not-found");
  if (targetStaff.role === "ADMIN") redirect("/admin/access?error=admin-target-protected");
  if (projectId && !targetProject) redirect("/admin/access?error=project-not-found");

  const editable = permissions.filter((permission) => !isProtectedPermission(permission));
  if ([...selectedPermissions].some((permission) => !editable.includes(permission as Permission))) {
    redirect("/admin/access?error=protected-permission");
  }

  await prisma.$transaction(async (tx) => {
    for (const permission of editable) {
      const shouldGrant = selectedPermissions.has(permission);
      const roleDefault = can(targetStaff.role, permission);
      const scopeKey = projectId ? `PROJECT:${projectId}` : "GLOBAL";
      const uniqueKey = {
        staffId_permission_scopeKey: { staffId, permission, scopeKey },
      };
      const existing = await tx.staffPermissionOverride.findUnique({ where: uniqueKey });

      // When the checkbox matches the role baseline, remove the exception.
      if (shouldGrant === roleDefault) {
        if (existing) {
          await tx.staffPermissionOverride.delete({ where: { id: existing.id } });
          await tx.auditLog.create({
            data: {
              projectId,
              actorId: actor.id,
              action: "STAFF_PERMISSION_OVERRIDE_DELETED",
              entityType: "StaffPermissionOverride",
              entityId: existing.id,
              before: overrideSnapshot(existing),
              after: { deleted: true, resetToRoleDefault: true },
            },
          });
        }
        continue;
      }

      const effect = shouldGrant ? PermissionOverrideEffect.GRANT : PermissionOverrideEffect.DENY;
      const saved = await tx.staffPermissionOverride.upsert({
        where: uniqueKey,
        create: {
          staffId,
          permission,
          effect,
          projectId,
          scopeKey,
          reason,
          expiresAt: null,
          createdById: actor.id,
        },
        update: { effect, reason, expiresAt: null },
      });

      await tx.auditLog.create({
        data: {
          projectId,
          actorId: actor.id,
          action: existing ? "STAFF_PERMISSION_OVERRIDE_UPDATED" : "STAFF_PERMISSION_OVERRIDE_CREATED",
          entityType: "StaffPermissionOverride",
          entityId: saved.id,
          before: existing ? overrideSnapshot(existing) : undefined,
          after: overrideSnapshot(saved),
        },
      });
    }
  });

  revalidatePath("/admin/access");
  redirect("/admin/access?success=override-saved");
}

export async function deletePermissionOverride(formData: FormData) {
  const actor = await requireAccessAdmin();
  const overrideId = getText(formData, "overrideId");
  if (!overrideId) redirect("/admin/access?error=override-not-found");

  await prisma.$transaction(async (tx) => {
    const existing = await tx.staffPermissionOverride.findUnique({
      where: { id: overrideId },
    });
    if (!existing) return;

    await tx.staffPermissionOverride.delete({
      where: { id: existing.id },
    });

    await tx.auditLog.create({
      data: {
        projectId: existing.projectId,
        actorId: actor.id,
        action: "STAFF_PERMISSION_OVERRIDE_DELETED",
        entityType: "StaffPermissionOverride",
        entityId: existing.id,
        before: overrideSnapshot(existing),
        after: { deleted: true },
      },
    });
  });

  revalidatePath("/admin/access");
  redirect("/admin/access?success=override-deleted");
}

export async function grantGlobalProjectAccess(formData: FormData) {
  const actor = await requireAccessAdmin();
  const staffId = getText(formData, "staffId");
  const reason = getText(formData, "reason");

  if (!staffId || !validateReason(reason)) {
    redirect("/admin/access?error=invalid-global-access");
  }

  const target = await prisma.staffUser.findFirst({
    where: { id: staffId, isActive: true, role: { not: "ADMIN" } },
    select: { id: true },
  });
  if (!target) redirect("/admin/access?error=staff-not-found");

  await prisma.$transaction(async (tx) => {
    const existing = await tx.staffGlobalProjectAccess.findUnique({
      where: { staffId },
    });

    const saved = await tx.staffGlobalProjectAccess.upsert({
      where: { staffId },
      create: {
        staffId,
        reason,
        createdById: actor.id,
      },
      update: {
        reason,
        revokedAt: null,
        revokedById: null,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: actor.id,
        action: existing?.revokedAt
          ? "STAFF_GLOBAL_PROJECT_ACCESS_REACTIVATED"
          : existing
            ? "STAFF_GLOBAL_PROJECT_ACCESS_UPDATED"
            : "STAFF_GLOBAL_PROJECT_ACCESS_GRANTED",
        entityType: "StaffGlobalProjectAccess",
        entityId: saved.id,
        before: existing
          ? {
              reason: existing.reason,
              revokedAt: existing.revokedAt?.toISOString() ?? null,
              revokedById: existing.revokedById,
            }
          : undefined,
        after: {
          reason: saved.reason,
          revokedAt: null,
          revokedById: null,
        },
      },
    });
  });

  revalidatePath("/admin/access");
  revalidatePath("/allotment");
  revalidatePath("/allotment/schedule");
  revalidatePath("/allotment/operations");
  redirect("/admin/access?success=global-access-granted");
}

export async function revokeGlobalProjectAccess(formData: FormData) {
  const actor = await requireAccessAdmin();
  const staffId = getText(formData, "staffId");
  if (!staffId) redirect("/admin/access?error=staff-not-found");

  await prisma.$transaction(async (tx) => {
    const existing = await tx.staffGlobalProjectAccess.findUnique({
      where: { staffId },
    });
    if (!existing || existing.revokedAt) return;

    const revokedAt = new Date();
    await tx.staffGlobalProjectAccess.update({
      where: { staffId },
      data: {
        revokedAt,
        revokedById: actor.id,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: actor.id,
        action: "STAFF_GLOBAL_PROJECT_ACCESS_REVOKED",
        entityType: "StaffGlobalProjectAccess",
        entityId: existing.id,
        before: {
          reason: existing.reason,
          revokedAt: null,
        },
        after: {
          reason: existing.reason,
          revokedAt: revokedAt.toISOString(),
          revokedById: actor.id,
        },
      },
    });
  });

  revalidatePath("/admin/access");
  revalidatePath("/allotment");
  revalidatePath("/allotment/schedule");
  revalidatePath("/allotment/operations");
  redirect("/admin/access?success=global-access-revoked");
}

export async function saveProjectStaffAccess(formData: FormData) {
  const actor = await requireAccessAdmin();
  const staffId = getText(formData, "staffId");
  const singleProjectId = getText(formData, "projectId");
  const multiProjectIds = [
    ...new Set(
      formData
        .getAll("projectIds")
        .filter((value): value is string => typeof value === "string")
        .map((value) => value.trim())
        .filter(Boolean),
    ),
  ];
  const projectIds = multiProjectIds.length > 0 ? multiProjectIds : singleProjectId ? [singleProjectId] : [];
  const canManage = formData.get("canManage") === "on";
  const reason = getText(formData, "reason");

  if (!staffId || projectIds.length === 0 || !validateReason(reason)) {
    redirect("/admin/access?error=invalid-project-access");
  }

  const [targetStaff, targetProjects] = await Promise.all([
    prisma.staffUser.findFirst({
      where: { id: staffId, isActive: true },
      select: { id: true, role: true },
    }),
    prisma.project.findMany({
      where: { id: { in: projectIds }, status: "ACTIVE" },
      select: { id: true },
    }),
  ]);

  if (!targetStaff) redirect("/admin/access?error=staff-not-found");
  if (targetStaff.role === "ADMIN") redirect("/admin/access?error=admin-target-protected");
  if (targetProjects.length !== projectIds.length) {
    redirect("/admin/access?error=project-not-found");
  }

  await prisma.$transaction(async (tx) => {
    for (const projectId of projectIds) {
      const uniqueKey = {
        projectId_staffId: {
          projectId,
          staffId,
        },
      };

      const existing = await tx.projectStaffAccess.findUnique({
        where: uniqueKey,
      });

      const saved = await tx.projectStaffAccess.upsert({
        where: uniqueKey,
        create: {
          projectId,
          staffId,
          canManage,
        },
        update: {
          canManage,
        },
      });

      await tx.auditLog.create({
        data: {
          projectId,
          actorId: actor.id,
          action: existing ? "PROJECT_STAFF_ACCESS_UPDATED" : "PROJECT_STAFF_ACCESS_GRANTED",
          entityType: "ProjectStaffAccess",
          entityId: saved.id,
          before: existing ? { staffId, canManage: existing.canManage } : undefined,
          after: { staffId, canManage: saved.canManage, reason },
        },
      });
    }
  });

  revalidatePath("/admin/access");
  revalidatePath("/allotment");
  revalidatePath("/allotment/schedule");
  revalidatePath("/allotment/operations");
  redirect("/admin/access?success=project-access-saved");
}

export async function revokeProjectStaffAccess(formData: FormData) {
  const actor = await requireAccessAdmin();
  const accessId = getText(formData, "accessId");
  if (!accessId) redirect("/admin/access?error=project-access-not-found");

  await prisma.$transaction(async (tx) => {
    const existing = await tx.projectStaffAccess.findUnique({
      where: { id: accessId },
    });
    if (!existing) return;

    await tx.projectStaffAccess.delete({
      where: { id: existing.id },
    });

    await tx.auditLog.create({
      data: {
        projectId: existing.projectId,
        actorId: actor.id,
        action: "PROJECT_STAFF_ACCESS_REVOKED",
        entityType: "ProjectStaffAccess",
        entityId: existing.id,
        before: { staffId: existing.staffId, canManage: existing.canManage },
        after: { revoked: true },
      },
    });
  });

  revalidatePath("/admin/access");
  revalidatePath("/allotment");
  revalidatePath("/allotment/schedule");
  revalidatePath("/allotment/operations");
  redirect("/admin/access?success=project-access-revoked");
}

export async function revokeAllStaffProjectAccess(formData: FormData) {
  const actor = await requireAccessAdmin();
  const staffId = getText(formData, "staffId");
  if (!staffId) redirect("/admin/access?error=project-access-not-found");

  await prisma.$transaction(async (tx) => {
    const existingList = await tx.projectStaffAccess.findMany({
      where: { staffId },
      select: { id: true, projectId: true, canManage: true },
    });
    if (existingList.length === 0) return;

    await tx.projectStaffAccess.deleteMany({
      where: { staffId },
    });

    for (const existing of existingList) {
      await tx.auditLog.create({
        data: {
          projectId: existing.projectId,
          actorId: actor.id,
          action: "PROJECT_STAFF_ACCESS_REVOKED",
          entityType: "ProjectStaffAccess",
          entityId: existing.id,
          before: { staffId, canManage: existing.canManage },
          after: { revoked: true, bulkRevokeAll: true },
        },
      });
    }
  });

  revalidatePath("/admin/access");
  revalidatePath("/allotment");
  revalidatePath("/allotment/schedule");
  revalidatePath("/allotment/operations");
  redirect("/admin/access?success=project-access-revoked");
}
