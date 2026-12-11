/**
 * GET /api/v1/groups/{groupId}/ondevai-requests: whether to ask "Is this receipt for OndeVai?" for
 * a receipt in this group, and the requests the user accepted on OndeVai (SPEC.md rule 30).
 * Returns { availability, requests }: availability is ok, not_connected, disconnected (the user
 * disconnected in OndeVai, rule 29), not_eur or none. 503 when OndeVai does not answer.
 * Documented in docs/API.md.
 */

import { withUser } from "@/server/api";
import { requestsForReceipt } from "@/server/services/ondevaiReceipts";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ groupId: string }> };

export const GET = withUser<Ctx>(async (user, _request, { params }) => {
  const { groupId } = await params;
  return requestsForReceipt(user.id, groupId);
});
