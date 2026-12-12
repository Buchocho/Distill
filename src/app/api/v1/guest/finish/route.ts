/**
 * POST /api/v1/guest/finish: end the session and get the address back to OndeVai with the result
 * (SPEC.md rules 43, 44, contract 4.1). Body { result: "sent" | "cancelled" | "not_accepted" }.
 * Guest cookie only.
 */

import { readJson } from "@/server/api";
import { withGuest } from "@/server/guestApi";
import { finishGuest } from "@/server/services/guestReceipts";

export const dynamic = "force-dynamic";

export const POST = withGuest(async (session, request) => {
  const body = await readJson(request);
  const result = body.result === "sent" || body.result === "not_accepted" ? body.result : "cancelled";
  return { returnTo: await finishGuest(session, result) };
});
