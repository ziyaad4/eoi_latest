"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentStaff } from "@/src/lib/current-staff";
import { prisma } from "@/src/lib/prisma";

async function requireAdmin() {
  const staff = await getCurrentStaff();
  if (!staff || staff.role !== "ADMIN") throw new Error("FORBIDDEN");
  return staff;
}

function text(form: FormData, key: string, max = 191) {
  const value = form.get(key);
  if (typeof value !== "string") return "";
  return value.trim().slice(0, max);
}

function percentBps(form: FormData, key: string, fallback: number) {
  const raw = form.get(key);
  const value = raw === null || raw === "" ? fallback / 100 : Number(raw);
  if (!Number.isFinite(value) || value < 0 || value > 100) throw new Error("INVALID_PERCENT");
  return Math.round(value * 100);
}

function rupeesToPaise(raw: string) {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(raw.trim());
  if (!match) throw new Error("INVALID_AMOUNT");
  return BigInt(match[1]) * 100n + BigInt((match[2] ?? "").padEnd(2, "0"));
}

function optionalDate(raw: string) {
  if (!raw) return null;
  const value = new Date(raw);
  if (Number.isNaN(value.getTime())) throw new Error("INVALID_DATE");
  return value;
}

async function saveAllotmentSettingsInternal(projectId: string, form: FormData) {
  const staff = await requireAdmin();
  const phase = text(form, "phase", 10);
  if (phase !== "EOI" && phase !== "DIRECT") throw new Error("INVALID_PHASE");
  const below = percentBps(form, "belowThresholdPercent", 500);
  const auto = percentBps(form, "autoProceedPercent", 1_000);
  const closedWon = percentBps(form, "closedWonPercent", 500);
  const bookingDefault = percentBps(form, "defaultBookingPercent", 1_000);
  if (auto <= below || closedWon <= 0 || bookingDefault <= 0) throw new Error("INVALID_THRESHOLDS");

  const startAt = optionalDate(text(form, "allotmentStartAt", 40));
  const endAt = optionalDate(text(form, "allotmentEndAt", 40));
  const directSwitchAt = optionalDate(text(form, "directSwitchAt", 40));
  if (startAt && endAt && endAt <= startAt) throw new Error("INVALID_DATE_RANGE");

  const discussionHoldMinutes = Number(text(form, "discussionHoldMinutes", 8) || 30);
  const salesManagerHoldMaxMinutes = Number(text(form, "salesManagerHoldMaxMinutes", 8) || 4320);
  const bookingLinkValidityMinutes = Number(text(form, "bookingLinkValidityMinutes", 8) || 4320);
  const paymentLinkValidityMinutes = Number(text(form, "paymentLinkValidityMinutes", 8) || 30);
  const otpValiditySeconds = Number(text(form, "otpValiditySeconds", 8) || 600);
  const otpMaxAttempts = Number(text(form, "otpMaxAttempts", 4) || 3);
  if (![discussionHoldMinutes, salesManagerHoldMaxMinutes, bookingLinkValidityMinutes, paymentLinkValidityMinutes, otpValiditySeconds, otpMaxAttempts].every(Number.isInteger) ||
      discussionHoldMinutes < 1 || salesManagerHoldMaxMinutes < discussionHoldMinutes ||
      bookingLinkValidityMinutes < 5 || paymentLinkValidityMinutes < 1 || otpValiditySeconds < 60 ||
      otpMaxAttempts < 1 || otpMaxAttempts > 10) throw new Error("INVALID_DURATIONS");

  const reminderCadenceHours = text(form, "reminderCadenceHours", 100).split(",").map((value) => Number(value.trim())).filter((value) => Number.isInteger(value) && value > 0).slice(0, 5);
  const termsVersion = text(form, "termsVersion", 64) || null;
  const termsContent = text(form, "termsContent", 20_000) || null;
  if ((termsVersion && !termsContent) || (!termsVersion && termsContent)) throw new Error("TERMS_VERSION_CONTENT_REQUIRED");

  await prisma.$transaction(async (tx) => {
    await tx.projectSettings.upsert({
      where: { projectId },
      create: {
        projectId,
        phase,
        allotmentStartAt: startAt,
        allotmentEndAt: endAt,
        directSwitchAt,
        discussionHoldMinutes,
        salesManagerHoldMaxMinutes,
        defaultBookingPercentBasisPoints: bookingDefault,
        belowThresholdPercentBasisPoints: below,
        autoProceedPercentBasisPoints: auto,
        closedWonPercentBasisPoints: closedWon,
        bookingLinkValidityMinutes,
        paymentLinkValidityMinutes,
        otpValiditySeconds,
        otpMaxAttempts,
        reminderCadenceHours,
        inventoryOpen: form.get("inventoryOpen") === "on",
        termsVersion,
        termsContent,
        updatedById: staff.id,
      },
      update: {
        phase,
        allotmentStartAt: startAt,
        allotmentEndAt: endAt,
        directSwitchAt,
        discussionHoldMinutes,
        salesManagerHoldMaxMinutes,
        defaultBookingPercentBasisPoints: bookingDefault,
        belowThresholdPercentBasisPoints: below,
        autoProceedPercentBasisPoints: auto,
        closedWonPercentBasisPoints: closedWon,
        bookingLinkValidityMinutes,
        paymentLinkValidityMinutes,
        otpValiditySeconds,
        otpMaxAttempts,
        reminderCadenceHours,
        inventoryOpen: form.get("inventoryOpen") === "on",
        termsVersion,
        termsContent,
        updatedById: staff.id,
      },
    });
    await tx.auditLog.create({
      data: {
        projectId,
        actorId: staff.id,
        action: "PROJECT_ALLOTMENT_SETTINGS_UPDATED",
        entityType: "ProjectSettings",
        entityId: projectId,
        after: {
          phase, discussionHoldMinutes, salesManagerHoldMaxMinutes,
          defaultBookingPercentBasisPoints: bookingDefault,
          belowThresholdPercentBasisPoints: below,
          autoProceedPercentBasisPoints: auto,
          closedWonPercentBasisPoints: closedWon,
          inventoryOpen: form.get("inventoryOpen") === "on",
          termsVersion,
        },
      },
    });
  });
  revalidatePath("/admin/allotment");
}

export async function saveAllotmentSettings(projectId: string, form: FormData) {
  try {
    await saveAllotmentSettingsInternal(projectId, form);
  } catch (error) {
    const message = error instanceof Error ? error.message : "UNKNOWN_ERROR";
    redirect(`/admin/allotment?projectId=${encodeURIComponent(projectId)}&settingsError=${encodeURIComponent(message)}`);
  }
  redirect(`/admin/allotment?projectId=${encodeURIComponent(projectId)}&settingsSaved=1`);
}

export async function saveProjectStaffAccess(projectId: string, form: FormData) {
  const staff = await requireAdmin();
  const staffId = text(form, "staffId", 191);
  const target = await prisma.staffUser.findUnique({ where: { id: staffId }, select: { id: true, role: true } });
  if (!target || target.role === "ADMIN" || target.role === "GRE" || target.role === "SALES_EXECUTIVE") throw new Error("INVALID_PROJECT_ROLE");
  const canManage = target.role === "SALES_MANAGER" && form.get("canManage") === "on";
  const mapping = await prisma.projectStaffAccess.upsert({
    where: { projectId_staffId: { projectId, staffId } },
    create: { projectId, staffId, canManage },
    update: { canManage },
  });
  await prisma.auditLog.create({
    data: {
      projectId, actorId: staff.id, action: "PROJECT_STAFF_ACCESS_UPDATED",
      entityType: "ProjectStaffAccess", entityId: mapping.id,
      after: { staffId, role: target.role, canManage },
    },
  });
  revalidatePath("/admin/allotment");
}

export async function saveProjectCharge(projectId: string, form: FormData) {
  const staff = await requireAdmin();
  const code = text(form, "code", 64).toUpperCase().replace(/[^A-Z0-9_-]/g, "");
  const label = text(form, "label");
  const amount = text(form, "amount", 32);
  const percent = text(form, "percent", 16);
  if (!code || !label || Boolean(amount) === Boolean(percent)) throw new Error("INVALID_CHARGE");
  const data = amount
    ? { amountPaise: rupeesToPaise(amount), percentBasisPoints: null }
    : { amountPaise: null, percentBasisPoints: percentBps(form, "percent", 0) };
  const record = await prisma.projectCharge.upsert({
    where: { projectId_code: { projectId, code } },
    create: { projectId, code, label, description: text(form, "description", 500) || null, ...data },
    update: { label, description: text(form, "description", 500) || null, ...data, isActive: true },
  });
  await prisma.auditLog.create({ data: { projectId, actorId: staff.id, action: "PROJECT_CHARGE_UPDATED", entityType: "ProjectCharge", entityId: record.id, after: { code, label } } });
  revalidatePath("/admin/allotment");
}

export async function saveDiscountOption(projectId: string, form: FormData) {
  const staff = await requireAdmin();
  const name = text(form, "name");
  const amount = text(form, "amount", 32);
  const percent = text(form, "percent", 16);
  if (!name || Boolean(amount) === Boolean(percent)) throw new Error("INVALID_DISCOUNT");
  const data = amount
    ? { amountPaise: rupeesToPaise(amount), percentBps: null }
    : { amountPaise: null, percentBps: percentBps(form, "percent", 0) };
  const record = await prisma.discountOption.create({
    data: { projectId, name, description: text(form, "description", 500) || null, ...data },
  });
  await prisma.auditLog.create({ data: { projectId, actorId: staff.id, action: "DISCOUNT_OPTION_CREATED", entityType: "DiscountOption", entityId: record.id, after: { name } } });
  revalidatePath("/admin/allotment");
}

export async function savePaymentPlan(projectId: string, form: FormData) {
  const staff = await requireAdmin();
  const name = text(form, "name");
  let milestones: unknown;
  try { milestones = JSON.parse(text(form, "milestones", 10_000)); } catch { throw new Error("INVALID_MILESTONES"); }
  if (!name || !Array.isArray(milestones) || milestones.length === 0 || milestones.length > 20) throw new Error("INVALID_MILESTONES");
  const record = await prisma.projectPaymentPlan.create({
    data: { projectId, name, description: text(form, "description", 1_000) || null, milestones: milestones as object[] },
  });
  await prisma.auditLog.create({ data: { projectId, actorId: staff.id, action: "PAYMENT_PLAN_CREATED", entityType: "ProjectPaymentPlan", entityId: record.id, after: { name, milestones } } });
  revalidatePath("/admin/allotment");
}

export async function savePromoCode(projectId: string, form: FormData) {
  const staff = await requireAdmin();
  const code = text(form, "code", 64).toUpperCase();
  const description = text(form, "description", 500) || null;
  const amount = text(form, "amount", 32);
  const percent = text(form, "percent", 16);
  if (!code || Boolean(amount) === Boolean(percent)) throw new Error("INVALID_PROMO");
  const maxRedemptionsRaw = text(form, "maxRedemptions", 10);
  const maxRedemptions = maxRedemptionsRaw ? Number(maxRedemptionsRaw) : null;
  if (maxRedemptions !== null && (!Number.isInteger(maxRedemptions) || maxRedemptions < 1)) throw new Error("INVALID_PROMO");
  const data = amount
    ? { discountAmountPaise: rupeesToPaise(amount), discountPercentBps: null }
    : { discountAmountPaise: null, discountPercentBps: percentBps(form, "percent", 0) };
  const record = await prisma.promoCode.upsert({
    where: { projectId_code: { projectId, code } },
    create: { projectId, code, description, maxRedemptions, ...data },
    update: { description, maxRedemptions, ...data, isActive: true },
  });
  await prisma.auditLog.create({ data: { projectId, actorId: staff.id, action: "PROMO_CODE_UPDATED", entityType: "PromoCode", entityId: record.id, after: { code } } });
  revalidatePath("/admin/allotment");
}
