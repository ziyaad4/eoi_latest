"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

import { StaffRole } from "../../../../generated/prisma/client";
import { getCurrentStaff } from "../../../../lib/current-staff";
import { can } from "../../../../lib/permissions";
import { prisma } from "../../../../lib/prisma";

function isUniqueConstraintError(error: unknown) {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === "P2002"
  );
}

export async function createStaff(formData: FormData) {
  const currentStaff = await getCurrentStaff();

  if (!currentStaff || !can(currentStaff.roles, "staff:manage")) {
    throw new Error("You do not have permission to add staff.");
  }

  const fullName = String(formData.get("fullName") || "").trim();
  const authEmail = String(formData.get("authEmail") || "").trim();
  const submittedPhone = String(formData.get("phoneNumber") || "").trim().replace(/[\s()-]/g, "");
  const localPhone = submittedPhone.startsWith("+91")
    ? submittedPhone.slice(3)
    : submittedPhone.startsWith("91") && submittedPhone.length === 12
      ? submittedPhone.slice(2)
      : submittedPhone;
  const phoneNumber = `+91${localPhone}`;
  const role = String(formData.get("role") || "");

  if (!fullName || !authEmail || !submittedPhone) {
    redirect("/admin/staff?error=missing-fields");
  }

  if (!/^[6-9]\d{9}$/.test(localPhone)) {
    redirect("/admin/staff?error=invalid-mobile");
  }

  if (!Object.values(StaffRole).includes(role as StaffRole)) {
    redirect("/admin/staff?error=invalid-role");
  }

  const existingEmail = await prisma.staffUser.findUnique({
    where: { authEmail },
    select: { id: true },
  });

  if (existingEmail) {
    redirect("/admin/staff?error=email-exists");
  }

  const existingMobile = await prisma.staffUser.findUnique({
    where: { phoneNumber },
    select: { id: true },
  });

  if (existingMobile) {
    redirect("/admin/staff?error=mobile-exists");
  }

  try {
    await prisma.staffUser.create({
      data: {
        fullName,
        authEmail,
        phoneNumber,
        role: role as StaffRole,
      },
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      redirect("/admin/staff?error=duplicate");
    }

    throw error;
  }

  redirect("/admin/staff?success=staff-created");
}

async function requireStaffManagement() {
  const currentStaff = await getCurrentStaff();

  if (!currentStaff || !can(currentStaff.roles, "staff:manage")) {
    throw new Error("You do not have permission to manage staff.");
  }

  return currentStaff;
}

export async function updateStaffRole(formData: FormData) {
  await requireStaffManagement();

  const staffId = formData.get("staffId");
  const roleValue = formData.get("role");

  if (
    typeof staffId !== "string" ||
    !staffId.trim() ||
    typeof roleValue !== "string" ||
    !Object.values(StaffRole).includes(roleValue as StaffRole)
  ) {
    redirect("/admin/staff?error=invalid-role");
  }

  const result = await prisma.$transaction(async (tx) => {
    const activeAdmins = await tx.$queryRaw<{ id: string }[]>`
      SELECT \`id\`
      FROM \`StaffUser\`
      WHERE \`role\` = ${StaffRole.ADMIN} AND \`isActive\` = true
      FOR UPDATE
    `;

    const target = await tx.staffUser.findUnique({
      where: { id: staffId },
      select: { id: true, role: true, isActive: true },
    });

    if (!target) return "staff-not-found" as const;

    if (
      target.isActive &&
      target.role === StaffRole.ADMIN &&
      roleValue !== StaffRole.ADMIN &&
      activeAdmins.length <= 1
    ) {
      return "last-admin" as const;
    }

    await tx.staffUser.update({
      where: { id: target.id },
      data: { role: roleValue as StaffRole },
    });

    return "updated" as const;
  });

  if (result !== "updated") {
    redirect(`/admin/staff?error=${result}`);
  }

  revalidatePath("/admin/staff");
  redirect("/admin/staff?success=role-updated");
}

export async function deactivateStaff(formData: FormData) {
  const currentStaff = await requireStaffManagement();
  const staffId = formData.get("staffId");

  if (typeof staffId !== "string" || !staffId.trim()) {
    redirect("/admin/staff?error=staff-not-found");
  }

  const result = await prisma.$transaction(async (tx) => {
    const activeAdmins = await tx.$queryRaw<{ id: string }[]>`
      SELECT \`id\`
      FROM \`StaffUser\`
      WHERE \`role\` = ${StaffRole.ADMIN} AND \`isActive\` = true
      FOR UPDATE
    `;

    const target = await tx.staffUser.findUnique({
      where: { id: staffId },
      select: { id: true, role: true, isActive: true },
    });

    if (!target) return "staff-not-found" as const;
    if (target.id === currentStaff.id) return "cannot-remove-self" as const;
    if (!target.isActive) return "removed" as const;
    if (target.role === StaffRole.ADMIN && activeAdmins.length <= 1) {
      return "last-admin" as const;
    }

    await tx.staffUser.update({
      where: { id: target.id },
      data: { isActive: false },
    });
    await tx.session.deleteMany({ where: { userId: target.id } });

    return "removed" as const;
  });

  if (result !== "removed") {
    redirect(`/admin/staff?error=${result}`);
  }

  revalidatePath("/admin/staff");
  redirect("/admin/staff?success=staff-removed");
}

export async function reactivateStaff(formData: FormData) {
  await requireStaffManagement();
  const staffId = formData.get("staffId");

  if (typeof staffId !== "string" || !staffId.trim()) {
    redirect("/admin/staff?error=staff-not-found");
  }

  const target = await prisma.staffUser.findUnique({
    where: { id: staffId },
    select: { id: true },
  });

  if (!target) {
    redirect("/admin/staff?error=staff-not-found");
  }

  await prisma.staffUser.update({
    where: { id: target.id },
    data: { isActive: true },
  });

  revalidatePath("/admin/staff");
  redirect("/admin/staff?success=staff-restored");
}
