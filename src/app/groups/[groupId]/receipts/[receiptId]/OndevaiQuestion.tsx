"use client";

/**
 * "Is this receipt for OndeVai?" (SPEC.md rule 30). Runs in the browser.
 *
 * Shown while a receipt is read, and on the review screen when the member taps "Shopping for an
 * OndeVai neighbour?". It asks Distill's server which requests the member accepted on OndeVai and
 * stays out of sight unless there is something to choose: not connected, a group not in euros, or
 * no accepted request all end quietly as "not for OndeVai". When OndeVai is asleep it tries again
 * for about 90 seconds, then offers Try again and Continue without OndeVai. After a disconnect made
 * in OndeVai it says so and points to Reconnect on the Group screen (rule 29).
 *
 * `onDone(true)` once requests are chosen and kept on the receipt; `onDone(false)` when the
 * receipt is not for OndeVai.
 */

import { useCallback, useEffect, useRef, useState } from "react";

type Request = { code: string; requesterFirstName: string; items: { itemId: number; product: string; brand: string | null; quantity: number }[] };
type Answer = { availability: "ok" | "not_connected" | "disconnected" | "not_eur" | "none"; requests: Request[] };

/** Tries the request again while OndeVai wakes: three tries of up to 30 seconds each (rule 33). */
const TRIES = 3;

export function OndevaiQuestion({ groupId, receiptId, onDone, startOpen = false }: {
  groupId: string;
  receiptId: string;
  onDone: (chosen: boolean) => void;
  /** True on the review screen, where the member already said the receipt is for OndeVai. */
  startOpen?: boolean;
}) {
  const [state, setState] = useState<"loading" | "waking" | "asleep" | "ask" | "pick" | "disconnected" | "saving" | "none">("loading");
  const [requests, setRequests] = useState<Request[]>([]);
  const [picked, setPicked] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const done = useRef(false);

  const finish = useCallback((chosen: boolean) => {
    if (done.current) return;
    done.current = true;
    onDone(chosen);
  }, [onDone]);

  // Asks for the accepted requests, trying again while OndeVai wakes.
  const load = useCallback(async () => {
    setState("loading");
    for (let attempt = 1; attempt <= TRIES; attempt++) {
      if (attempt > 1) setState("waking");
      const res = await fetch(`/api/v1/groups/${groupId}/ondevai-requests`).catch(() => null);
      if (res?.ok) {
        const body = (await res.json()) as Answer;
        if (body.availability === "disconnected") return setState("disconnected");
        // Asked from the review screen, an empty answer is said out loud instead of doing nothing.
        if (body.availability === "none" && startOpen) return setState("none");
        if (body.availability !== "ok") return finish(false);
        setRequests(body.requests);
        // One request: it is the obvious choice, already ticked.
        setPicked(body.requests.length === 1 ? [body.requests[0].code] : []);
        return setState(startOpen ? "pick" : "ask");
      }
      if (res && res.status !== 503) return finish(false);
    }
    setState("asleep");
  }, [groupId, finish, startOpen]);

  useEffect(() => {
    void load();
  }, [load]);

  // Keeps the chosen requests on the receipt (rule 30), then hands over to matching.
  async function choose() {
    setState("saving");
    setError(null);
    const res = await fetch(`/api/v1/receipts/${receiptId}/ondevai-requests`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ codes: picked }),
    }).catch(() => null);
    if (!res?.ok) {
      const body = res ? ((await res.json().catch(() => ({}))) as { error?: string }) : {};
      setError(body.error ?? "That did not work. Try again.");
      return setState("pick");
    }
    finish(true);
  }

  if (state === "loading") return null;

  // The return draws one card in the state the question is in.
  return (
    <section aria-label="OndeVai" className="flex w-full flex-col gap-3 rounded-2xl bg-dark-card p-4 text-left">
      {state === "waking" && <p className="text-sm text-sand" aria-live="polite">OndeVai is waking up. Checking your requests...</p>}

      {state === "asleep" && (
        <>
          <p className="font-bold">OndeVai did not answer</p>
          <p className="text-sm text-sand">If this receipt includes shopping for a neighbour, try again in a minute.</p>
          <div className="flex gap-2">
            <button type="button" onClick={() => void load()} className="min-h-11 flex-1 rounded-xl bg-orange font-extrabold text-ink">Try again</button>
            <button type="button" onClick={() => finish(false)} className="min-h-11 flex-1 rounded-xl border border-dark-line font-bold">Continue without OndeVai</button>
          </div>
        </>
      )}

      {state === "disconnected" && (
        <>
          <p className="font-bold">Your OndeVai account is no longer connected</p>
          <p className="text-sm text-sand">It was disconnected on OndeVai. Reconnect it on the Group screen to use it for a receipt.</p>
          <div className="flex gap-2">
            <a href={`/groups/${groupId}/invite`} className="flex min-h-11 flex-1 items-center justify-center rounded-xl bg-orange font-extrabold text-ink no-underline">Reconnect OndeVai</a>
            <button type="button" onClick={() => finish(false)} className="min-h-11 flex-1 rounded-xl border border-dark-line font-bold">Continue</button>
          </div>
        </>
      )}

      {state === "none" && (
        <>
          <p className="font-bold">No accepted requests on OndeVai</p>
          <p className="text-sm text-sand">Accept a neighbour&apos;s request on OndeVai first, then match this receipt.</p>
          <button type="button" onClick={() => finish(false)} className="min-h-11 rounded-xl border border-dark-line font-bold">Close</button>
        </>
      )}

      {state === "ask" && (
        <>
          <p className="text-[17px] font-extrabold">Is this receipt for OndeVai?</p>
          <p className="text-sm text-sand">If you bought things for a neighbour, Distill takes their items off the household split and sends them to OndeVai.</p>
          <div className="flex gap-2">
            <button type="button" onClick={() => finish(false)} className="min-h-12 flex-1 rounded-xl border border-dark-line font-bold">No</button>
            <button type="button" onClick={() => setState("pick")} className="min-h-12 flex-1 rounded-xl bg-orange font-extrabold text-ink">Yes</button>
          </div>
        </>
      )}

      {(state === "pick" || state === "saving") && (
        <>
          <p className="text-[17px] font-extrabold">Which requests are on this receipt?</p>
          <ul className="flex flex-col gap-2">
            {requests.map((r) => {
              const on = picked.includes(r.code);
              return (
                <li key={r.code}>
                  <label className="flex min-h-12 cursor-pointer items-start gap-3 rounded-xl bg-dark px-3 py-2.5">
                    <input type="checkbox" checked={on} disabled={state === "saving"}
                      onChange={() => setPicked((p) => (on ? p.filter((c) => c !== r.code) : [...p, r.code]))}
                      className="mt-1 size-5 shrink-0 accent-orange" />
                    <span className="flex flex-col">
                      <span className="font-bold">{r.requesterFirstName || "Neighbour"}</span>
                      <span className="text-[13px] text-sand">
                        {r.items.map((i) => `${i.quantity} × ${i.product}${i.brand ? ` (${i.brand})` : ""}`).join(", ")}
                      </span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
          {error && <p role="alert" className="text-sm font-semibold text-orange">{error}</p>}
          <div className="flex gap-2">
            <button type="button" disabled={state === "saving"} onClick={() => finish(false)} className="min-h-12 flex-1 rounded-xl border border-dark-line font-bold">Not for OndeVai</button>
            <button type="button" disabled={picked.length === 0 || state === "saving"} onClick={() => void choose()}
              className="min-h-12 flex-1 rounded-xl bg-orange font-extrabold text-ink disabled:opacity-40">
              {state === "saving" ? "Saving..." : "Use these"}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
