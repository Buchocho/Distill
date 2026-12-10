/**
 * /api/v1/me/ondevai: the signed in user's OndeVai connection. Documented in docs/API.md.
 * GET: the connection (`ondevaiEmail`, `firstName`, `connectedAt`) or null (SPEC.md rule 27).
 * POST: exchange a one-time code from OndeVai's connect page for the connection. Body { code }.
 *   For applications that run the connect page themselves; the Group screen uses
 *   /connect/ondevai/start and /connect/ondevai/callback, which also check the state (rules 27, 28).
 * DELETE: disconnect on both sides (rule 29).
 */

import { readJson, withUser } from "@/server/api";
import { connectOndevai, disconnectOndevai, getConnection } from "@/server/services/ondevai";

export const dynamic = "force-dynamic";

export const GET = withUser(async (user) => ({ connection: await getConnection(user.id) }));

export const POST = withUser(async (user, request) => {
  const body = await readJson(request);
  return { connection: await connectOndevai(user.id, typeof body.code === "string" ? body.code : "") };
});

export const DELETE = withUser(async (user) => {
  await disconnectOndevai(user.id);
});
