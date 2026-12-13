/**
 * What Distill sends to OndeVai for one request, and how it reads OndeVai's request lists and
 * refusals, as pure functions.
 *
 * Why it matters: in use case 1, Ana's receipt carries her household's shopping and a neighbour's.
 * The neighbour's lines go to OndeVai, which turns them into the amount the neighbour repays (API
 * contract section 3.2). These functions decide exactly what is sent, so it can be tested without
 * calling OndeVai: only lines matched to the request, never the household's (SPEC.md rule 37), and
 * every list item once with its outcome (rule 31). They also turn OndeVai's lists into the shape
 * matching uses (rule 30) and its refusals into sentences the member can act on (rule 34).
 */

import { brandKey, type ItemOutcome, type OndevaiRequest } from "./matching";
import { plainQuantity } from "./lines";
import type { ItemUnit } from "./receipts";

/** An accepted request as Distill keeps it: the list for matching, plus when it was accepted. */
export interface AcceptedRequest extends OndevaiRequest {
  acceptedAt: string | null;
}

/**
 * Reads one request from OndeVai's list of accepted requests (contract 3.1) into the shape matching
 * needs (rule 30). Items with a missing id or product are left out rather than guessed; a missing
 * or odd quantity counts as 1. Returns null when the request has no code or no item list.
 */
export function parseRequest(raw: unknown): AcceptedRequest | null {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.code !== "string" || !r.code.trim() || !Array.isArray(r.items)) return null;
  const list = r.items.flatMap((entry) => {
    if (typeof entry !== "object" || entry === null) return [];
    const i = entry as Record<string, unknown>;
    if (typeof i.itemId !== "number" || typeof i.product !== "string") return [];
    return [{
      itemId: i.itemId,
      position: typeof i.position === "number" ? i.position : 0,
      product: i.product,
      brand: typeof i.brand === "string" && i.brand.trim() ? i.brand : null,
      rule: i.rule === "only_this_brand" ? ("only_this_brand" as const) : ("other_brand_ok" as const),
      quantity: typeof i.quantity === "number" && i.quantity > 0 ? Math.floor(i.quantity) : 1,
    }];
  });
  return {
    code: r.code.trim(),
    requesterFirstName: typeof r.requesterFirstName === "string" ? r.requesterFirstName : "",
    acceptedAt: typeof r.acceptedAt === "string" ? r.acceptedAt : null,
    items: list,
  };
}

/** Reads OndeVai's answer to 3.1 (`{ "requests": [...] }`) into requests; anything malformed is left out. */
export function parseAcceptedRequests(body: unknown): AcceptedRequest[] {
  if (typeof body !== "object" || body === null) return [];
  const list = (body as Record<string, unknown>).requests;
  if (!Array.isArray(list)) return [];
  return list.map(parseRequest).filter((r): r is AcceptedRequest => r !== null);
}

/** One receipt line matched to a request, as the send needs it. */
export interface SendLine {
  id: string;
  name: string;
  brand: string | null;
  quantity: string;
  unit: ItemUnit;
  unitPriceCents: number | null;
  priceCents: number;
  ondevaiItemId: number;
}

/**
 * The outcome of each item of one request from the lines assigned to it (contract 3.2, SPEC.md
 * rule 31): no line is "skipped"; a line of the listed brand (or a list with no brand, or a line
 * whose brand could not be read) is "bought"; only lines of another brand, on an item that allows
 * it, is "alternative". Worked out again at send time from the lines as saved, so a line the
 * member moved back to the household is never counted.
 */
export function outcomesFor(request: OndevaiRequest, lines: readonly SendLine[]): Map<number, ItemOutcome> {
  const result = new Map<number, ItemOutcome>();
  for (const item of request.items) {
    const mine = lines.filter((l) => l.ondevaiItemId === item.itemId);
    if (mine.length === 0) {
      result.set(item.itemId, "skipped");
      continue;
    }
    const listBrand = brandKey(item.brand);
    const otherBrand = (l: SendLine) => listBrand !== null && brandKey(l.brand) !== null && brandKey(l.brand) !== listBrand;
    const alternative = item.rule === "other_brand_ok" && mine.every(otherBrand);
    result.set(item.itemId, alternative ? "alternative" : "bought");
  }
  return result;
}

/** The receipt fields every send of one receipt shares (contract 3.2). */
export interface SendReceipt {
  id: string;
  storeName: string | null;
  purchaseDate: string | null;
  purchaseTime: string | null;
  totalCents: number | null;
}

/** Distill's id for a receipt in the contract: "rcp_" and the id without dashes. */
export function receiptReference(receiptId: string): string {
  return `rcp_${receiptId.replace(/-/g, "")}`;
}

/** Distill's id for a receipt line in the contract: "ln_" and the id without dashes. */
export function lineReference(itemId: string): string {
  return `ln_${itemId.replace(/-/g, "")}`;
}

/**
 * The body of PUT /requests/{code}/receipt-match for one request (contract 3.2). Only the lines
 * matched to this request are in it (rule 37); every item of the request appears once (rule 31);
 * `totalCents` is the sum of the lines sent, the amount the neighbour repays. A line's quantity is
 * sent as a number ("2.000" becomes 2). Returns null when nothing on the receipt is for this
 * request: such a send would be refused (`nothing_bought`), and the helper closes it in OndeVai.
 */
export function receiptMatchBody(
  receipt: SendReceipt,
  request: OndevaiRequest,
  lines: readonly SendLine[],
  sendId: string,
  source: "distill_member" | "distill_guest",
) {
  const mine = lines.filter((l) => request.items.some((i) => i.itemId === l.ondevaiItemId));
  const totalCents = mine.reduce((sum, l) => sum + l.priceCents, 0);
  if (mine.length === 0 || totalCents <= 0) return null;
  const outcomes = outcomesFor(request, mine);
  return {
    receiptReference: receiptReference(receipt.id),
    sendId,
    source,
    storeNameAsPrinted: receipt.storeName?.trim() || null,
    purchaseDate: receipt.purchaseDate,
    // The database keeps HH:MM:SS; the contract takes HH:MM.
    purchaseTime: receipt.purchaseTime ? receipt.purchaseTime.slice(0, 5) : null,
    receiptTotalCents: receipt.totalCents,
    items: request.items.map((item) => ({
      itemId: item.itemId,
      outcome: outcomes.get(item.itemId) ?? "skipped",
      lines: mine
        .filter((l) => l.ondevaiItemId === item.itemId)
        .map((l) => ({
          lineId: lineReference(l.id),
          name: l.name,
          brand: l.brand,
          quantity: Number(plainQuantity(l.quantity)),
          unit: l.unit,
          unitPriceCents: l.unitPriceCents,
          priceCents: l.priceCents,
        })),
    })),
    totalCents,
  };
}

/** How a send ended, as kept on the receipt (rules 33 and 34). */
export type SendOutcome = "sent" | "waiting" | "not_accepted" | "cancelled";

/**
 * What a refusal from OndeVai means for the member (SPEC.md rule 34, contract 3.2 errors): a
 * request no longer waiting for a receipt is "cancelled" (shown as cancelled, or as delivered when
 * OndeVai says so); not being connected waits for Reconnect; every other refusal is "not accepted",
 * with OndeVai's own sentence. A saved receipt cannot be corrected, so none of these is retried.
 */
export function refusalOutcome(code: string | null): SendOutcome {
  // Not connected waits for Reconnect. An unknown path or method means OndeVai's endpoint is not
  // there yet (contract section 1), which is not a verdict on the receipt: wait and send again.
  // A wrong partner key is a fault on Distill's side, not a verdict on the receipt either.
  if (code === "not_connected" || code === "not_found" || code === "method_not_allowed" || code === "invalid_key") return "waiting";
  if (code === "request_not_accepted" || code === "request_not_found") return "cancelled";
  return "not_accepted";
}

/**
 * The sentence shown for a request whose lines were not sent (rule 34). `name` is the requester's
 * first name; `status` is the request's status from OndeVai when known (contract 3.3).
 */
export function refusalMessage(outcome: SendOutcome, code: string | null, name: string, status: string | null, ondevaiMessage: string | null): string {
  const who = name || "The neighbour";
  if (code === "not_connected") return "Your OndeVai account is no longer connected. Reconnect OndeVai on the Group screen, then tap Send again.";
  if (outcome === "cancelled") {
    if (status === "delivered") return "Send to OndeVai before marking it delivered.";
    return `${who}'s request was cancelled on OndeVai. These lines weren't sent.`;
  }
  if (code === "purchased_before_acceptance") return `This receipt is from before you accepted ${who}'s request, so OndeVai did not accept it.`;
  if (code === "purchase_time_missing") return "The receipt has no date or time, so OndeVai did not accept it.";
  if (code === "already_matched") return `${who}'s request already has a receipt on OndeVai.`;
  // Waiting for any other reason: OndeVai asleep, down, or not reachable yet. Nothing was refused.
  if (outcome === "waiting") return "OndeVai did not answer. Tap Send again in a minute.";
  return ondevaiMessage?.trim() || "OndeVai did not accept these lines.";
}
