/**
 * /connect/ondevai/start?groupId=<id>: where the Connect OndeVai button on the Group screen leads
 * (SPEC.md rule 27, API contract section 2, step 1).
 *
 * Signs the user in first if needed, creates a random state, keeps it in a short-lived cookie with
 * the group they came from, and sends them to OndeVai's connect page. OndeVai only accepts Distill's
 * live address as the way back, so connecting works on the live app and not on preview deployments.
 */

import { NextResponse } from "next/server";
import { requireUser } from "@/server/session";
import { connectPageUrl } from "@/domain/ondevai";
import { isGroupId, newState, setConnectCookie } from "../state";

export const dynamic = "force-dynamic";

// Sends the signed in user to OndeVai's connect page with a fresh state.
export async function GET(request: Request) {
  const url = new URL(request.url);
  const groupId = url.searchParams.get("groupId");
  if (!isGroupId(groupId)) return NextResponse.redirect(new URL("/groups", url.origin));
  await requireUser(`/groups/${groupId}/invite`);
  const state = newState();
  const res = NextResponse.redirect(connectPageUrl(state, url.origin));
  setConnectCookie(res, state, groupId, url.protocol === "https:");
  return res;
}
