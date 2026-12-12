/** POST /api/v1/guest/match: match the guest's lines to the neighbours' lists (SPEC.md rule 31). Guest cookie only. */

import { withGuest } from "@/server/guestApi";
import { matchGuestReceipt } from "@/server/services/guestReceipts";

export const dynamic = "force-dynamic";
// The model can take up to 30 seconds to pair the lines.
export const maxDuration = 60;

export const POST = withGuest(async (session) => matchGuestReceipt(session));
