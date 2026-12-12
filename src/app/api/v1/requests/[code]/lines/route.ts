/**
 * GET /api/v1/requests/{code}/lines: what Distill sent to OndeVai for one request, so a send lost
 * on the way can always be recovered (SPEC.md rule 44, API contract 4.2). Called only by OndeVai's
 * server with Distill's partner key and the request's helper in X-Acting-User. Answers { code,
 * status, sessionId, sentAt, match }: status is sent (match is the body sent), in_progress, expired
 * or none. 403 not_the_helper when the lines were sent for another helper. Documented in docs/API.md.
 */

import { PartnerError, withPartner } from "@/server/partnerApi";
import { requestLines } from "@/server/services/guestSessions";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ code: string }> };

export const GET = withPartner<Ctx>(async (helperEmail, _request, { params }) => {
  const code = decodeURIComponent((await params).code).trim();
  if (!code || code.length > 40) throw new PartnerError(400, "invalid_body", "Send a request code.");
  const result = await requestLines(helperEmail, code);
  if ("forbidden" in result) throw new PartnerError(403, "not_the_helper", "These lines were sent for another helper.");
  return { body: result.lines };
});
