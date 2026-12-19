/**
 * Screen 3, Review receipt. Route: /groups/<id>/receipts/<receiptId>. Stories US2, US4 and US5.
 *
 * Shows a receipt in whichever state it is in:
 * - being read (draft or reading): ReadingStep starts or waits for the reading;
 * - failed: ReadingStep shows Retry (SPEC.md rule 10) and Delete (rule 9b);
 * - ready: ReviewForm, to check, correct, save or delete (rules 6 to 9c);
 * Before saving, only the person who scanned it sees these; other members see that it is still
 * being added (rule 4).
 * - saved: the saved items. Any member can change an item's category while the period is open,
 *   and each change is shown under the item with who made it (story US4, SPEC.md rules 13, 14).
 *   The name and price cannot change after saving. Once the period closes only unsorted items can
 *   be sorted, and once everyone agreed nothing changes (rule 20); removed items are struck through.
 *   Each item shows its quantity when it is more than one unit or a weight, and the receipt shows
 *   the time printed on it next to the date (rules 6c and 6d, added 10 Dec 2026).
 * - OndeVai (use case 1, SPEC.md rules 30 to 36, added 11 Dec 2026): in review, lines matched to a
 *   neighbour's request are marked for them; once saved, those lines are left out of the items and
 *   shown in an OndeVai block with the send status, where they are sent (OndevaiBlock).
 * Dark like the rest of the Receipts journey (approved design, Review2). Members only.
 */

import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/Icon";
import { TabBar } from "@/components/TabBar";
import { ItemCategoryPicker } from "@/components/ItemCategoryPicker";
import { requireUser } from "@/server/session";
import { getReceipt } from "@/server/services/receipts";
import { ServiceError } from "@/server/services/errors";
import { formatMoney } from "@/domain/money";
import { ReadingStep } from "./ReadingStep";
import { ReviewForm } from "./ReviewForm";
import { longDate } from "@/domain/dates";
import { quantityLabel } from "@/domain/lines";
import { ondevaiBlock } from "@/server/services/ondevaiReceipts";
import { getConnection } from "@/server/services/ondevai";
import { OndevaiBlock } from "./OndevaiBlock";

export const dynamic = "force-dynamic";

/** Loads the receipt, or shows Not found when it does not exist or the user is not in its group. */
async function load(userId: string, receiptId: string) {
  try {
    return await getReceipt(userId, receiptId);
  } catch (e) {
    if (e instanceof ServiceError && e.code === "not_found") notFound();
    throw e;
  }
}

export default async function ReviewReceipt({ params }: { params: Promise<{ groupId: string; receiptId: string }> }) {
  const { groupId, receiptId } = await params;
  const user = await requireUser(`/groups/${groupId}/receipts/${receiptId}`);
  const data = await load(user.id, receiptId);
  if (data.receipt.groupId !== groupId) notFound();
  const { receipt, currency } = data;
  const payer = data.members.find((m) => m.id === receipt.paidBy)?.name.split(" ")[0] ?? "";
  // Only the person who scanned a receipt reads, reviews, saves or deletes it (SPEC.md rule 4).
  const mine = receipt.createdBy === user.id;
  // Someone who left can see receipts but not change categories (rule 2e).
  const current = data.members.find((m) => m.id === user.id)?.leftOn === null;
  // The OndeVai requests on this receipt (rules 30 and 36). No call to OndeVai here, so the page
  // never waits for it; the block asks OndeVai itself once on screen.
  const ondevai = await ondevaiBlock(user.id, receiptId);
  // In review, the member may match the receipt to OndeVai if they are connected and the group is in euros (rule 30).
  const canAsk = mine && receipt.status === "ready" && currency === "EUR" && (await getConnection(user.id)) !== null;
  const householdItems = data.items.filter((i) => i.ondevaiRequestCode === null);

  // The return draws the back link and title, then the part that matches the receipt's state.
  return (
    <main className="flex min-h-dvh flex-col bg-dark text-paper">
      <header className="flex items-center gap-2 px-3 pb-1 pt-3">
        <Link href={`/groups/${groupId}/receipts`} aria-label="Back to receipts" className="grid size-11 place-items-center rounded-xl text-paper">
          <Icon name="back" size={22} />
        </Link>
        <h1 className="flex-1 text-xl font-extrabold">{receipt.status === "saved" ? receipt.storeName ?? "Receipt" : "Review receipt"}</h1>
      </header>
      <div className="flex flex-1 flex-col gap-2.5 px-3 pt-1">
        {mine && (receipt.status === "draft" || receipt.status === "reading" || receipt.status === "failed") && (
          <ReadingStep key={receipt.status} receiptId={receipt.id} groupId={groupId} status={receipt.status} />
        )}

        {mine && receipt.status === "ready" && (
          <ReviewForm receiptId={receipt.id} groupId={groupId} currency={currency} storeName={receipt.storeName}
            purchaseDate={receipt.purchaseDate} purchaseTime={receipt.purchaseTime} totalCents={receipt.totalCents}
            totalUnclear={receipt.totalUnclear} dateUnclear={receipt.dateUnclear} timeUnclear={receipt.timeUnclear} taxIncludedCents={receipt.taxIncludedCents}
            items={data.items} categories={data.categories} photoCount={data.photoCount}
            receiptNumber={receipt.receiptNumber} saved={data.saved}
            ondevai={{ requests: ondevai.requests.map((q) => ({ code: q.code, requesterFirstName: q.requesterFirstName })), canAsk }} />
        )}

        {!mine && receipt.status !== "saved" && (
          <div className="rounded-2xl bg-dark-card p-5">
            <p className="font-bold">{payer} is still adding this receipt</p>
            <p className="mt-1 text-sm text-sand">It counts once {payer} has checked and saved it.</p>
          </div>
        )}

        {receipt.status === "saved" && (
          <>
            <div className="flex flex-col gap-0.5 rounded-2xl bg-dark-card px-4 py-3.5">
              <div className="flex items-baseline justify-between">
                <span className="text-[17px] font-extrabold">{receipt.storeName ?? "Receipt"}</span>
                {receipt.totalCents !== null && <span className="text-[22px] font-extrabold tabular-nums">{formatMoney(receipt.totalCents, currency)}</span>}
              </div>
              <div className="flex items-center justify-between text-[13px] text-sand">
                <span>{receipt.purchaseDate ? longDate(receipt.purchaseDate) : "No date"}{receipt.purchaseTime ? `, ${receipt.purchaseTime.slice(0, 5)}` : ""} · Paid by {payer}{receipt.receiptNumber ? ` · No. ${receipt.receiptNumber}` : ""}</span>
                {data.photoCount > 0 && <a href={`/api/v1/receipts/${receipt.id}/photos/1`} target="_blank" rel="noreferrer" className="inline-flex min-h-8 items-center font-bold text-orange underline underline-offset-2">See photo</a>}
              </div>
            </div>
            <ul className="rounded-2xl bg-dark-card px-4">
              {householdItems.map((item) => {
                const changes = data.history.filter((h) => h.itemId === item.id);
                // Open period: any item can move. Closed, not agreed: only unsorted items (rule 20).
                const canChange = current && !item.deletedAt && (data.periodStage === "open" || (data.periodStage === "closed" && item.categoryId === null));
                const categoryName = data.categories.find((c) => c.id === item.categoryId)?.name ?? "Unsorted";
                return (
                  <li key={item.id} className="flex flex-col gap-2 border-b border-dark-line py-3 last:border-0">
                    <span className={`text-base font-bold ${item.deletedAt ? "text-sand line-through" : ""}`}>{item.name}</span>
                    {quantityLabel(item, currency) && <span className="text-[13px] font-semibold text-sand">{quantityLabel(item, currency)}</span>}
                    <div className="flex items-center gap-3">
                      {canChange ? (
                        <ItemCategoryPicker groupId={groupId} itemId={item.id} itemName={item.name} categoryId={item.categoryId} categories={data.categories} tone="dark" />
                      ) : (
                        <span className="flex-1 text-[15px] text-sand">{item.deletedAt ? "Removed" : categoryName}</span>
                      )}
                      <span className="flex h-11 shrink-0 items-center text-[23px] font-extrabold tabular-nums">{formatMoney(item.priceCents, currency)}</span>
                    </div>
                    {item.discountCents !== null && (
                      <span className="self-end text-[13px] font-semibold text-sand">Saved {formatMoney(item.discountCents, currency)} (the price shown is what was paid)</span>
                    )}
                    {item.taxShareCents > 0 && (
                      <span className="self-end text-[13px] font-semibold text-sand">Includes {formatMoney(item.taxShareCents, currency)} tax</span>
                    )}
                    {changes.length > 0 && (
                      <ul aria-label={`Changes to ${item.name}`} className="flex flex-col gap-0.5 text-[13px] italic text-sand">
                        {changes.map((c, i) => (
                          <li key={i}>{c.summary} by {c.by.split(" ")[0]}, {longDate(c.at.toISOString().slice(0, 10))}</li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
            {ondevai.requests.length > 0 && (
              <OndevaiBlock receiptId={receipt.id} groupId={groupId} currency={currency} mine={mine && current} initial={ondevai.requests} />
            )}
            {receipt.taxAddedCents !== null && (
              <p className="mx-1 text-[13px] text-sand">Tax of {formatMoney(receipt.taxAddedCents, currency)} was added on top. It is spread over the items by price, so each item&apos;s tax follows its rule.</p>
            )}
            {receipt.taxIncludedCents !== null && (
              <p className="mx-1 text-[13px] text-sand">Tax of {formatMoney(receipt.taxIncludedCents, currency)} is already in these prices.</p>
            )}
          </>
        )}
      </div>
      <TabBar groupId={groupId} active="receipts" />
    </main>
  );
}
