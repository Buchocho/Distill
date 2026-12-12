/**
 * POST /api/v1/guest-sessions: OndeVai asks for a one-time link when a helper with no Distill
 * account taps "Upload receipt", then sends the helper straight to it (SPEC.md rules 38 to 41, API
 * contract 4.1). Called only by OndeVai's server with Distill's partner key and the helper's OndeVai
 * email in X-Acting-User. Body { returnUrl, requests }. Answers 201 { sessionId, url,
 * linkExpiresAt, sessionMinutes }, or the contract's errors (400 invalid_body, 401 invalid_key,
 * 429 reading_limit_reached or partner_limit_reached). Documented in docs/API.md.
 */

import { checkSessionBody } from "@/domain/guest";
import { PartnerError, readPartnerJson, withPartner } from "@/server/partnerApi";
import { createGuestSession } from "@/server/services/guestSessions";

export const dynamic = "force-dynamic";

export const POST = withPartner(async (helperEmail, request) => {
  const input = checkSessionBody(await readPartnerJson(request));
  if ("error" in input) throw new PartnerError(400, "invalid_body", input.error);
  const result = await createGuestSession(helperEmail, input, new URL(request.url).origin);
  if ("limit" in result) {
    throw new PartnerError(429, result.limit ?? "reading_limit_reached", result.limit === "partner_limit_reached"
      ? "Distill has reached today's limit of guest readings. Try again tomorrow."
      : "This helper has used 20 receipt readings today. Try again tomorrow.");
  }
  return { status: 201, body: result.session };
});
