import type { StaffRole } from "../generated/prisma/client";

export const permissions = [
  "enquiry:create",
  "enquiry:read:own",
  "enquiry:read:team",
  "eoi:create",
  "eoi:read:own",
  "eoi:read:team",
  "inventory:hold",
  "inventory:manage",
  "inventory:approve:extended-hold",
  "payment:record",
  "payment:realise",
  "refund:approve",
  "approval:request",
  "approval:decide",
  "staff:manage",
  "settings:manage",
  "locations:manage",
  "audit:read",
  "customer:tag",
  "allotment:read",
  "allotment:manage",
  "allotment:hold",
  "allotment:hold:extended",
  "allotment:hold:manage",
  "cost-sheet:manage",
  "booking:approve:below-threshold",
  "unit:release:failed",
  "payment:verify:offer",
  "project-settings:manage",
  "audit:read:project",
  "kyc:manual:review",
] as const;

export type Permission = (typeof permissions)[number];

const rolePermissions: Record<StaffRole, Permission[]> = {
  GRE: [
    "enquiry:create",
    "enquiry:read:own",
    "customer:tag",
  ],

  SALES_EXECUTIVE: [
    "enquiry:create",
    "enquiry:read:own",
    "eoi:create",
    "eoi:read:own",
    "inventory:hold",
    "payment:record",
    "approval:request",
  ],

  SALES_MANAGER: [
    "enquiry:create",
    "enquiry:read:own",
    "enquiry:read:team",
    "eoi:create",
    "eoi:read:own",
    "eoi:read:team",
    "inventory:hold",
    "payment:record",
    "approval:request",
    "approval:decide",
    "allotment:read",
    "allotment:manage",
    "allotment:hold",
    "cost-sheet:manage",
  ],

  SITE_HEAD: [
    "inventory:approve:extended-hold",
    "allotment:read",
    "allotment:hold:extended",
    "allotment:hold:manage",
    "booking:approve:below-threshold",
    "unit:release:failed",
    "approval:decide",
    "kyc:manual:review",
  ],

  RSH: [
    "allotment:read",
    "allotment:hold:extended",
    "allotment:hold:manage",
    "booking:approve:below-threshold",
    "unit:release:failed",
    "approval:decide",
    "kyc:manual:review",
  ],

  FINANCE: [
    "payment:record",
    "payment:realise",
    "payment:verify:offer",
    "refund:approve",
  ],

  ADMIN: [...permissions],
};

export function can(role: StaffRole | readonly StaffRole[], permission: Permission) {
  const roles: readonly StaffRole[] = Array.isArray(role) ? role as readonly StaffRole[] : [role as StaffRole];
  return roles.some((item) => rolePermissions[item].includes(permission));
}

export function hasStaffRole(
  staff: { role: StaffRole; roles?: readonly StaffRole[] },
  role: StaffRole,
) {
  return staff.role === role || (staff.roles?.includes(role) ?? false);
}