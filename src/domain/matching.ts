/**
 * Matching receipt lines to OndeVai requests: which line covers which list item, how many units go
 * to the request, and whether each item was bought, bought as another brand, or skipped.
 *
 * Why it matters: when a helper shops for their household and a neighbour on one receipt, the
 * neighbour's lines must leave the household's split and go to OndeVai as what the neighbour owes
 * (SPEC.md rules 31 and 32). The model is good at recognising that "LEITE UHT GORD MIMOSA" is the
 * "Leite meio-gordo" on the list; it is not reliable at counting. So the model only pairs lines with
 * items, and this file does everything that must be exact: the counting, the brand rule, and the
 * outcome sent to OndeVai. A pairing the model was unsure of is never decided here: the line is
 * marked for the helper to confirm.
 *
 * Business rules: SPEC.md rules 31 (matching), 32 (lines for OndeVai), 8c (a line is split when only
 * some of its units are for the request); contract section 3.2 (outcomes bought, alternative,
 * skipped; "only this brand"). Pure functions. Tests: tests/unit/matching.test.ts.
 */

import { plainQuantity } from "./lines";
import type { ItemUnit } from "./receipts";

/** One item on an OndeVai list, as OndeVai sends it (contract section 3.1). */
export interface RequestItem {
  itemId: number;
  position: number;
  product: string;
  brand: string | null;
  rule: "other_brand_ok" | "only_this_brand";
  quantity: number;
}

/** One OndeVai request the helper chose for this receipt (SPEC.md rule 30). */
export interface OndevaiRequest {
  code: string;
  requesterFirstName: string;
  items: RequestItem[];
}

/** One receipt line as matching needs it. quantity is the database text, for example "3.000". */
export interface MatchLine {
  id: string;
  name: string;
  brand: string | null;
  quantity: string;
  unit: ItemUnit;
}

/** The model's view: this line is this list item, and whether it was sure. */
export interface Pairing {
  lineId: string;
  requestCode: string;
  itemId: number;
  sure: boolean;
}

/** What happens to one receipt line. take is how many units go to the request; null means the whole line. */
export interface LineAssignment {
  lineId: string;
  requestCode: string;
  itemId: number;
  take: number | null;
  unclear: boolean;
}

/** The outcome for one list item, as sent to OndeVai (contract 3.2). */
export type ItemOutcome = "bought" | "alternative" | "skipped";

/** The result of matching: which lines go where, and each list item's outcome by "code:itemId". */
export interface MatchPlan {
  assignments: LineAssignment[];
  outcomes: Record<string, ItemOutcome>;
}

/** Most pairings accepted from the model, a guard against a broken answer. */
const MAX_PAIRINGS = 600;

/** The key for one list item in MatchPlan.outcomes. */
export function itemKey(requestCode: string, itemId: number): string {
  return `${requestCode}:${itemId}`;
}

/**
 * A brand written for comparing: lower case, letters and digits only, so "Lay's" on a list and
 * "LAY S" on a receipt are the same brand. Null when there is no brand.
 */
export function brandKey(brand: string | null | undefined): string | null {
  if (!brand) return null;
  const key = brand
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
  return key.length > 0 ? key : null;
}

/**
 * Checks the model's answer and keeps only pairings that name a real line and a real list item.
 * Anything else is dropped rather than guessed. A line the model put on more than one item is kept
 * on the first and marked unsure, so the helper decides (SPEC.md rule 31).
 */
export function parsePairings(raw: unknown, lines: readonly MatchLine[], requests: readonly OndevaiRequest[]): Pairing[] {
  const list = typeof raw === "object" && raw !== null && Array.isArray((raw as { pairings?: unknown }).pairings)
    ? ((raw as { pairings: unknown[] }).pairings)
    : [];
  const lineIds = new Set(lines.map((l) => l.id));
  const items = new Set(requests.flatMap((r) => r.items.map((i) => itemKey(r.code, i.itemId))));
  const byLine = new Map<string, Pairing>();
  for (const entry of list.slice(0, MAX_PAIRINGS)) {
    if (typeof entry !== "object" || entry === null) continue;
    const e = entry as Record<string, unknown>;
    const lineId = typeof e.line === "string" ? e.line : null;
    const requestCode = typeof e.request === "string" ? e.request : null;
    const itemId = typeof e.item === "number" ? e.item : typeof e.item === "string" ? Number(e.item) : Number.NaN;
    if (!lineId || !requestCode || !lineIds.has(lineId) || !items.has(itemKey(requestCode, itemId))) continue;
    const earlier = byLine.get(lineId);
    if (earlier) {
      earlier.sure = false;
      continue;
    }
    byLine.set(lineId, { lineId, requestCode, itemId, sure: e.sure === true });
  }
  return [...byLine.values()];
}

/**
 * Turns the model's pairings into what Distill does with each line (SPEC.md rule 31).
 *
 * Lines are taken in receipt order. For each list item, units are counted until the requested
 * quantity is reached: a line of 3 for an item that asks for 2 sends 2 to the request (the line is
 * split, rule 8c) and leaves 1 with the household; once an item has what it asked for, further
 * lines stay with the household. A line weighed in kg covers its item whole.
 *
 * The brand rule (contract 3.2): on an "only this brand" item, a line of another brand is not the
 * requester's and stays with the household; a line whose brand could not be read is kept for the
 * request but marked unsure, for the helper to confirm. On an "other brand is fine" item, another
 * brand makes the outcome "alternative"; an item listed with no brand is always "bought" when found.
 * An item with no line is "skipped". A pairing the model was unsure of is kept and marked unsure.
 */
export function planMatch(lines: readonly MatchLine[], requests: readonly OndevaiRequest[], pairings: readonly Pairing[]): MatchPlan {
  const itemOf = new Map(requests.flatMap((r) => r.items.map((i) => [itemKey(r.code, i.itemId), i] as const)));
  const pairingOf = new Map(pairings.map((p) => [p.lineId, p]));
  const filled = new Map<string, number>();
  const outcomes: Record<string, ItemOutcome> = {};
  for (const r of requests) for (const i of r.items) outcomes[itemKey(r.code, i.itemId)] = "skipped";
  const assignments: LineAssignment[] = [];

  for (const line of lines) {
    const pairing = pairingOf.get(line.id);
    if (!pairing) continue;
    const key = itemKey(pairing.requestCode, pairing.itemId);
    const item = itemOf.get(key);
    if (!item) continue;

    // The brand rule decides first whether this line can be the requester's at all.
    const lineBrand = brandKey(line.brand);
    const listBrand = brandKey(item.brand);
    const otherBrand = listBrand !== null && lineBrand !== null && lineBrand !== listBrand;
    if (item.rule === "only_this_brand" && otherBrand) continue;
    const brandUnknown = item.rule === "only_this_brand" && listBrand !== null && lineBrand === null;

    const already = filled.get(key) ?? 0;
    const wanted = Math.max(item.quantity, 1);
    if (already >= wanted) continue;

    let take: number | null = null;
    let units = 1;
    const quantity = plainQuantity(line.quantity);
    if (line.unit === "each" && /^\d+$/.test(quantity)) {
      units = Number(quantity);
      // Only part of the line is for the request: that part moves to a line of its own.
      if (units > wanted - already) {
        take = wanted - already;
        units = take;
      }
    }
    filled.set(key, already + units);
    assignments.push({ lineId: line.id, requestCode: pairing.requestCode, itemId: pairing.itemId, take, unclear: !pairing.sure || brandUnknown });
    if (outcomes[key] !== "bought") outcomes[key] = otherBrand ? "alternative" : "bought";
  }
  return { assignments, outcomes };
}
