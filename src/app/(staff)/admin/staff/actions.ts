"use server";

import { randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

import { StaffRole } from "../../../../generated/prisma/client";
import { getCurrentStaff } from "../../../../lib/current-staff";
import { enqueueSalesforceSync } from "../../../../lib/integrations/salesforce/sync-queue";
import { can } from "../../../../lib/permissions";
import { prisma } from "../../../../lib/prisma";

const ALLOWED_IMAGE_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};
const MAX_STAFF_PHOTO_BYTES = 10 * 1024 * 1024; // 10 MB

function isUniqueConstraintError(error: unknown) {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === "P2002"
  );
}

async function saveStaffPhoto(file: File): Promise<string> {
  const ext = ALLOWED_IMAGE_TYPES[file.type];
  if (!ext) {
    throw new Error("INVALID_PHOTO_TYPE");
  }
  if (file.size <= 0 || file.size > MAX_STAFF_PHOTO_BYTES) {
    throw new Error("INVALID_PHOTO_SIZE");
  }

  const fileName = `${Date.now()}-${randomUUID().slice(0, 8)}.${ext}`;
  const buffer = Buffer.from(await file.arrayBuffer());

  if (process.env.VERCEL) {
    return `data:${file.type};base64,${buffer.toString("base64")}`;
  }

  const uploadDir = path.join(process.cwd(), "public", "uploads", "staff");
  await mkdir(uploadDir, { recursive: true });
  await writeFile(path.join(uploadDir, fileName), buffer);

  return `/uploads/staff/${fileName}`;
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
  const photoEntry = formData.get("photo");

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

  let imagePath: string | null = null;
  if (photoEntry instanceof File && photoEntry.size > 0) {
    try {
      imagePath = await saveStaffPhoto(photoEntry);
    } catch (error) {
      const code = error instanceof Error ? error.message : "";
      if (code === "INVALID_PHOTO_TYPE") {
        redirect("/admin/staff?error=invalid-photo-type");
      }
      if (code === "INVALID_PHOTO_SIZE") {
        redirect("/admin/staff?error=invalid-photo-size");
      }
      throw error;
    }
  }

  try {
    await prisma.$transaction(async (tx) => {
      const created = await tx.staffUser.create({
        data: {
          fullName,
          authEmail,
          phoneNumber,
          role: role as StaffRole,
          image: imagePath,
        },
        select: { id: true },
      });
      await enqueueSalesforceSync(tx, "STAFF_USER", created.id);
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      redirect("/admin/staff?error=duplicate");
    }

    throw error;
  }

  revalidatePath("/admin/staff");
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
    await enqueueSalesforceSync(tx, "STAFF_USER", target.id);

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
    await enqueueSalesforceSync(tx, "STAFF_USER", target.id);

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

  await prisma.$transaction(async (tx) => {
    await tx.staffUser.update({
      where: { id: target.id },
      data: { isActive: true },
    });
    await enqueueSalesforceSync(tx, "STAFF_USER", target.id);
  });

  revalidatePath("/admin/staff");
  redirect("/admin/staff?success=staff-restored");
}

export async function updateStaffPhoto(formData: FormData) {
  await requireStaffManagement();

  const staffId = formData.get("staffId");
  const photoEntry = formData.get("photo");

  if (typeof staffId !== "string" || !staffId.trim()) {
    redirect("/admin/staff?error=staff-not-found");
  }

  if (!(photoEntry instanceof File) || photoEntry.size <= 0) {
    redirect("/admin/staff?error=missing-photo");
  }

  const target = await prisma.staffUser.findUnique({
    where: { id: staffId },
    select: { id: true, image: true },
  });

  if (!target) {
    redirect("/admin/staff?error=staff-not-found");
  }

  let newImagePath: string;
  try {
    newImagePath = await saveStaffPhoto(photoEntry);
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    if (code === "INVALID_PHOTO_TYPE") {
      redirect("/admin/staff?error=invalid-photo-type");
    }
    if (code === "INVALID_PHOTO_SIZE") {
      redirect("/admin/staff?error=invalid-photo-size");
    }
    throw error;
  }

  await prisma.$transaction(async (tx) => {
    await tx.staffUser.update({
      where: { id: target.id },
      data: { image: newImagePath },
    });
    await enqueueSalesforceSync(tx, "STAFF_USER", target.id);
  });

  if (target.image?.startsWith("/uploads/staff/") && !process.env.VERCEL) {
    const oldFilePath = path.join(process.cwd(), "public", target.image.replace(/^\//, ""));
    await unlink(oldFilePath).catch(() => undefined);
  }

  revalidatePath("/admin/staff");
  redirect("/admin/staff?success=photo-updated");
}

