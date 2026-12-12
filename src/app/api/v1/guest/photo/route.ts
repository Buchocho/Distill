/** POST /api/v1/guest/photo: start the guest's receipt and get a one-time upload link for its photo (SPEC.md rules 42, 45). Guest cookie only. */

import { withGuest } from "@/server/guestApi";
import { startGuestReceipt } from "@/server/services/guestReceipts";

export const dynamic = "force-dynamic";

export const POST = withGuest(async (session) => startGuestReceipt(session));
