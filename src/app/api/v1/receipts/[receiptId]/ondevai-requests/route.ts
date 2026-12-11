/**
 * PUT /api/v1/receipts/{receiptId}/ondevai-requests: which accepted OndeVai requests this receipt
 * covers (SPEC.md rule 30). Body { codes: string[] }; an empty list means the receipt is not for
 * OndeVai. Only the person who scanned it, before saving. Documented in docs/API.md.
 */

import { readJson, withUser } from "@/server/api";
import { chooseRequests } from "@/server/services/ondevaiReceipts";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ receiptId: string }> };

export const PUT = withUser<Ctx>(async (user, request, { params }) => {
  const { receiptId } = await params;
  const body = await readJson(request);
  const codes = Array.isArray(body.codes) ? body.codes.filter((c): c is string => typeof c === "string") : [];
  return chooseRequests(user.id, receiptId, codes);
});
