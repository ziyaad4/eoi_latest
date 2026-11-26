import test from "node:test";
import assert from "node:assert/strict";
const { classifyRefreshHttpFailure, refreshFailureMessage } = await import("../src/lib/integrations/salesforce/refresh-failure.ts");

test("invalid refresh credentials require reconnection", () => {
  for (const status of [400, 401]) {
    assert.equal(classifyRefreshHttpFailure(status), "reauthorize");
    assert.match(refreshFailureMessage(status), /Reconnect Salesforce/);
  }
});

test("transient and unexpected HTTP failures preserve connection for retry", () => {
  for (const status of [403, 408, 429, 500, 502, 503, 504]) {
    assert.equal(classifyRefreshHttpFailure(status), "retry");
    assert.match(refreshFailureMessage(status), /Retry later/);
  }
});

test("failure messages expose only HTTP status, not provider payload", () => {
  const message = refreshFailureMessage(400);
  assert.doesNotMatch(message, /invalid_grant|refresh_token|access_token|client_secret/i);
});
