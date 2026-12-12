/**
 * /guest/<token>: the one-time link OndeVai sends a helper to (SPEC.md rules 38 and 39, contract 4.1).
 *
 * The first opening, within 2 minutes of the link's creation, starts the helper's 10 minutes and
 * keeps the link's secret in a cookie on this browser only, then shows the guest screen at /guest.
 * A refresh of the screen keeps working through the cookie; the link itself cannot be opened again,
 * on this browser or any other. A used, late or unknown link shows why on /guest.
 */

import { NextResponse } from "next/server";
import { GUEST_COOKIE, openGuestLink } from "@/server/services/guestReceipts";
import { SESSION_MINUTES } from "@/domain/guest";

export const dynamic = "force-dynamic";

// Opens the link and moves the helper to the guest screen.
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const url = new URL(request.url);
  const opened = token.length >= 20 && token.length <= 100 ? await openGuestLink(token) : { problem: "unknown" as const };
  if ("problem" in opened) return NextResponse.redirect(new URL(`/guest?problem=${opened.problem}`, url.origin));
  const res = NextResponse.redirect(new URL("/guest", url.origin));
  // Lasts a little longer than the session, so a Send tapped at the end still finds it.
  res.cookies.set(GUEST_COOKIE, token, { httpOnly: true, secure: url.protocol === "https:", sameSite: "lax", path: "/", maxAge: (SESSION_MINUTES + 5) * 60 });
  return res;
}
