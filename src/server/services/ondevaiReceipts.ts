/**
 * OndeVai on a member's receipt (use case 1): which requests a receipt covers, confirming matches,
 * sending the neighbour's lines, showing how it went, and moving lines back to the household.
 *
 * Why it matters: Ana shops for her household and for Joana, who asked on OndeVai, on one receipt.
 * Joana's lines leave the household's split and go to OndeVai, which records what Joana repays.
 * The household's own lines, categories and balance never leave Distill (SPEC.md rule 37).
 *
 * Who may do what: only the member who scanned the receipt chooses requests, confirms matches,
 * sends and moves lines (rule 4, rule 35), and calls go to OndeVai in the name of their connected
 * OndeVai account (rule 27). Other members of the group see the OndeVai block on the saved receipt.
 * OndeVai on Render's free plan can take about a minute to wake, so each call here is one attempt
 * of up to 30 seconds, and the screen tries again while the member waits (rule 33).
 *
 * Business rules: SPEC.md rules 29 to 37. API contract sections 3.1 to 3.3.
 */

import "server-only";
import { and, asc, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { db } from "@/server/db/client";
import { groups, itemChanges, items, ledgers, ondevaiConnections, ondevaiSends, receiptOndevaiRequests, receipts } from "@/server/db/schema";
import {
  parseAcceptedRequests, parseRequest, receiptMatchBody, refusalMessage, refusalOutcome, type AcceptedRequest,
} from "@/domain/ondevaiSend";
import { callOndevai, OndevaiRefusedError, OndevaiUnavailableError } from "@/server/integrations/ondevai";
import { assertCurrentMember } from "./groups";
import { ServiceError } from "./errors";
import { assertOwnReceipt, receiptForMember } from "./receipts";

/** Why the OndeVai question is not asked for this group, or "ok" when it is (rule 30). */
export type RequestsAvailability = "ok" | "not_connected" | "disconnected" | "not_eur" | "none";

/** The user's OndeVai email, or null when they have not connected (rule 27). */
async function ondevaiEmailOf(userId: string): Promise<string | null> {
  const [row] = await db.select({ email: ondevaiConnections.ondevaiEmail }).from(ondevaiConnections).where(eq(ondevaiConnections.userId, userId));
  return row?.email ?? null;
}

/**
 * Forgets the user's connection when OndeVai says it is gone (rule 29): the user disconnected in
 * OndeVai. The Group screen then shows Connect OndeVai again.
 */
async function forgetConnection(userId: string): Promise<void> {
  await db.delete(ondevaiConnections).where(eq(ondevaiConnections.userId, userId));
}

/**
 * Asks OndeVai for the requests the user accepted as helper (contract 3.1). Throws "unavailable"
 * when OndeVai does not answer; returns null when OndeVai says the user is no longer connected,
 * after forgetting the connection (rule 29).
 */
async function fetchAccepted(userId: string, email: string): Promise<AcceptedRequest[] | null> {
  try {
    return parseAcceptedRequests(await callOndevai("GET", "/helpers/me/requests?status=accepted", { actingUser: email }));
  } catch (error) {
    if (error instanceof OndevaiRefusedError && error.code === "not_connected") {
      await forgetConnection(userId);
      return null;
    }
    if (error instanceof OndevaiUnavailableError) throw new ServiceError("unavailable", "OndeVai did not answer. It can take a minute to wake up.");
    console.error("OndeVai accepted requests failed", error);
    throw new ServiceError("unavailable", "Distill could not reach OndeVai. Try again later.");
  }
}

/**
 * Whether to ask "Is this receipt for OndeVai?" for a receipt in this group, and the requests to
 * choose from (SPEC.md rule 30): only when the user is connected, the group's currency is euro
 * (OndeVai works in euros) and OndeVai returns at least one request they accepted. Otherwise the
 * reason, so the screen can stay quiet or, after a disconnect in OndeVai, say Reconnect.
 */
export async function requestsForReceipt(userId: string, groupId: string) {
  await assertCurrentMember(userId, groupId);
  const [group] = await db.select({ currency: groups.currency }).from(groups).where(eq(groups.id, groupId));
  if (!group || group.currency !== "EUR") return { availability: "not_eur" as RequestsAvailability, requests: [] };
  const email = await ondevaiEmailOf(userId);
  if (!email) return { availability: "not_connected" as RequestsAvailability, requests: [] };
  const requests = await fetchAccepted(userId, email);
  if (requests === null) return { availability: "disconnected" as RequestsAvailability, requests: [] };
  return { availability: (requests.length > 0 ? "ok" : "none") as RequestsAvailability, requests };
}

/**
 * Records which accepted requests a receipt covers (SPEC.md rule 30). An empty list means "No":
 * the receipt goes on as an ordinary household receipt. The requests are fetched from OndeVai again
 * rather than taken from the screen, so only requests the user really accepted are kept, and a copy
 * is kept on the receipt so matching works while OndeVai sleeps. Only the person who scanned the
 * receipt, before it is saved.
 */
export async function chooseRequests(userId: string, receiptId: string, codes: string[]) {
  const receipt = await receiptForMember(userId, receiptId);
  assertOwnReceipt(receipt, userId);
  await assertCurrentMember(userId, receipt.groupId);
  if (receipt.status === "saved") throw new ServiceError("invalid", "This receipt is already saved.");
  const wanted = [...new Set(codes.map((c) => c.trim()).filter(Boolean))].slice(0, 10);

  let chosen: AcceptedRequest[] = [];
  if (wanted.length > 0) {
    const { availability, requests } = await requestsForReceipt(userId, receipt.groupId);
    if (availability === "disconnected" || availability === "not_connected") {
      throw new ServiceError("forbidden", "Your OndeVai account is not connected. Reconnect OndeVai on the Group screen.");
    }
    chosen = requests.filter((r) => wanted.includes(r.code));
    if (chosen.length !== wanted.length) throw new ServiceError("invalid", "One of these requests is no longer waiting for you on OndeVai.");
  }

  await db.transaction(async (tx) => {
    await tx.delete(receiptOndevaiRequests).where(eq(receiptOndevaiRequests.receiptId, receiptId));
    // Lines matched to a request no longer chosen go back to the household (rule 32).
    await tx
      .update(items)
      .set({ ondevaiRequestCode: null, ondevaiItemId: null, matchState: null })
      .where(and(eq(items.receiptId, receiptId), isNotNull(items.ondevaiRequestCode)));
    if (chosen.length > 0) {
      await tx.insert(receiptOndevaiRequests).values(chosen.map((r) => ({ receiptId, requestCode: r.code, request: r })));
    }
  });
  return { chosen: chosen.map((r) => ({ code: r.code, requesterFirstName: r.requesterFirstName })) };
}

/**
 * The member's answer on one matched line in review (SPEC.md rules 31 and 32). "keep": the line is
 * the neighbour's, and an unsure match is confirmed. "household": the line is not the neighbour's
 * and goes back to the household's split, unsorted, for the member to give a category. Only the
 * person who scanned the receipt, before it is saved.
 */
export async function answerMatch(userId: string, itemId: string, action: "keep" | "household") {
  const [line] = await db.select().from(items).where(eq(items.id, itemId));
  if (!line) throw new ServiceError("not_found", "Item not found.");
  const receipt = await receiptForMember(userId, line.receiptId);
  assertOwnReceipt(receipt, userId);
  await assertCurrentMember(userId, receipt.groupId);
  if (receipt.status !== "ready") throw new ServiceError("invalid", "This receipt is no longer being reviewed.");
  if (!line.ondevaiRequestCode) throw new ServiceError("invalid", "This line is not matched to OndeVai.");
  await db
    .update(items)
    .set(action === "keep"
      ? { matchState: null, updatedBy: userId, updatedAt: new Date() }
      : { ondevaiRequestCode: null, ondevaiItemId: null, matchState: null, updatedBy: userId, updatedAt: new Date() })
    .where(eq(items.id, itemId));
  return { itemId, action };
}

/** The requests chosen for a receipt, as kept when they were chosen (rule 30). */
async function chosenRequests(receiptId: string): Promise<AcceptedRequest[]> {
  const rows = await db.select().from(receiptOndevaiRequests).where(eq(receiptOndevaiRequests.receiptId, receiptId));
  return rows.map((r) => parseRequest(r.request)).filter((r) => r !== null);
}

/**
 * Sends a saved receipt's neighbour lines to OndeVai (SPEC.md rules 33 and 34, contract 3.2): one
 * call per request, all with the same send id, so a retry is never recorded twice. Sends that are
 * already sent, refused or moved to the household are left alone. Each send ends as sent, waiting
 * (OndeVai asleep or the account no longer connected; Send again later), not accepted or cancelled,
 * with OndeVai's reason kept for the screen. Only the person who scanned the receipt.
 * Returns the receipt's OndeVai block, as ondevaiBlock does.
 */
export async function sendToOndevai(userId: string, receiptId: string) {
  const receipt = await receiptForMember(userId, receiptId);
  assertOwnReceipt(receipt, userId);
  if (receipt.status !== "saved") throw new ServiceError("invalid", "Save the receipt first.");
  const pending = await db
    .select()
    .from(ondevaiSends)
    .where(and(eq(ondevaiSends.receiptId, receiptId), inArray(ondevaiSends.status, ["sending", "waiting"])));
  if (pending.length === 0) return ondevaiBlock(userId, receiptId);

  const email = await ondevaiEmailOf(userId);
  const requests = await chosenRequests(receiptId);
  const lines = await db
    .select()
    .from(items)
    .where(and(eq(items.receiptId, receiptId), isNotNull(items.ondevaiRequestCode), isNull(items.deletedAt)))
    .orderBy(asc(items.position));

  for (const send of pending) {
    const request = requests.find((r) => r.code === send.requestCode);
    const mine = lines
      .filter((l) => l.ondevaiRequestCode === send.requestCode && l.ondevaiItemId !== null)
      .map((l) => ({ ...l, ondevaiItemId: l.ondevaiItemId as number }));
    const body = request ? receiptMatchBody(receipt, request, mine, send.sendId, "distill_member") : null;
    let update: Partial<typeof ondevaiSends.$inferInsert>;
    if (!email) {
      update = { status: "waiting", lastErrorCode: "not_connected", lastErrorMessage: null };
    } else if (!body) {
      update = { status: "not_accepted", lastErrorCode: "nothing_bought", lastErrorMessage: null };
    } else {
      try {
        await callOndevai("PUT", `/requests/${encodeURIComponent(send.requestCode)}/receipt-match`, { body, actingUser: email });
        // What was sent and for whom, so OndeVai can look it up again by request code (contract 4.2).
        update = { status: "sent", sentAt: new Date(), lastErrorCode: null, lastErrorMessage: null, actingEmail: email, body };
      } catch (error) {
        if (error instanceof OndevaiRefusedError) {
          if (error.code === "not_connected") await forgetConnection(userId);
          update = { status: refusalOutcome(error.code), lastErrorCode: error.code ?? `http_${error.status}`, lastErrorMessage: error.reason };
        } else {
          if (!(error instanceof OndevaiUnavailableError)) console.error("OndeVai send failed", receiptId, error);
          update = { status: "waiting", lastErrorCode: "unavailable", lastErrorMessage: null };
        }
      }
    }
    await db
      .update(ondevaiSends)
      .set({ ...update, attempts: send.attempts + 1, lastAttemptAt: new Date() })
      .where(eq(ondevaiSends.id, send.id));
  }
  return ondevaiBlock(userId, receiptId);
}

/**
 * Rebuilds what a member's send for one request contained, for a send made before Distill kept
 * the body (before migration 0019, 12 Dec 2026), so OndeVai can still look it up (contract 4.2).
 * Returns the body and the OndeVai email of the receipt's payer today, or null when the receipt or
 * request is gone.
 */
export async function rebuildMemberSend(receiptId: string, code: string, sendId: string) {
  const [receipt] = await db.select().from(receipts).where(eq(receipts.id, receiptId));
  if (!receipt) return null;
  const request = (await chosenRequests(receiptId)).find((r) => r.code === code);
  if (!request) return null;
  const lines = await db
    .select()
    .from(items)
    .where(and(eq(items.receiptId, receiptId), eq(items.ondevaiRequestCode, code), isNull(items.deletedAt)))
    .orderBy(asc(items.position));
  const body = receiptMatchBody(receipt, request, lines.map((l) => ({ ...l, ondevaiItemId: l.ondevaiItemId as number })), sendId, "distill_member");
  return body ? { body, email: await ondevaiEmailOf(receipt.createdBy) } : null;
}

/**
 * The request's status from OndeVai (contract 3.3), for the helper only, because OndeVai answers
 * only the request's helper. Null when OndeVai does not answer or refuses; the screen then shows
 * the send status alone.
 */
async function requestStatus(email: string, code: string): Promise<{ status: string; repaid: boolean } | null> {
  try {
    const body = (await callOndevai("GET", `/requests/${encodeURIComponent(code)}`, { actingUser: email })) as Record<string, unknown> | null;
    if (!body || typeof body.status !== "string") return null;
    return { status: body.status, repaid: body.repaid === true };
  } catch {
    return null;
  }
}

/**
 * What the saved receipt shows in its OndeVai block (SPEC.md rule 36): per chosen request, the
 * neighbour's first name, the lines and their total, the send status with the reason when it was
 * not sent (rule 34), and for the helper the request's status on OndeVai (bought, delivered,
 * repaid). A request with nothing on the receipt says so. `live` asks OndeVai for the request's
 * status; it is left off for other members, and for the helper when only the send status is needed.
 */
export async function ondevaiBlock(userId: string, receiptId: string, live = false) {
  const receipt = await receiptForMember(userId, receiptId);
  const requests = await chosenRequests(receiptId);
  if (requests.length === 0) return { requests: [] };
  const sends = await db.select().from(ondevaiSends).where(eq(ondevaiSends.receiptId, receiptId));
  const lines = await db
    .select({ id: items.id, name: items.name, priceCents: items.priceCents, quantity: items.quantity, unit: items.unit, unitPriceCents: items.unitPriceCents, code: items.ondevaiRequestCode })
    .from(items)
    .where(and(eq(items.receiptId, receiptId), isNotNull(items.ondevaiRequestCode), isNull(items.deletedAt)))
    .orderBy(asc(items.position));
  const mine = receipt.createdBy === userId;
  const email = mine && live ? await ondevaiEmailOf(userId) : null;
  const [ledger] = await db.select({ status: ledgers.status }).from(ledgers).where(eq(ledgers.id, receipt.ledgerId));

  return {
    requests: await Promise.all(requests.map(async (r) => {
      const send = sends.find((s) => s.requestCode === r.code) ?? null;
      const own = lines.filter((l) => l.code === r.code);
      const remote = email && send?.status === "sent" ? await requestStatus(email, r.code) : null;
      const status = send?.status ?? "nothing";
      const outcome = status === "not_accepted" || status === "cancelled" || status === "waiting" ? status : null;
      return {
        code: r.code,
        requesterFirstName: r.requesterFirstName,
        lines: own.map((l) => ({ id: l.id, name: l.name, priceCents: l.priceCents, quantity: l.quantity, unit: l.unit, unitPriceCents: l.unitPriceCents })),
        totalCents: own.reduce((sum, l) => sum + l.priceCents, 0),
        sendStatus: status,
        reason: outcome ? refusalMessage(outcome, send?.lastErrorCode ?? null, r.requesterFirstName, remote?.status ?? null, send?.lastErrorMessage ?? null) : null,
        requestStatus: remote?.status ?? null,
        repaid: remote?.repaid ?? false,
        // Rule 35: the person who scanned it, while the period is open, after OndeVai refused.
        canMove: mine && ledger?.status === "open" && (status === "not_accepted" || status === "cancelled"),
        canSendAgain: mine && status === "waiting",
      };
    })),
  };
}

/**
 * Moves one request's lines from a saved receipt back into the household's split (SPEC.md rule
 * 35), after OndeVai refused or cancelled them (rule 34). The lines become unsorted household
 * items for the group to give a category, and the move is logged on each line (rule 14). Only the
 * person who scanned the receipt, a current member, while the receipt's period is open; never
 * after a successful send, so the neighbour and the household are never both charged.
 */
export async function moveToHousehold(userId: string, receiptId: string, code: string) {
  const receipt = await receiptForMember(userId, receiptId);
  assertOwnReceipt(receipt, userId);
  await assertCurrentMember(userId, receipt.groupId);
  const [ledger] = await db.select({ status: ledgers.status }).from(ledgers).where(eq(ledgers.id, receipt.ledgerId));
  if (receipt.status !== "saved" || ledger?.status !== "open") throw new ServiceError("invalid", "Lines can only be moved while the period is open.");
  const [send] = await db.select().from(ondevaiSends).where(and(eq(ondevaiSends.receiptId, receiptId), eq(ondevaiSends.requestCode, code)));
  if (!send || (send.status !== "not_accepted" && send.status !== "cancelled")) {
    throw new ServiceError("invalid", "Only lines OndeVai did not accept can be moved to the household.");
  }
  const [chosen] = await db
    .select()
    .from(receiptOndevaiRequests)
    .where(and(eq(receiptOndevaiRequests.receiptId, receiptId), eq(receiptOndevaiRequests.requestCode, code)));
  const name = (chosen && parseRequest(chosen.request)?.requesterFirstName) || "OndeVai";

  await db.transaction(async (tx) => {
    const moved = await tx
      .update(items)
      .set({ ondevaiRequestCode: null, ondevaiItemId: null, matchState: null, categoryId: null, updatedBy: userId, updatedAt: new Date() })
      .where(and(eq(items.receiptId, receiptId), eq(items.ondevaiRequestCode, code)))
      .returning({ id: items.id });
    if (moved.length > 0) {
      await tx.insert(itemChanges).values(moved.map((m) => ({ itemId: m.id, changedBy: userId, summary: `Moved to the household from ${name}'s OndeVai request` })));
    }
    await tx.update(ondevaiSends).set({ status: "moved_to_household" }).where(eq(ondevaiSends.id, send.id));
  });
  return ondevaiBlock(userId, receiptId);
}

/** The OndeVai block of a saved receipt, as the screen and the API receive it. */
export type OndevaiBlock = Awaited<ReturnType<typeof ondevaiBlock>>;
