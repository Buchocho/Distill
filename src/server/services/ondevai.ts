/**
 * OndeVai connections service: connect, show and disconnect a user's OndeVai account.
 *
 * Why it matters: a Distill member who brings along groceries for neighbours on OndeVai connects
 * their account once (story of use case 1). The connection belongs to the user, not to a group,
 * and is what later lets Distill fetch the requests they accepted and send the neighbour's lines
 * in their name. Only services touch the database (architecture rule 2); the connection table is
 * read only for the signed in user, so nobody sees another person's OndeVai account.
 *
 * Business rules: SPEC.md rules 27 (connect through OndeVai's sign in, store email, first name,
 * connection id and date), 28 (one Distill account to one OndeVai account; connecting again
 * replaces the old connection) and 29 (Disconnect removes it on both sides). API contract section 2.
 */

import "server-only";
import { eq, or } from "drizzle-orm";
import { db } from "@/server/db/client";
import { ondevaiConnections } from "@/server/db/schema";
import { parseConnection } from "@/domain/ondevai";
import { callOndevai, OndevaiRefusedError, OndevaiUnavailableError } from "@/server/integrations/ondevai";
import { ServiceError } from "./errors";

/** The signed in user's OndeVai connection as the Group screen and the API show it. */
export interface ConnectionView {
  ondevaiEmail: string;
  firstName: string | null;
  connectedAt: string;
}

/** The user's own connection, or null when they have not connected an OndeVai account (rule 27). */
export async function getConnection(userId: string): Promise<ConnectionView | null> {
  const [row] = await db.select().from(ondevaiConnections).where(eq(ondevaiConnections.userId, userId));
  return row ? { ondevaiEmail: row.ondevaiEmail, firstName: row.firstName, connectedAt: row.connectedAt.toISOString() } : null;
}

/**
 * Asks OndeVai whether the user's connection still stands, and forgets it when it does not (SPEC.md
 * rule 29, agreed with OndeVai on 13 Dec 2026 as option (a)). A user can disconnect on OndeVai's
 * side, and OndeVai does not tell Distill; the contract's signal is 403 not_connected on Distill's
 * next call. So when the Group screen opens, the screen calls this in the background: it asks for
 * the user's accepted requests (contract 3.1), the lightest call that says "not connected".
 *
 * Returns the connection as it now stands and whether OndeVai answered. OndeVai asleep or any other
 * failure leaves the connection as it was ("checked: false"): only a clear "not connected" removes it.
 */
export async function checkConnection(userId: string): Promise<{ connection: ConnectionView | null; checked: boolean; disconnected: boolean }> {
  const connection = await getConnection(userId);
  if (!connection) return { connection: null, checked: false, disconnected: false };
  try {
    await callOndevai("GET", "/helpers/me/requests?status=accepted", { actingUser: connection.ondevaiEmail });
    return { connection, checked: true, disconnected: false };
  } catch (error) {
    if (error instanceof OndevaiRefusedError && error.code === "not_connected") {
      await db.delete(ondevaiConnections).where(eq(ondevaiConnections.userId, userId));
      return { connection: null, checked: true, disconnected: true };
    }
    if (!(error instanceof OndevaiUnavailableError)) console.error("OndeVai connection check failed", error);
    return { connection, checked: false, disconnected: false };
  }
}

/**
 * Exchanges the one-time code OndeVai returned for a connection and stores it (SPEC.md rules 27
 * and 28, contract POST /connections/exchange).
 *
 * The code proves the user signed in to that OndeVai account and confirmed. Storing replaces the
 * user's old connection, and removes any other Distill account's copy for the same OndeVai account,
 * because OndeVai keeps one connection per OndeVai account. If the user was connected to a
 * different OndeVai account before, Distill also tells OndeVai to remove that old connection, so it
 * is gone on both sides (rule 29). That last call is best effort: the new connection stands either
 * way, and OndeVai answers "not connected" to the old one once it replaces it.
 *
 * Throws "invalid" when the code is unknown, used or older than 5 minutes, and "unavailable" when
 * OndeVai does not answer.
 */
export async function connectOndevai(userId: string, code: string): Promise<ConnectionView> {
  if (!code.trim()) throw new ServiceError("invalid", "The connection code is missing.");
  let answer: unknown;
  try {
    answer = await callOndevai("POST", "/connections/exchange", { body: { code: code.trim() } });
  } catch (error) {
    throw asServiceError(error, "The connection took too long or was already used. Connect again.");
  }
  const connection = parseConnection(answer);
  if (!connection) {
    console.error("OndeVai exchange answer has an unexpected shape");
    throw new ServiceError("unavailable", "OndeVai sent an answer Distill could not read. Try again.");
  }

  const previous = await db.transaction(async (tx) => {
    const [old] = await tx.select().from(ondevaiConnections).where(eq(ondevaiConnections.userId, userId));
    await tx.delete(ondevaiConnections).where(or(
      eq(ondevaiConnections.userId, userId),
      eq(ondevaiConnections.ondevaiEmail, connection.ondevaiEmail),
      eq(ondevaiConnections.connectionId, connection.connectionId),
    ));
    await tx.insert(ondevaiConnections).values({ userId, ...connection });
    return old ?? null;
  });

  if (previous && previous.connectionId !== connection.connectionId) {
    await callOndevai("DELETE", `/connections/${encodeURIComponent(previous.connectionId)}`).catch((error: unknown) => {
      console.error("Could not remove the old OndeVai connection", error);
    });
  }
  return (await getConnection(userId)) as ConnectionView;
}

/**
 * Disconnects the user's OndeVai account on both sides (SPEC.md rule 29, contract
 * DELETE /connections/{connectionId}).
 *
 * OndeVai is told first and Distill's copy is removed only once OndeVai confirms, so a failed call
 * never leaves OndeVai holding a connection the user thinks is gone. OndeVai answers 204 also when
 * it has already removed the connection (for example the user disconnected in OndeVai), so that
 * case simply succeeds. Disconnecting when not connected does nothing. Receipts already sent are not
 * changed. Throws "unavailable" when OndeVai does not answer.
 */
export async function disconnectOndevai(userId: string): Promise<void> {
  const [row] = await db.select().from(ondevaiConnections).where(eq(ondevaiConnections.userId, userId));
  if (!row) return;
  try {
    await callOndevai("DELETE", `/connections/${encodeURIComponent(row.connectionId)}`);
  } catch (error) {
    throw asServiceError(error, "OndeVai refused to disconnect. Try again.");
  }
  await db.delete(ondevaiConnections).where(eq(ondevaiConnections.userId, userId));
}

/**
 * Turns a failed OndeVai call into a message the user can act on. OndeVai asleep or down becomes
 * "unavailable"; a refusal becomes "invalid" with `refusedMessage`, except a wrong partner key
 * (401), which is a setup fault on Distill's side and is logged rather than blamed on the user.
 */
function asServiceError(error: unknown, refusedMessage: string): ServiceError {
  if (error instanceof OndevaiUnavailableError) {
    return new ServiceError("unavailable", "OndeVai did not answer. It can take a minute to wake up. Try again.");
  }
  if (error instanceof OndevaiRefusedError && error.status !== 401) {
    return new ServiceError("invalid", refusedMessage);
  }
  console.error(error);
  return new ServiceError("unavailable", "Distill could not reach OndeVai. Try again later.");
}
