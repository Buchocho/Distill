/**
 * POST /api/v1/receipts/{receiptId}/ondevai/{code}/move: move a request's lines OndeVai refused or
 * cancelled back into the household's split (SPEC.md rule 35). Only the person who scanned the
 * receipt, while the period is open. Returns the OndeVai block. Documented in docs/API.md.
 */

import { withUser } from "@/server/api";
import { moveToHousehold } from "@/server/services/ondevaiReceipts";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ receiptId: string; code: string }> };

export const POST = withUser<Ctx>(async (user, _request, { params }) => {
  const { receiptId, code } = await params;
  return moveToHousehold(user.id, receiptId, decodeURIComponent(code));
});
