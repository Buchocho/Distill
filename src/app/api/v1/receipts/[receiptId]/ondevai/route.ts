/**
 * GET /api/v1/receipts/{receiptId}/ondevai: the OndeVai block of a saved receipt (SPEC.md rule 36):
 * per request, the lines, the send status, the reason when OndeVai refused, and with ?live=1 the
 * request's status on OndeVai for the person who scanned it. Members of the group only.
 * Documented in docs/API.md.
 */

import { withUser } from "@/server/api";
import { ondevaiBlock } from "@/server/services/ondevaiReceipts";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Ctx = { params: Promise<{ receiptId: string }> };

export const GET = withUser<Ctx>(async (user, request, { params }) => {
  const { receiptId } = await params;
  return ondevaiBlock(user.id, receiptId, new URL(request.url).searchParams.get("live") === "1");
});
