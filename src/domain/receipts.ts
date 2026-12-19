/**
 * Receipt rules: what a reading must contain, the sum check, and matching items to categories.
 *
 * What it holds: the check on Gemini's answer (parseReading), the "items add up to the total"
 * check shown on the review screen (sumCheck), the block on saving a receipt that does not add
 * up (sumBlock), how a category name from the reading is matched to the group's list
 * (matchCategory), putting back a loyalty saving the reading took off a price by mistake
 * (restoreUnpaidDiscounts), and the check on a receipt before it is saved
 * (validateReview), the looser check on corrections kept while it is still in review
 * (validateCorrections), and duplicate checking (receiptNumberKey, findDuplicate).
 *
 * Why it matters: the reading step is the part of Distill most likely to be wrong. Gemini's answer
 * is never trusted as it comes: anything malformed is dropped or refused here, prices become whole
 * cents, and the person reviewing sees whether the items match the printed total before saving.
 *
 * Business rules: SPEC.md rules 6 (store, date, total, receipt number, items; an item's price is what was paid
 * after its discount, and the discount is kept for information only; tax lines are items), 6c (quantity,
 * unit, unit price and brand on every line, added 10 Dec 2026), 6d (purchase time, added 10 Dec 2026),
 * 7 (category, at product type level, from the group's list or a proposed new one), 8 (sum check, edits before
 * saving), 9 (unsorted items never block saving) and 9c (duplicates). Stories US2 and US5.
 * Pure functions. Tests: tests/unit/receipts.test.ts, with sample readings in tests/fixtures.
 */

import { formatCents, parseAmount, splitCents } from "./money";

/** Longest item name kept. Receipt lines are short; anything longer is cut, not refused. */
export const ITEM_NAME_MAX = 80;
/** Longest category name. Fits on one line of the review screen at 375 px. */
export const CATEGORY_NAME_MAX = 40;
/** Most items on one receipt. A guard against a broken reading, far above a real shop. */
export const MAX_ITEMS = 300;

/**
 * One line as read from the receipt: name, the price paid in cents, the discount on that item in
 * cents (information only, null if none) and a category name, if any. A price is negative only for
 * a discount on the whole receipt, such as a voucher, which stays its own line until version 2.
 */
export interface ReadItem {
  name: string;
  /** 0 when the price could not be read (flag "missing"). */
  priceCents: number;
  discountCents: number | null;
  category: string | null;
  /** How sure the reading was of the price (rule 8a): null clear, "unclear", or "missing". */
  flag: ReadingFlag;
  /** How many were bought, as text with a point ("2", "0.64"), as the database stores it (rule 6c). */
  quantity: string;
  /** "each" for a count, "kg" for a weight (rule 6c). */
  unit: ItemUnit;
  /** Price of one unit or one kg as printed, in cents; null when the receipt does not show it (rule 6c). */
  unitPriceCents: number | null;
  /** Brand shown on the line, or null (rule 6c). Never used alone for matching. */
  brand: string | null;
}

/** How a line is counted (SPEC.md rule 6c): by units, or by weight in kg. Only "each" lines can be split (rule 8c). */
export type ItemUnit = "each" | "kg";

/** Longest brand name kept. */
export const BRAND_MAX = 40;
/** Largest quantity accepted on one line; anything above is a misreading, so the line falls back to 1. */
export const QUANTITY_MAX = 999;

/** How sure a reading was of a price (SPEC.md rule 8a, added 10 Nov 2026). */
export type ReadingFlag = "unclear" | "missing" | null;

/** What the reading step returns (SPEC.md rule 6). Any field it could not read is null. */
export interface Reading {
  storeName: string | null;
  receiptNumber: string | null;
  purchaseDate: string | null;
  totalCents: number | null;
  items: ReadItem[];
  /** The time printed on the receipt as HH:MM, no time zone (rule 6d); null when not printed or unreadable. */
  purchaseTime: string | null;
  /** The reading was unsure of the printed total, the date or the time (rule 8a). */
  totalUnclear: boolean;
  dateUnclear: boolean;
  timeUnclear: boolean;
  /** Tax already inside the item prices, shown for information and never added again (rule 6a); null otherwise. */
  taxIncludedCents: number | null;
}

/** Text from the reading, trimmed and cut to a length, or null when empty or not text. */
function cleanText(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const t = value.trim().replace(/\s+/g, " ");
  return t.length === 0 ? null : t.slice(0, max);
}

/** An amount from the reading as cents. Gemini is asked for text such as "12.90", but numbers are accepted too. */
function cleanAmount(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return parseAmount(value.toFixed(2));
  if (typeof value === "string") return parseAmount(value);
  return null;
}

/**
 * A quantity from the reading as text with a point and at most three decimals ("2", "0.64"), or
 * null when it is not a positive number up to QUANTITY_MAX. Kept apart from parseAmount on purpose:
 * on a receipt "0,640" is a weight of 0.640 kg, while in an amount three digits after a separator
 * mean thousands (SPEC.md rule 6c).
 */
export function parseQuantity(value: unknown): string | null {
  let t: string;
  if (typeof value === "number" && Number.isFinite(value)) t = String(value);
  else if (typeof value === "string") t = value.trim().replace(",", ".");
  else return null;
  if (!/^\d{1,3}(\.\d{1,3})?$/.test(t)) return null;
  const n = Number(t);
  if (!(n > 0) || n > QUANTITY_MAX) return null;
  // Same text the database gives back for numeric(8,3) without trailing zeros: "0.640" becomes "0.64".
  return t.includes(".") ? t.replace(/0+$/, "").replace(/\.$/, "") : String(Number(t));
}

/** True when the text is a time of day written HH:MM in 24 hour form (SPEC.md rule 6d). */
export function isClockTime(value: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

/**
 * Quantity, unit, unit price and brand for one line (SPEC.md rule 6c), from Gemini's answer.
 * Anything doubtful falls back to "1 each" with no unit price, so a misreading never changes what
 * is paid or split: the line price stays the only figure that counts. A count must be whole; a
 * weight must be in kg. A unit price is kept only when printed, never worked out, except that on a
 * line of one unit the printed price is the unit price (rule 8a, never make up a number).
 */
function lineDetails(e: Record<string, unknown>, priceCents: number | null) {
  const unit: ItemUnit = typeof e.unit === "string" && e.unit.trim().toLowerCase() === "kg" ? "kg" : "each";
  let quantity = parseQuantity(e.quantity);
  if (quantity !== null && unit === "each" && !/^\d+$/.test(quantity)) quantity = null;
  const printedUnitPrice = cleanAmount(e.unit_price);
  const unitPriceOk = quantity !== null && printedUnitPrice !== null && printedUnitPrice > 0;
  if (quantity === null) {
    return { quantity: "1", unit: "each" as ItemUnit, unitPriceCents: priceCents !== null && priceCents > 0 ? priceCents : null };
  }
  const unitPriceCents = unitPriceOk ? printedUnitPrice : quantity === "1" && unit === "each" && priceCents !== null && priceCents > 0 ? priceCents : null;
  return { quantity, unit, unitPriceCents };
}

/** True when the text is a real calendar date written YYYY-MM-DD. */
export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/**
 * Checks Gemini's answer and turns it into a Reading (SPEC.md rule 6).
 *
 * Lenient on single lines, strict on the whole: a line without a name is dropped, because one bad
 * line should not lose the receipt. A named line whose price could not be read is kept with an
 * empty price, flagged "missing", for the person to fill in; a price the reading was unsure of is
 * flagged "unclear" (rule 8a, so no number is ever made up). An answer with no usable lines at
 * all throws, and the receipt is then marked "failed" so the user can retry (rule 10).
 * A date that is not a real date is dropped rather than guessed.
 */
export function parseReading(raw: unknown): Reading {
  if (typeof raw !== "object" || raw === null) throw new Error("Reading is not an object");
  const r = raw as Record<string, unknown>;
  const list = Array.isArray(r.items) ? r.items : [];
  const items: ReadItem[] = [];
  for (const entry of list.slice(0, MAX_ITEMS)) {
    if (typeof entry !== "object" || entry === null) continue;
    const e = entry as Record<string, unknown>;
    // Portuguese receipts print the tax band before the name, "(C) PAST TRIDENT". It is not part
    // of the product's name, so it is dropped if the reading kept it.
    const name = cleanText(typeof e.name === "string" ? e.name.replace(/^\s*\([A-Z]\)\s+/, "") : e.name, ITEM_NAME_MAX);
    if (!name) continue;
    const priceCents = cleanAmount(e.price);
    const flag: ReadingFlag = priceCents === null ? "missing" : e.price_unclear === true ? "unclear" : null;
    // A discount is stored as a positive amount whichever way it was written; zero means none.
    const discount = cleanAmount(e.discount);
    const discountCents = discount === null || discount === 0 ? null : Math.abs(discount);
    items.push({
      name,
      priceCents: priceCents ?? 0,
      discountCents,
      category: cleanText(e.category, CATEGORY_NAME_MAX),
      flag,
      ...lineDetails(e, priceCents),
      brand: cleanText(e.brand, BRAND_MAX),
    });
  }
  // No line with a readable price at all: the reading is no use, so the receipt can be retried.
  if (items.every((i) => i.flag === "missing")) throw new Error("Reading has no items");
  const date = cleanText(r.date, 10);
  const time = cleanText(r.time, 5);
  const totalCents = cleanAmount(r.total);
  // Tax already in the prices is not an item (rule 6a).
  const taxed = reconcileTax(items, totalCents, cleanAmount(r.subtotal), cleanAmount(r.tax_total), r.tax_included === true);
  return {
    storeName: cleanText(r.store, 60),
    receiptNumber: cleanText(r.receipt_number, 60),
    purchaseDate: date && isIsoDate(date) ? date : null,
    totalCents,
    purchaseTime: time && isClockTime(time) ? time : null,
    totalUnclear: r.total_unclear === true,
    dateUnclear: r.date_unclear === true,
    // A time that is missing counts as unsure, so the review screen asks to check it (rules 6d, 8a).
    timeUnclear: r.time_unclear === true || !(time && isClockTime(time)),
    // A saving taken off a price by mistake is put back when the sums prove it (rule 6, 19 Dec 2026).
    items: restoreUnpaidDiscounts(taxed.items, totalCents),
    taxIncludedCents: taxed.taxIncludedCents,
  };
}

/**
 * Puts back a saving that the reading took off an item's price by mistake (SPEC.md rule 6, added
 * 19 Dec 2026).
 *
 * Why it exists: some savings printed under an item are never taken off what was paid. Continente's
 * "Poupança" goes onto the loyalty card: the beer line shows 2 X 0,79 = 1,58, the next line shows
 * POUPANCA 0,40, and the printed total still counts 1,58. Gemini sometimes reads the 0,40 as money
 * off and returns the beer at 1,18, so the items come to 0,40 less than the total and the receipt
 * cannot be saved (rule 8). Found by a tester on 19 Dec 2026: the same receipt read wrongly from
 * one photo and correctly from another.
 *
 * The receipt's own sums decide, as in reconcileTax. Only when every price was read clearly and the
 * items fall short of the printed total by exactly the item discounts (all of them together, or the
 * discount of exactly one item) are those discounts added back to the prices. The discount stays
 * recorded for information. In every other case the items come back unchanged and the sum check
 * shows the difference for the person to fix.
 */
export function restoreUnpaidDiscounts(items: ReadItem[], totalCents: number | null): ReadItem[] {
  if (totalCents === null || items.some((i) => i.flag !== null)) return items;
  const shortBy = totalCents - items.reduce((n, i) => n + i.priceCents, 0);
  if (shortBy <= 0) return items;
  const discounted = items.filter((i) => i.discountCents !== null);
  const allDiscounts = discounted.reduce((n, i) => n + (i.discountCents ?? 0), 0);
  if (allDiscounts === shortBy) {
    return items.map((i) => (i.discountCents === null ? i : { ...i, priceCents: i.priceCents + i.discountCents }));
  }
  // One item's discount explains the gap. Two items with that same discount would make it a guess,
  // so nothing is changed then.
  const matches = discounted.filter((i) => i.discountCents === shortBy);
  if (matches.length !== 1) return items;
  return items.map((i) => (i === matches[0] ? { ...i, priceCents: i.priceCents + shortBy } : i));
}

/** True for a line that is tax, by its category or its name. */
export function isTaxLine(item: { name: string; category: string | null }): boolean {
  const t = (s: string | null) => (s ?? "").trim().toLowerCase();
  return t(item.category) === "tax" || /^(tax|vat|iva|gst|sales tax|cons(umption)? ?tax)\b/.test(t(item.name));
}

/**
 * Works out whether the receipt's tax is added on top or already inside the item prices
 * (SPEC.md rule 6a, found by a beta tester on 10 Nov 2026: a Nigerian receipt printed
 * "Bill Amount 8,888.89, Tax 1,111.11, Payable 10,000.00" while the item prices already came to
 * 10,000.00). Counting the tax as an item then charges it twice. The receipt's own sums decide:
 * - the items without the tax lines already make the total: tax is inside the prices;
 * - the items plus the tax lines make the total: tax is added on top, keep the tax lines;
 * - otherwise (a price unreadable or misread), follow the subtotal: if subtotal plus tax makes the
 *   total and the items without tax make the subtotal, tax is on top; if not, the reading's own
 *   answer (tax_included) decides.
 * When the tax is inside the prices, the tax lines are removed and the amount kept for
 * information. Returns the items to keep and that amount.
 */
export function reconcileTax(
  items: ReadItem[],
  totalCents: number | null,
  subtotalCents: number | null,
  taxTotalCents: number | null,
  readSaysIncluded: boolean,
): { items: ReadItem[]; taxIncludedCents: number | null } {
  const taxLines = items.filter(isTaxLine);
  const others = items.filter((i) => !isTaxLine(i));
  const sum = (list: ReadItem[]) => list.reduce((n, i) => n + i.priceCents, 0);
  const taxCents = taxLines.length > 0 ? sum(taxLines) : taxTotalCents;
  const allClear = others.every((i) => i.flag === null);
  let included: boolean;
  if (totalCents !== null && allClear && sum(others) === totalCents) included = true;
  else if (totalCents !== null && allClear && taxLines.length > 0 && sum(others) + sum(taxLines) === totalCents) included = false;
  else if (allClear && subtotalCents !== null && sum(others) === subtotalCents) included = false;
  else included = readSaysIncluded;
  if (!included || !taxCents) return { items, taxIncludedCents: null };
  return { items: others.length > 0 ? others : items, taxIncludedCents: taxCents };
}

/**
 * A suggested price for the one doubtful line (SPEC.md rule 8a): when exactly one price is
 * missing, or none is missing and exactly one is unclear, and the printed total is known, the
 * receipt's own numbers give it: the total minus every other price. Only offered when the result is
 * above zero. It is a suggestion the person can use, never filled in on its own.
 * prices: each line's price in cents, null when empty or not readable.
 */
export function suggestPrice(
  prices: readonly (number | null)[],
  flags: readonly ReadingFlag[],
  totalCents: number | null,
): { index: number; cents: number } | null {
  if (totalCents === null) return null;
  // Empty now counts as missing; a line that was missing but has since been typed in counts as unclear.
  const missing = prices.map((p, i) => (p === null ? i : -1)).filter((i) => i >= 0);
  const unclear = flags.map((f, i) => (f !== null && prices[i] !== null ? i : -1)).filter((i) => i >= 0);
  const index = missing.length === 1 ? missing[0] : missing.length === 0 && unclear.length === 1 ? unclear[0] : -1;
  if (index < 0) return null;
  const others = prices.reduce<number>((n, p, i) => (i === index ? n : n + (p ?? 0)), 0);
  const cents = totalCents - others;
  return cents > 0 && cents !== prices[index] ? { index, cents } : null;
}

/**
 * The sum check on the review screen (SPEC.md rule 8): the items added up, and how far that is
 * from the printed total. differenceCents is items minus total, so a positive number means the
 * items come to more than the receipt says. Null when the total could not be read.
 */
export function sumCheck(itemPricesCents: readonly number[], totalCents: number | null) {
  const itemsCents = itemPricesCents.reduce((a, b) => a + b, 0);
  return { itemsCents, differenceCents: totalCents === null ? null : itemsCents - totalCents };
}

/**
 * Why a receipt cannot be saved yet because of its sum (SPEC.md rule 8, changed 16 Nov 2026).
 * A receipt goes into the period's accounts only when its items add up to its printed total
 * exactly, in cents: a difference means a number was read or typed wrong, and a wrong number
 * would be split between people. "no-total": the total is empty, so there is nothing to check
 * against. "mismatch": items and total differ. Null: the receipt adds up. Used by the review
 * screen to close Save and by validateReview, so the API refuses the same receipts.
 */
export function sumBlock(itemPricesCents: readonly number[], totalCents: number | null): "no-total" | "mismatch" | null {
  const { differenceCents } = sumCheck(itemPricesCents, totalCents);
  return differenceCents === null ? "no-total" : differenceCents === 0 ? null : "mismatch";
}

/** Category names are matched ignoring capitals and extra spaces, the same as the database rule (SPEC.md rule 7). */
export function categoryKey(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

/**
 * Matches a category name from the reading to the group's list (SPEC.md rule 7).
 * Returns the existing category's id when the name matches one, otherwise the name as a proposal,
 * which only becomes a real category when the receipt is saved. Null when there is no name: the
 * item is unsorted.
 */
export function matchCategory(
  name: string | null,
  groupCategories: readonly { id: string; name: string }[],
): { categoryId: string; proposed: null } | { categoryId: null; proposed: string } | null {
  if (!name) return null;
  const found = groupCategories.find((c) => categoryKey(c.name) === categoryKey(name));
  return found ? { categoryId: found.id, proposed: null } : { categoryId: null, proposed: name.trim() };
}

/**
 * One line of the review form as sent when saving. discountCents is information only (rule 6).
 * id is the line's id from the reading; it lets saving keep what the review screen does not edit
 * (quantity, unit, unit price, brand, rule 6c). Optional so older callers of the API still work.
 */
export interface ReviewItem {
  id?: string;
  name: string;
  priceCents: number;
  discountCents: number | null;
  categoryId: string | null;
  proposedCategory: string | null;
}

/** One line of the review form while it is still being corrected (rule 8b): the price may be empty. */
export interface CorrectionItem {
  name: string;
  /** Null while the person has not filled this price in yet. */
  priceCents: number | null;
  discountCents: number | null;
  categoryId: string | null;
  proposedCategory: string | null;
}

/**
 * The checks both saving and keeping corrections share: the store name, the date, and each line's
 * name, price, discount and category. Kept in one place so a correction that is kept can always be
 * saved later. requirePrice is true when saving, where every price must be a real number (rule 8a).
 */
function fieldErrors(
  input: { storeName: string; purchaseDate: string | null; purchaseTime?: string | null; items: readonly CorrectionItem[] },
  requirePrice: boolean,
): Record<string, string> {
  const errors: Record<string, string> = {};
  if (input.storeName.trim().length > 60) errors.storeName = "Keep the store name under 60 characters.";
  if (input.purchaseDate !== null && !isIsoDate(input.purchaseDate)) errors.purchaseDate = "Check the date.";
  // The time printed on the receipt, HH:MM (rule 6d); empty is allowed, like the date.
  if (input.purchaseTime != null && !isClockTime(input.purchaseTime)) errors.purchaseTime = "Check the time.";
  if (input.items.length > MAX_ITEMS) errors.items = `A receipt can have at most ${MAX_ITEMS} items.`;
  input.items.forEach((item, i) => {
    if (item.name.trim().length === 0) errors[`item.${i}`] = "Give the item a name.";
    else if (item.name.trim().length > ITEM_NAME_MAX) errors[`item.${i}`] = `Keep the name under ${ITEM_NAME_MAX} characters.`;
    else if (item.priceCents === null) {
      if (requirePrice) errors[`item.${i}`] = "Check the price.";
    }
    else if (!Number.isInteger(item.priceCents) || Math.abs(item.priceCents) > 100_000_000) errors[`item.${i}`] = "Check the price.";
    else if (item.discountCents !== null && (!Number.isInteger(item.discountCents) || item.discountCents <= 0)) errors[`item.${i}`] = "Check the discount.";
    else if (item.categoryId !== null && item.proposedCategory !== null) errors[`item.${i}`] = "Choose one category.";
    else if (item.proposedCategory !== null && (item.proposedCategory.trim().length === 0 || item.proposedCategory.trim().length > CATEGORY_NAME_MAX)) {
      errors[`item.${i}`] = `Category names are 1 to ${CATEGORY_NAME_MAX} characters.`;
    }
  });
  return errors;
}

/**
 * Checks corrections before they are kept on a receipt still in review (SPEC.md rule 8b, added
 * 16 Nov 2026). Looser than validateReview on purpose: a half corrected receipt is exactly what
 * this keeps, so an empty price, a missing total and items that do not add up are all allowed.
 * Only values that could not be shown again, or could not later be saved, are refused.
 */
export function validateCorrections(input: {
  storeName: string;
  purchaseDate: string | null;
  purchaseTime?: string | null;
  totalCents: number | null;
  items: readonly CorrectionItem[];
}) {
  const errors = fieldErrors(input, false);
  if (input.totalCents !== null && !Number.isInteger(input.totalCents)) errors.totalCents = "Check the total.";
  return errors;
}

/**
 * Checks a receipt before it is saved into the accounts (SPEC.md rules 8 and 9). Returns one
 * message per problem, keyed "storeName", "purchaseDate", "totalCents", "items", or "item.<n>" for
 * line n (from 0); empty when fine.
 * An item with no category is fine: saving is never blocked by unsorted items (rule 9, US5).
 * The items must add up to the printed total (rule 8): a receipt that does not add up, or has no
 * total, is refused and stays in review, out of the accounts, until the person corrects it.
 */
export function validateReview(input: { storeName: string; purchaseDate: string | null; purchaseTime?: string | null; totalCents: number | null; items: readonly ReviewItem[] }) {
  const errors = fieldErrors(input, true);
  if (input.items.length === 0) errors.items = "A receipt needs at least one item.";
  // Only when every price is a usable number: a bad price already has its own message.
  if (input.totalCents !== null && !Number.isInteger(input.totalCents)) errors.totalCents = "Check the total.";
  else if (input.items.length > 0 && input.items.every((i) => Number.isInteger(i.priceCents))) {
    const block = sumBlock(input.items.map((i) => i.priceCents), input.totalCents);
    if (block === "no-total") errors.totalCents = "Add the printed total.";
    if (block === "mismatch") errors.totalCents = "The items do not add up to the total. Correct the prices or the total.";
  }
  return errors;
}

/**
 * The status shown next to a receipt in the list (screen 2): what the person should know at a
 * glance. "tone" picks the colour: act (orange, something to do), done (green), wait (grey),
 * error (red), following the colour meanings of the approved design.
 */
export function receiptStatus(status: string, unsortedCount: number): { label: string; tone: "act" | "done" | "wait" | "error" } {
  if (status === "failed") return { label: "Could not read", tone: "error" };
  if (status === "draft" || status === "reading") return { label: "Reading", tone: "wait" };
  if (status === "ready") return { label: "Review and save", tone: "act" };
  if (unsortedCount > 0) return { label: `${unsortedCount} item${unsortedCount === 1 ? "" : "s"} unsorted`, tone: "act" };
  return { label: "All sorted", tone: "done" };
}

/** What the Unfinished list on the Receipts screen needs to know about one receipt. */
export interface UnfinishedFacts {
  status: string;
  unsortedCount: number;
  itemsCents: number;
  missingPrices: number;
  totalCents: number | null;
  isYours: boolean;
  payerFirstName: string;
  youLeft: boolean;
}

/**
 * One row of the Unfinished section on the Receipts screen (screen 2): the reason the receipt is
 * not finished, and who has to act. The section is seen by the whole group, so a row only offers
 * an action to someone who can take it. A receipt still in review can be finished only by the
 * person who scanned it (SPEC.md rule 4); everyone else sees whose turn it is and "Waiting".
 * Unsorted items on a saved receipt can be sorted by any current member (SPEC.md rules 7 and 9);
 * someone who left the group cannot change items, so they see "Waiting" too.
 * The reason for a receipt in review follows the save block (SPEC.md rules 8 and 8a): a missing
 * total, prices that could not be read, or items that do not add up to the total, by how much.
 */
export function unfinishedRow(f: UnfinishedFacts, currency: string): { reason: string; badge: string; tone: "act" | "wait" } {
  if (f.status === "ready") {
    if (!f.isYours) return { reason: `${f.payerFirstName} needs to review and save`, badge: "Waiting", tone: "wait" };
    return { reason: reviewReason(f, currency), badge: "Finish", tone: "act" };
  }
  const reason = `${f.unsortedCount} item${f.unsortedCount === 1 ? "" : "s"} without a category`;
  return f.youLeft ? { reason, badge: "Waiting", tone: "wait" } : { reason, badge: "Sort", tone: "act" };
}

/** Why the scanner's own receipt in review cannot be saved yet (SPEC.md rules 8 and 8a). */
function reviewReason(f: UnfinishedFacts, currency: string): string {
  if (f.totalCents === null) return "The total is missing";
  if (f.missingPrices > 0) return `${f.missingPrices} price${f.missingPrices === 1 ? "" : "s"} could not be read`;
  const diff = f.itemsCents - f.totalCents;
  if (diff > 0) return `Items are ${formatCents(diff, currency)} more than the total`;
  if (diff < 0) return `Items are ${formatCents(-diff, currency)} less than the total`;
  return "Check the items and save";
}

/**
 * A receipt number in a form that can be compared: capitals, no spaces. "FS 0123/4567" and
 * "fs0123/4567" give the same key. Null when there is no number.
 */
export function receiptNumberKey(value: string | null | undefined): string | null {
  const key = (value ?? "").toUpperCase().replace(/\s+/g, "");
  return key.length === 0 ? null : key;
}

/** What duplicate checking needs to know about a receipt. */
export interface DuplicateFacts {
  storeName: string | null;
  purchaseDate: string | null;
  totalCents: number | null;
  receiptNumber: string | null;
}

/**
 * A store name in a form that can be compared: no accents, capitals, punctuation or extra spaces.
 * "Intermarché" and "INTERMARCHE" give the same key.
 */
export function storeKey(name: string): string {
  return name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

/**
 * Looks for this receipt among the group's saved receipts (SPEC.md rule 9c, agreed 9 Nov 2026).
 * - "block": same store and same receipt number. It is the same piece of paper; it cannot be saved.
 * - "warn": same store, date and total, whatever the receipt numbers say. Probably the same
 *   receipt, but two genuine identical shops happen, so the person decides.
 * The warning runs even when both receipts have different numbers, because a number can be
 * misread: in testing the same Continente receipt was read once as FS AMM004/514739 and once as
 * FS AMW004/514739. It also covers a cropped photo where the number is missing.
 * A receipt number is unique per shop, not across shops, so the store must match too.
 * Returns the first saved receipt that matches, or null.
 */
export function findDuplicate<T extends DuplicateFacts>(
  current: DuplicateFacts,
  saved: readonly T[],
): { kind: "block" | "warn"; match: T } | null {
  const store = current.storeName ? storeKey(current.storeName) : "";
  if (!store) return null;
  const number = receiptNumberKey(current.receiptNumber);
  const sameStore = saved.filter((s) => s.storeName && storeKey(s.storeName) === store);
  if (number) {
    const exact = sameStore.find((s) => receiptNumberKey(s.receiptNumber) === number);
    if (exact) return { kind: "block", match: exact };
  }
  const similar = sameStore.find(
    (s) =>
      current.purchaseDate !== null &&
      s.purchaseDate === current.purchaseDate &&
      current.totalCents !== null &&
      s.totalCents === current.totalCents,
  );
  return similar ? { kind: "warn", match: similar } : null;
}

/**
 * How long a reading can take before it is treated as failed. The server stops a reading after
 * 60 seconds; a receipt still marked "reading" well after that was cut off and will never finish.
 */
export const READING_GIVE_UP_MS = 90_000;

/**
 * The status to show for a receipt (SPEC.md rule 10, fixed 10 Nov 2026): "reading" that started
 * more than READING_GIVE_UP_MS ago, or has no start time, is shown as "failed" so the person
 * gets Retry instead of waiting forever. Every other status is shown as it is.
 */
export function shownStatus<S extends string>(status: S, readingStartedAt: Date | null, now: Date): S | "failed" {
  if (status !== "reading") return status;
  if (!readingStartedAt || now.getTime() - readingStartedAt.getTime() > READING_GIVE_UP_MS) return "failed";
  return status;
}

/**
 * Spreads tax added on top over the receipt's items in proportion to their prices (SPEC.md rule
 * 6b, decided by Maduabuchi on 10 Nov 2026), so each item's tax follows that item's sharing rule,
 * the same as when the shop puts the tax inside the prices. Tax lines are removed; each other item
 * gets its share added to its price, using the same largest remainder split as everything else,
 * so the receipt total does not change by a cent. Only items with a positive price carry tax (a
 * voucher does not). With no tax line, or nothing to carry it, the items are returned unchanged.
 */
export function spreadTax<T extends { priceCents: number }>(
  items: readonly T[],
  isTax: (item: T) => boolean,
): { items: (T & { taxShareCents: number })[]; taxCents: number } {
  const tax = items.filter(isTax);
  const rest = items.filter((i) => !isTax(i));
  const taxCents = tax.reduce((n, i) => n + i.priceCents, 0);
  const weights = rest.map((i) => Math.max(i.priceCents, 0));
  if (tax.length === 0 || taxCents === 0 || weights.every((w) => w === 0)) {
    return { items: items.map((i) => ({ ...i, taxShareCents: 0 })), taxCents: 0 };
  }
  const shares = splitCents(taxCents, weights);
  return { items: rest.map((i, k) => ({ ...i, priceCents: i.priceCents + shares[k], taxShareCents: shares[k] })), taxCents };
}

/** Most receipt readings one person can start in a day, Retry included (SPEC.md rule 10a). */
export const READING_DAILY_LIMIT = 20;

/**
 * Whether a person may start a reading now (SPEC.md rule 10a, decided 10 Nov 2026). Readings cost
 * Gemini quota or money, and they are the one action a member can repeat at will, so each person
 * gets 20 a day and one at a time. Returns the message to show, or null when the reading can go.
 */
export function readingBlockedBy(readingsToday: number, otherReadingRunning: boolean): string | null {
  if (otherReadingRunning) return "Another receipt of yours is still being read. Wait for it to finish, then try again.";
  if (readingsToday >= READING_DAILY_LIMIT) return `You have read ${READING_DAILY_LIMIT} receipts today. Try again tomorrow.`;
  return null;
}
