import test from "node:test";
import assert from "node:assert/strict";
import { isAuthorizedCronRequest } from "../src/lib/allotment/cron-auth.ts";

test("cron dispatcher requires a configured secret and authorization header", () => {
  assert.equal(isAuthorizedCronRequest(null, "a-long-secret-value"), false);
  assert.equal(isAuthorizedCronRequest("Bearer a-long-secret-value", undefined), false);
  assert.equal(isAuthorizedCronRequest("Bearer ", "a-long-secret-value"), false);
  assert.equal(isAuthorizedCronRequest("a-long-secret-value", "a-long-secret-value"), false);
});

test("cron dispatcher accepts a matching Bearer token case-insensitively", () => {
  assert.equal(isAuthorizedCronRequest("Bearer a-long-secret-value", "a-long-secret-value"), true);
  assert.equal(isAuthorizedCronRequest("bearer a-long-secret-value", "a-long-secret-value"), true);
  assert.equal(isAuthorizedCronRequest("  Bearer a-long-secret-value  ", "a-long-secret-value"), true);
});

test("cron dispatcher rejects wrong and length-mismatched secrets", () => {
  assert.equal(isAuthorizedCronRequest("Bearer wrong-secret", "a-long-secret-value"), false);
  assert.equal(isAuthorizedCronRequest("Bearer a-long-secret", "a-long-secret-value"), false);
});
