import { prisma } from "@/src/lib/prisma";
import { upsertSalesforceRecord } from "./upsert-helper";

function resolvePublicImageUrl(image: string | null): string | null {
  if (!image) return null;
  if (/^https?:\/\//i.test(image)) return image.slice(0, 255);
  const baseUrl = (
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.BETTER_AUTH_URL ||
    "http://localhost:3000"
  ).replace(/\/+$/, "");
  return `${baseUrl}${image.startsWith("/") ? "" : "/"}${image}`.slice(0, 255);
}

export async function syncStaffUserRecord(staffId: string): Promise<void> {
  const staff = await prisma.staffUser.findUnique({
    where: { id: staffId },
    select: {
      id: true,
      fullName: true,
      authEmail: true,
      emailVerified: true,
      image: true,
      phoneNumber: true,
      phoneNumberVerified: true,
      role: true,
      isActive: true,
      additionalRoles: { select: { role: true } },
      globalProjectAccess: { select: { id: true } },
      projectAccess: { select: { project: { select: { code: true, name: true } } } },
    },
  });
  if (!staff) throw new Error("Local staff user record was not found.");

  const extraRoles = staff.additionalRoles.map((r) => r.role).join(", ");
  const projectsSummary = staff.globalProjectAccess
    ? "ALL_PROJECTS (Global Access)"
    : staff.projectAccess.map((p) => `${p.project.code} - ${p.project.name}`).join("; ");

  await upsertSalesforceRecord("Staff_User__c", "Staff_ID__c", staff.id, {
    Name: staff.fullName || staff.authEmail,
    Staff_ID__c: staff.id,
    Email__c: staff.authEmail,
    Email_Verified__c: staff.emailVerified,
    Phone__c: staff.phoneNumber ?? null,
    Phone_Verified__c: staff.phoneNumberVerified,
    Image_URL__c: resolvePublicImageUrl(staff.image),
    Role__c: staff.role,
    Additional_Roles__c: extraRoles || null,
    Assigned_Projects__c: projectsSummary || null,
    Is_Active__c: staff.isActive,
  });
}
