/**
 * PATCH /api/v1/items/{itemId}/ondevai: the member's answer on a line matched to an OndeVai request,
 * in review (SPEC.md rules 31 and 32). Body { action: "keep" | "household" }: keep confirms the line
 * is the neighbour's; household gives it back to the household's split. Documented in docs/API.md.
 */

import { readJson, withUser } from "@/server/api";
import { answerMatch } from "@/server/services/ondevaiReceipts";
import { ServiceError } from "@/server/services/errors";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ itemId: string }> };

export const PATCH = withUser<Ctx>(async (user, request, { params }) => {
  const { itemId } = await params;
  const body = await readJson(request);
  if (body.action !== "keep" && body.action !== "household") throw new ServiceError("invalid", "Choose keep or household.");
  return answerMatch(user.id, itemId, body.action);
});
