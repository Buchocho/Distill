/**
 * Receipt lines with a quantity: whether a line can be split, how its price and discount are
 * divided when it is, and how its quantity is shown.
 *
 * Why it matters: one line on a receipt can hold units that belong to different people, for
 * example 3 bags of rice where 2 are one person's and 1 is shared, or 2 bags for a neighbour on
 * OndeVai and 1 for the household. Splitting the line into two items lets each follow its own
 * category, so there are still no splits inside an item (SPEC.md rule 13). The parts always add
 * up to the original line, so the receipt's sum check never moves (rule 8).
 *
 * Business rules: SPEC.md rules 6c (quantity, unit and unit price), 8c (splitting a line, decided
 * 10 Dec 2026), 15 (largest remainder rounding). Pure functions. Tests: tests/unit/lines.test.ts.
 */

import { formatMoney, splitCents } from "./money";
import type { ItemUnit } from "./receipts";

/** The parts of a line that splitting needs. quantity is the database text, for example "3" or "0.64". */
export interface SplittableLine {
  quantity: string;
  unit: ItemUnit;
  unitPriceCents: number | null;
  priceCents: number;
  discountCents: number | null;
}

/** What one part of a split line keeps: how many, the price paid for them, and their share of the discount. */
export interface LinePart {
  quantity: string;
  priceCents: number;
  discountCents: number | null;
}

/**
 * A quantity without trailing zeros: "1.000" becomes "1", "0.640" becomes "0.64". The database
 * stores quantities with three decimals and gives them back that way, but a person reads "1", and
 * a count must be recognised as a whole number whichever form it arrives in (rules 6c, 8c).
 */
export function plainQuantity(quantity: string): string {
  return quantity.includes(".") ? quantity.replace(/0+$/, "").replace(/\.$/, "") : quantity;
}

/**
 * True when a line can be split (SPEC.md rule 8c): counted in units, a whole number of them, more
 * than one, with a price above zero. A weight in kg is not a count, so it is never split; a
 * voucher (negative price) or a price nobody has entered yet cannot be divided either.
 */
export function canSplit(line: Pick<SplittableLine, "quantity" | "unit" | "priceCents">): boolean {
  const quantity = plainQuantity(line.quantity);
  return line.unit === "each" && /^\d+$/.test(quantity) && Number(quantity) >= 2 && line.priceCents > 0;
}

/**
 * Splits a line in two: `moved` units go to a new line, the rest stay (SPEC.md rule 8c).
 *
 * Each part gets its quantity times the unit price. Any difference between that and the line
 * price (an offer such as "3 for 2") is divided between the parts by quantity, with the largest
 * remainder method (rule 15). Without a printed unit price, the line price itself is divided by
 * quantity. Either way the two prices add up to the line price exactly. The discount, which is
 * information only (rule 6), is divided in proportion to the new prices.
 * Throws when the line cannot be split or `moved` is not between 1 and the quantity minus 1.
 */
export function splitLine(line: SplittableLine, moved: number): { kept: LinePart; moved: LinePart } {
  if (!canSplit(line)) throw new Error("This line cannot be split");
  const total = Number(line.quantity);
  if (!Number.isInteger(moved) || moved < 1 || moved > total - 1) throw new Error("Move between 1 and one less than the quantity");
  const keptCount = total - moved;

  let prices: [number, number];
  if (line.unitPriceCents !== null && line.unitPriceCents > 0) {
    const base: [number, number] = [line.unitPriceCents * keptCount, line.unitPriceCents * moved];
    const difference = line.priceCents - base[0] - base[1];
    const shares = difference === 0 ? [0, 0] : splitCents(difference, [keptCount, moved]);
    prices = [base[0] + shares[0], base[1] + shares[1]];
    // A large offer could push one part below zero; then divide the line price by quantity instead.
    if (prices[0] < 0 || prices[1] < 0) prices = splitCents(line.priceCents, [keptCount, moved]) as [number, number];
  } else {
    prices = splitCents(line.priceCents, [keptCount, moved]) as [number, number];
  }

  let discounts: [number | null, number | null] = [line.discountCents, null];
  if (line.discountCents !== null && line.discountCents > 0) {
    const parts = splitCents(line.discountCents, prices);
    discounts = [parts[0] || null, parts[1] || null];
  }

  return {
    kept: { quantity: String(keptCount), priceCents: prices[0], discountCents: discounts[0] },
    moved: { quantity: String(moved), priceCents: prices[1], discountCents: discounts[1] },
  };
}

/**
 * The quantity as shown under an item name (SPEC.md rule 6c), in the group's number style
 * (rule 2b): "1,195 kg × 1,19 €", "2 × 0,89 €", or "3 units" when no unit price was printed.
 * Null for a single unit, which shows nothing, as before quantities were read.
 */
export function quantityLabel(line: Pick<SplittableLine, "quantity" | "unit" | "unitPriceCents">, currency: string): string | null {
  const quantity = plainQuantity(line.quantity);
  if (line.unit === "each" && quantity === "1") return null;
  // Same decimal separator as the group's money: a comma for the euro, a point for the dollar.
  const comma = formatMoney(150, currency).includes(",");
  const amount = comma ? quantity.replace(".", ",") : quantity;
  const price = line.unitPriceCents !== null ? ` × ${formatMoney(line.unitPriceCents, currency)}` : "";
  if (line.unit === "kg") return `${amount} kg${price}`;
  return price ? `${amount}${price}` : `${amount} units`;
}
