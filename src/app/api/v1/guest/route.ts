/** GET /api/v1/guest: the guest screen's state: time left, requests, receipt and lines (SPEC.md rule 42). Guest cookie only. */

import { withGuest } from "@/server/guestApi";
import { guestState } from "@/server/services/guestReceipts";

export const dynamic = "force-dynamic";

export const GET = withGuest(async (session) => guestState(session));
