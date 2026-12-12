/**
 * Shared handling for the guest screen's API routes under /api/v1/guest (use case 2).
 *
 * Why it matters: a guest helper has no Distill account, so these routes cannot use the sign in
 * of src/server/api.ts. The guest is known only by the secret of the one-time link, kept in a
 * cookie on their browser when they opened it (SPEC.md rules 38 and 39). Each call finds the
 * session from that cookie, and a session whose time is over is wiped before anything else runs.
 * Errors use the same shape as Distill's own API, `{ "error": "..." }`, because the guest screen
 * is Distill's own page.
 */

import "server-only";
import { GUEST_COOKIE, guestFromCookie } from "@/server/services/guestReceipts";
import { ServiceError, STATUS } from "@/server/services/errors";
import type { guestSessions } from "@/server/db/schema";

type Session = typeof guestSessions.$inferSelect;

/** Reads the guest link's secret from the request's cookies. */
export function guestToken(cookieHeader: string | null): string | null {
  const raw = (cookieHeader ?? "").split(";").map((c) => c.trim()).find((c) => c.startsWith(`${GUEST_COOKIE}=`));
  return raw ? decodeURIComponent(raw.slice(GUEST_COOKIE.length + 1)) || null : null;
}

/**
 * Wraps a guest API route: refuses with 403 when the cookie holds no live session, then runs the
 * handler with the session and sends its result as JSON. ServiceErrors become their status and
 * message; anything else is logged and answered "Something went wrong." with 500.
 */
export function withGuest<C>(handler: (session: Session, request: Request, context: C) => Promise<unknown>) {
  return async (request: Request, context: C) => {
    try {
      // Only Send may run past the 10 minutes, to finish a send tapped in time (rule 39).
      const sending = new URL(request.url).pathname.endsWith("/send");
      const session = await guestFromCookie(guestToken(request.headers.get("cookie")), sending);
      if (!session) throw new ServiceError("forbidden", "This link has ended. Go back to OndeVai and tap Upload receipt again.");
      const result = await handler(session, request, context);
      return Response.json(result ?? { ok: true });
    } catch (error) {
      if (error instanceof ServiceError) return Response.json({ error: error.message }, { status: STATUS[error.code] });
      console.error(error);
      return Response.json({ error: "Something went wrong." }, { status: 500 });
    }
  };
}
