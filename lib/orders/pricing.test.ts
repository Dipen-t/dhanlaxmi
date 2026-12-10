import assert from "node:assert/strict";
import test from "node:test";

import { calculateOrderTotal, calculatePlateTotal, resolveOrderTotal, calculateTotalWithExtraPlates, calculateVediTotal } from "./pricing";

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

test("final order total includes plates, extra plates and VEDI", () => {
  assert.equal(calculateOrderTotal(100, 0, 800, 50, 200), 90_000);
  assert.equal(calculateOrderTotal(100, 25, 800, 50, 200), 110_000);
  assert.equal(calculateOrderTotal(100, 25, 800), 100_000);
  assert.equal(calculateOrderTotal(100, 25, 800, 0, 0), 100_000);
});

test("extra plates never change the VEDI part of the total", () => {
  const before = calculateOrderTotal(100, 0, 800, 50, 200)!;
  const after = calculateOrderTotal(100, 10, 800, 50, 200)!;
  assert.equal(after - before, 10 * 800);
});

test("final order total rejects invalid VEDI and combined overflow", () => {
  assert.equal(calculateOrderTotal(100, 0, 800, 50, 0), null);
  assert.equal(calculateOrderTotal(100, 0, 800, -1, 200), null);
  assert.equal(calculateOrderTotal(100_000, 0, 20_000, 1, 200_000_000), null);
});

test("resolveOrderTotal includes VEDI even when the stored total is stale", () => {
  const base = { numberOfPersons: 100, extraPlates: 25, perPlateAmount: 800 };
  assert.equal(resolveOrderTotal({ ...base, totalAmount: 100_000, vediPlates: 50, vediPerPlateAmount: 200 }), 110_000);
  assert.equal(resolveOrderTotal({ ...base, totalAmount: 110_000, vediPlates: 50, vediPerPlateAmount: 200 }), 110_000);
});

test("resolveOrderTotal falls back to the stored total without a plate rate", () => {
  assert.equal(resolveOrderTotal({ totalAmount: 55_000, numberOfPersons: 100, perPlateAmount: null }), 55_000);
  assert.equal(resolveOrderTotal({ totalAmount: null, numberOfPersons: 100, perPlateAmount: null }), null);
  assert.equal(resolveOrderTotal({ totalAmount: 80_000, numberOfPersons: 100, perPlateAmount: 800 }), 80_000);
});
