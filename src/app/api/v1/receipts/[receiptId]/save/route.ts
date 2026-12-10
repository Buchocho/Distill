/**
 * POST /api/v1/receipts/{receiptId}/save: save a reviewed receipt (SPEC.md rules 7 to 9, stories
 * US2 and US5). Body: { storeName, receiptNumber, purchaseDate, purchaseTime, totalCents, items: [{ id, name, priceCents,
 * discountCents, categoryId, proposedCategory }] }. discountCents is information only (rule 6). id is the
 * line's id from the reading, so its quantity, unit, unit price and brand are kept (rule 6c); optional.
 * Refused if the items do not add up to totalCents, or there is no total (rule 8).
 * Refused if the same store and receipt number is already saved in the group (rule 9c). Items may have no category. Members only. Documented in docs/API.md.
 */

import { readJson, withUser } from "@/server/api";
import { saveReceipt, type SaveReceiptInput } from "@/server/services/receipts";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ receiptId: string }> };

/** Text or null. Anything else becomes null. */
const textOrNull = (v: unknown) => (typeof v === "string" && v.trim() ? v : null);

/**
 * Turns the request body into the service's input. Wrong types become empty values, so the caller
 * gets the normal validation messages rather than a crash (same approach as POST /groups).
 */
function toSaveInput(body: Record<string, unknown>): SaveReceiptInput {
  const list = Array.isArray(body.items) ? body.items : [];
  return {
    storeName: typeof body.storeName === "string" ? body.storeName : "",
    receiptNumber: textOrNull(body.receiptNumber),
    purchaseDate: textOrNull(body.purchaseDate),
    // Optional: a caller that sends no time leaves the time as read (rule 6d).
    purchaseTime: "purchaseTime" in body ? textOrNull(body.purchaseTime) : undefined,
    totalCents: typeof body.totalCents === "number" ? body.totalCents : null,
    items: list.map((raw) => {
      const i = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
      return {
        id: textOrNull(i.id) ?? undefined,
        name: typeof i.name === "string" ? i.name : "",
        priceCents: typeof i.priceCents === "number" ? i.priceCents : Number.NaN,
        discountCents: typeof i.discountCents === "number" ? i.discountCents : null,
        categoryId: textOrNull(i.categoryId),
        proposedCategory: textOrNull(i.proposedCategory),
      };
    }),
  };
}

export const POST = withUser<Ctx>(async (user, request, { params }) => {
  const { receiptId } = await params;
  return saveReceipt(user.id, receiptId, toSaveInput(await readJson(request)));
});
