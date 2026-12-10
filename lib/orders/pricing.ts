const POSTGRES_INTEGER_MAX = 2_147_483_647;

export function calculatePlateTotal(plates: number, perPlateAmount: number) {
  if (!Number.isInteger(plates) || plates < 1 || plates > 100_000) {
    return null;
  }

  if (
    !Number.isInteger(perPlateAmount) ||
    perPlateAmount < 1 ||
    perPlateAmount > POSTGRES_INTEGER_MAX
  ) {
    return null;
  }

  const total = plates * perPlateAmount;
  return Number.isSafeInteger(total) && total <= POSTGRES_INTEGER_MAX
    ? total
    : null;
}

export function calculateTotalWithExtraPlates(
  originalPlates: number,
  extraPlates: number,
  perPlateAmount: number,
) {
  if (!Number.isInteger(extraPlates) || extraPlates < 0) return null;
  return calculatePlateTotal(originalPlates + extraPlates, perPlateAmount);
}

/**
 * Final order amount = (original + extra plates) × per-plate amount + VEDI plates × VEDI rate.
 * Extra plates only affect the regular plate part; VEDI is a separate fixed line.
 */
export function calculateOrderTotal(
  originalPlates: number,
  extraPlates: number,
  perPlateAmount: number,
  vediPlates = 0,
  vediPerPlateAmount = 0,
) {
  const plateTotal = calculateTotalWithExtraPlates(originalPlates, extraPlates, perPlateAmount);
  const vediTotal = calculateVediTotal(vediPlates, vediPerPlateAmount);
  if (plateTotal === null || vediTotal === null) return null;
  const total = plateTotal + vediTotal;
  return Number.isSafeInteger(total) && total <= POSTGRES_INTEGER_MAX ? total : null;
}

export function calculateVediTotal(plates: number, rate: number) {
  if (!Number.isInteger(plates) || plates < 0 || plates > 100_000 ||
      !Number.isInteger(rate) || rate < 0 || rate > POSTGRES_INTEGER_MAX) return null;
  return plates === 0 ? 0 : calculatePlateTotal(plates, rate);
}

/**
 * Order amount to use everywhere money is reported (reports, finance, lists).
 * Recomputed from plates + extra plates + VEDI so it stays correct even if the
 * stored total_amount is stale; falls back to the stored total when the rate is missing.
 */
export function resolveOrderTotal(order: {
  totalAmount: number | null;
  numberOfPersons: number;
  extraPlates?: number | null;
  perPlateAmount: number | null;
  vediPlates?: number | null;
  vediPerPlateAmount?: number | null;
}) {
  if (order.perPlateAmount) {
    const computed = calculateOrderTotal(
      order.numberOfPersons,
      order.extraPlates ?? 0,
      order.perPlateAmount,
      order.vediPlates ?? 0,
      order.vediPerPlateAmount ?? 0,
    );
    if (computed !== null) return computed;
  }
  return order.totalAmount;
}
