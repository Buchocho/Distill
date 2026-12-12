/**
 * Shared handling for the endpoints OndeVai calls on Distill (API contract sections 1, 2 and 4).
 *
 * Why it matters: these endpoints are not called by a signed in member but by OndeVai's server,
 * on behalf of one of its helpers. Every call must carry Distill's partner key, which only OndeVai
 * holds (it is set on Vercel as DISTILL_INBOUND_KEY and never appears in code), and the helper's
 * OndeVai email in X-Acting-User. Every call is logged with the acting user, as the contract's
 * accepted risk requires (section 2). Errors use the contract's shape, `{ "error": { "code",
 * "message" } }`, not the shape of Distill's own API.
 */

import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { isEmail } from "@/domain/guest";

/** An error from the contract's lists, sent to OndeVai as `{ error: { code, message } }`. */
export class PartnerError extends Error {
  constructor(public readonly status: number, public readonly code: string, message: string) {
    super(message);
  }
}

/** Compares the key sent with the key set, without leaking how much of it matched. */
function keyMatches(sent: string, expected: string): boolean {
  const a = createHash("sha256").update(sent).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

/**
 * Wraps a partner endpoint. Before the handler: refuses a missing or wrong key with 401
 * invalid_key, and a missing or malformed X-Acting-User with 400 invalid_body (contract section 1).
 * After: sends the handler's result as JSON with `status` (200 unless the handler says otherwise).
 * A PartnerError becomes its status and code; anything else is logged and answered with 500
 * internal_error, which the contract lets OndeVai retry once.
 */
export function withPartner<C>(
  handler: (actingEmail: string, request: Request, context: C) => Promise<{ status?: number; body: unknown }>,
) {
  return async (request: Request, context: C) => {
    try {
      const expected = process.env.DISTILL_INBOUND_KEY;
      if (!expected) {
        console.error("DISTILL_INBOUND_KEY is not set");
        throw new PartnerError(503, "unavailable", "Distill cannot take partner calls right now.");
      }
      const auth = request.headers.get("authorization") ?? "";
      const sent = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
      if (!sent || !keyMatches(sent, expected)) throw new PartnerError(401, "invalid_key", "Missing or wrong partner key.");
      const acting = request.headers.get("x-acting-user")?.trim().toLowerCase() ?? null;
      if (!isEmail(acting)) throw new PartnerError(400, "invalid_body", "Send the helper's OndeVai email in X-Acting-User.");
      // The contract's accepted risk: every call is logged with who it was made for (section 2).
      console.info("OndeVai partner call", request.method, new URL(request.url).pathname, acting);
      const { status, body } = await handler(acting, request, context);
      return Response.json(body, { status: status ?? 200 });
    } catch (error) {
      if (error instanceof PartnerError) {
        return Response.json({ error: { code: error.code, message: error.message } }, { status: error.status });
      }
      console.error(error);
      return Response.json({ error: { code: "internal_error", message: "Something went wrong on Distill." } }, { status: 500 });
    }
  };
}

/** Reads a JSON body for a partner endpoint; anything that is not JSON is 400 invalid_body. */
export async function readPartnerJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new PartnerError(400, "invalid_body", "Send a JSON body.");
  }
}
