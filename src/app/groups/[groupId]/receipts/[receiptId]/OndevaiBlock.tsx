"use client";

/**
 * The OndeVai block of a saved receipt (SPEC.md rules 33 to 36). Runs in the browser.
 *
 * For each neighbour's request on the receipt: the lines and their total, whether they were sent,
 * and the request's status on OndeVai (bought, delivered, repaid). For the member who scanned the
 * receipt it also sends: on opening, anything not yet sent is sent, trying for about 90 seconds
 * while OndeVai wakes ("Sending to OndeVai..."); what still fails shows "Waiting to send to
 * OndeVai" with Send again. When OndeVai refused or the request was cancelled, the reason is shown
 * with Move to household (rules 34 and 35). Other members see the same block without the buttons.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { formatMoney } from "@/domain/money";
import { quantityLabel } from "@/domain/lines";

type Line = { id: string; name: string; priceCents: number; quantity: string; unit: "each" | "kg"; unitPriceCents: number | null };
type Request = {
  code: string;
  requesterFirstName: string;
  lines: Line[];
  totalCents: number;
  sendStatus: string;
  reason: string | null;
  requestStatus: string | null;
  repaid: boolean;
  canMove: boolean;
  canSendAgain: boolean;
};

/** Three tries of up to 30 seconds each while OndeVai wakes (rule 33). */
const TRIES = 3;

/** The send status in plain words (rules 33, 34 and 36). */
function sendLabel(status: string): string {
  switch (status) {
    case "sent": return "Sent to OndeVai";
    case "sending": return "Not sent yet";
    case "waiting": return "Waiting to send to OndeVai";
    case "not_accepted": return "Not accepted by OndeVai";
    case "cancelled": return "Not sent";
    case "moved_to_household": return "Moved to the household";
    default: return "Nothing for this request on the receipt";
  }
}

/** The request's status on OndeVai in plain words (rule 36). */
function requestLabel(status: string | null, repaid: boolean): string | null {
  if (repaid) return "Repaid";
  if (status === "bought") return "Bought, not delivered yet";
  if (status === "delivered") return "Delivered, waiting for payment";
  if (status === "closed") return "Closed";
  return null;
}

export function OndevaiBlock({ receiptId, groupId, currency, mine, initial }: {
  receiptId: string;
  groupId: string;
  currency: string;
  /** The viewer scanned this receipt: they send, send again and move lines. */
  mine: boolean;
  initial: Request[];
}) {
  const [requests, setRequests] = useState<Request[]>(initial);
  const [busy, setBusy] = useState<"idle" | "sending" | "waking" | "moving">("idle");
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  // Sends what is not sent yet, trying again while OndeVai wakes, then asks for the requests' status.
  const send = useCallback(async () => {
    setError(null);
    setBusy("sending");
    for (let attempt = 1; attempt <= TRIES; attempt++) {
      if (attempt > 1) setBusy("waking");
      const res = await fetch(`/api/v1/receipts/${receiptId}/ondevai/send`, { method: "POST" }).catch(() => null);
      if (res?.ok) {
        const body = (await res.json()) as { requests: Request[] };
        setRequests(body.requests);
        if (!body.requests.some((r) => r.sendStatus === "waiting")) break;
      } else if (res && res.status !== 503) {
        const b = (await res.json().catch(() => ({}))) as { error?: string };
        setError(b.error ?? "Could not send to OndeVai.");
        break;
      }
    }
    setBusy("idle");
    const live = await fetch(`/api/v1/receipts/${receiptId}/ondevai?live=1`).catch(() => null);
    if (live?.ok) setRequests(((await live.json()) as { requests: Request[] }).requests);
  }, [receiptId]);

  // On opening: the person who scanned it sends anything not sent yet (rule 33), or else just
  // refreshes the requests' status from OndeVai.
  useEffect(() => {
    if (!mine || started.current) return;
    started.current = true;
    if (initial.some((r) => r.sendStatus === "sending" || r.sendStatus === "waiting")) void send();
    else if (initial.some((r) => r.sendStatus === "sent")) {
      void fetch(`/api/v1/receipts/${receiptId}/ondevai?live=1`)
        .then(async (res) => (res.ok ? setRequests(((await res.json()) as { requests: Request[] }).requests) : undefined))
        .catch(() => {});
    }
  }, [mine, initial, send, receiptId]);

  /** Moves one request's lines back to the household (rule 35), then reloads so they show as items. */
  async function move(code: string) {
    setBusy("moving");
    setError(null);
    const res = await fetch(`/api/v1/receipts/${receiptId}/ondevai/${encodeURIComponent(code)}/move`, { method: "POST" }).catch(() => null);
    if (!res?.ok) {
      const b = res ? ((await res.json().catch(() => ({}))) as { error?: string }) : {};
      setBusy("idle");
      return setError(b.error ?? "That did not work. Try again.");
    }
    window.location.reload();
  }

  // The return draws one card per request: name, status, lines, total, reason and buttons.
  return (
    <section aria-label="OndeVai" className="flex flex-col gap-2.5">
      {busy === "sending" || busy === "waking" ? (
        <p className="px-1 text-sm font-bold text-orange" aria-live="polite">
          {busy === "waking" ? "OndeVai is waking up, sending..." : "Sending to OndeVai..."}
        </p>
      ) : null}
      {error && <p role="alert" className="px-1 text-sm font-semibold text-orange">{error}</p>}
      {requests.map((r) => {
        const remote = requestLabel(r.requestStatus, r.repaid);
        const good = r.sendStatus === "sent";
        return (
          <div key={r.code} className="flex flex-col gap-2 rounded-2xl border-[1.5px] border-dark-line px-4 py-3.5">
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-base font-extrabold">For {r.requesterFirstName || "a neighbour"} (OndeVai)</span>
              {r.lines.length > 0 && <span className="text-lg font-extrabold tabular-nums">{formatMoney(r.totalCents, currency)}</span>}
            </div>
            <p className={`text-[13px] font-bold ${good ? "text-green-on-dark" : r.sendStatus === "moved_to_household" ? "text-sand" : "text-orange"}`}>
              {sendLabel(r.sendStatus)}{remote ? ` · ${remote}` : ""}
            </p>
            {r.lines.length > 0 && (
              <ul className="flex flex-col gap-1">
                {r.lines.map((l) => (
                  <li key={l.id} className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="min-w-0">
                      {l.name}
                      {quantityLabel(l, currency) && <span className="text-sand"> · {quantityLabel(l, currency)}</span>}
                    </span>
                    <span className="shrink-0 tabular-nums">{formatMoney(l.priceCents, currency)}</span>
                  </li>
                ))}
              </ul>
            )}
            {r.reason && <p className="text-[13px] text-sand">{r.reason}</p>}
            {r.reason?.startsWith("Your OndeVai account") && (
              <a href={`/groups/${groupId}/invite`} className="min-h-11 self-start font-bold text-orange underline underline-offset-2">Reconnect OndeVai</a>
            )}
            {mine && (r.canSendAgain || r.canMove) && (
              <div className="flex gap-2">
                {r.canSendAgain && (
                  <button type="button" disabled={busy !== "idle"} onClick={() => void send()}
                    className="min-h-11 flex-1 rounded-xl bg-orange text-sm font-extrabold text-ink disabled:opacity-40">Send again</button>
                )}
                {r.canMove && (
                  <button type="button" disabled={busy !== "idle"} onClick={() => void move(r.code)}
                    className="min-h-11 flex-1 rounded-xl border border-dark-line text-sm font-bold disabled:opacity-40">Move to household</button>
                )}
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}
