/**
 * Guest sessions and request look-ups: the two things OndeVai asks of Distill (API contract
 * section 4, use case 2).
 *
 * Why it matters: an OndeVai helper with no Distill account still gets Distill's receipt reading
 * and matching. OndeVai asks for a one-time link when the helper taps "Upload receipt" and sends
 * them straight to it (SPEC.md rules 38 to 41). And for either use case, OndeVai can ask what
 * Distill sent for a request, so a send lost on the way (a closed tab, OndeVai asleep) is never
 * lost for good (contract 4.2, rule 44).
 *
 * Only these partner endpoints reach this file, and only after the partner key was checked
 * (src/server/partnerApi.ts). The link's secret part is never stored, only its hash, so the
 * database alone cannot open a session. The guest screen itself is step A3-10.
 */

import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, count, desc, eq, gte, inArray, isNotNull, sql } from "drizzle-orm";
import { db } from "@/server/db/client";
import { guestReceipts, guestSessions, ondevaiSends, readings } from "@/server/db/schema";
import {
  guestLimitReached, LINK_MINUTES, linesStatus, SESSION_MINUTES, startOfLisbonDay, type GuestSessionInput,
} from "@/domain/guest";
import { rebuildMemberSend } from "./ondevaiReceipts";

/** The hash under which a link's secret is stored; the secret itself is only in the link. */
export function tokenHash(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * Creates a guest session for a helper (SPEC.md rules 38 to 41, contract POST /guest-sessions).
 *
 * The reading limits are checked first, before any link exists: the helper's 20 readings a day and
 * 100 guest readings a day for all of OndeVai's helpers together, both counted from midnight in
 * Portugal. A new session closes the helper's older open sessions, so a helper has one at a time
 * (rule 40). The link works once and lapses after 2 minutes if not opened; the 10 minutes start
 * when it is opened (rule 39). `origin` is Distill's own address, for the link.
 */
export async function createGuestSession(helperEmail: string, input: GuestSessionInput, origin: string) {
  const since = startOfLisbonDay(new Date());
  const [{ helper }] = await db
    .select({ helper: count() })
    .from(readings)
    .where(and(eq(readings.helperEmail, helperEmail), gte(readings.startedAt, since)));
  const [{ partner }] = await db
    .select({ partner: count() })
    .from(readings)
    .where(and(isNotNull(readings.helperEmail), gte(readings.startedAt, since)));
  const limit = guestLimitReached(helper, partner);
  if (limit) return { limit };

  const token = randomBytes(24).toString("base64url");
  const id = `gs_${randomBytes(6).toString("hex")}`;
  const linkExpiresAt = new Date(Date.now() + LINK_MINUTES * 60_000);
  await db.transaction(async (tx) => {
    await tx
      .update(guestSessions)
      .set({ status: "closed" })
      .where(and(eq(guestSessions.helperEmail, helperEmail), inArray(guestSessions.status, ["created", "opened"])));
    await tx.insert(guestSessions).values({
      id,
      tokenHash: tokenHash(token),
      helperEmail,
      requests: input.requests,
      returnUrl: input.returnUrl,
      linkExpiresAt,
    });
  });
  return {
    session: {
      sessionId: id,
      url: `${origin}/guest/${token}`,
      linkExpiresAt: linkExpiresAt.toISOString(),
      sessionMinutes: SESSION_MINUTES,
    },
  };
}

/**
 * What Distill has for one OndeVai request (contract GET /requests/{code}/lines, rule 44): the
 * latest completed send, from a member's receipt or a guest's, with exactly the body sent; or,
 * when nothing was sent, whether the helper has a session open for it, one that ran out, or none.
 *
 * A send belongs to the helper it was made for: anyone else gets "not_the_helper". Sends made
 * before Distill kept the body (12 Dec 2026) are rebuilt from the saved lines.
 */
export async function requestLines(helperEmail: string, code: string) {
  const [sent] = await db
    .select({ send: ondevaiSends, sessionId: guestReceipts.sessionId })
    .from(ondevaiSends)
    .leftJoin(guestReceipts, eq(guestReceipts.id, ondevaiSends.guestReceiptId))
    .where(and(eq(ondevaiSends.requestCode, code), eq(ondevaiSends.status, "sent")))
    .orderBy(desc(ondevaiSends.sentAt))
    .limit(1);
  if (sent) {
    let body = sent.send.body;
    let owner = sent.send.actingEmail;
    if (body === null && sent.send.receiptId) {
      const rebuilt = await rebuildMemberSend(sent.send.receiptId, code, sent.send.sendId);
      body = rebuilt?.body ?? null;
      owner = rebuilt?.email ?? null;
    }
    if (owner?.toLowerCase() !== helperEmail) return { forbidden: true as const };
    if (body !== null) {
      return {
        lines: {
          code,
          status: "sent" as const,
          sessionId: sent.sessionId ?? null,
          sentAt: sent.send.sentAt?.toISOString() ?? null,
          match: body,
        },
      };
    }
  }

  // Nothing sent: the helper's sessions that covered this request, newest first.
  const sessions = await db
    .select({ status: guestSessions.status, linkExpiresAt: guestSessions.linkExpiresAt, openedAt: guestSessions.openedAt, expiresAt: guestSessions.expiresAt, id: guestSessions.id })
    .from(guestSessions)
    .where(and(eq(guestSessions.helperEmail, helperEmail), sql`${guestSessions.requests} @> ${JSON.stringify([{ code }])}::jsonb`))
    .orderBy(desc(guestSessions.createdAt))
    .limit(5);
  const status = linesStatus(sessions, new Date());
  return {
    lines: {
      code,
      status,
      sessionId: status === "none" ? null : sessions[0].id,
      sentAt: null,
    },
  };
}
