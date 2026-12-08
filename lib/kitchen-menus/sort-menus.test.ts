import assert from "node:assert/strict";
import { test } from "node:test";
import { kitchenMenuNameDate, sortKitchenMenus } from "./sort-menus";

test("names from the screenshot sort by calendar day rather than alphabetical digits", () => {
  const menus = ["1-12 Mohan meadows", "10-12 Mohan meadows", "10-12 shangrila resort", "2-12 Regency garden", "26-11 Prabhat garden", "26-11 antilla"].map((name, id) => ({ id, name }));
  const before = structuredClone(menus);
  assert.deepEqual(sortKitchenMenus(menus, 2026).map(menu => menu.name), ["26-11 antilla", "26-11 Prabhat garden", "1-12 Mohan meadows", "2-12 Regency garden", "10-12 Mohan meadows", "10-12 shangrila resort"]);
  assert.deepEqual(menus, before, "listing must not mutate saved names or input order");
});

test("explicit two/four-digit years sort correctly and missing years use the current year", () => {
  assert.equal(kitchenMenuNameDate("01-12-26 Any name here", 2027), 20261201);
  assert.equal(kitchenMenuNameDate("01-12-2027 Any name here", 2026), 20271201);
  assert.equal(kitchenMenuNameDate("01-12 Any name here", 2026), 20261201);
  assert.equal(kitchenMenuNameDate("01-12 Any name here", 2027), 20271201);
  const names = ["02-01-27 Venue", "31-12-26 Venue", "01-01 Venue"];
  assert.deepEqual(sortKitchenMenus(names.map((name, id) => ({ id, name })), 2027).map(menu => menu.name), ["31-12-26 Venue", "01-01 Venue", "02-01-27 Venue"]);
});

test("invalid dates are rejected; the name date takes precedence over the separate event date", () => {
  for (const name of ["31-02 Bad", "29-02-26 Bad", "00-12 Bad", "10-13 Bad", "12-12-2 Bad", "Wedding menu", "Venue 10-12"]) assert.equal(kitchenMenuNameDate(name, 2026), null, name);
  assert.equal(kitchenMenuNameDate("29-02-24 Leap day", 2026), 20240229);
  const menus = [{ id: 1, name: "10-12 Name date wins", date: new Date("2026-01-01T00:00:00Z") }, { id: 2, name: "2-12 Venue" }];
  assert.deepEqual(sortKitchenMenus(menus, 2026).map(menu => menu.id), [2, 1]);
});

test("same-day menus use delivery time and undated menus stay after dated menus", () => {
  const menus = [
    { id: 1, name: "10-12 Same venue", deliveryTime: "21:00" },
    { id: 2, name: "10-12 Same venue", deliveryTime: "13:00" },
    { id: 3, name: "Untitled", date: null },
    { id: 4, name: "No prefix", date: new Date("2026-12-09T00:00:00Z") },
    { id: 5, name: "10-12 Same venue" },
  ];
  assert.deepEqual(sortKitchenMenus(menus, 2026).map(menu => menu.id), [4, 2, 1, 5, 3]);
  assert.deepEqual(sortKitchenMenus([], 2026), []);
});
