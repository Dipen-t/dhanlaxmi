export type VendorAllocation = { vendorId: number; unitQty: string; vendorName?: string };

export function normalizeMaterialUnit(unit: string): string {
  return /^persons?$/i.test(unit.trim()) ? "boys" : unit;
}

export function allocationTotal(allocations: VendorAllocation[]): string {
  return String(allocations.reduce((sum, item) => sum + Math.round(Number(item.unitQty) * 1000), 0) / 1000);
}

export function normalizeAllocations(value: unknown): VendorAllocation[] {
  if (value == null) return [];
  if (!Array.isArray(value) || value.length > 1000) throw new Error("Invalid vendor quantities.");
  const ids = new Set<number>();
  return value.flatMap(item => {
    if (!item || !Number.isSafeInteger(item.vendorId) || item.vendorId <= 0 || ids.has(item.vendorId)) throw new Error("Choose each vendor only once per kitchen item.");
    const quantity = String(item.unitQty).trim();
    if (!/^\d+(?:\.\d{1,3})?$/.test(quantity) || Number(quantity) > 1000000000) throw new Error("Enter a non-negative quantity for each selected vendor (up to three decimal places).");
    ids.add(item.vendorId);
    return Number(quantity) === 0 ? [] : [{ vendorId: item.vendorId, unitQty: String(Number(quantity)) }];
  });
}

export function expandVendorAllocations<T extends { vendorId?: number | null; unitQty?: string; vendorAllocations?: VendorAllocation[] | null }>(materials: T[]): T[] {
  return materials.flatMap(item => item.vendorAllocations?.length
    ? item.vendorAllocations.map(allocation => ({ ...item, vendorId: allocation.vendorId, unitQty: allocation.unitQty, vendorAllocations: undefined }))
    : [item]);
}
