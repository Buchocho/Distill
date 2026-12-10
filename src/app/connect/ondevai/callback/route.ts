/**
 * /connect/ondevai/callback: where OndeVai sends the user back after they confirm or cancel the
 * connection (SPEC.md rule 27, API contract section 2, steps 3 to 5). Path agreed in contract 0.5.
 *
 * Checks the state against the cookie set when the user tapped Connect, exchanges the one-time code
 * for the connection, and returns the user to the Group screen they came from with the outcome in
 * the address, where it is shown in plain words. The cookie is removed in every case.
 */

import { NextResponse } from "next/server";
import { requireUser } from "@/server/session";
import { readCallback, type ConnectOutcome } from "@/domain/ondevai";
import { connectOndevai } from "@/server/services/ondevai";
import { ServiceError } from "@/server/services/errors";
import { clearConnectCookie, readConnectCookie } from "../state";

export const dynamic = "force-dynamic";

// Finishes a connect attempt and reports how it went on the Group screen.
export async function GET(request: Request) {
  const url = new URL(request.url);
  const saved = readConnectCookie(request.headers.get("cookie"));
  const user = await requireUser(saved ? `/groups/${saved.groupId}/invite` : "/groups");
  const back = (outcome: ConnectOutcome) => {
    const target = saved ? `/groups/${saved.groupId}/invite?ondevai=${outcome}` : "/groups";
    const res = NextResponse.redirect(new URL(target, url.origin));
    clearConnectCookie(res);
    return res;
  };

  const result = readCallback(url.searchParams, saved?.state ?? null);
  if (result.kind === "cancelled") return back("cancelled");
  // A wrong or missing state is treated like an expired attempt: the user simply connects again.
  if (result.kind === "invalid") return back("expired");
  try {
    await connectOndevai(user.id, result.code);
    return back("connected");
  } catch (error) {
    if (error instanceof ServiceError) return back(error.code === "unavailable" ? "unavailable" : "expired");
    console.error(error);
    return back("failed");
  }
}
