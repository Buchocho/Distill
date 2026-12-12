/**
 * Rules for guest sessions, as pure functions (use case 2).
 *
 * Why it matters: a helper on OndeVai who has no Distill account taps "Upload receipt" in OndeVai.
 * OndeVai asks Distill for a one-time link and sends the helper straight to it, where they scan,
 * check and send the receipt to OndeVai without signing in (SPEC.md rules 38 to 45, API contract
 * section 4). These functions check what OndeVai sends, set the time limits, apply the reading
 * limits and say what Distill has for a request, so all of it can be tested without a database.
 */

import { parseRequest, type AcceptedRequest } from "./ondevaiSend";
import { ONDEVAI_ORIGIN } from "./ondevai";

/** The link lapses if not opened within this many minutes (rule 39). */
export const LINK_MINUTES = 2;
/** Once opened, the helper has this many minutes to scan, check and send (rule 39). */
export const SESSION_MINUTES = 10;
/** Readings a helper may start in a day, the same as a member (rules 10a and 41). */
export const HELPER_DAILY_READINGS = 20;
/** Guest readings all helpers together may start in a day through OndeVai's key (rule 41). */
export const PARTNER_DAILY_READINGS = 100;
/** The most requests one session may cover. OndeVai sends every request the helper accepted. */
export const MAX_SESSION_REQUESTS = 10;

/** What OndeVai sends to POST /guest-sessions, once checked. */
export interface GuestSessionInput {
  returnUrl: string;
  requests: AcceptedRequest[];
}

/**
 * Checks the body of POST /guest-sessions (contract 4.1). The return address must be on OndeVai's
 * own site, so a link can never send a helper to another site; every request needs a code and at
 * least one list item. Returns the checked input, or the reason it is refused.
 */
export function checkSessionBody(body: unknown): GuestSessionInput | { error: string } {
  if (typeof body !== "object" || body === null) return { error: "Send a JSON body." };
  const b = body as Record<string, unknown>;
  const returnUrl = typeof b.returnUrl === "string" ? b.returnUrl.trim() : "";
  if (!isOndevaiAddress(returnUrl)) return { error: `returnUrl must start with ${ONDEVAI_ORIGIN}/.` };
  if (!Array.isArray(b.requests) || b.requests.length === 0) return { error: "Send at least one request." };
  if (b.requests.length > MAX_SESSION_REQUESTS) return { error: `Send at most ${MAX_SESSION_REQUESTS} requests.` };
  const requests = b.requests.map(parseRequest);
  if (requests.some((r) => r === null || r.items.length === 0)) return { error: "Every request needs a code and at least one item." };
  const codes = requests.map((r) => r!.code);
  if (new Set(codes).size !== codes.length) return { error: "A request appears twice." };
  return { returnUrl, requests: requests as AcceptedRequest[] };
}

/**
 * True when an address is on OndeVai's site (contract 4.1). Compared as a parsed address, so
 * "https://ondevai.onrender.com.evil.example/" or an address with a user name is refused.
 */
export function isOndevaiAddress(value: string): boolean {
  try {
    const url = new URL(value);
    return url.origin === ONDEVAI_ORIGIN && !url.username && !url.password && value.startsWith(`${ONDEVAI_ORIGIN}/`);
  } catch {
    return false;
  }
}

/** True when an email looks like an email; the acting user is OndeVai's email of the helper (contract 2). */
export function isEmail(value: string | null): value is string {
  return !!value && value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

/**
 * Which reading limit, if any, stops a new guest session (SPEC.md rule 41, contract 4.1): the
 * helper's own 20 a day, then all guest readings through OndeVai's key, 100 a day. Checked before
 * the link is made, so the helper is not sent to Distill for nothing.
 */
export function guestLimitReached(helperToday: number, partnerToday: number): "reading_limit_reached" | "partner_limit_reached" | null {
  if (helperToday >= HELPER_DAILY_READINGS) return "reading_limit_reached";
  if (partnerToday >= PARTNER_DAILY_READINGS) return "partner_limit_reached";
  return null;
}

/**
 * The start of the current day in Portugal, as a moment in time. Reading limits count per day,
 * and OndeVai's helpers are in Portugal (contract section 1: Europe/Lisbon), so the day starts at
 * midnight Lisbon time, which is 23:00 UTC the day before in summer.
 */
export function startOfLisbonDay(now: Date): Date {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Lisbon", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  // How far Lisbon's clock is ahead of UTC right now, then midnight on Lisbon's date less that.
  const lisbonAsUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
  const offset = lisbonAsUtc - Math.floor(now.getTime() / 1000) * 1000;
  return new Date(Date.UTC(+parts.year, +parts.month - 1, +parts.day) - offset);
}

/** A guest session as stored, with what the time rules need. */
export interface SessionTimes {
  status: string;
  linkExpiresAt: Date;
  openedAt: Date | null;
  expiresAt: Date | null;
}

/**
 * Whether a guest session is still usable now (rule 39): a link never opened lapses after 2
 * minutes; an opened session lasts 10 minutes. A session that was sent, closed, cancelled or
 * refused is over whatever the time.
 */
export function sessionLive(s: SessionTimes, now: Date): boolean {
  if (s.status === "created") return now < s.linkExpiresAt;
  if (s.status === "opened") return s.expiresAt !== null && now < s.expiresAt;
  return false;
}

/** What GET /requests/{code}/lines says when Distill has no send for the request (contract 4.2). */
export type LinesStatus = "none" | "in_progress" | "expired";

/**
 * Picks the status for a request with no completed send (contract 4.2): "in_progress" while a
 * session covering it is live, "expired" when the latest such session ran out, "none" when no
 * session ever covered it. `sessions` are the helper's sessions that include the request, newest first.
 */
export function linesStatus(sessions: readonly SessionTimes[], now: Date): LinesStatus {
  if (sessions.length === 0) return "none";
  return sessionLive(sessions[0], now) ? "in_progress" : "expired";
}

/** How long after the 10 minutes a Send tapped in time may still finish (rule 39). */
export const SEND_GRACE_SECONDS = 90;
/** How long a guest's sent lines are kept, so OndeVai can look them up (rule 44). */
export const KEEP_SENT_DAYS = 90;

/** How a guest session ends, as sent back to OndeVai in the return address (contract 4.1). */
export type GuestResult = "sent" | "expired" | "cancelled" | "not_accepted";

/**
 * The address the helper returns to in OndeVai, with the session id and how it ended (contract
 * 4.1): OndeVai's own page plus `?sessionId=gs_...&result=sent`. Only OndeVai addresses are ever
 * stored as return addresses (checkSessionBody), so this never leads anywhere else.
 */
export function resultUrl(returnUrl: string, sessionId: string, result: GuestResult): string {
  const url = new URL(returnUrl);
  url.searchParams.set("sessionId", sessionId);
  url.searchParams.set("result", result);
  return url.toString();
}

/**
 * Whether a guest may still act now (rule 39): within the 10 minutes, or for a Send, up to 90
 * seconds after, so a Send tapped just before the end still completes.
 */
export function guestMayAct(expiresAt: Date | null, now: Date, sending = false): boolean {
  if (!expiresAt) return false;
  return now.getTime() < expiresAt.getTime() + (sending ? SEND_GRACE_SECONDS * 1000 : 0);
}

/** Minutes and seconds left, for the timer on the guest screen, never below zero. */
export function timeLeft(expiresAt: Date, now: Date): { minutes: number; seconds: number; warn: boolean } {
  const total = Math.max(0, Math.ceil((expiresAt.getTime() - now.getTime()) / 1000));
  // The screen warns when 5 minutes or less are left (rule 39).
  return { minutes: Math.floor(total / 60), seconds: total % 60, warn: total <= 5 * 60 };
}
