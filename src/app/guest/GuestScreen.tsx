"use client";

/**
 * The guest screen in its live states (SPEC.md rule 42). Runs in the browser.
 *
 * Scan: who the receipt is for, Take a photo or choose a file. While reading and matching it says
 * so. Review: store, date and time as read, editable (rule 43); each neighbour's lines, with Yes or
 * No for lines Distill was unsure of and "Not for Fernanda" on the rest; the helper's own shopping
 * folded away, never sent (rule 44). Send: to OndeVai, trying again for about 90 seconds while it
 * wakes; a refusal shows OndeVai's reason, and a misread date or time can be corrected and sent again
 * (rule 43). Sent: "Sent, returning to OndeVai" and back. The timer shows the time left and turns
 * orange at 5 minutes; at zero the screen reloads into Time's up (rule 39). Back to OndeVai leaves
 * at any point and deletes what was scanned.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { formatMoney } from "@/domain/money";
import { quantityLabel } from "@/domain/lines";
import { timeLeft } from "@/domain/guest";
import { deviceToday } from "@/domain/dates";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { PHOTO_BUCKET, PhotoError, preparePhoto } from "@/lib/photos";

type Line = { id: string; name: string; brand: string | null; quantity: string; unit: "each" | "kg"; unitPriceCents: number | null; priceCents: number; requestCode: string | null; unclear: boolean };
type Request = { code: string; requesterFirstName: string; items: { itemId: number; product: string; brand: string | null; quantity: number }[]; sendStatus: string | null; reason: string | null };
type State = {
  sessionId: string;
  status: string;
  expiresAt: string | null;
  returnTo: { sent: string; expired: string; cancelled: string; not_accepted: string };
  requests: Request[];
  receipt: null | { id: string; status: string; storeName: string | null; purchaseDate: string | null; purchaseTime: string | null; totalCents: number | null; lines: Line[] };
};

const EUR = "EUR";
/** Three tries of up to 30 seconds each while OndeVai wakes (rule 33). */
const TRIES = 3;

/** Calls a guest API route and returns its JSON, or throws with the server's sentence. */
async function call<T>(path: string, method: "GET" | "POST" | "PATCH", body?: unknown): Promise<T> {
  const res = await fetch(`/api/v1/guest${path}`, {
    method,
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).catch(() => null);
  if (!res) throw new Error("No connection. Check it and try again.");
  const json = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw Object.assign(new Error(json.error ?? "That did not work. Try again."), { status: res.status });
  return json;
}

export function GuestScreen({ initial }: { initial: State }) {
  const [state, setState] = useState<State>(initial);
  const [stage, setStage] = useState<"idle" | "uploading" | "reading" | "matching" | "sending" | "waking" | "leaving">("idle");
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());
  const [fields, setFields] = useState({ storeName: "", purchaseDate: "", purchaseTime: "" });
  const [showOwn, setShowOwn] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setState(await call<State>("", "GET"));
    } catch {
      // The session has ended on the server: reload into Time's up or the reason.
      window.location.reload();
    }
  }, []);

  // The details read from the receipt, filled in once it is read (rule 42).
  useEffect(() => {
    const r = state.receipt;
    if (r) setFields({ storeName: r.storeName ?? "", purchaseDate: r.purchaseDate ?? "", purchaseTime: r.purchaseTime ?? "" });
  }, [state.receipt?.id, state.receipt?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  // The timer: once a second; at zero the server deletes everything and the page shows Time's up.
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  const left = state.expiresAt ? timeLeft(new Date(state.expiresAt), now) : null;
  const over = left !== null && left.minutes === 0 && left.seconds === 0;
  useEffect(() => {
    if (over && stage !== "sending" && stage !== "waking") window.location.reload();
  }, [over, stage]);

  const nameOf = useMemo(() => new Map(state.requests.map((r) => [r.code, r.requesterFirstName || "your neighbour"])), [state.requests]);
  const lines = state.receipt?.lines ?? [];
  const own = lines.filter((l) => !l.requestCode);
  const unclear = lines.filter((l) => l.requestCode && l.unclear).length;
  const matched = lines.filter((l) => l.requestCode).length;

  /** Photo taken or chosen: upload it, read it, match it (rules 41, 42, 31). */
  async function onPhoto(file: File | undefined) {
    if (!file) return;
    setError(null);
    try {
      setStage("uploading");
      const photo = await preparePhoto(file);
      const { upload } = await call<{ upload: { path: string; token: string } }>("/photo", "POST");
      const { error: uploadError } = await supabaseBrowser().storage.from(PHOTO_BUCKET)
        .uploadToSignedUrl(upload.path, upload.token, photo, { contentType: "image/jpeg" });
      if (uploadError) throw new Error("The photo did not upload. Check your connection and try again.");
      setStage("reading");
      const read = await call<{ status: string; reason?: string }>("/read", "POST", { localDate: deviceToday() });
      if (read.status !== "ready") throw new Error(read.reason === "busy" ? "Receipt reading is busy. Try again in a minute." : "We couldn't read this receipt. Take a clearer photo with the whole receipt in view.");
      setStage("matching");
      await call("/match", "POST").catch((e: Error) => setError(`${e.message} You can still check the lines below.`));
      await refresh();
    } catch (e) {
      setError(e instanceof PhotoError || e instanceof Error ? e.message : "Something went wrong. Try again.");
      await refresh();
    } finally {
      setStage("idle");
    }
  }

  /** Keeps a corrected store, date or time (rule 43). */
  async function saveFields(next: typeof fields) {
    setFields(next);
    try {
      await call("/receipt", "PATCH", { storeName: next.storeName || null, purchaseDate: next.purchaseDate || null, purchaseTime: next.purchaseTime || null });
    } catch (e) {
      setError((e as Error).message);
    }
  }

  /** The helper's answer on a matched line (rule 31). */
  async function answer(lineId: string, action: "keep" | "drop") {
    setError(null);
    try {
      await call(`/lines/${lineId}`, "PATCH", { action });
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  /** Sends to OndeVai, trying again while it wakes; on success returns the helper to OndeVai (rules 43, 44). */
  async function send() {
    setError(null);
    setStage("sending");
    try {
      for (let attempt = 1; attempt <= TRIES; attempt++) {
        if (attempt > 1) setStage("waking");
        const result = await call<{ sent: boolean; unavailable: boolean }>("/send", "POST");
        if (result.sent) {
          setStage("leaving");
          setTimeout(() => window.location.assign(state.returnTo.sent), 1500);
          return;
        }
        if (!result.unavailable) break;
      }
      await refresh();
      setStage("idle");
    } catch (e) {
      setError((e as Error).message);
      setStage("idle");
    }
  }

  /** Leaves for OndeVai with a result; what was scanned is deleted, anything sent is kept (rule 44). */
  async function leave(result: "cancelled" | "not_accepted") {
    setStage("leaving");
    try {
      const { returnTo } = await call<{ returnTo: string }>("/finish", "POST", { result });
      window.location.assign(returnTo);
    } catch {
      window.location.assign(state.returnTo[result]);
    }
  }

  const busy = stage !== "idle";
  const refused = state.requests.some((r) => r.reason);

  // The return draws the timer, then the scan or review state, then Send and Back to OndeVai.
  return (
    <div className="flex flex-col gap-3">
      {left && (
        <p className={`rounded-xl px-3 py-2 text-sm font-bold ${left.warn ? "bg-orange text-ink" : "bg-dark-card text-sand"}`} aria-live="polite">
          {left.minutes}:{String(left.seconds).padStart(2, "0")} left{left.warn ? ". Send before the time runs out." : ""}
        </p>
      )}

      {stage === "leaving" ? (
        <section className="rounded-2xl bg-dark-card p-5"><p className="text-lg font-extrabold">Sent, returning to OndeVai...</p></section>
      ) : !state.receipt || state.receipt.status !== "ready" ? (
        <section className="flex flex-col gap-3 rounded-2xl bg-dark-card p-4">
          <p className="text-[17px] font-extrabold">Scan your receipt for OndeVai</p>
          <ul className="flex flex-col gap-1 text-sm text-sand">
            {state.requests.map((r) => (
              <li key={r.code}>
                <b className="text-paper">{r.requesterFirstName || "Neighbour"}:</b> {r.items.map((i) => `${i.quantity} × ${i.product}${i.brand ? ` (${i.brand})` : ""}`).join(", ")}
              </li>
            ))}
          </ul>
          <p className="text-[13px] text-sand">Only the lines for these lists are sent to OndeVai. The rest of your shopping is not kept.</p>
          {error && <p role="alert" className="text-sm font-semibold text-orange">{error}</p>}
          {busy ? (
            <p className="py-3 text-center font-bold" aria-live="polite">
              {stage === "uploading" ? "Uploading the photo..." : stage === "reading" ? "Reading your receipt. This takes 10 to 30 seconds." : "Matching lines to the lists..."}
            </p>
          ) : (
            <div className="flex gap-2">
              <label className="flex min-h-12 flex-1 cursor-pointer items-center justify-center rounded-xl bg-orange font-extrabold text-ink">
                Take a photo
                <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => void onPhoto(e.target.files?.[0])} />
              </label>
              <label className="flex min-h-12 flex-1 cursor-pointer items-center justify-center rounded-xl border border-dark-line font-bold">
                Choose a file
                <input type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" className="sr-only" onChange={(e) => void onPhoto(e.target.files?.[0])} />
              </label>
            </div>
          )}
        </section>
      ) : (
        <>
          <section aria-label="Receipt details" className="flex flex-col gap-2 rounded-2xl bg-dark-card p-4">
            <label className="flex flex-col gap-1 text-[13px] text-sand">
              Store
              <input value={fields.storeName} maxLength={80} onChange={(e) => setFields({ ...fields, storeName: e.target.value })} onBlur={() => void saveFields(fields)}
                className="min-h-11 rounded-lg bg-dark-line px-3 text-base font-bold text-paper" />
            </label>
            <div className="flex gap-2">
              <label className="flex flex-1 flex-col gap-1 text-[13px] text-sand">
                Date
                <input type="date" value={fields.purchaseDate} onChange={(e) => void saveFields({ ...fields, purchaseDate: e.target.value })}
                  className="min-h-11 rounded-lg bg-dark-line px-2 text-sm font-semibold text-paper [color-scheme:dark]" />
              </label>
              <label className="flex flex-1 flex-col gap-1 text-[13px] text-sand">
                Time
                <input type="time" value={fields.purchaseTime} onChange={(e) => void saveFields({ ...fields, purchaseTime: e.target.value })}
                  className="min-h-11 rounded-lg bg-dark-line px-2 text-sm font-semibold text-paper [color-scheme:dark]" />
              </label>
            </div>
            <p className="text-[13px] text-sand">Check the date and time against the receipt. OndeVai checks you bought after accepting.</p>
          </section>

          {state.requests.map((r) => {
            const mine = lines.filter((l) => l.requestCode === r.code);
            const total = mine.reduce((sum, l) => sum + l.priceCents, 0);
            return (
              <section key={r.code} className="flex flex-col gap-2 rounded-2xl border-[1.5px] border-dark-line p-4">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="font-extrabold">For {r.requesterFirstName || "your neighbour"}</span>
                  {mine.length > 0 && <span className="text-lg font-extrabold tabular-nums">{formatMoney(total, EUR)}</span>}
                </div>
                {mine.length === 0 && <p className="text-sm text-sand">Nothing on this receipt matches this list.</p>}
                <ul className="flex flex-col gap-2">
                  {mine.map((l) => (
                    <li key={l.id} className="flex flex-col gap-1.5">
                      <div className="flex items-baseline justify-between gap-3 text-sm">
                        <span className="min-w-0 font-semibold">{l.name}{quantityLabel(l, EUR) && <span className="font-normal text-sand"> · {quantityLabel(l, EUR)}</span>}</span>
                        <span className="shrink-0 tabular-nums">{formatMoney(l.priceCents, EUR)}</span>
                      </div>
                      {l.unclear ? (
                        <div className="flex flex-col gap-2 rounded-xl border-[1.5px] border-orange bg-dark px-3 py-2">
                          <p className="text-[13px] font-bold">Is this for {nameOf.get(r.code)}? Distill was not sure.</p>
                          <div className="flex gap-2">
                            <button type="button" disabled={busy} onClick={() => void answer(l.id, "drop")} className="min-h-11 flex-1 rounded-lg border border-dark-line text-sm font-bold">No</button>
                            <button type="button" disabled={busy} onClick={() => void answer(l.id, "keep")} className="min-h-11 flex-1 rounded-lg bg-orange text-sm font-extrabold text-ink">Yes</button>
                          </div>
                        </div>
                      ) : (
                        <button type="button" disabled={busy} onClick={() => void answer(l.id, "drop")} className="min-h-11 self-start text-[13px] text-sand underline underline-offset-2">
                          Not for {nameOf.get(r.code)}
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
                {r.reason && <p role="alert" className="text-sm font-semibold text-orange">{r.reason}</p>}
                {r.sendStatus === "sent" && <p className="text-sm font-bold text-green-on-dark">Sent to OndeVai</p>}
              </section>
            );
          })}

          {own.length > 0 && (
            <section className="rounded-2xl bg-dark-card px-4 py-3">
              <button type="button" onClick={() => setShowOwn(!showOwn)} className="min-h-11 text-sm font-bold text-sand underline underline-offset-2">
                {showOwn ? "Hide" : "Show"} your other {own.length} line{own.length === 1 ? "" : "s"} (not sent)
              </button>
              {showOwn && (
                <ul className="mt-1 flex flex-col gap-1 text-sm text-sand">
                  {own.map((l) => (
                    <li key={l.id} className="flex justify-between gap-3"><span>{l.name}</span><span className="tabular-nums">{formatMoney(l.priceCents, EUR)}</span></li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {error && <p role="alert" className="px-1 text-sm font-semibold text-orange">{error}</p>}
          {(stage === "sending" || stage === "waking") && (
            <p className="px-1 text-sm font-bold text-orange" aria-live="polite">{stage === "waking" ? "OndeVai is waking up, sending..." : "Sending to OndeVai..."}</p>
          )}
          <button type="button" disabled={busy || unclear > 0 || matched === 0} onClick={() => void send()}
            className="min-h-13 rounded-xl bg-orange text-base font-extrabold text-ink disabled:opacity-40">
            {refused ? "Send again" : "Send to OndeVai"}
          </button>
          {unclear > 0 && <p className="text-center text-[13px] text-sand">Answer the {unclear === 1 ? "line" : `${unclear} lines`} marked to check, then send.</p>}
          {matched === 0 && <p className="text-center text-[13px] text-sand">Nothing on this receipt is for these lists. Scan another receipt, or go back to OndeVai.</p>}
          <label className="min-h-11 cursor-pointer self-center text-[13px] font-bold text-sand underline underline-offset-2">
            Scan a different receipt
            <input type="file" accept="image/*" className="sr-only" disabled={busy} onChange={(e) => void onPhoto(e.target.files?.[0])} />
          </label>
        </>
      )}

      {stage !== "leaving" && (
        <button type="button" disabled={stage === "sending" || stage === "waking"} onClick={() => void leave(refused ? "not_accepted" : "cancelled")}
          className="min-h-12 rounded-xl border border-dark-line font-bold disabled:opacity-40">
          Back to OndeVai
        </button>
      )}
    </div>
  );
}
