import test from "node:test";
import assert from "node:assert/strict";
import { rupeesToPaise } from "../src/lib/allotment/money.ts";

test("rupees convert to exact integer paise without floating point arithmetic", () => {
  assert.equal(rupeesToPaise("100"), 10000n);
  assert.equal(rupeesToPaise("100.5"), 10050n);
  assert.equal(rupeesToPaise("0.01"), 1n);
  assert.equal(rupeesToPaise(2500), 250000n);
});

test("rupee conversion rejects malformed and over-precision amounts", () => {
  for (const value of ["", "-1", "1.001", "1.234", "abc", "1,000.00"]) {
    assert.throws(() => rupeesToPaise(value), RangeError);
  }
});
