/** PATCH /api/v1/guest/receipt: correct the store, date and time read (SPEC.md rules 42, 43). Body { storeName, purchaseDate, purchaseTime }. Guest cookie only. */

import { readJson } from "@/server/api";
import { withGuest } from "@/server/guestApi";
import { correctGuestReceipt } from "@/server/services/guestReceipts";

export const dynamic = "force-dynamic";

const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

export const PATCH = withGuest(async (session, request) => {
  const body = await readJson(request);
  return correctGuestReceipt(session, { storeName: text(body.storeName), purchaseDate: text(body.purchaseDate), purchaseTime: text(body.purchaseTime) });
});
