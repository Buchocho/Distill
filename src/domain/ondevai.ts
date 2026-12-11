/**
 * The rules for connecting a Distill account to an OndeVai account, as pure functions.
 *
 * Why it matters: a member who brings along groceries for neighbours on OndeVai connects their
 * account once, so Distill can fetch the requests they accepted and send the neighbour's lines
 * (SPEC.md rules 27 to 29). Connecting goes through OndeVai's own sign in page and comes back with
 * a one-time code (API contract section 2, "Connecting accounts"). This file builds the address of
 * that page, reads what OndeVai sends back, and checks OndeVai's answers, so each step can be tested
 * without calling OndeVai.
 */

/** OndeVai's address, fixed by the API contract (section 1). */
export const ONDEVAI_ORIGIN = "https://ondevai.onrender.com";

/** Where Distill's server calls OndeVai's API (contract section 1). */
export const ONDEVAI_API = `${ONDEVAI_ORIGIN}/api/v1`;

/** The path OndeVai sends the user back to, agreed in contract 0.5 (section 2). */
export const CALLBACK_PATH = "/connect/ondevai/callback";

/**
 * The address of OndeVai's connect page for one attempt (SPEC.md rule 27, contract section 2,
 * step 1). `state` is the random value Distill checks when the user comes back; `distillOrigin` is
 * this app's own address, which OndeVai only accepts for the live app.
 */
export function connectPageUrl(state: string, distillOrigin: string): string {
  const url = new URL(`${ONDEVAI_ORIGIN}/connect/distill`);
  url.searchParams.set("state", state);
  url.searchParams.set("returnUrl", `${distillOrigin}${CALLBACK_PATH}`);
  return url.toString();
}

/** What OndeVai's redirect back to Distill means. */
export type CallbackResult =
  | { kind: "code"; code: string }
  | { kind: "cancelled" }
  | { kind: "invalid" };

/**
 * Reads the query of OndeVai's redirect back to Distill (contract section 2, steps 3 and 4).
 *
 * The `state` must equal the value Distill created when the user tapped Connect, otherwise the
 * answer is "invalid": this stops another site from sending a user back with a code for someone
 * else's OndeVai account. A cancel from OndeVai is "cancelled". Anything else without a code is
 * "invalid".
 */
export function readCallback(params: URLSearchParams, expectedState: string | null): CallbackResult {
  const state = params.get("state");
  if (!expectedState || !state || state !== expectedState) return { kind: "invalid" };
  if (params.get("error") === "cancelled") return { kind: "cancelled" };
  const code = params.get("code")?.trim();
  if (!code || code.length > 200) return { kind: "invalid" };
  return { kind: "code", code };
}

/** A connection as OndeVai returns it from POST /connections/exchange (contract section 2). */
export interface OndevaiConnection {
  connectionId: string;
  ondevaiEmail: string;
  firstName: string | null;
}

/**
 * Checks OndeVai's answer to the code exchange and keeps only what Distill stores (SPEC.md rule 27:
 * the OndeVai email, first name and connection id). Returns null when a required field is missing,
 * so a broken answer never creates a half connection. The email is kept in lower case, because it
 * is later sent as the acting user and compared by OndeVai.
 */
export function parseConnection(body: unknown): OndevaiConnection | null {
  if (typeof body !== "object" || body === null) return null;
  const b = body as Record<string, unknown>;
  const id = typeof b.connectionId === "string" ? b.connectionId.trim() : "";
  const email = typeof b.ondevaiEmail === "string" ? b.ondevaiEmail.trim().toLowerCase() : "";
  if (!id || !email.includes("@")) return null;
  const first = typeof b.firstName === "string" && b.firstName.trim() ? b.firstName.trim() : null;
  return { connectionId: id, ondevaiEmail: email, firstName: first };
}

/**
 * Reads the error code from an OndeVai error answer (`{ "error": { "code", "message" } }`,
 * contract section 1). Returns null when the body has another shape.
 */
export function errorCode(body: unknown): string | null {
  if (typeof body !== "object" || body === null) return null;
  const error = (body as Record<string, unknown>).error;
  if (typeof error !== "object" || error === null) return null;
  const code = (error as Record<string, unknown>).code;
  return typeof code === "string" ? code : null;
}

/** Reads OndeVai's sentence from an error answer (contract section 1); null when there is none. */
export function errorMessage(body: unknown): string | null {
  if (typeof body !== "object" || body === null) return null;
  const error = (body as Record<string, unknown>).error;
  if (typeof error !== "object" || error === null) return null;
  const message = (error as Record<string, unknown>).message;
  return typeof message === "string" && message.trim() ? message.trim().slice(0, 300) : null;
}

/** The outcomes of a connect attempt that the Group screen reports (rule 27). */
export type ConnectOutcome = "connected" | "cancelled" | "expired" | "unavailable" | "failed";

/**
 * The sentence the Group screen shows after a connect attempt, in plain words. `email` is the
 * OndeVai email for "connected".
 */
export function connectMessage(outcome: ConnectOutcome, email?: string): string {
  switch (outcome) {
    case "connected": return email ? `Done. Your OndeVai account ${email} is connected.` : "Done. Your OndeVai account is connected.";
    case "cancelled": return "You cancelled on OndeVai. Nothing was connected.";
    case "expired": return "The connection took too long or was already used. Tap Connect OndeVai again.";
    case "unavailable": return "OndeVai did not answer. Try again in a minute.";
    case "failed": return "Distill could not connect to OndeVai. Try again.";
  }
}

/** Reads a connect outcome from the Group screen's address; anything unknown is ignored. */
export function parseOutcome(value: string | undefined): ConnectOutcome | null {
  const all: ConnectOutcome[] = ["connected", "cancelled", "expired", "unavailable", "failed"];
  return all.find((o) => o === value) ?? null;
}
