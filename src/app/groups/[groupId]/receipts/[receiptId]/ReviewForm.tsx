"use client";

/**
 * The review form of screen 3: check and correct what was read, then save. Runs in the browser.
 * Layout follows mockup "Review receipt v3", approved by Maduabuchi on 9 Nov 2026.
 *
 * Only the person who scanned the receipt sees this form; they are its payer (SPEC.md rule 4).
 * What they can do (SPEC.md rules 6 to 9c, stories US2 and US5):
 * - correct the store, date, total, and each item's name and price (rule 8);
 * - give an item a category: one of the group's, one proposed by the reading, or a new name
 *   (rule 7); or choose "Leave unsorted" to sort it later (rule 9, US5);
 * - correct the receipt number, and see a warning when the date looks misread (rule 8);
 * - see when the receipt is already saved: blocked for the same store and receipt number,
 *   a warning for the same store, date and total (rule 9c);
 * - see each item's discount, for information only: the price shown is already what was paid (rule 6);
 * - see the sum check: whether the items add up to the printed total, and the difference; Save
 *   stays closed until they match, so a misread number never reaches the accounts (rule 8,
 *   changed 16 Nov 2026);
 * - see, when tax was already inside the item prices, that it is not added again (rule 6a), and
 *   that tax added on top will be spread over the items by price when saving (rule 6b);
 * - see which values the reading was unsure of, fill in prices it could not read, and use a
 *   suggested price worked out from the total when only one price is in doubt (rule 8a, approved
 *   design Review receipt v4, 10 Nov 2026);
 * - leave the screen and come back to the same corrections, on this phone or another: they are
 *   kept on the receipt as they are made (rule 8b, added 16 Nov 2026). They are not in the group's
 *   balance until the receipt is saved;
 * - delete the receipt instead of saving it (rule 9b);
 * - see each line's quantity ("1,195 kg × 1,19 €", "2 × 0,89 €") and split a line counted in units
 *   into two, so each part can have its own category (rules 6c and 8c, added 10 Dec 2026);
 * - correct the date and the time printed on the receipt in visible fields, which also work with a
 *   mouse on a laptop (rule 6d; the date field was invisible before 10 Dec 2026).
 * - see the lines matched to a neighbour's OndeVai request marked "For Joana (OndeVai)": no
 *   category, no Split, out of the household's split but in the sum check; confirm a line the
 *   matcher was unsure of, or give any of them back to the household; match the receipt to OndeVai
 *   requests here if it was not done while reading (rules 30 to 32, added 11 Dec 2026).
 * Save is never blocked by unsorted items or a value marked unsure. It is blocked while a price
 * is empty, so no price is ever saved that nobody entered, and while the items do not add up to
 * the printed total or the total is empty (rule 8), and while an OndeVai match waits for an answer
 * (rule 31). Until then the receipt stays in the list as
 * "Review and save", outside the period's accounts.
 * Amounts are typed and shown in the group's currency style (rule 2b).
 */

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { currencyAffix, formatCents, formatMoney, parseAmount } from "@/domain/money";
import { findDuplicate, isTaxLine, suggestPrice, sumBlock, sumCheck, type ItemUnit, type ReadingFlag } from "@/domain/receipts";
import { canSplit, quantityLabel, splitLine } from "@/domain/lines";
import { dateLooksWrong, deviceToday, longDate } from "@/domain/dates";
import { DeleteReceipt } from "./DeleteReceipt";
import { OndevaiQuestion } from "./OndevaiQuestion";

type Category = { id: string; name: string };
type Item = {
  id: string;
  name: string;
  priceCents: number;
  discountCents: number | null;
  categoryId: string | null;
  proposedCategory: string | null;
  readingFlag: ReadingFlag;
  quantity: string;
  unit: ItemUnit;
  unitPriceCents: number | null;
  ondevaiRequestCode: string | null;
  matchState: "unclear" | null;
};

type Saved = {
  id: string;
  storeName: string | null;
  purchaseDate: string | null;
  totalCents: number | null;
  receiptNumber: string | null;
  paidByName: string;
};

/**
 * One editable line. choice is "none" (not decided yet), "skip" (left unsorted on purpose),
 * "c:<category id>", "p:<new category name>", or NEW while a new name is being typed.
 * "none" and "skip" both save as no category; they only look different.
 */
interface Row {
  key: string;
  name: string;
  price: string;
  discountCents: number | null;
  choice: string;
  /** How sure the reading was of the price (rule 8a). */
  flag: ReadingFlag;
  /** As read; not edited here (rule 6c). Splitting a line changes them on the server (rule 8c). */
  quantity: string;
  unit: ItemUnit;
  unitPriceCents: number | null;
  /** The OndeVai request this line is for, or null for the household (rule 32). */
  ondevai: string | null;
  /** The matcher was unsure; the member confirms before saving (rule 31). */
  unclear: boolean;
}

const NEW = "__new";
const SKIP = "skip";

/** Width of an amount field: just wide enough for what is typed, so the category dropdown keeps the room. */
const amountWidth = (text: string, min: number) => ({ width: `${Math.max(min, text.length) + 0.3}ch` });

/**
 * A dropdown with the app's own arrow, so it looks the same on every phone. attention: orange,
 * nothing chosen yet. muted: grey, left unsorted on purpose.
 */
function Picker({ id, label, value, onChange, attention, muted, children }: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  attention: boolean;
  muted: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="relative min-w-0 flex-1">
      <label htmlFor={id} className="sr-only">{label}</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)}
        className={`min-h-11 w-full appearance-none truncate rounded-xl pl-3.5 pr-9 text-[15px] ${attention
          ? "border-2 border-orange bg-dark font-bold text-orange"
          : muted ? "border-2 border-dashed border-dark-line bg-dark font-semibold text-sand"
          : "border-0 bg-dark-line font-semibold text-paper"}`}>
        {children}
      </select>
      <span className={`pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 ${attention ? "text-orange" : muted ? "text-sand" : "text-paper"}`}>
        <Icon name="chevron" size={14} strokeWidth={2.5} />
      </span>
    </div>
  );
}

export function ReviewForm(props: {
  receiptId: string;
  groupId: string;
  currency: string;
  storeName: string | null;
  purchaseDate: string | null;
  purchaseTime: string | null;
  totalCents: number | null;
  totalUnclear: boolean;
  dateUnclear: boolean;
  timeUnclear: boolean;
  taxIncludedCents: number | null;
  items: Item[];
  categories: Category[];
  photoCount: number;
  receiptNumber: string | null;
  saved: Saved[];
  /** The OndeVai requests chosen for this receipt, and whether the member could choose some (rule 30). */
  ondevai: { requests: { code: string; requesterFirstName: string }[]; canAsk: boolean };
}) {
  const router = useRouter();
  const { prefix, suffix } = currencyAffix(props.currency);
  const [store, setStore] = useState(props.storeName ?? "");
  const [date, setDate] = useState(props.purchaseDate ?? "");
  // The database gives the time as HH:MM:SS; the field and the API use HH:MM (rule 6d).
  const [time, setTime] = useState(props.purchaseTime?.slice(0, 5) ?? "");
  // The line whose Split panel is open, and how many units go to the new line (rule 8c).
  const [splitting, setSplitting] = useState<{ key: string; count: number } | null>(null);
  const [splitError, setSplitError] = useState<string | null>(null);
  const [total, setTotal] = useState(props.totalCents === null ? "" : formatCents(props.totalCents, props.currency));
  const [number, setNumber] = useState(props.receiptNumber ?? "");
  const [rows, setRows] = useState<Row[]>(() =>
    props.items.map((i) => ({
      key: i.id,
      name: i.name,
      // A price the reading could not read starts empty: nothing is filled in for the person (rule 8a).
      price: i.readingFlag === "missing" ? "" : formatCents(i.priceCents, props.currency),
      discountCents: i.discountCents,
      flag: i.readingFlag,
      quantity: i.quantity,
      unit: i.unit,
      unitPriceCents: i.unitPriceCents,
      choice: i.categoryId ? `c:${i.categoryId}` : i.proposedCategory ? `p:${i.proposedCategory}` : "none",
      ondevai: i.ondevaiRequestCode,
      unclear: i.matchState === "unclear",
    })),
  );
  // Asking "Is this receipt for OndeVai?" from the review screen (rule 30), and matching after it.
  const [asking, setAsking] = useState(false);
  const [matchError, setMatchError] = useState<string | null>(null);
  const nameOf = (code: string | null) => props.ondevai.requests.find((q) => q.code === code)?.requesterFirstName || "your neighbour";
  const unclearCount = rows.filter((r) => r.ondevai && r.unclear).length;
  const [newName, setNewName] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  // Whether the corrections made so far are on the receipt yet (rule 8b).
  const [kept, setKept] = useState<"idle" | "keeping" | "kept" | "error">("idle");
  // What was last sent, so nothing is sent twice and nothing is sent before the first change.
  const sent = useRef<string | null>(null);
  const savingNow = useRef(false);

  // New category names on this receipt, so a name proposed for one item can be picked for another (rule 7).
  const proposed = useMemo(
    () => [...new Set(rows.filter((r) => r.choice.startsWith("p:")).map((r) => r.choice.slice(2)))],
    [rows],
  );
  const prices = rows.map((r) => parseAmount(r.price));
  const totalCents = total.trim() ? parseAmount(total) : null;
  const check = sumCheck(prices.filter((p): p is number => p !== null), totalCents);
  // Checked again on every change, so correcting the store or number updates the warning (rule 9c).
  const duplicate = findDuplicate({ storeName: store, purchaseDate: date || null, totalCents, receiptNumber: number || null }, props.saved);
  const blocked = duplicate?.kind === "block";
  const odd = date !== "" && dateLooksWrong(date, deviceToday());
  // Values the reading was unsure of stay marked until the person changes them (rule 8a).
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const dateDoubt = props.dateUnclear && !touched.date;
  const timeDoubt = props.timeUnclear && !touched.time;
  const totalDoubt = props.totalUnclear && !touched.total;
  const anyDoubt = dateDoubt || timeDoubt || totalDoubt || rows.some((r) => r.flag !== null && !touched[r.key]);
  const missingCount = prices.filter((p) => p === null).length;
  // Save stays closed until the items add up to the printed total (rule 8). Missing prices have their own message.
  const sumStop = missingCount > 0 ? null : sumBlock(prices.filter((p): p is number => p !== null), totalCents);
  const suggestion = suggestPrice(prices, rows.map((r) => r.flag), totalCents);
  // A tax line here is tax added on top: on save it is spread over the items by price (rule 6b).
  const rowCategory = (r: Row) =>
    r.choice.startsWith("p:") ? r.choice.slice(2) : props.categories.find((c) => `c:${c.id}` === r.choice)?.name ?? null;
  const hasTaxLine = rows.some((r) => isTaxLine({ name: r.name, category: rowCategory(r) }));

  // Everything the person has corrected so far, in the shape the API takes (rule 8b).
  const corrections = JSON.stringify({
    storeName: store,
    receiptNumber: number || null,
    purchaseDate: date || null,
    purchaseTime: time || null,
    totalCents,
    totalUnclear: totalDoubt,
    dateUnclear: dateDoubt,
    timeUnclear: timeDoubt,
    items: rows.map((r, i) => ({
      id: r.key,
      name: r.name,
      priceCents: prices[i],
      discountCents: r.discountCents,
      categoryId: r.choice.startsWith("c:") ? r.choice.slice(2) : null,
      proposedCategory: r.choice.startsWith("p:") ? r.choice.slice(2) : null,
      unclear: r.flag !== null && !touched[r.key],
    })),
  });
  const keepUrl = `/api/v1/receipts/${props.receiptId}/review`;

  // Keeps the corrections a moment after typing stops, so a lost screen does not lose the work
  // (rule 8b). The first run only records what was already on the receipt.
  useEffect(() => {
    if (sent.current === null) {
      sent.current = corrections;
      return;
    }
    if (sent.current === corrections || savingNow.current) return;
    const timer = setTimeout(() => {
      setKept("keeping");
      void (async () => {
        const res = await fetch(keepUrl, { method: "PATCH", headers: { "content-type": "application/json" }, body: corrections }).catch(() => null);
        if (res?.ok) {
          sent.current = corrections;
          setKept("kept");
        } else setKept("error");
      })();
    }, 1200);
    return () => clearTimeout(timer);
  }, [corrections, keepUrl]);

  // A phone call or a closed tab can end the page before that moment comes: send what there is.
  // keepalive lets the request finish after the page is gone.
  useEffect(() => {
    const flush = () => {
      if (document.visibilityState !== "hidden" || sent.current === null || sent.current === corrections || savingNow.current) return;
      void fetch(keepUrl, { method: "PATCH", headers: { "content-type": "application/json" }, body: corrections, keepalive: true }).catch(() => {});
    };
    document.addEventListener("visibilitychange", flush);
    return () => document.removeEventListener("visibilitychange", flush);
  }, [corrections, keepUrl]);

  /** Changes one line of the form. */
  function update(key: string, change: Partial<Row>) {
    setRows((all) => all.map((r) => (r.key === key ? { ...r, ...change } : r)));
  }

  /**
   * Splits one line on the server (rule 8c), then reloads the screen so the new line appears below
   * it. Corrections not yet kept are sent first, so nothing typed is lost and the server divides
   * the price the person sees. The keeping step stands down meanwhile.
   */
  async function split(key: string, count: number) {
    setSplitError(null);
    const error = await serverChange(`/api/v1/items/${key}/split`, "POST", { count }, "Could not split this line.");
    if (error) setSplitError(error);
  }

  /**
   * Makes a change on the server that reshapes the lines (a split, an OndeVai match or answer), then
   * reloads the screen. Corrections not yet kept are sent first, so nothing typed is lost (rule 8b).
   * Returns the error to show, or nothing once the page reloads.
   */
  async function serverChange(url: string, method: "POST" | "PATCH", body: unknown, fallback: string): Promise<string | null> {
    savingNow.current = true;
    if (sent.current !== null && sent.current !== corrections) {
      const kept = await fetch(keepUrl, { method: "PATCH", headers: { "content-type": "application/json" }, body: corrections }).catch(() => null);
      if (!kept?.ok) {
        savingNow.current = false;
        return "Could not keep your corrections first. Check your connection and try again.";
      }
    }
    const res = await fetch(url, {
      method,
      headers: { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    }).catch(() => null);
    if (!res?.ok) {
      savingNow.current = false;
      const b = res ? ((await res.json().catch(() => ({}))) as { error?: string }) : {};
      return b.error ?? `${fallback} Check your connection and try again.`;
    }
    window.location.reload();
    return null;
  }

  /** The member's answer on a matched line: it is the neighbour's, or it goes back to the household (rules 31, 32). */
  async function answer(key: string, action: "keep" | "household") {
    setMatchError(null);
    const error = await serverChange(`/api/v1/items/${key}/ondevai`, "PATCH", { action }, "That did not work.");
    if (error) setMatchError(error);
  }

  /** Matches the lines to the chosen OndeVai requests, again from the reading's lines (rule 31). */
  async function match() {
    setMatchError(null);
    const error = await serverChange(`/api/v1/receipts/${props.receiptId}/match`, "POST", undefined, "Could not match the lines.");
    if (error) setMatchError(error);
  }

  /** Records that the person changed a value the reading was unsure of, so its mark goes. */
  function markChecked(key: string) {
    setTouched((t) => (t[key] ? t : { ...t, [key]: true }));
  }

  // Sends the reviewed receipt to the API. Field errors come back per line and are shown under it.
  async function save() {
    const local: Record<string, string> = {};
    if (total.trim() && totalCents === null) local.totalCents = "Check the total.";
    prices.forEach((p, i) => {
      if (p === null) local[`item.${i}`] = "Check the price.";
    });
    if (Object.keys(local).length > 0) return setErrors(local);
    // Saving writes the same values itself, so the keeping step stands down while it runs.
    savingNow.current = true;
    setSaving(true);
    setErrors({});
    const res = await fetch(`/api/v1/receipts/${props.receiptId}/save`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        storeName: store,
        receiptNumber: number || null,
        purchaseDate: date || null,
        purchaseTime: time || null,
        totalCents,
        items: rows.map((r, i) => ({
          id: r.key,
          name: r.name,
          priceCents: prices[i],
          discountCents: r.discountCents,
          categoryId: r.choice.startsWith("c:") ? r.choice.slice(2) : null,
          proposedCategory: r.choice.startsWith("p:") ? r.choice.slice(2) : null,
        })),
      }),
    }).catch(() => null);
    const body = res ? ((await res.json().catch(() => ({}))) as { error?: string; fields?: Record<string, string> }) : {};
    if (!res || !res.ok) {
      savingNow.current = false;
      setSaving(false);
      setErrors({ ...(body.fields ?? {}), form: body.error ?? "Could not save. Check your connection and try again." });
      return;
    }
    // A receipt with lines for OndeVai opens as saved, where they are sent (rule 33).
    if (rows.some((r) => r.ondevai)) return window.location.reload();
    router.push(`/groups/${props.groupId}/receipts`);
    router.refresh();
  }

  // The store name has its own line and wraps, so a long branch name such as CONTINENTE BOM DIA
  // CAMPO 24 DE AGOSTO shows in full: OndeVai checks it against its stores (rule 33). Browsers that
  // cannot size a text box to its content get a line for about every 22 characters.
  const storeRows = Math.min(3, Math.max(1, Math.ceil(store.length / 22)));

  // The return draws the details card (date and time, store, printed total, paid by, receipt number, photo), the items, the sum
  // check, and Delete and Save (mockup Review receipt v3).
  return (
    <>
      {anyDoubt && (
        <div role="alert" className="flex items-start gap-2.5 rounded-2xl border-[1.5px] border-orange bg-orange/15 px-3.5 py-3">
          <span aria-hidden="true" className="grid size-[22px] shrink-0 place-items-center rounded-full bg-orange text-sm font-extrabold text-ink">!</span>
          <p className="text-sm leading-snug">
            <b>Some values were hard to read.</b> Check the ones marked against the receipt.
            {props.photoCount > 0 && (
              <> <a href={`/api/v1/receipts/${props.receiptId}/photos/1`} target="_blank" rel="noreferrer" className="font-bold text-orange underline">See photo</a></>
            )}
          </p>
        </div>
      )}
      {duplicate && (
        <div role="alert" className={`flex flex-col gap-1 rounded-2xl p-4 ${blocked ? "bg-red-tint text-red" : "bg-orange-tint text-orange-text"}`}>
          <p className="font-extrabold">{blocked ? "This receipt is already saved" : "This looks like a receipt already saved"}</p>
          <p className="text-sm font-semibold">
            {duplicate.match.storeName}
            {duplicate.match.purchaseDate ? `, ${longDate(duplicate.match.purchaseDate)}` : ""}
            {duplicate.match.totalCents !== null ? `, ${formatMoney(duplicate.match.totalCents, props.currency)}` : ""}
            , paid by {duplicate.match.paidByName}.
          </p>
          <p className="text-sm">{blocked ? "It has the same receipt number. Delete this one." : "Delete this one, or save it if it is a different shop."}</p>
        </div>
      )}

      <section aria-label="Receipt details" className="flex flex-col gap-1.5 rounded-2xl bg-dark-card px-4 pb-2.5 pt-3">
        <div className="flex items-center gap-2">
          <input type="date" aria-label="Date on the receipt" value={date} onChange={(e) => { setDate(e.target.value); markChecked("date"); }}
            className={`min-h-11 rounded-lg bg-dark-line px-2 text-[13px] font-semibold text-paper [color-scheme:dark] ${odd || dateDoubt ? "outline outline-2 outline-orange" : ""}`} />
          <input type="time" aria-label="Time on the receipt" value={time} onChange={(e) => { setTime(e.target.value); markChecked("time"); }}
            className={`min-h-11 rounded-lg bg-dark-line px-2 text-[13px] font-semibold text-paper [color-scheme:dark] ${timeDoubt ? "outline outline-2 outline-orange" : ""}`} />
        </div>
        {(odd || dateDoubt || timeDoubt) && (
          <p className="text-[13px] font-bold text-orange">
            {odd || dateDoubt ? (timeDoubt ? "Check the date and the time." : "Check the date.") : "Check the time."}
          </p>
        )}
        <textarea aria-label="Store" value={store} placeholder="Store name" maxLength={60} rows={storeRows}
          onChange={(e) => setStore(e.target.value.replace(/\s*\n\s*/g, " "))}
          onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }}
          style={{ fieldSizing: "content" } as React.CSSProperties}
          className="min-h-8 w-full resize-none overflow-hidden rounded-md bg-transparent text-xl font-extrabold leading-tight text-paper [overflow-wrap:anywhere] placeholder:text-grey-400 focus:outline focus:outline-1 focus:outline-sand" />
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-[13px] text-sand">Printed total</span>
          <label className="flex shrink-0 items-baseline text-[26px] font-extrabold tabular-nums">
            <span className="sr-only">Printed total</span>
            {prefix}
            <input inputMode="decimal" value={total} onChange={(e) => { setTotal(e.target.value); markChecked("total"); }} placeholder="0,00"
              style={amountWidth(total, 4)}
              className={`rounded-md bg-transparent text-right text-paper placeholder:text-grey-400 focus:outline focus:outline-1 focus:outline-sand ${totalDoubt ? "outline outline-2 outline-orange" : ""}`} />
            {suffix && <span className="ml-1.5">{suffix}</span>}
          </label>
        </div>
        {errors.totalCents && <p className="text-right text-sm font-semibold text-orange">{errors.totalCents}</p>}
        {totalDoubt && <p className="text-right text-[13px] font-bold text-orange">Hard to read. Check the total.</p>}
        <div className="flex items-center gap-2 text-sm text-sand">
          <span className="shrink-0">Paid by you</span>
          <label className="flex min-w-0 items-center gap-1 text-xs text-sand">
            No.
            <input aria-label="Receipt number" value={number} onChange={(e) => setNumber(e.target.value)} maxLength={60} placeholder="none"
              className="w-28 min-w-0 rounded-md bg-transparent text-left text-xs text-sand placeholder:text-grey-400 focus:outline focus:outline-1 focus:outline-sand" />
          </label>
          <span className="flex-1" />
          {props.photoCount > 0 && (
            <a href={`/api/v1/receipts/${props.receiptId}/photos/1`} target="_blank" rel="noreferrer"
              className="inline-flex min-h-9 items-center font-bold text-orange underline underline-offset-2">See photo</a>
          )}
        </div>
      </section>

      {props.ondevai.requests.length > 0 ? (
        <section aria-label="OndeVai" className="flex flex-col gap-2 rounded-2xl border-[1.5px] border-dark-line px-4 py-3">
          {props.ondevai.requests.map((q) => {
            const own = rows.filter((r) => r.ondevai === q.code);
            const cents = own.reduce((sum, r) => sum + (parseAmount(r.price) ?? 0), 0);
            return (
              <p key={q.code} className="text-sm">
                <b>For {q.requesterFirstName || "your neighbour"} (OndeVai):</b>{" "}
                {own.length === 0 ? "nothing matched on this receipt." : `${own.length} line${own.length === 1 ? "" : "s"}, ${formatMoney(cents, props.currency)}.`}
              </p>
            );
          })}
          <p className="text-[13px] text-sand">These lines leave the household split and are sent to OndeVai when you save.</p>
          {matchError && <p role="alert" className="text-[13px] font-semibold text-orange">{matchError}</p>}
          <button type="button" onClick={() => void match()} className="min-h-11 self-start text-[13px] font-bold text-orange underline underline-offset-2">Match again</button>
        </section>
      ) : props.ondevai.canAsk && (
        asking ? (
          <OndevaiQuestion groupId={props.groupId} receiptId={props.receiptId} startOpen
            onDone={(chosen) => { setAsking(false); if (chosen) void match(); }} />
        ) : (
          <button type="button" onClick={() => setAsking(true)}
            className="min-h-11 self-start px-1 text-[13px] font-bold text-orange underline underline-offset-2">
            Shopping for an OndeVai neighbour on this receipt?
          </button>
        )
      )}
      {matchError && props.ondevai.requests.length === 0 && <p role="alert" className="px-1 text-[13px] font-semibold text-orange">{matchError}</p>}

      <ul aria-label="Items" className="rounded-2xl bg-dark-card px-4">
        {rows.map((r, i) => {
          const attention = r.choice === "none";
          const skipped = r.choice === SKIP;
          const empty = prices[i] === null;
          const doubt = r.flag !== null && !touched[r.key];
          // Quantity shown under the name, and whether the line can be split (rules 6c, 8c).
          const qty = quantityLabel(r, props.currency);
          const linePrice = prices[i];
          // A neighbour's line is not split: matching already took the units the list asks for (rule 32).
          const splittable = !r.ondevai && linePrice !== null && canSplit({ ...r, priceCents: linePrice });
          const preview = splittable && splitting?.key === r.key
            ? splitLine({ quantity: r.quantity, unit: r.unit, unitPriceCents: r.unitPriceCents, priceCents: linePrice, discountCents: r.discountCents }, splitting.count)
            : null;
          return (
            <li key={r.key} className="flex flex-col gap-2 border-b border-dark-line py-3.5 last:border-0">
              <input aria-label={`Item ${i + 1} name`} value={r.name} onChange={(e) => update(r.key, { name: e.target.value })} maxLength={80}
                className="w-full rounded-md bg-transparent text-base font-bold text-paper focus:outline focus:outline-1 focus:outline-sand" />
              {(qty || splittable) && (
                <div className="flex items-center gap-2">
                  {qty && <span className="text-[13px] font-semibold text-sand">{qty}</span>}
                  <span className="flex-1" />
                  {splittable && splitting?.key !== r.key && (
                    <button type="button" onClick={() => { setSplitError(null); setSplitting({ key: r.key, count: 1 }); }}
                      className="min-h-11 rounded-lg px-2 text-[13px] font-bold text-orange underline underline-offset-2">Split</button>
                  )}
                </div>
              )}
              {splitting?.key === r.key && preview && (
                <div className="flex flex-col gap-2 rounded-xl bg-dark px-3 py-2.5">
                  <p className="text-[13px] font-bold text-paper">How many go to a new line?</p>
                  <div className="flex items-center gap-3">
                    <button type="button" aria-label="One fewer" disabled={splitting.count <= 1}
                      onClick={() => setSplitting({ key: r.key, count: splitting.count - 1 })}
                      className="grid size-11 place-items-center rounded-lg bg-dark-line text-lg font-extrabold text-paper disabled:opacity-40">−</button>
                    <span className="min-w-6 text-center text-lg font-extrabold tabular-nums" aria-live="polite">{splitting.count}</span>
                    <button type="button" aria-label="One more" disabled={splitting.count >= Number(r.quantity) - 1}
                      onClick={() => setSplitting({ key: r.key, count: splitting.count + 1 })}
                      className="grid size-11 place-items-center rounded-lg bg-dark-line text-lg font-extrabold text-paper disabled:opacity-40">+</button>
                    <span className="flex-1 text-[13px] leading-snug text-sand">
                      This line: {preview.kept.quantity} at {formatMoney(preview.kept.priceCents, props.currency)}. New line: {preview.moved.quantity} at {formatMoney(preview.moved.priceCents, props.currency)}.
                    </span>
                  </div>
                  <p className="text-[13px] text-sand">Each line can then have its own category.</p>
                  {splitError && <p role="alert" className="text-[13px] font-semibold text-orange">{splitError}</p>}
                  <div className="flex gap-2">
                    <button type="button" onClick={() => setSplitting(null)} className="min-h-11 rounded-lg border border-dark-line px-4 text-sm font-bold text-paper">Cancel</button>
                    <button type="button" onClick={() => void split(r.key, splitting.count)} className="min-h-11 flex-1 rounded-lg bg-orange text-sm font-extrabold text-ink">Split the line</button>
                  </div>
                </div>
              )}
              {r.ondevai && r.unclear && (
                <div className="flex flex-col gap-2 rounded-xl border-[1.5px] border-orange bg-dark px-3 py-2.5">
                  <p className="text-[13px] font-bold text-paper">Is this for {nameOf(r.ondevai)}? Distill was not sure.</p>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => void answer(r.key, "household")} className="min-h-11 flex-1 rounded-lg border border-dark-line text-sm font-bold text-paper">No, keep for us</button>
                    <button type="button" onClick={() => void answer(r.key, "keep")} className="min-h-11 flex-1 rounded-lg bg-orange text-sm font-extrabold text-ink">Yes, for {nameOf(r.ondevai)}</button>
                  </div>
                </div>
              )}
              <div className="flex items-center gap-3">
                {r.ondevai ? (
                  <div className="flex min-w-0 flex-1 flex-col items-start">
                    <span className="rounded-full bg-orange/20 px-2.5 py-1 text-[13px] font-extrabold text-orange">For {nameOf(r.ondevai)} (OndeVai)</span>
                    {!r.unclear && (
                      <button type="button" onClick={() => void answer(r.key, "household")} className="min-h-11 text-[13px] font-semibold text-sand underline underline-offset-2">
                        Not for {nameOf(r.ondevai)}
                      </button>
                    )}
                  </div>
                ) : (
                <Picker id={`cat-${r.key}`} label={`Category for ${r.name || `item ${i + 1}`}`} value={r.choice} attention={attention} muted={skipped}
                  onChange={(v) => update(r.key, { choice: v })}>
                  {attention && <option value="none">Choose a category</option>}
                  {props.categories.map((c) => <option key={c.id} value={`c:${c.id}`}>{c.name}</option>)}
                  {proposed.map((n) => <option key={n} value={`p:${n}`}>{n} (new)</option>)}
                  <option value={NEW}>New category...</option>
                  <option value={SKIP}>{skipped ? "Unsorted, sort later" : "Leave unsorted"}</option>
                </Picker>
                )}
                <label className="flex h-11 shrink-0 items-center justify-end text-[23px] font-extrabold tabular-nums">
                  <span className="sr-only">Price of {r.name || `item ${i + 1}`}</span>
                  {prefix}
                  <input inputMode="decimal" value={r.price} onChange={(e) => { update(r.key, { price: e.target.value }); markChecked(r.key); }}
                    style={amountWidth(r.price, empty ? 6 : 4)} placeholder="____"
                    className={`rounded-md bg-transparent text-right text-paper placeholder:text-grey-400 focus:outline focus:outline-1 focus:outline-sand ${doubt || empty ? "outline outline-2 outline-orange" : ""}`} />
                  {suffix && <span className="ml-1.5">{suffix}</span>}
                </label>
              </div>
              {(empty || doubt) && (
                <span className="self-end text-[13px] font-bold text-orange">
                  {empty ? "Could not read this price. Enter it from the receipt." : "Hard to read. Check this price."}
                </span>
              )}
              {suggestion?.index === i && (
                <div className="flex items-center gap-2.5 rounded-xl bg-dark px-3 py-2.5">
                  <span className="flex-1 text-[13px] leading-snug text-sand">
                    Should this be <b className="text-paper">{formatMoney(suggestion.cents, props.currency)}</b>? That makes the items match the total.
                  </span>
                  <button type="button" onClick={() => { update(r.key, { price: formatCents(suggestion.cents, props.currency) }); markChecked(r.key); }}
                    className="min-h-11 shrink-0 rounded-lg bg-orange px-3 text-sm font-extrabold text-ink">
                    Use {formatMoney(suggestion.cents, props.currency)}
                  </button>
                </div>
              )}
              {r.discountCents !== null && (
                <span className="self-end text-[13px] font-semibold text-sand">
                  Saved {formatMoney(r.discountCents, props.currency)} (the price shown is what was paid)
                </span>
              )}
              {r.choice === NEW && (
                <div className="flex items-center gap-2">
                  <input aria-label={`New category for ${r.name || `item ${i + 1}`}`} value={newName[r.key] ?? ""} maxLength={40} placeholder="For example, Orange juice"
                    onChange={(e) => setNewName((n) => ({ ...n, [r.key]: e.target.value }))}
                    className="min-h-11 min-w-0 flex-1 rounded-xl border border-dark-line bg-dark px-3 text-[15px] text-paper" />
                  <button type="button" disabled={!(newName[r.key] ?? "").trim()}
                    onClick={() => {
                      const name = (newName[r.key] ?? "").trim().replace(/\s+/g, " ");
                      const existing = props.categories.find((c) => c.name.toLowerCase() === name.toLowerCase());
                      update(r.key, { choice: existing ? `c:${existing.id}` : `p:${name}` });
                    }}
                    className="min-h-11 rounded-xl bg-orange px-4 font-bold text-ink disabled:opacity-50">Add</button>
                </div>
              )}
              {errors[`item.${i}`] && <p className="text-sm font-semibold text-orange">{errors[`item.${i}`]}</p>}
            </li>
          );
        })}
      </ul>
      {hasTaxLine && (
        <p className="mx-1 text-[13px] text-sand">
          Tax added on top is spread over the items by price when you save, so each item&apos;s tax follows its rule.
        </p>
      )}
      {props.taxIncludedCents !== null && (
        <p className="mx-1 text-[13px] text-sand">
          Tax of {formatMoney(props.taxIncludedCents, props.currency)} is already in these prices, so it is not added again.
        </p>
      )}
      <p className="mx-1 text-[13px] text-sand">Tap a name or price to correct it.</p>

      <div className="mt-auto flex flex-col gap-2.5 pb-3 pt-1">
        <div className="flex items-center gap-2 px-1 text-sm font-bold" aria-live="polite">
          {check.differenceCents === 0 ? (
            <>
              <span className="grid size-[22px] place-items-center rounded-full bg-green text-paper"><Icon name="check" size={14} strokeWidth={3} /></span>
              Items add up to {formatMoney(check.itemsCents, props.currency)}
            </>
          ) : check.differenceCents === null ? (
            <span className="text-orange">Items come to {formatMoney(check.itemsCents, props.currency)}. Add the printed total to check it.</span>
          ) : (
            <span className="text-orange">
              Items come to {formatMoney(check.itemsCents, props.currency)}, {formatMoney(Math.abs(check.differenceCents), props.currency)}{" "}
              {check.differenceCents > 0 ? "more" : "less"} than the total.{" "}
              {missingCount > 0 ? `${missingCount === 1 ? "One price is" : `${missingCount} prices are`} missing.` : "Check the prices."}
            </span>
          )}
        </div>
        {errors.form && <p role="alert" className="px-1 text-sm font-semibold text-orange">{errors.form}{errors.items ? ` ${errors.items}` : ""}</p>}
        <div className="flex flex-wrap gap-2.5">
          <DeleteReceipt receiptId={props.receiptId} groupId={props.groupId} compact />
          <button type="button" onClick={() => void save()} disabled={saving || blocked || missingCount > 0 || sumStop !== null || unclearCount > 0}
            className="min-h-13 flex-1 rounded-xl bg-orange text-base font-extrabold text-ink disabled:opacity-40">
            {saving ? "Saving..." : duplicate?.kind === "warn" ? "Save anyway" : "Save receipt"}
          </button>
        </div>
        {kept !== "idle" && (
          <p className={`text-center text-[13px] ${kept === "error" ? "font-semibold text-orange" : "text-sand"}`} aria-live="polite">
            {kept === "keeping" ? "Keeping your corrections..."
              : kept === "kept" ? "Corrections kept. You can finish this later."
              : "Could not keep your corrections. Check your connection."}
          </p>
        )}
        {missingCount > 0 && <p className="text-center text-[13px] text-sand">Enter the missing price{missingCount === 1 ? "" : "s"} to save.</p>}
        {sumStop === "mismatch" && (
          <p className="text-center text-[13px] text-sand">
            Correct the prices or the total until they match. The receipt stays here, out of the balance, until you save it.
          </p>
        )}
        {sumStop === "no-total" && <p className="text-center text-[13px] text-sand">Enter the printed total to save.</p>}
        {unclearCount > 0 && <p className="text-center text-[13px] text-sand">Answer the {unclearCount === 1 ? "line" : `${unclearCount} lines`} marked for OndeVai to save.</p>}
      </div>
    </>
  );
}
