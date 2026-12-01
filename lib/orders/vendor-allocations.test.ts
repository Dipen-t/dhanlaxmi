import assert from "node:assert/strict";
import { test } from "node:test";
import { allocationTotal, expandVendorAllocations, normalizeAllocations } from "./vendor-allocations";
import { planVendorChanges, vendorTemplateParams, type NotificationOrder } from "./notification-plan";
import { groupMaterialsByVendorTiming } from "./vendor-timing";

const item = { rawMaterialId: 1, vendorId: 10, unitQty: "7", unitName: "persons", vendorAllocations: [{ vendorId: 10, unitQty: "2" }, { vendorId: 20, unitQty: "5" }] };
const order: NotificationOrder = { id: 1, date: "2026-12-01", venue: "Test", mealType: "dinner", numberOfPersons: 100, extraPlates: 0, customerName: null, customerPhone: null, menuDishes: [], rawMaterials: [item] };

test("split quantities add correctly and each vendor receives only their own share", () => {
  assert.equal(allocationTotal(item.vendorAllocations), "7");
  assert.equal(allocationTotal([{ vendorId: 1, unitQty: "0.1" }, { vendorId: 2, unitQty: "0.2" }]), "0.3");
  const groups = groupMaterialsByVendorTiming([item], "dinner");
  assert.deepEqual(groups.map(group => [group.vendorId, group.items[0].unitQty]), [[10, "2"], [20, "5"]]);
  assert.equal(vendorTemplateParams(order, "dinner", groups[0].items, new Map([[1, "Waiter supply"]]), order.venue, false)[2], "1) Waiter supply: 2 persons");
  assert.equal(vendorTemplateParams(order, "dinner", groups[1].items, new Map([[1, "Waiter supply"]]), order.venue, false)[2], "1) Waiter supply: 5 persons");
  assert.equal(expandVendorAllocations([item]).length, 2);
});

test("edits preserve the existing vendor update policy and removals keep the correct vendor", () => {
  const edited = { ...order, rawMaterials: [{ ...item, unitQty: "8", vendorAllocations: [{ vendorId: 10, unitQty: "2" }, { vendorId: 20, unitQty: "6" }] }] };
  assert.deepEqual(planVendorChanges(order, edited).updates.map(group => [group.vendorId, group.items[0].unitQty]), [[10, "2"], [20, "6"]]);
  const removed = { ...order, rawMaterials: [{ ...item, unitQty: "2", vendorAllocations: [{ vendorId: 10, unitQty: "2" }] }] };
  assert.deepEqual(planVendorChanges(order, removed).removed.map(group => group.vendorId), [20]);
  assert.deepEqual(planVendorChanges(order, { ...order, rawMaterials: [{ ...item, vendorAllocations: [...item.vendorAllocations].reverse() }] }), { updates: [], removed: [] });
});

test("legacy single-vendor orders remain valid and malformed splits are rejected", () => {
  const legacy = { rawMaterialId: 1, unitQty: "7", vendorId: 10 };
  assert.deepEqual(expandVendorAllocations([legacy]), [legacy]);
  assert.deepEqual(normalizeAllocations(null), []);
  for (const values of [[{ vendorId: 1, unitQty: "0" }], [{ vendorId: 1, unitQty: "-1" }], [{ vendorId: 1, unitQty: "NaN" }], [{ vendorId: 1, unitQty: "0.0001" }], [{ vendorId: 1, unitQty: "2" }, { vendorId: 1, unitQty: "5" }]]) assert.throws(() => normalizeAllocations(values));
});
