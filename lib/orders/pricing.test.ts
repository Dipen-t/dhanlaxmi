import assert from "node:assert/strict";
import test from "node:test";

import { calculatePlateTotal, calculateTotalWithExtraPlates, calculateVediTotal } from "./pricing";

test("calculates the order amount from plates and the per-plate rate", () => {
  assert.equal(calculatePlateTotal(500, 800), 400_000);
});

test("rejects invalid and database-overflowing amounts", () => {
  assert.equal(calculatePlateTotal(0, 800), null);
  assert.equal(calculatePlateTotal(500, 0), null);
  assert.equal(calculatePlateTotal(100_000, 100_000), null);
});

test("adds extra plates to the original order total", () => {
  assert.equal(calculateTotalWithExtraPlates(100, 25, 800), 100_000);
});

test("rejects negative or overflowing extra plate totals", () => {
  assert.equal(calculateTotalWithExtraPlates(100, -1, 800), null);
  assert.equal(calculateTotalWithExtraPlates(100_000, 1, 800), null);
});

test("VEDI total is separate from regular and extra plate totals", () => {
  assert.equal(calculateVediTotal(50, 200), 10_000);
  assert.equal(calculateTotalWithExtraPlates(100, 0, 800), 80_000);
  assert.equal(calculateTotalWithExtraPlates(100, 25, 800), 100_000);
  assert.equal(calculateVediTotal(0, 0), 0);
  assert.equal(calculateVediTotal(0, 200), 0);
});

test("VEDI rejects missing rates, invalid quantities and database overflow", () => {
  for (const [plates, rate] of [[50, 0], [-1, 200], [1.5, 200], [100001, 1], [1, -1], [1, 1.5], [NaN, 200], [100_000, 100_000]]) {
    assert.equal(calculateVediTotal(plates, rate), null);
  }
});
