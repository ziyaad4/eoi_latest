import test from "node:test";
import assert from "node:assert/strict";
import { can } from "../src/lib/permissions.ts";

test("additional role permissions are combined with the primary role", () => {
  const financeAndGre = ["FINANCE", "GRE"];
  assert.equal(can(financeAndGre, "payment:realise"), true);
  assert.equal(can(financeAndGre, "customer:tag"), true);
  assert.equal(can(financeAndGre, "enquiry:create"), true);
  assert.equal(can(financeAndGre, "allotment:manage"), false);
});

test("additional role permissions do not silently become Admin permissions", () => {
  const financeAndSales = ["FINANCE", "SALES_EXECUTIVE"];
  assert.equal(can(financeAndSales, "staff:manage"), false);
  assert.equal(can(financeAndSales, "settings:manage"), false);
  assert.equal(can(financeAndSales, "payment:realise"), true);
});
