/**
 * POST /api/v1/receipts/{receiptId}/ondevai/send: send, or send again, a saved receipt's neighbour
 * lines to OndeVai (SPEC.md rules 33 and 34). Same send id every time, so OndeVai never records it
 * twice. Only the person who scanned it. Returns the OndeVai block. Documented in docs/API.md.
 */

import { withUser } from "@/server/api";
import { sendToOndevai } from "@/server/services/ondevaiReceipts";

export const dynamic = "force-dynamic";
// One call per request, each up to 30 seconds while OndeVai wakes.
export const maxDuration = 60;

type Ctx = { params: Promise<{ receiptId: string }> };

export const POST = withUser<Ctx>(async (user, _request, { params }) => {
  const { receiptId } = await params;
  return sendToOndevai(user.id, receiptId);
});
