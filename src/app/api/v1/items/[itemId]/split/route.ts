/**
 * POST /api/v1/items/{itemId}/split: split one line of a receipt still in review into two items by
 * quantity (SPEC.md rule 8c, decided 10 Dec 2026). Body: { count }, how many units move to the new
 * line. Only the person who scanned the receipt, only before saving, and only a line counted in
 * whole units (not a weight). The two prices always add up to the original line. Returns the new
 * line's id and both parts. Documented in docs/API.md.
 */

import { readJson, withUser } from "@/server/api";
import { splitItem } from "@/server/services/receipts";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ itemId: string }> };

export const POST = withUser<Ctx>(async (user, request, { params }) => {
  const { itemId } = await params;
  const body = await readJson(request);
  return splitItem(user.id, itemId, typeof body.count === "number" ? body.count : Number.NaN);
});
