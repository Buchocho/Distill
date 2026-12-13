"use client";

/**
 * The OndeVai section of the Group screen (SPEC.md rules 27 to 29). Runs in the browser.
 *
 * Not connected: one line on what connecting does and the Connect OndeVai button, which goes to
 * /connect/ondevai/start and on to OndeVai's sign in page. Connected: "Connected to OndeVai as …"
 * with Disconnect, which asks once before removing the connection on both sides. After a connect
 * attempt the outcome is shown at the top of the section (connected, cancelled, expired, OndeVai
 * asleep). The connection belongs to the person, so it is the same in every group they belong to.
 * When connected, the section asks OndeVai in the background whether the connection still stands,
 * so a disconnect made in OndeVai shows here without waiting for the next scan (rule 29, option (a)
 * agreed with OndeVai on 13 Dec 2026). The page never waits for that answer.
 */

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

/**
 * `email` is the connected OndeVai email, or null. `notice` is the sentence for the last connect
 * attempt, and `noticeGood` whether it went well (green) or not (red).
 */
export function OndevaiSection({ groupId, email: initialEmail, notice: initialNotice, noticeGood: initialGood }: {
  groupId: string;
  email: string | null;
  notice: string | null;
  noticeGood: boolean;
}) {
  const router = useRouter();
  const [email, setEmail] = useState(initialEmail);
  const [notice, setNotice] = useState(initialNotice);
  const [noticeGood, setNoticeGood] = useState(initialGood);

  // In the background: is the connection still there on OndeVai's side? Only a clear "no" changes
  // the section; OndeVai asleep or offline leaves it as it is.
  useEffect(() => {
    if (!initialEmail) return;
    let live = true;
    void fetch("/api/v1/me/ondevai?check=1")
      .then(async (res) => (res.ok ? ((await res.json()) as { disconnected?: boolean }) : null))
      .then((body) => {
        if (!live || !body?.disconnected) return;
        setEmail(null);
        setNotice("Your OndeVai account was disconnected on OndeVai. Connect it again to use OndeVai with your receipts.");
        setNoticeGood(false);
      })
      .catch(() => {});
    return () => { live = false; };
  }, [initialEmail]);
  const [opening, setOpening] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Disconnect: OndeVai may be waking up, so the button says so while it waits.
  async function disconnect() {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/v1/me/ondevai", { method: "DELETE" }).catch(() => null);
    setBusy(false);
    if (!res || !res.ok) {
      const b = res ? ((await res.json().catch(() => ({}))) as { error?: string }) : {};
      return setError(b.error ?? "That did not work. Try again.");
    }
    setConfirming(false);
    setEmail(null);
    setNotice(null);
    router.replace(`/groups/${groupId}/invite`);
    router.refresh();
  }

  // The return draws the white card: notice, status line and the one action that fits.
  return (
    <div className="flex flex-col gap-2">
      <span className="px-1 text-[11px] font-extrabold tracking-[1.4px] text-grey-600">ONDEVAI</span>
      <div className="flex flex-col gap-3 rounded-[18px] bg-white p-3.5">
        {notice && (
          <p role="status" className={`rounded-xl px-3 py-2 text-sm font-bold ${noticeGood ? "bg-green-tint text-green" : "bg-red-tint text-red"}`}>
            {notice}
          </p>
        )}
        {email ? (
          <>
            <p className="text-[15px] leading-snug">
              Connected to OndeVai as <span className="font-bold break-all">{email}</span>.
            </p>
            {!confirming ? (
              <button type="button" onClick={() => setConfirming(true)}
                className="min-h-11 self-start text-sm font-bold text-red">
                Disconnect
              </button>
            ) : (
              <div className="flex flex-col gap-2">
                <p className="text-sm text-grey-700">
                  Disconnect from OndeVai? Distill stops asking about OndeVai when you scan. Receipts already sent stay as they are.
                </p>
                {error && <p role="alert" className="text-sm font-semibold text-red">{error}</p>}
                <button type="button" disabled={busy} onClick={() => void disconnect()}
                  className="min-h-12 rounded-xl bg-red font-extrabold text-white disabled:opacity-50">
                  {busy ? "Waiting for OndeVai..." : "Disconnect"}
                </button>
                <button type="button" disabled={busy} onClick={() => { setConfirming(false); setError(null); }}
                  className="min-h-12 rounded-xl border-[1.5px] border-grey-200 font-bold">
                  Keep connected
                </button>
              </div>
            )}
          </>
        ) : (
          <>
            <p className="text-[15px] leading-snug text-grey-700">
              Shopping for a neighbour on OndeVai? Connect your account, and Distill can send their items from your receipt to OndeVai.
            </p>
            <a href={`/connect/ondevai/start?groupId=${groupId}`} onClick={() => setOpening(true)}
              aria-disabled={opening}
              className={`flex min-h-12 items-center justify-center rounded-xl bg-ink font-extrabold text-paper no-underline ${opening ? "pointer-events-none opacity-60" : ""}`}>
              {opening ? "Opening OndeVai..." : "Connect OndeVai"}
            </a>
            <p className="text-xs text-grey-600">OndeVai can take up to a minute to open.</p>
          </>
        )}
      </div>
    </div>
  );
}
