import { formatEventTime } from "./event-time";
import { expandVendorAllocations, type VendorAllocation } from "./vendor-allocations";

export function vendorScheduleLabel(date: string, timing: string) {
  return `${date.split("-").reverse().join("/")} at ${formatEventTime(timing)}`;
}

/** One WhatsApp group per vendor — all their items combined, regardless of timing. */
export function groupMaterialsByVendorTiming<T extends { vendorId?: number | null; timing?: string | null; unitQty?: string; vendorAllocations?: VendorAllocation[] | null }>(
  materials: T[],
  mealType: string,
) {
  const groups = new Map<number, { vendorId: number; timing: string; items: T[] }>();
  for (const item of expandVendorAllocations(materials)) {
    if (!item.vendorId) continue;
    if (item.unitQty !== undefined && !(Number(item.unitQty) > 0)) continue;
    const group = groups.get(item.vendorId);
    if (group) group.items.push(item);
    else groups.set(item.vendorId, { vendorId: item.vendorId, timing: mealType, items: [item] });
  }
  return [...groups.values()];
}
