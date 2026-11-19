export type PermissionOverrideEffect = "GRANT" | "DENY";

export function resolvePermissionDecision(
  basePermission: boolean,
  protectedPermission: boolean,
  effects: readonly PermissionOverrideEffect[],
): boolean {
  if (protectedPermission) return basePermission;
  if (effects.includes("DENY")) return false;
  if (effects.includes("GRANT")) return true;
  return basePermission;
}

export function resolveStaffPermissionDecision(
  role: string,
  basePermission: boolean,
  protectedPermission: boolean,
  effects: readonly PermissionOverrideEffect[],
): boolean {
  if (role === "ADMIN") return true;
  return resolvePermissionDecision(basePermission, protectedPermission, effects);
}

export function isPermissionOverrideInScope(
  overrideProjectId: string | null,
  requestedProjectId?: string,
): boolean {
  if (!requestedProjectId) return overrideProjectId === null;
  return overrideProjectId === null || overrideProjectId === requestedProjectId;
}

export type ProjectAccessDecisionInput = {
  isActive: boolean;
  role: string;
  hasProjectAssignment: boolean;
  canManageProject: boolean;
  hasGlobalProjectAccess: boolean;
  requireManage: boolean;
};

export function resolveProjectAccessDecision({
  isActive,
  role,
  hasProjectAssignment,
  canManageProject,
  hasGlobalProjectAccess,
  requireManage,
}: ProjectAccessDecisionInput): boolean {
  if (!isActive) return false;
  if (role === "ADMIN") return true;
  if (requireManage) return hasProjectAssignment && canManageProject;
  return hasProjectAssignment || hasGlobalProjectAccess;
}
