/**
 * The guest screen's work: a helper with no Distill account scans, checks and sends one receipt
 * to OndeVai within 10 minutes (use case 2, SPEC.md rules 39 to 45, API contract 4.1 and 3.2).
 *
 * Why it matters: OndeVai's helpers get Distill's reading and matching without signing up. They
 * arrive by the one-time link from POST /guest-sessions. Opening it starts the 10 minutes and puts
 * the link's secret in a short-lived cookie on that browser only, so a refresh keeps working but the
 * link cannot be opened anywhere else. When the time runs out everything is deleted; after a send
 * the photo is deleted at once and only the lines sent are kept, for 90 days, so OndeVai can look
 * them up (rule 44). Guest data has its own tables and never reaches a group (rule 45).
 *
 * Business rules: SPEC.md rules 31, 39 to 45. Contract 3.2 (source distill_guest) and 4.1.
 */

import "server-only";
import { randomBytes } from "node:crypto";
import { and, asc, count, desc, eq, gt, gte, inArray, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import { db } from "@/server/db/client";
import { guestLines, guestReceipts, guestSessions, ondevaiSends, readings } from "@/server/db/schema";
import {
  guestLimitReached, guestMayAct, KEEP_SENT_DAYS, resultUrl, SESSION_MINUTES, sessionLive, startOfLisbonDay, type GuestResult,
} from "@/domain/guest";
import { parsePairings, planMatch } from "@/domain/matching";
import { parseRequest, receiptMatchBody, refusalMessage, refusalOutcome, type AcceptedRequest } from "@/domain/ondevaiSend";
import { parseReading } from "@/domain/receipts";
import { splitLine } from "@/domain/lines";
import { isClockTime } from "@/domain/receipts";
import { GeminiBusyError, readReceiptPhotos } from "@/server/integrations/gemini";
import { pairLinesWithLists } from "@/server/integrations/geminiMatch";
import { createUploadLink, deletePhotos, downloadPhoto, guestPhotoPath } from "@/server/integrations/storage";
import { callOndevai, OndevaiRefusedError, OndevaiUnavailableError } from "@/server/integrations/ondevai";
import { ServiceError } from "./errors";
import { tokenHash } from "./guestSessions";

/** The name of the cookie that holds the guest link's secret on the helper's browser. */
export const GUEST_COOKIE = "distill_guest";

type Session = typeof guestSessions.$inferSelect;

/** The requests a session covers, as OndeVai sent them (rule 40). */
function requestsOf(session: Session): AcceptedRequest[] {
  return (Array.isArray(session.requests) ? session.requests : []).map(parseRequest).filter((r) => r !== null);
}

/**
 * Deletes everything a guest session holds: the photo, the reading and the corrections (rule 39),
 * and marks it with how it ended. Used when the time runs out and when the helper leaves.
 */
async function wipe(session: Session, status: "expired" | "cancelled" | "closed" | "not_accepted"): Promise<void> {
  const receipts = await db.select().from(guestReceipts).where(eq(guestReceipts.sessionId, session.id));
  const photos = receipts.map((r) => r.photoPath).filter((p): p is string => p !== null);
  await db.transaction(async (tx) => {
    // Only receipts not sent: a sent receipt's lines are kept for OndeVai (rule 44).
    await tx.delete(guestReceipts).where(and(eq(guestReceipts.sessionId, session.id), isNull(guestReceipts.sentAt)));
    await tx.update(guestSessions).set({ status }).where(eq(guestSessions.id, session.id));
  });
  await deletePhotos(photos).catch((e) => console.error("Guest photo delete failed", session.id, e));
}

/**
 * Opens a guest link (rule 39): the first time, within 2 minutes of its creation, it starts the 10
 * minutes and returns the session. A link opened before, too late or never issued returns why not.
 * The caller then keeps the link's secret in a cookie on this browser.
 */
export async function openGuestLink(token: string) {
  const [session] = await db.select().from(guestSessions).where(eq(guestSessions.tokenHash, tokenHash(token)));
  if (!session) return { problem: "unknown" as const };
  if (session.status !== "created") return { problem: "used" as const, session };
  const now = new Date();
  if (!sessionLive(session, now)) {
    await db.update(guestSessions).set({ status: "expired" }).where(eq(guestSessions.id, session.id));
    return { problem: "lapsed" as const, session };
  }
  // Only the first opening wins, even if the link is opened twice at the same moment.
  const opened = await db
    .update(guestSessions)
    .set({ status: "opened", openedAt: now, expiresAt: new Date(now.getTime() + SESSION_MINUTES * 60_000) })
    .where(and(eq(guestSessions.id, session.id), eq(guestSessions.status, "created")))
    .returning();
  return opened[0] ? { session: opened[0] } : { problem: "used" as const, session };
}

/**
 * The guest session behind the cookie, refreshed for the time rules: a session whose 10 minutes are
 * over is wiped and marked expired here (rule 39), so nothing outlives the time even if the helper
 * simply closes the tab. `sending` allows the 90 seconds a Send in progress may take. Returns null
 * when the cookie holds no known session.
 */
export async function guestFromCookie(token: string | null, sending = false): Promise<Session | null> {
  if (!token) return null;
  const [session] = await db.select().from(guestSessions).where(eq(guestSessions.tokenHash, tokenHash(token)));
  if (!session) return null;
  // A Send tapped in time may finish up to 90 seconds late; anything else ends at the 10 minutes.
  if (session.status === "opened" && !guestMayAct(session.expiresAt, new Date(), sending)) {
    await wipe(session, "expired");
    return { ...session, status: "expired" };
  }
  return session;
}

/** Refuses an action unless the session is open and within its time (Send gets 90 seconds more). */
function assertActive(session: Session, sending = false): void {
  if (session.status !== "opened" || !guestMayAct(session.expiresAt, new Date(), sending)) {
    throw new ServiceError("forbidden", "This session has ended. Go back to OndeVai and tap Upload receipt again.");
  }
}

/** The session's current receipt, the latest one scanned. */
async function currentReceipt(sessionId: string) {
  const [receipt] = await db
    .select()
    .from(guestReceipts)
    .where(eq(guestReceipts.sessionId, sessionId))
    .orderBy(desc(guestReceipts.createdAt))
    .limit(1);
  return receipt ?? null;
}

/**
 * Everything the guest screen shows (rule 42): the time left, the neighbours' requests, and the
 * receipt read so far with its lines and which request each is for, plus the last send's outcome.
 * The return address goes back with each result, so the screen can return the helper to OndeVai.
 */
export async function guestState(session: Session) {
  const receipt = session.status === "opened" || session.status === "sent" || session.status === "not_accepted" ? await currentReceipt(session.id) : null;
  const lines = receipt
    ? await db.select().from(guestLines).where(eq(guestLines.guestReceiptId, receipt.id)).orderBy(asc(guestLines.position))
    : [];
  const sends = receipt ? await db.select().from(ondevaiSends).where(eq(ondevaiSends.guestReceiptId, receipt.id)) : [];
  const requests = requestsOf(session);
  return {
    sessionId: session.id,
    status: session.status,
    expiresAt: session.expiresAt?.toISOString() ?? null,
    returnTo: {
      sent: resultUrl(session.returnUrl, session.id, "sent"),
      expired: resultUrl(session.returnUrl, session.id, "expired"),
      cancelled: resultUrl(session.returnUrl, session.id, "cancelled"),
      not_accepted: resultUrl(session.returnUrl, session.id, "not_accepted"),
    },
    requests: requests.map((r) => {
      const send = sends.find((s) => s.requestCode === r.code);
      const outcome = send?.status === "not_accepted" || send?.status === "cancelled" || send?.status === "waiting" ? send.status : null;
      return {
        code: r.code,
        requesterFirstName: r.requesterFirstName,
        items: r.items.map((i) => ({ itemId: i.itemId, product: i.product, brand: i.brand, quantity: i.quantity })),
        sendStatus: send?.status ?? null,
        reason: outcome ? refusalMessage(outcome, send?.lastErrorCode ?? null, r.requesterFirstName, null, send?.lastErrorMessage ?? null) : null,
      };
    }),
    receipt: receipt && {
      id: receipt.id,
      status: receipt.status,
      storeName: receipt.storeName,
      purchaseDate: receipt.purchaseDate,
      purchaseTime: receipt.purchaseTime?.slice(0, 5) ?? null,
      totalCents: receipt.totalCents,
      lines: lines.map((l) => ({
        id: l.id, name: l.name, brand: l.brand, quantity: l.quantity, unit: l.unit, unitPriceCents: l.unitPriceCents,
        priceCents: l.priceCents, requestCode: l.ondevaiRequestCode, unclear: l.matchState === "unclear",
      })),
    },
  };
}

/**
 * Starts a receipt in the guest session and returns a one-time upload link for its photo, stored
 * apart from every group (rule 45). A new photo replaces the receipt scanned before, which is
 * deleted with its photo.
 */
export async function startGuestReceipt(session: Session) {
  assertActive(session);
  const old = await db.select().from(guestReceipts).where(and(eq(guestReceipts.sessionId, session.id), isNull(guestReceipts.sentAt)));
  const [receipt] = await db.insert(guestReceipts).values({ sessionId: session.id }).returning();
  const path = guestPhotoPath(session.id, receipt.id);
  await db.update(guestReceipts).set({ photoPath: path }).where(eq(guestReceipts.id, receipt.id));
  if (old.length > 0) {
    await db.delete(guestReceipts).where(inArray(guestReceipts.id, old.map((o) => o.id)));
    await deletePhotos(old.map((o) => o.photoPath).filter((p): p is string => p !== null)).catch(() => {});
  }
  return { receiptId: receipt.id, upload: await createUploadLink(path) };
}

/**
 * Reads the guest's photo with Gemini (rules 6, 6c, 6d, 41) and keeps the lines, store, date, time
 * and total. Each reading counts toward the helper's 20 a day and the 100 a day for all guests,
 * checked again here because a retry uses another reading. Returns "ready", or "failed" with
 * "busy" when Gemini's quota is reached, so the screen can say try again.
 */
export async function readGuestReceipt(session: Session, localToday: string): Promise<{ status: "ready" | "failed"; reason?: "busy" }> {
  assertActive(session);
  const receipt = await currentReceipt(session.id);
  if (!receipt?.photoPath || receipt.sentAt) throw new ServiceError("invalid", "Take a photo of the receipt first.");
  // A new receipt starts as "reading" before any reading runs, so a double tap is told apart by a
  // reading the helper started in the last minute (a reading takes at most 50 seconds).
  if (receipt.status === "reading") {
    const [{ recent }] = await db
      .select({ recent: count() })
      .from(readings)
      .where(and(eq(readings.helperEmail, session.helperEmail), gte(readings.startedAt, new Date(Date.now() - 60_000))));
    if (recent > 0) throw new ServiceError("too_many", "This receipt is already being read.");
  }
  const since = startOfLisbonDay(new Date());
  const [{ helper }] = await db.select({ helper: count() }).from(readings).where(and(eq(readings.helperEmail, session.helperEmail), gte(readings.startedAt, since)));
  const [{ partner }] = await db.select({ partner: count() }).from(readings).where(and(isNotNull(readings.helperEmail), gte(readings.startedAt, since)));
  if (guestLimitReached(helper, partner)) throw new ServiceError("too_many", "No more receipt readings today. Try again tomorrow.");

  await db.insert(readings).values({ helperEmail: session.helperEmail });
  await db.update(guestReceipts).set({ status: "reading" }).where(eq(guestReceipts.id, receipt.id));
  try {
    const reading = parseReading(await readReceiptPhotos([await downloadPhoto(receipt.photoPath)], [], localToday));
    await db.transaction(async (tx) => {
      await tx.delete(guestLines).where(eq(guestLines.guestReceiptId, receipt.id));
      if (reading.items.length > 0) {
        await tx.insert(guestLines).values(reading.items.map((item, i) => ({
          guestReceiptId: receipt.id,
          position: i + 1,
          name: item.name,
          brand: item.brand,
          quantity: item.quantity,
          unit: item.unit,
          unitPriceCents: item.unitPriceCents,
          priceCents: item.priceCents ?? 0,
        })));
      }
      await tx.update(guestReceipts).set({
        status: "ready",
        storeName: reading.storeName,
        purchaseDate: reading.purchaseDate,
        purchaseTime: reading.purchaseTime,
        totalCents: reading.totalCents,
      }).where(eq(guestReceipts.id, receipt.id));
    });
    return { status: "ready" };
  } catch (error) {
    console.error("Guest reading failed", session.id, error);
    await db.update(guestReceipts).set({ status: "failed" }).where(eq(guestReceipts.id, receipt.id));
    return error instanceof GeminiBusyError ? { status: "failed", reason: "busy" } : { status: "failed" };
  }
}

/**
 * Matches the guest's lines to the session's requests (rule 31), as for a member: the model pairs
 * lines with list items, code counts units and applies the brand rule, a line only partly for a
 * request is split, and unsure lines are marked for the helper to confirm. Running it again starts
 * from the lines as they are, with earlier matches cleared.
 */
export async function matchGuestReceipt(session: Session) {
  assertActive(session);
  const receipt = await currentReceipt(session.id);
  if (!receipt || receipt.status !== "ready") throw new ServiceError("invalid", "Read the receipt first.");
  const requests = requestsOf(session);
  const lines = await db.select().from(guestLines).where(eq(guestLines.guestReceiptId, receipt.id)).orderBy(asc(guestLines.position));
  let raw: unknown;
  try {
    raw = await pairLinesWithLists(lines, requests);
  } catch (error) {
    console.error("Guest matching failed", session.id, error);
    throw new ServiceError("invalid", error instanceof GeminiBusyError ? "Matching is busy. Try again in a minute." : "Could not match the lines. Try again.");
  }
  const plan = planMatch(lines, requests, parsePairings(raw, lines, requests));
  await db.transaction(async (tx) => {
    await tx.update(guestLines).set({ ondevaiRequestCode: null, ondevaiItemId: null, matchState: null }).where(eq(guestLines.guestReceiptId, receipt.id));
    for (const a of plan.assignments) {
      const line = lines.find((l) => l.id === a.lineId);
      if (!line) continue;
      let targetId = line.id;
      if (a.take !== null) {
        // Only some units are for the request: they move to a line of their own (rule 8c).
        const parts = splitLine({ ...line, discountCents: null }, a.take);
        // Make room just below the line, so the new part sits next to it.
        await tx.update(guestLines)
          .set({ position: sql`${guestLines.position} + 1` })
          .where(and(eq(guestLines.guestReceiptId, receipt.id), gt(guestLines.position, line.position)));
        await tx.update(guestLines).set({ quantity: parts.kept.quantity, priceCents: parts.kept.priceCents }).where(eq(guestLines.id, line.id));
        const [created] = await tx.insert(guestLines).values({
          guestReceiptId: receipt.id, position: line.position + 1, name: line.name, brand: line.brand, unit: line.unit,
          unitPriceCents: line.unitPriceCents, quantity: parts.moved.quantity, priceCents: parts.moved.priceCents,
        }).returning({ id: guestLines.id });
        targetId = created.id;
      }
      await tx.update(guestLines)
        .set({ ondevaiRequestCode: a.requestCode, ondevaiItemId: a.itemId, matchState: a.unclear ? "unclear" : null })
        .where(eq(guestLines.id, targetId));
    }
  });
  return { matchedLines: plan.assignments.length, toConfirm: plan.assignments.filter((a) => a.unclear).length };
}

/** The helper's answer on a matched line: it is the neighbour's, or it is not (rules 31, 42). */
export async function answerGuestLine(session: Session, lineId: string, action: "keep" | "drop") {
  assertActive(session);
  const receipt = await currentReceipt(session.id);
  const [line] = await db.select().from(guestLines).where(eq(guestLines.id, lineId));
  if (!receipt || !line || line.guestReceiptId !== receipt.id || !line.ondevaiRequestCode) throw new ServiceError("not_found", "Line not found.");
  await db.update(guestLines)
    .set(action === "keep" ? { matchState: null } : { ondevaiRequestCode: null, ondevaiItemId: null, matchState: null })
    .where(eq(guestLines.id, lineId));
  return { lineId, action };
}

/**
 * Corrections to what was read: store, date and time (rule 42). These are what OndeVai checks, so
 * a misread date or time can be fixed and sent again after a refusal, within the 10 minutes (rule 43).
 */
export async function correctGuestReceipt(session: Session, input: { storeName: string | null; purchaseDate: string | null; purchaseTime: string | null }) {
  assertActive(session);
  const receipt = await currentReceipt(session.id);
  if (!receipt || receipt.status !== "ready" || receipt.sentAt) throw new ServiceError("invalid", "There is no receipt to correct.");
  if (input.purchaseDate !== null && !/^\d{4}-\d{2}-\d{2}$/.test(input.purchaseDate)) throw new ServiceError("invalid", "Check the date.");
  if (input.purchaseTime !== null && !isClockTime(input.purchaseTime)) throw new ServiceError("invalid", "Check the time.");
  await db.update(guestReceipts).set({
    storeName: input.storeName?.trim().slice(0, 80) || null,
    purchaseDate: input.purchaseDate,
    purchaseTime: input.purchaseTime,
  }).where(eq(guestReceipts.id, receipt.id));
  return { receiptId: receipt.id };
}

/**
 * Sends the guest's matched lines to OndeVai (rules 43 and 44, contract 3.2 with source
 * distill_guest): one call per request that has lines, with one send id for the receipt, reused if
 * the helper corrects the date or time and sends again. When every request with lines is sent, the
 * session ends as "sent": the photo is deleted at once and only the lines sent are kept, for 90
 * days. A refusal is kept with OndeVai's reason so the helper can correct and send again, or go
 * back. A Send tapped in time completes even if the 10 minutes end meanwhile.
 */
export async function sendGuestReceipt(session: Session) {
  assertActive(session, true);
  const receipt = await currentReceipt(session.id);
  if (!receipt || receipt.status !== "ready") throw new ServiceError("invalid", "Read the receipt first.");
  const lines = await db.select().from(guestLines).where(eq(guestLines.guestReceiptId, receipt.id)).orderBy(asc(guestLines.position));
  if (lines.some((l) => l.matchState === "unclear")) throw new ServiceError("invalid", "Answer the lines marked to check first.");
  const requests = requestsOf(session);
  const withLines = requests.filter((r) => lines.some((l) => l.ondevaiRequestCode === r.code));
  if (withLines.length === 0) throw new ServiceError("invalid", "Nothing on this receipt is for a request. Go back to OndeVai.");

  const existing = await db.select().from(ondevaiSends).where(eq(ondevaiSends.guestReceiptId, receipt.id));
  const sendId = existing[0]?.sendId ?? `snd_${randomBytes(8).toString("hex")}`;
  for (const request of withLines) {
    let send = existing.find((s) => s.requestCode === request.code);
    if (send?.status === "sent") continue;
    if (!send) {
      [send] = await db.insert(ondevaiSends).values({ sendId, guestReceiptId: receipt.id, requestCode: request.code }).returning();
    }
    const mine = lines
      .filter((l) => l.ondevaiRequestCode === request.code && l.ondevaiItemId !== null)
      .map((l) => ({ ...l, ondevaiItemId: l.ondevaiItemId as number }));
    const body = receiptMatchBody({ ...receipt, purchaseTime: receipt.purchaseTime }, request, mine, sendId, "distill_guest");
    let update: Partial<typeof ondevaiSends.$inferInsert>;
    if (!body) {
      update = { status: "not_accepted", lastErrorCode: "nothing_bought", lastErrorMessage: null };
    } else {
      try {
        await callOndevai("PUT", `/requests/${encodeURIComponent(request.code)}/receipt-match`, { body, actingUser: session.helperEmail });
        update = { status: "sent", sentAt: new Date(), lastErrorCode: null, lastErrorMessage: null, actingEmail: session.helperEmail, body };
      } catch (error) {
        if (error instanceof OndevaiRefusedError) {
          // A refusal a correction can fix stays "waiting" for the next Send (rule 43).
          const outcome = refusalOutcome(error.code);
          const fixable = error.code === "purchased_before_acceptance" || error.code === "purchase_time_missing";
          update = { status: fixable ? "waiting" : outcome, lastErrorCode: error.code ?? `http_${error.status}`, lastErrorMessage: error.reason };
        } else {
          if (!(error instanceof OndevaiUnavailableError)) console.error("Guest send failed", session.id, error);
          update = { status: "waiting", lastErrorCode: "unavailable", lastErrorMessage: null };
        }
      }
    }
    await db.update(ondevaiSends).set({ ...update, attempts: send.attempts + 1, lastAttemptAt: new Date() }).where(eq(ondevaiSends.id, send.id));
  }

  const after = await db.select().from(ondevaiSends).where(eq(ondevaiSends.guestReceiptId, receipt.id));
  const allSent = withLines.every((r) => after.find((s) => s.requestCode === r.code)?.status === "sent");
  if (allSent) await finishGuest(session, "sent");
  return { sent: allSent, unavailable: after.some((s) => s.lastErrorCode === "unavailable" && s.status === "waiting") };
}

/**
 * Ends a guest session with a result for OndeVai (rules 43 and 44): "sent" after a successful send;
 * "not_accepted" when the helper gives up after a refusal; "cancelled" when they leave. The photo
 * is deleted in every case. Lines sent to a request are kept for 90 days with the receipt's store,
 * date, time and total; everything else is deleted. Returns the address back to OndeVai.
 */
export async function finishGuest(session: Session, result: Exclude<GuestResult, "expired">): Promise<string> {
  const receipt = await currentReceipt(session.id);
  const sends = receipt ? await db.select().from(ondevaiSends).where(eq(ondevaiSends.guestReceiptId, receipt.id)) : [];
  const sentCodes = sends.filter((s) => s.status === "sent").map((s) => s.requestCode);
  if (receipt && sentCodes.length > 0) {
    await db.transaction(async (tx) => {
      // Lines not sent to a request are the helper's own shopping and are not kept (rule 44).
      const lines = await tx.select({ id: guestLines.id, code: guestLines.ondevaiRequestCode }).from(guestLines).where(eq(guestLines.guestReceiptId, receipt.id));
      const drop = lines.filter((l) => !l.code || !sentCodes.includes(l.code)).map((l) => l.id);
      if (drop.length > 0) await tx.delete(guestLines).where(inArray(guestLines.id, drop));
      await tx.update(guestReceipts).set({
        status: "sent", sentAt: new Date(), photoPath: null, deleteAfter: new Date(Date.now() + KEEP_SENT_DAYS * 86_400_000),
      }).where(eq(guestReceipts.id, receipt.id));
      await tx.update(guestSessions).set({ status: result }).where(eq(guestSessions.id, session.id));
    });
    if (receipt.photoPath) await deletePhotos([receipt.photoPath]).catch((e) => console.error("Guest photo delete failed", session.id, e));
  } else {
    await wipe(session, result === "sent" ? "closed" : result);
  }
  return resultUrl(session.returnUrl, session.id, result);
}

/**
 * Daily clean-up, run by the keep-alive job: sessions whose time ran out are wiped (in case the
 * helper never came back), and guest receipts past their 90 days are deleted with their lines and
 * sends (rules 39 and 44). Returns how many of each.
 */
export async function cleanUpGuests(now = new Date()) {
  const due = await db
    .select()
    .from(guestSessions)
    .where(or(
      and(eq(guestSessions.status, "opened"), lt(guestSessions.expiresAt, new Date(now.getTime() - 5 * 60_000))),
      and(eq(guestSessions.status, "created"), lt(guestSessions.linkExpiresAt, now)),
    ));
  for (const session of due) await wipe(session, "expired");
  const old = await db.delete(guestReceipts).where(lt(guestReceipts.deleteAfter, now)).returning({ id: guestReceipts.id });
  return { expiredSessions: due.length, deletedReceipts: old.length };
}
