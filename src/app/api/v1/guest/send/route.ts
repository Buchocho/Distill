/** POST /api/v1/guest/send: send the matched lines to OndeVai (SPEC.md rules 43, 44, contract 3.2). Guest cookie only. */

import { withGuest } from "@/server/guestApi";
import { sendGuestReceipt } from "@/server/services/guestReceipts";

export const dynamic = "force-dynamic";
// One call per request, each up to 30 seconds while OndeVai wakes.
export const maxDuration = 60;

export const POST = withGuest(async (session) => sendGuestReceipt(session));
