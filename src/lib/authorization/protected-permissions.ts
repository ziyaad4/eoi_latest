import type { Permission } from "@/src/lib/permissions";

export const protectedPermissions = [
  "payment:realise",
  "payment:verify:offer",
  "refund:approve",
  "approval:decide",
  "inventory:approve:extended-hold",
  "allotment:hold:extended",
  "allotment:hold:manage",
  "booking:approve:below-threshold",
  "unit:release:failed",
  "kyc:manual:review",
  "customer:tag",
  "staff:manage",
  "settings:manage",
  "project-settings:manage",
] as const satisfies readonly Permission[];

export function isProtectedPermission(
  permission: Permission
): boolean {
  return (protectedPermissions as readonly Permission[]).includes(permission);
}
