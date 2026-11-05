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
  ],

  FINANCE: [
    "payment:record",
    "payment:realise",
    "refund:approve",
  ],

  ADMIN: [...permissions],
};

export function can(role: StaffRole, permission: Permission) {
  return rolePermissions[role].includes(permission);
}