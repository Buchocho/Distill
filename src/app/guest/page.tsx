/**
 * Screen 8, Guest receipt. Route: /guest. For OndeVai helpers with no Distill account (use case 2,
 * SPEC.md rules 38 to 45). No sign in: the helper arrives from OndeVai by a one-time link
 * (/guest/<token>), which leaves the session's secret in a cookie on this browser.
 *
 * Shows the guest screen for a live session (GuestScreen: scan, review, sent, time's up, rule 42).
 * Without a live session it says why in plain words: the link was already used, it lapsed before it
 * was opened, or the time ran out, with the way back to OndeVai when Distill knows it.
 */

import { cookies } from "next/headers";
import { GUEST_COOKIE, guestFromCookie, guestState } from "@/server/services/guestReceipts";
import { GuestScreen } from "./GuestScreen";

export const dynamic = "force-dynamic";

/** The sentence for a link that cannot be used, by why (rule 39). */
const PROBLEMS: Record<string, string> = {
  used: "This link was already opened. Each link works once.",
  lapsed: "This link was not opened within 2 minutes, so it no longer works.",
  unknown: "This link does not work.",
};

export default async function GuestPage({ searchParams }: { searchParams: Promise<{ problem?: string }> }) {
  const { problem } = await searchParams;
  const token = (await cookies()).get(GUEST_COOKIE)?.value ?? null;
  const session = await guestFromCookie(token);
  const state = session ? await guestState(session) : null;

  // The return draws the guest screen for a live session, or the reason it cannot be used.
  return (
    <main className="flex min-h-dvh flex-col gap-3 bg-dark px-4 pb-6 pt-5 text-paper">
      <header className="flex items-baseline justify-between">
        <span className="text-2xl font-extrabold tracking-tight">Distill<span className="text-orange">.</span></span>
        <span className="text-[13px] text-sand">for OndeVai</span>
      </header>
      {state && state.status === "opened" ? (
        <GuestScreen initial={state} />
      ) : state && state.status === "expired" ? (
        <section className="flex flex-col gap-3 rounded-2xl bg-dark-card p-5">
          <p className="text-lg font-extrabold">Time&apos;s up</p>
          <p className="text-sm text-sand">The 10 minutes ran out, so the photo and everything read from it were deleted. Go back to OndeVai and tap Upload receipt again.</p>
          <a href={state.returnTo.expired} className="flex min-h-12 items-center justify-center rounded-xl bg-orange font-extrabold text-ink no-underline">Back to OndeVai</a>
        </section>
      ) : state && state.status === "sent" ? (
        <section className="flex flex-col gap-3 rounded-2xl bg-dark-card p-5">
          <p className="text-lg font-extrabold">Sent to OndeVai</p>
          <a href={state.returnTo.sent} className="flex min-h-12 items-center justify-center rounded-xl bg-orange font-extrabold text-ink no-underline">Back to OndeVai</a>
        </section>
      ) : (
        <section className="flex flex-col gap-2 rounded-2xl bg-dark-card p-5">
          <p className="text-lg font-extrabold">This link cannot be used</p>
          <p className="text-sm text-sand">{PROBLEMS[problem ?? ""] ?? "This session has ended."} Go back to OndeVai and tap Upload receipt again.</p>
        </section>
      )}
    </main>
  );
}
