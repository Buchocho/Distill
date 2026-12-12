/** PATCH /api/v1/guest/lines/{lineId}: the helper's answer on a matched line. Body { action: "keep" | "drop" } (SPEC.md rules 31, 42). Guest cookie only. */

import { readJson } from "@/server/api";
import { withGuest } from "@/server/guestApi";
import { answerGuestLine } from "@/server/services/guestReceipts";
import { ServiceError } from "@/server/services/errors";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ lineId: string }> };

export const PATCH = withGuest<Ctx>(async (session, request, { params }) => {
  const { lineId } = await params;
  const body = await readJson(request);
  if (body.action !== "keep" && body.action !== "drop") throw new ServiceError("invalid", "Choose keep or drop.");
  return answerGuestLine(session, lineId, body.action);
});
