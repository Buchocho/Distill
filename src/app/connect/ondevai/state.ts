/**
 * The short-lived cookie that ties a Connect OndeVai tap to OndeVai's answer.
 *
 * Why it matters: when OndeVai sends the user back with a one-time code, Distill must be sure the
 * user started that connection themselves, in this browser, a moment ago (API contract section 2,
 * step 4; SPEC.md rule 27). The cookie holds the random `state` Distill sent to OndeVai and the
 * group the user came from, so they land back on that group's Group screen. It is readable only by
 * the server, sent only to /connect/ondevai, and lasts 10 minutes.
 */

import "server-only";
import { randomBytes } from "node:crypto";
import type { NextResponse } from "next/server";

const NAME = "ondevai_connect";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A new random state value, too long to guess. */
export function newState(): string {
  return randomBytes(24).toString("base64url");
}

/** Stores the state and the group on the response that sends the user to OndeVai. */
export function setConnectCookie(res: NextResponse, state: string, groupId: string, secure: boolean): void {
  // Lax lets the browser send the cookie on OndeVai's redirect back, which is a normal link visit.
  res.cookies.set(NAME, `${state}.${groupId}`, { httpOnly: true, secure, sameSite: "lax", path: "/connect/ondevai", maxAge: 600 });
}

/** Reads the state and group from the request's cookies; null when missing or not well formed. */
export function readConnectCookie(cookieHeader: string | null): { state: string; groupId: string } | null {
  const raw = (cookieHeader ?? "").split(";").map((c) => c.trim()).find((c) => c.startsWith(`${NAME}=`));
  if (!raw) return null;
  const [state, groupId] = decodeURIComponent(raw.slice(NAME.length + 1)).split(".");
  if (!state || !groupId || !UUID.test(groupId)) return null;
  return { state, groupId };
}

/** Removes the cookie once it has been used, so the same state cannot be used twice. */
export function clearConnectCookie(res: NextResponse): void {
  res.cookies.set(NAME, "", { path: "/connect/ondevai", maxAge: 0 });
}

/** True when the group id looks like one of Distill's ids. */
export function isGroupId(value: string | null): value is string {
  return !!value && UUID.test(value);
}
