
import test from "node:test";
import assert from "node:assert/strict";
import dotenv from "dotenv";

dotenv.config({ path: ".env.local" });

const { encryptToken, decryptToken } = await import(
  "../src/lib/integrations/salesforce/encryption.ts"
);

test("Salesforce token encrypts and decrypts correctly", () => {
  const original = "test-access-token-12345";

  const encrypted = encryptToken(original);
  const decrypted = decryptToken(encrypted);

  assert.notEqual(encrypted, original);
  assert.equal(decrypted, original);
});

test("encrypted token uses the expected versioned format", () => {
  const encrypted = encryptToken("test-token");
  const parts = encrypted.split(":");

  assert.equal(parts.length, 4);
  assert.equal(parts[0], "v1");
});

test("tampered encrypted token is rejected", () => {
  const encrypted = encryptToken("test-token");
  const parts = encrypted.split(":");

  // Modify the authentication tag without exposing the token.
  const tag = Buffer.from(parts[2], "base64");
  tag[0] ^= 1;
  parts[2] = tag.toString("base64");

  assert.throws(() => decryptToken(parts.join(":")));
});
