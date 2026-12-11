/**
 * Calls to OndeVai's API from Distill's server.
 *
 * Why it matters: every OndeVai feature in Distill (connecting accounts, fetching accepted
 * requests, sending a neighbour's lines) goes through this one function, so the partner key, the
 * acting user header, the time limit and the error handling are the same on every call (API
 * contract sections 1 and 2). The key is read from the ONDEVAI_PARTNER_KEY environment variable
 * and used only on the server (architecture rule 7); it never appears in code or in the browser.
 */

import "server-only";
import { ONDEVAI_API, errorCode, errorMessage } from "@/domain/ondevai";

/** How long Distill waits for one answer from OndeVai (contract section 1). */
const TIMEOUT_MS = 30_000;

/**
 * OndeVai could not be reached, did not answer in time, or said it is unavailable (503 or 500).
 * The caller can ask the user to try again; OndeVai on Render's free plan can take about a minute
 * to wake (contract section 1).
 */
export class OndevaiUnavailableError extends Error {}

/**
 * OndeVai answered with an error from the contract's lists, for example 422 code_invalid. `reason`
 * is OndeVai's own sentence, which the contract says may be shown to a user (section 1).
 */
export class OndevaiRefusedError extends Error {
  constructor(public readonly status: number, public readonly code: string | null, public readonly reason: string | null = null) {
    super(`OndeVai refused: ${status} ${code ?? "no code"}`);
  }
}

/**
 * Calls one OndeVai endpoint and returns the JSON answer (null for 204 No Content).
 *
 * `actingUser` is the OndeVai email of the person the call is for, sent as X-Acting-User; the
 * connection calls send none, because the code or connection id identifies the user (contract
 * section 2). A missing key is a setup fault and is thrown as a plain error, so it is logged and
 * never shown to the user as OndeVai's fault.
 */
export async function callOndevai(
  method: "GET" | "POST" | "PUT" | "DELETE",
  path: string,
  options: { body?: unknown; actingUser?: string } = {},
): Promise<unknown> {
  const key = process.env.ONDEVAI_PARTNER_KEY;
  if (!key) throw new Error("ONDEVAI_PARTNER_KEY is not set");
  const headers: Record<string, string> = { Authorization: `Bearer ${key}`, Accept: "application/json" };
  if (options.actingUser) headers["X-Acting-User"] = options.actingUser;
  if (options.body !== undefined) headers["Content-Type"] = "application/json";

  let res: Response;
  try {
    res = await fetch(`${ONDEVAI_API}${path}`, {
      method,
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch {
    throw new OndevaiUnavailableError("OndeVai did not answer");
  }
  if (res.status === 204) return null;
  const body: unknown = await res.json().catch(() => null);
  if (res.ok) return body;
  // 500 is safe to retry once, like 503 (contract section 1), so both count as unavailable.
  if (res.status === 503 || res.status === 500) throw new OndevaiUnavailableError(`OndeVai answered ${res.status}`);
  throw new OndevaiRefusedError(res.status, errorCode(body), errorMessage(body));
}
