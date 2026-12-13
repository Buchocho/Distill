/**
 * /api/v1/me/ondevai: the signed in user's OndeVai connection. Documented in docs/API.md.
 * GET: the connection (`ondevaiEmail`, `firstName`, `connectedAt`) or null (SPEC.md rule 27).
 *   With ?check=1, OndeVai is asked first whether the connection still stands; a disconnect made
 *   in OndeVai is then forgotten and answered { connection: null, disconnected: true } (rule 29).
 * POST: exchange a one-time code from OndeVai's connect page for the connection. Body { code }.
 *   For applications that run the connect page themselves; the Group screen uses
 *   /connect/ondevai/start and /connect/ondevai/callback, which also check the state (rules 27, 28).
 * DELETE: disconnect on both sides (rule 29).
 */

import { readJson, withUser } from "@/server/api";
import { checkConnection, connectOndevai, disconnectOndevai, getConnection } from "@/server/services/ondevai";

export const dynamic = "force-dynamic";

// OndeVai can take a minute to wake; the check waits for one answer of up to 30 seconds.
export const maxDuration = 60;

export const GET = withUser(async (user, request) => {
  if (new URL(request.url).searchParams.get("check") === "1") return checkConnection(user.id);
  return { connection: await getConnection(user.id) };
});

export const POST = withUser(async (user, request) => {
  const body = await readJson(request);
  return { connection: await connectOndevai(user.id, typeof body.code === "string" ? body.code : "") };
});

export const DELETE = withUser(async (user) => {
  await disconnectOndevai(user.id);
});
