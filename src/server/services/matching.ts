/**
 * Matching a receipt in review against the OndeVai requests its helper chose (SPEC.md rule 31).
 *
 * What it holds: matchReceipt, which asks the model which lines are list items, lets
 * src/domain/matching.ts count units and apply the brand rule, and writes the result onto the
 * receipt's lines: a line for a request names the request and list item and loses its category, so
 * it leaves the household's split (rule 32); a line only partly for a request is split first (rule
 * 8c); a line the model or the brand rule was unsure of is marked for the helper to confirm.
 *
 * Why it matters: this is what lets one receipt carry both the household's shopping and a
 * neighbour's, the reason Distill and OndeVai are integrated (Assignment 3). Only the helper who
 * scanned the receipt (rule 4), and only before it is saved. Running it again starts again from the
 * reading's lines; splits already made stay. The requests come from receipt_ondevai_requests, so
 * this works while OndeVai is asleep.
 *
 * Business rules: SPEC.md rules 4, 8c, 30 to 32. Contract section 3.2 (outcomes).
 */

import "server-only";
import { and, asc, eq, isNull } from "drizzle-orm";
import { db } from "@/server/db/client";
import { items, receiptOndevaiRequests } from "@/server/db/schema";
import { parsePairings, planMatch, type ItemOutcome, type OndevaiRequest } from "@/domain/matching";
import { pairLinesWithLists } from "@/server/integrations/geminiMatch";
import { GeminiBusyError } from "@/server/integrations/gemini";
import { assertCurrentMember } from "./groups";
import { ServiceError } from "./errors";
import { assertOwnReceipt, insertSplit, receiptForMember } from "./receipts";

/**
 * Reads a request copy kept on the receipt back into the shape matching needs. The copy was taken
 * from OndeVai's answer when the helper chose the request (rule 30); anything malformed is left out
 * rather than guessed.
 */
function toRequest(raw: unknown): OndevaiRequest | null {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.code !== "string" || !Array.isArray(r.items)) return null;
  const list = r.items.flatMap((entry) => {
    if (typeof entry !== "object" || entry === null) return [];
    const i = entry as Record<string, unknown>;
    if (typeof i.itemId !== "number" || typeof i.product !== "string") return [];
    return [{
      itemId: i.itemId,
      position: typeof i.position === "number" ? i.position : 0,
      product: i.product,
      brand: typeof i.brand === "string" ? i.brand : null,
      rule: i.rule === "only_this_brand" ? ("only_this_brand" as const) : ("other_brand_ok" as const),
      quantity: typeof i.quantity === "number" && i.quantity > 0 ? Math.floor(i.quantity) : 1,
    }];
  });
  return { code: r.code, requesterFirstName: typeof r.requesterFirstName === "string" ? r.requesterFirstName : "", items: list };
}

/**
 * Matches one receipt in review against its chosen OndeVai requests (SPEC.md rule 31) and writes
 * the result onto its lines. Returns each list item's outcome ("code:itemId" to bought, alternative
 * or skipped), how many lines went to requests and how many the helper must confirm.
 * Refused for anyone but the helper who scanned it, after saving, or with no request chosen.
 * When the model cannot be reached the receipt is left as it was, and the error says so.
 */
export async function matchReceipt(userId: string, receiptId: string) {
  const receipt = await receiptForMember(userId, receiptId);
  assertOwnReceipt(receipt, userId);
  await assertCurrentMember(userId, receipt.groupId);
  if (receipt.status !== "ready") throw new ServiceError("invalid", "Lines can only be matched before the receipt is saved.");

  const chosen = await db.select().from(receiptOndevaiRequests).where(eq(receiptOndevaiRequests.receiptId, receiptId));
  const requests = chosen.map((c) => toRequest(c.request)).filter((r): r is OndevaiRequest => r !== null);
  if (requests.length === 0) throw new ServiceError("invalid", "Choose an OndeVai request for this receipt first.");

  const lines = await db
    .select()
    .from(items)
    .where(and(eq(items.receiptId, receiptId), isNull(items.deletedAt)))
    .orderBy(asc(items.position));

  let raw: unknown;
  try {
    raw = await pairLinesWithLists(lines, requests);
  } catch (error) {
    console.error("OndeVai matching failed", receiptId, error);
    throw new ServiceError(
      "invalid",
      error instanceof GeminiBusyError ? "Matching is busy. Try again in a minute." : "Could not match the lines. Try again.",
    );
  }
  const plan = planMatch(lines, requests, parsePairings(raw, lines, requests));

  await db.transaction(async (tx) => {
    // Start again from the reading: no line belongs to a request until this match says so.
    await tx
      .update(items)
      .set({ ondevaiRequestCode: null, ondevaiItemId: null, matchState: null })
      .where(eq(items.receiptId, receiptId));
    for (const a of plan.assignments) {
      const line = lines.find((l) => l.id === a.lineId);
      if (!line) continue;
      // Only some units are for the request: they move to a line of their own first (rule 8c).
      const targetId = a.take !== null ? (await insertSplit(tx, line, a.take, userId)).itemId : line.id;
      await tx
        .update(items)
        .set({
          ondevaiRequestCode: a.requestCode,
          ondevaiItemId: a.itemId,
          // A line for a request has no category and is not in the household's split (rule 32).
          categoryId: null,
          proposedCategory: null,
          matchState: a.unclear ? "unclear" : null,
          updatedBy: userId,
          updatedAt: new Date(),
        })
        .where(eq(items.id, targetId));
    }
  });

  return {
    outcomes: plan.outcomes as Record<string, ItemOutcome>,
    matchedLines: plan.assignments.length,
    toConfirm: plan.assignments.filter((a) => a.unclear).length,
  };
}
