/**
 * POST /api/v1/receipts/{receiptId}/match: match a receipt in review against the OndeVai requests
 * its helper chose (SPEC.md rule 31). No body. Lines for a request leave the household's split
 * (rule 32); a line only partly for a request is split (rule 8c); unsure lines are marked for the
 * helper to confirm. Returns { outcomes, matchedLines, toConfirm }. Only the person who scanned the
 * receipt, before saving. Running it again starts again from the reading's lines. Documented in
 * docs/API.md.
 */

import { withUser } from "@/server/api";
import { matchReceipt } from "@/server/services/matching";

export const dynamic = "force-dynamic";
// The model can take up to 30 seconds to pair the lines.
export const maxDuration = 60;

type Ctx = { params: Promise<{ receiptId: string }> };

export const POST = withUser<Ctx>(async (user, _request, { params }) => {
  const { receiptId } = await params;
  return matchReceipt(user.id, receiptId);
});
