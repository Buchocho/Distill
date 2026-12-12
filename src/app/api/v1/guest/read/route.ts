/** POST /api/v1/guest/read: read the guest's photo; counts toward the reading limits (SPEC.md rules 41, 42). Body { localDate }. Guest cookie only. */

import { readJson } from "@/server/api";
import { withGuest } from "@/server/guestApi";
import { readGuestReceipt } from "@/server/services/guestReceipts";
import { isValidLocalDate, utcToday } from "@/domain/groups";

export const dynamic = "force-dynamic";
// The reading can take up to 50 seconds.
export const maxDuration = 60;

export const POST = withGuest(async (session, request) => {
  const body = await readJson(request);
  const localDate = typeof body.localDate === "string" && isValidLocalDate(body.localDate) ? body.localDate : utcToday();
  return readGuestReceipt(session, localDate);
});
