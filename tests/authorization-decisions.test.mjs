import test from "node:test";
import assert from "node:assert/strict";
import {
  resolvePermissionDecision,
  resolveStaffPermissionDecision,
  isPermissionOverrideInScope,
  resolveProjectAccessDecision,
} from "../src/lib/authorization/decisions.ts";

test("permission DENY wins over GRANT across applicable scopes", () => {
  assert.equal(resolvePermissionDecision(false, false, ["GRANT", "DENY"]), false);
  assert.equal(resolvePermissionDecision(true, false, ["DENY", "GRANT"]), false);
});

test("permission GRANT can elevate an unprotected permission", () => {
  assert.equal(resolvePermissionDecision(false, false, ["GRANT"]), true);
});

test("permission DENY can restrict a role permission", () => {
  assert.equal(resolvePermissionDecision(true, false, ["DENY"]), false);
});

test("permission without an override falls back to role permission", () => {
  assert.equal(resolvePermissionDecision(true, false, []), true);
  assert.equal(resolvePermissionDecision(false, false, []), false);
});

test("protected permissions ignore both GRANT and DENY overrides", () => {
  assert.equal(resolvePermissionDecision(true, true, ["DENY"]), true);
  assert.equal(resolvePermissionDecision(false, true, ["GRANT"]), false);
});

test("global permission overrides apply to project checks and global checks", () => {
  assert.equal(isPermissionOverrideInScope(null), true);
  assert.equal(isPermissionOverrideInScope(null, "project-1"), true);
});

test("project-specific permission overrides apply only to the matching project", () => {
  assert.equal(isPermissionOverrideInScope("project-1", "project-1"), true);
  assert.equal(isPermissionOverrideInScope("project-1", "project-2"), false);
  assert.equal(isPermissionOverrideInScope("project-1"), false);
});

test("inactive staff never receive project access, including Admin", () => {
  assert.equal(resolveProjectAccessDecision({
    isActive: false,
    role: "ADMIN",
    hasProjectAssignment: false,
    canManageProject: false,
    hasGlobalProjectAccess: true,
    requireManage: false,
  }), false);
});

test("Admin retains global project access while active", () => {
  assert.equal(resolveProjectAccessDecision({
    isActive: true,
    role: "ADMIN",
    hasProjectAssignment: false,
    canManageProject: false,
    hasGlobalProjectAccess: false,
    requireManage: true,
  }), true);
});

test("explicit project assignment grants access", () => {
  assert.equal(resolveProjectAccessDecision({
    isActive: true,
    role: "SALES_EXECUTIVE",
    hasProjectAssignment: true,
    canManageProject: false,
    hasGlobalProjectAccess: false,
    requireManage: false,
  }), true);
});

test("global project access grants access but not project management", () => {
  const input = {
    isActive: true,
    role: "SALES_EXECUTIVE",
    hasProjectAssignment: false,
    canManageProject: false,
    hasGlobalProjectAccess: true,
  };
  assert.equal(resolveProjectAccessDecision({ ...input, requireManage: false }), true);
  assert.equal(resolveProjectAccessDecision({ ...input, requireManage: true }), false);
});

test("project manager assignment grants project management", () => {
  assert.equal(resolveProjectAccessDecision({
    isActive: true,
    role: "SALES_MANAGER",
    hasProjectAssignment: true,
    canManageProject: true,
    hasGlobalProjectAccess: false,
    requireManage: true,
  }), true);
});

test("Admin retains full permissions regardless of individual overrides", () => {
  assert.equal(resolveStaffPermissionDecision("ADMIN", true, false, ["DENY"]), true);
  assert.equal(resolveStaffPermissionDecision("ADMIN", true, true, ["DENY"]), true);
});
