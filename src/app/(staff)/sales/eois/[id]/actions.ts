"use server";

import { randomBytes } from "node:crypto";
import { redirect } from "next/navigation";
import { getCurrentStaff } from "../../../../../lib/current-staff";
import { can } from "../../../../../lib/permissions";
import { prisma } from "../../../../../lib/prisma";

export async function generateCustomerEoiLink(formData: FormData) {
  const staff = await getCurrentStaff();
  if (!staff || (!can(staff.role, "eoi:read:own") && !can(staff.role, "eoi:read:team"))) {
    throw new Error("You do not have permission to generate customer EOI links.");
  }
  const eoiId = formData.get("eoiId");
  if (typeof eoiId !== "string" || !eoiId.trim()) redirect("/sales/eois?error=invalid-eoi");

  const eoi = await prisma.eOI.findUnique({
    where: { id: eoiId.trim() },
    select: { id: true, createdById: true, customerFormToken: true, status: true },
  });
  if (!eoi || (!can(staff.role, "eoi:read:team") && eoi.createdById !== staff.id)) {
    redirect("/sales/eois?error=eoi-not-found");
  }
  if (eoi.status === "CANCELLED") redirect(`/sales/eois/${eoi.id}?error=eoi-cancelled`);

  if (!eoi.customerFormToken) {
    const token = randomBytes(32).toString("hex");
    await prisma.eOI.updateMany({
      where: { id: eoi.id, customerFormToken: null },
      data: { customerFormToken: token },
    });
  }
  redirect(`/sales/eois/${eoi.id}?formLink=1`);
}
