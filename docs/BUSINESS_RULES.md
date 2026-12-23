# Distill: business rules register

Author: Maduabuchi Ogugua Dibiaezue
Last updated: 23 Dec 2026, Assignment 3 statuses after the joint test of 15 Dec (rules 1b, 6d, 8, 10a, 27, 28, 30 and 31). Before that: 10 Dec 2026, step A3-5 (rule 31 partly built). Before that: step A3-4 (rules 6c, 8c and 13 built; 6d built except sending). Before that: step A3-3 (rules 6c and 6d partly built). Before that: step A3-2 (migration 0018 prepares rules 6c, 6d, 8c, 10a, 27, 28, 31 to 33, 38, 39 and 44; builds 45). Before that: step A3-1 (rules 6c, 6d, 8c and 27 to 45 added for the OndeVai integration and item quantities; changes to rules 1b, 6, 8, 10a and 13; none built yet).

Each business rule in SPEC.md section 4, whether it is built, and the files that enforce it. Rule numbers are the SPEC.md numbers, so a code comment that says "SPEC.md rule 15" points to the same row here.

Use it to answer two questions: how far the build has gone, and if a rule changes, which files have to change.

Keep it current: a change that builds or changes a rule updates its row in the same commit (CLAUDE.md). A rule changes in SPEC.md first.

Status: **Built** (works and is tested or checked by hand), **Partly built** (some of it works; the note says what is missing), **Not built** (the step that builds it is given), **Prepared** (only the database table or check exists so far).

## Groups and members

| Rule | In short | Status | Enforced in |
|---|---|---|---|
| 1 | Sign in with Google; a person can change the name they are shown as | Built (restored 9 Nov at Maduabuchi's request) | `src/server/auth.ts`, `src/app/login`, `src/server/services/users.ts` (`ensureUser`, `setDisplayName`), `src/domain/users.ts`, `invite/DisplayNameForm.tsx`, `src/server/session.ts` and `src/server/api.ts` (use the stored name) |
| 1a | Sign out on the Group screen, Start and Your groups, this device only, with the signed in account shown; sign in always asks which Google account | Built | `src/components/SignOutButton.tsx` (Supabase sign out in the browser), used in `invite/page.tsx`, `start/page.tsx`, `groups/page.tsx`; `login/SignInButton.tsx` (`prompt=select_account`) |
| 1b | Public Privacy and Terms pages, linked from Sign in | Built | `src/app/privacy/page.tsx`, `src/app/terms/page.tsx`, `src/components/LegalPage.tsx`, `src/lib/contact.ts` |
| 2 | The creator is a member; anyone with the invite link who signs in joins | Built | `src/server/services/groups.ts` (`createGroup`, `joinByToken`), `src/server/session.ts` (returns to the link after sign in) |
| 2a | Members see each other's name and Google email on the Group screen | Built | `getGroupForMember` in `src/server/services/groups.ts`, `invite/page.tsx` |
| 2d | Membership has dates; Split equally covers members on the purchase day; a period's members agree it | Built | `src/domain/members.ts` (`membersOn`, `periodMembers`, `itemDay`, `ruleForDay`, `withMembership`), `sharers` in `src/domain/balance.ts` and `src/domain/breakdown.ts`, `periodBalance` and `agree` in `src/server/services/periods.ts`, `openPeriodItems` in `src/server/services/categories.ts`, `group_members.joined_on` |
| 2e | Leave or remove any time; out of new splits from that day, still settles the past; read only after; rules naming them need redoing; a leaver with nothing in a period is not part of it | Built | `periodPeople` in `src/domain/members.ts`, `freezeIfAllAgreed` in `src/server/services/periods.ts`, `removeMember`, `assertCurrentMember`, `listMyGroups` in `src/server/services/groups.ts`, `group_members.left_on` and `removed_by`, `invite/MemberActions.tsx`, read only checks in the receipts and categories services |
| 2b | Group currency chosen at creation, cannot be changed, display only, two decimal currencies only | Built: chosen at creation (API too); every amount on screen is shown in it through `formatMoney` and `formatCents` | `src/domain/currencies.ts`, `src/domain/money.ts` (`formatMoney`), `src/domain/groups.ts`, `groups_currency_code` in `src/server/db/schema.ts`, `src/app/groups/new/NewGroupForm.tsx` |
| 2c | Dates follow the device's local date | Built: group creation, receipt dates and date checks, period closing, Home, reading limits | `src/domain/groups.ts` (`isValidLocalDate`), `src/domain/dates.ts` (`deviceToday`), `src/components/DeviceDate.tsx`, `src/server/services/periodClock.ts`, `src/app/actions.ts`, `src/app/api/v1/groups/route.ts`, `src/app/groups/new/NewGroupForm.tsx` |
| 3 | Every member has the same rights, no admin | Built (by design: there is no role to check) | `group_members` table in `src/server/db/schema.ts` |
| 3a | No group after sign in goes to Start; otherwise Home | Built | `src/app/page.tsx`, `src/app/start/page.tsx` |
| 3b | Several groups per user: one group opens straight away, two or more are listed on Your groups; the group name on Home switches | Built | `src/app/page.tsx`, `src/app/groups/page.tsx`, `myGroupsOverview` in `src/server/services/groups.ts`, Home header |

## Receipts (build steps 2 and 4)

| Rule | In short | Status | Enforced in |
|---|---|---|---|
| 4 | A member adds only their own receipts; the payer is the person scanning; only they review, save or delete it before saving | Built (changed 9 Nov from "choose who paid") | `startReceipt`, `assertOwnReceipt` in `src/server/services/receipts.ts`, `receipts/ScanPanel.tsx`, `receipts/[receiptId]/page.tsx`; on the Receipts tab, `unfinishedRow` in `src/domain/receipts.ts` offers Finish only to the scanner and shows "Waiting" to everyone else |
| 5 | A receipt belongs to the period open when it is added | Built: the open period at the moment the receipt is started, after periods are brought up to date for the device's date | `startReceipt` in `src/server/services/receipts.ts` |
| 6 | Reading returns store, date, total, receipt number and items; an item's price is after its discount, the discount is information only; vouchers stay a negative line; tax is never its own item (6a, 6b) | Built: reading through Gemini, checked by `parseReading`; `items.discount_cents` holds the discount. Receipts saved before 10 Nov keep their Tax item. Loyalty savings (Continente Poupança) keep the printed price; a saving the reading takes off by mistake is put back when the sums prove it (19 Dec) | `src/server/integrations/gemini.ts`, `src/domain/receipts.ts` (`parseReading`, `restoreUnpaidDiscounts`), `src/domain/money.ts` (`parseAmount`) |
| 6a | Tax inside the item prices is not an item and is never added again; the receipt's sums decide | Built | `reconcileTax` and `isTaxLine` in `src/domain/receipts.ts`, instructions in `src/server/integrations/gemini.ts`, `receipts.tax_included_cents`, `ReviewForm.tsx` |
| 6b | Tax added on top is spread over the items by price on save, so it follows each item's rule | Built | `spreadTax` in `src/domain/receipts.ts`, `saveReceipt` in `src/server/services/receipts.ts`, `items.tax_share_cents`, `receipts.tax_added_cents`, review and saved receipt screens |
| 6c | Quantity, unit, unit price and brand on every line; the line price is still what is summed and split; brand never matched alone | Built (steps A3-3 and A3-4): read, stored, kept on save, shown under the item name on review and on the saved receipt | `parseReading`, `parseQuantity` in `src/domain/receipts.ts`; `quantityLabel` in `src/domain/lines.ts`; instructions in `src/server/integrations/gemini.ts`; `readReceipt`, `saveReceipt` in `src/server/services/receipts.ts`; `ReviewForm.tsx`, `receipts/[receiptId]/page.tsx`; columns and checks in `src/server/db/schema.ts` |
| 6d | Purchase time read, correctable, shown, sent to OndeVai | Built (steps A3-3, A3-4, sending in A3-8): read, a missing time marked to check, corrected in a visible time field, saved, shown next to the date | `parseReading`, `isClockTime` in `src/domain/receipts.ts`; `keepCorrections`, `saveReceipt`; time field in `ReviewForm.tsx`; `receipts.purchase_time`, `time_unclear` |
| 7 | Items get a category at product type level; new ones are created when the receipt is saved | Built: the level is set in the Gemini instructions (`src/server/integrations/gemini.ts`); matched ignoring capitals, otherwise kept as `items.proposed_category` until save; a new name can also be typed | `src/domain/receipts.ts` (`matchCategory`), `saveReceipt`, `ReviewForm.tsx`, `categories_name_per_group` and `items_one_category` in `src/server/db/schema.ts` |
| 8 | Review shows items total against printed total; names, prices and total editable; a receipt is saved only when the items add up to the total exactly, and needs a total (changed 16 Nov) | Built: Save is closed on the screen and the API refuses the same receipts; the receipt stays unsaved, out of the accounts | `src/domain/receipts.ts` (`sumCheck`, `sumBlock`, `validateReview`), `saveReceipt` in `src/server/services/receipts.ts`, `ReviewForm.tsx` |
| 8a | Never make up a number: unsure values marked, unreadable prices left empty, a suggested price from the total for the one in doubt, Save blocked while a price is empty (and by rule 8) | Built | `parseReading` and `suggestPrice` in `src/domain/receipts.ts`, instructions and answer format in `src/server/integrations/gemini.ts`, `items.reading_flag`, `receipts.total_unclear` and `date_unclear`, `ReviewForm.tsx` |
| 8c | Split a line by quantity on review, payer only, before saving; parts add up exactly; kg lines not split; logged | Built (step A3-4) | `canSplit`, `splitLine` in `src/domain/lines.ts`; `splitItem` and the split history in `saveReceipt` (`src/server/services/receipts.ts`); `POST /api/v1/items/{itemId}/split`; Split panel in `ReviewForm.tsx`; `items.split_from_item_id`, check `items_split_each_only` |
| 8b | Corrections on a receipt in review are kept as they are made, on the receipt, and come back on any device; not in the accounts until saved; payer only | Built: kept about a second after typing stops and when the screen is hidden | `validateCorrections` in `src/domain/receipts.ts`, `keepCorrections` in `src/server/services/receipts.ts`, `PATCH /api/v1/receipts/{id}/review`, `ReviewForm.tsx` |
| 9 | Saving is never blocked by unsorted items | Built: Leave unsorted in the category dropdown; unsorted count on Receipts and Home | `src/domain/receipts.ts` (`validateReview`), `saveReceipt`, `ReviewForm.tsx` |
| 9a | One photo per receipt in this version; locked once saved | Built: one photo per receipt; saved receipts cannot be read or saved again. Several photos per receipt are not in the current scope (decided 22 Nov 2026) and may come in a future version | `src/server/services/receipts.ts`, `src/server/db/schema.ts` |
| 9b | An unsaved receipt can be deleted with its photo; a saved one cannot | Built | `deleteReceipt` in `src/server/services/receipts.ts`, `DeleteReceipt.tsx`, `src/server/integrations/storage.ts` (`deletePhotos`) |
| 9c | Same store and receipt number cannot be saved twice; same store, date and total warns, even with different numbers | Built | `src/domain/receipts.ts` (`findDuplicate`), `saveReceipt` and `savedReceiptsFor` in `src/server/services/receipts.ts`, `ReviewForm.tsx`, `receipts.receipt_number` |
| 10 | A failed reading keeps the receipt with status "failed" for retry; a reading cut off by the time limit shows as failed after 90 seconds | Built: Retry reads the same photo again | `readReceipt`, `getReceipt`, `listReceipts` in `src/server/services/receipts.ts`, `shownStatus` in `src/domain/receipts.ts`, `receipts.reading_started_at`, `ReadingStep.tsx` |
| 10a | 20 readings a day per person, one at a time; Gemini busy shown as such | Built | `readingBlockedBy` and `READING_DAILY_LIMIT` in `src/domain/receipts.ts`, `readReceipt` in `src/server/services/receipts.ts`, `readings` table, `GeminiBusyError` in `src/server/integrations/gemini.ts`, `ReadingStep.tsx` |
| 10a (10 Dec) | Guest readings count per helper email, plus 100 a day per partner key | Built (steps A3-9, A3-10); see rule 41 | `guestLimitReached` in `src/domain/guest.ts`; `readings.helper_email`, check `readings_one_reader` in `src/server/db/schema.ts` |

## Sharing (build step 3)

| Rule | In short | Status | Enforced in |
|---|---|---|---|
| 11 | A category's rule: Everyone equal (members on the purchase day, rule 2d), Whoever paid, One person, or Custom percentages totalling 100% | Built | `src/domain/rules.ts` (`validateRule`), `categories.rule_kind` and `category_shares`, `setRule` in `src/server/services/categories.ts`, `RuleForm.tsx` |
| 12 | A category with no rule is not split; its items count as needing sorting; one flag shows the count | Built | `src/domain/balance.ts`, `listCategories` and `countToSort` in `src/server/services/categories.ts`, `categories/page.tsx`, `categories/sort/page.tsx`, Home |
| 13 | Any member changes a saved item's category while the period is open; name and price are fixed after saving; items follow their category's rule | Built | `changeItemCategory` in `src/server/services/categories.ts`, `src/components/ItemCategoryPicker.tsx` |
| 13a | A rule change applies to every item in the open period, and to a closed period not yet agreed by all; agreed periods are frozen | Built: amounts are worked out from the current rules each time until the last member agrees, then frozen (rule 22a) | `src/server/services/balance.ts` |
| 14 | Every item change is logged and shown | Built (category changes, the only change allowed after saving) | `changeItemCategory`, `itemHistory`, `receipts/[receiptId]/page.tsx` |
| 14a | Category creation and rule changes are logged and shown; categories can be created at review, with Add category, or from any item's dropdown | Built | `saveReceipt`, `createCategory`, `src/components/ItemCategoryPicker.tsx`, `setRule`, `categoryHistory`, `categories/history/page.tsx` |
| 15 | Shares in cents, largest remainder rounding, always adds up to the price | Built and used by the balance | `src/domain/money.ts` (`splitCents`), `src/domain/balance.ts` |

## Balance (build step 3)

| Rule | In short | Status | Enforced in |
|---|---|---|---|
| 16 | Each sharer owes the payer; debts netted to one line per pair | Built | `src/domain/balance.ts` (`computeBalance`), `balance/page.tsx` |
| 17 | Unsorted items are left out of the balance and counted | Built | `src/domain/balance.ts`, `balance/page.tsx` |
| 17a | Balance opens on the open period; a closed period needing agreement shows as one card; past periods listed | Built | `src/app/groups/[groupId]/balance/page.tsx`, `listClosedPeriods` in `src/server/services/periods.ts` |

## Periods and closing (build step 5)

| Rule | In short | Status | Enforced in |
|---|---|---|---|
| 18 | The group chooses and can change the close rule; a change applies now (open period ends on the new rule's first close date from today); who changed it last is shown | Built | `src/domain/ledgers.ts` (`endAfterRuleChange`), `setCloseRule` in `src/server/services/periods.ts`, `groups.close_rule_changed_by` and `_at`, `invite/CloseRuleForm.tsx` |
| 19 | A period closes after its end date and the next opens; checked when group data loads, by the device's date | Built | `src/domain/periods.ts` (`periodForToday`), `src/server/services/periodClock.ts`, `src/components/DeviceDate.tsx` |
| 19a | Periods are named from their dates: a whole month by the month, otherwise the range | Built | `periodLabel` in `src/domain/periods.ts`; Home, Balance, period screen, Payments, Home's Balance line |
| 20 | A closed period takes no new receipts or edits, except sorting leftovers (any member), removing them (payer only), and setting rules | Built | `changeItemCategory`, `deleteItem` in `src/server/services/categories.ts`, `balance/[ledgerId]/page.tsx` |
| 21 | Agree only when nothing is unsorted and every used category has a rule | Built | `src/domain/periods.ts` (`agreeBlockedBy`), `agree` in `src/server/services/periods.ts`, `AgreeButton.tsx` |
| 21a | Agree is closed while any receipt in the period is still in review; the period screen lists them | Built: the screen and `agree` both apply it; a receipt whose photo never finished uploading is left out | `agreeBlockedBy` in `src/domain/periods.ts`, `periodBalance`, `getPeriod` and `agree` in `src/server/services/periods.ts`, `balance/[ledgerId]/page.tsx` |
| 22 | Each member agrees to their amount; any change before everyone agrees clears agreements | Built | `agree`, `clearOpenAgreements` (called by `setRule`, `changeItemCategory`, `deleteItem`) |
| 22a | Two stage settling: amounts frozen when the last member agrees; settled when all paid | Built | `agree` in `src/server/services/periods.ts` (stage 1, and settled at once when nothing is owed), `positionWords` and `debtWords` in `src/domain/periods.ts` (settled periods worded in the past), `settleIfPaid` in `src/server/services/payments.ts` with `isSettled` in `src/domain/payments.ts` (stage 2), `ledgers.frozen_lines`, `ledgers.frozen_rules`, `ledgers.settled_at` |
| 23a | Every period has a breakdown by category, per person, that matches its amount; past periods are listed | Built | `src/domain/breakdown.ts`, `balance/[ledgerId]/Breakdown.tsx`, `getPeriod` and `listClosedPeriods` in `src/server/services/periods.ts`, `balance/page.tsx` |
| 23 | The next period opens on time whether or not anyone agreed | Built | `ensurePeriods` in `src/server/services/periodClock.ts` |

## Payments (build step 6)

| Rule | In short | Status | Enforced in |
|---|---|---|---|
| 24 | Only the payer records a payment, from the agreed period, part payments allowed up to what is left (after waiting payments), date not in the future | Built | `checkPayment` and `debtStatus` in `src/domain/payments.ts`; `recordPayment` in `src/server/services/payments.ts` (payer is always the caller); database checks on `payments` in `src/server/db/schema.ts`; form in `balance/[ledgerId]/RecordPayment.tsx` |
| 25 | Counts only after the person paid confirms; payer can cancel, person paid can decline while waiting (kept in the history as cancelled or declined, a decline shown on the period's line); confirmed is final; settled when all paid | Built | `confirmPayment`, `removePayment` (sets `removed_at`, `removed_by`), `settleIfPaid` in `src/server/services/payments.ts`; `isSettled` in `src/domain/payments.ts` |
| 26 | Payment history, still owed, a yearly total per pair; paid and left per amount on the period screen | Built | `listPayments`, `periodPayments` in `src/server/services/payments.ts`; `yearTotals` in `src/domain/payments.ts`; `balance/payments/page.tsx` (waiting for you, history, totals), `balance/[ledgerId]/page.tsx` (confirmed and left per line) |
| 0c | Home's Balance line shows the most pressing thing waiting (confirm a payment, a declined payment, a period to agree, a payment to record), otherwise when the period closes; no amounts | Built | `balanceLine` in `src/domain/home.ts`, `balanceSituation` in `src/server/services/payments.ts`, `groups/[groupId]/page.tsx` |

## OndeVai integration (Assignment 3, build steps A3-5 to A3-11)

| Rule | In short | Status | Enforced in |
|---|---|---|---|
| 1b (10 Dec) | Privacy page says what is shared with OndeVai | Built (step A3-8, 11 Dec) | `src/app/privacy/page.tsx` |
| 8 (10 Dec) | OndeVai lines count in the sum check with the group's lines | Built (step A3-8): the check adds up every line on the receipt, whoever it is for | `sumCheck`, `sumBlock` in `src/domain/receipts.ts` |
| 13 (10 Dec) | A line can be divided into items by quantity before saving; each part follows its category | Built (step A3-4) | `splitItem` in `src/server/services/receipts.ts`; each part is its own item with its own category |
| 27 | Connect one OndeVai account by signing in to OndeVai; one-time code exchanged; no email | Built (step A3-7); checked with OndeVai on the live apps 11 and 15 Dec | `src/domain/ondevai.ts` (`connectPageUrl`, `readCallback`, `parseConnection`), `connect/ondevai/start` and `callback` routes, `connectOndevai` in `src/server/services/ondevai.ts`, `callOndevai` in `src/server/integrations/ondevai.ts`, `invite/OndevaiSection.tsx`, `ondevai_connections` |
| 28 | One to one; connecting again replaces | Partly built (step A3-7): the Group screen shows no Connect button while an account is connected, so the user has to disconnect first (the one failed test of 15 Dec, `docs/A3_LIVE_CHECKS.md`). The replacing is built: `connectOndevai` removes the user's old row and any other copy of the same OndeVai account, and asks OndeVai to remove a replaced connection | `ondevai_connections`: one row per user (primary key) and `ondevai_email` unique |
| 29 | Disconnect from either side; Reconnect shown on 403 not_connected | Built (steps A3-7, A3-8, 13 Dec fix): Disconnect in Distill removes it on OndeVai, then in Distill. A 403 not_connected when asking for requests or sending forgets the connection and shows Reconnect OndeVai. The Group screen asks OndeVai in the background when it opens, so a disconnect made in OndeVai shows there too (option (a), agreed with OndeVai 13 Dec 2026) | `disconnectOndevai`, `checkConnection` in `src/server/services/ondevai.ts`; `fetchAccepted`, `sendToOndevai` in `src/server/services/ondevaiReceipts.ts`; `invite/OndevaiSection.tsx`, `OndevaiQuestion.tsx`, `OndevaiBlock.tsx` |
| 30 | "Is this receipt for OndeVai?" only when connected, group in EUR and requests accepted; Try again or Continue without OndeVai | Built (step A3-8); checked with OndeVai on the live apps 12 and 15 Dec | `requestsForReceipt`, `chooseRequests` in `src/server/services/ondevaiReceipts.ts`; `parseAcceptedRequests` in `src/domain/ondevaiSend.ts`; `receipts/[receiptId]/OndevaiQuestion.tsx`, `ReadingStep.tsx`, `ReviewForm.tsx` |
| 31 | Model pairs lines with list items, code counts; one request per line; unclear lines confirmed before saving; brand rule; skipped and alternative | Built (steps A3-5, A3-8): matching runs after the question; unsure lines answered on the review screen; Save refused while any is unsure; outcomes worked out again at send time from the saved lines. Model pairing checked on real receipts 12 and 15 Dec | `src/domain/matching.ts`, `matchReceipt` in `src/server/services/matching.ts`, `answerMatch` in `src/server/services/ondevaiReceipts.ts`, `outcomesFor` in `src/domain/ondevaiSend.ts`, `saveReceipt` in `src/server/services/receipts.ts` |
| 32 | OndeVai lines have no category, are not split, not in the balance | Built (step A3-8): kept through corrections and saving, left out of the balance, the Categories counts, unsorted counts and period checks; no Split or category on the review screen | check `items_ondevai_no_category`; `keepCorrections`, `saveReceipt`, `listReceipts` in `src/server/services/receipts.ts`; item queries in `src/server/services/categories.ts` and `groups.ts`; `ReviewForm.tsx` |
| 32a | Store name sent as printed, for the requester to check; no store matching in either app | Built (step A3-8) | `receiptMatchBody` (`storeNameAsPrinted`) in `src/domain/ondevaiSend.ts` |
| 33 | Save never waits; send with retry for about 90 seconds; Waiting to send with Send again; same send id on retry | Built (step A3-8): Save creates one send per request with one send id; the saved receipt sends, trying three times while OndeVai wakes, and tries again each time the payer opens it | `ondevai_sends`; `saveReceipt` in `src/server/services/receipts.ts`; `sendToOndevai` in `src/server/services/ondevaiReceipts.ts`; `OndevaiBlock.tsx` |
| 34 | Refusals shown with OndeVai's reason; no correction after saving | Built (step A3-8; 13 Dec: a wrong partner key or OndeVai not answering shows as Waiting to send, never as a refusal) | `refusalOutcome`, `refusalMessage` in `src/domain/ondevaiSend.ts`; `sendToOndevai`, `ondevaiBlock` in `src/server/services/ondevaiReceipts.ts` |
| 35 | Move to household, payer only, open period, logged | Built (step A3-8): only after OndeVai refused or cancelled, never after a successful send | `moveToHousehold` in `src/server/services/ondevaiReceipts.ts`; `OndevaiBlock.tsx` |
| 36 | OndeVai block on the saved receipt with send and request status | Built (step A3-8): request status from OndeVai shown to the payer only, because OndeVai answers only the helper | `ondevaiBlock` in `src/server/services/ondevaiReceipts.ts`; `OndevaiBlock.tsx`; receipt page |
| 37 | Only matched lines are ever sent | Built (step A3-8); Privacy page says what is shared | `receiptMatchBody` in `src/domain/ondevaiSend.ts`; `privacy/page.tsx` |
| 38 | Guest sessions created only through the API with the partner key | Built (step A3-9); screen in step A3-10 | `withPartner` in `src/server/partnerApi.ts`, `createGuestSession` in `src/server/services/guestSessions.ts`, `POST /api/v1/guest-sessions` |
| 39 | Link once, 2 minutes unopened; 10 minute session with timer and 5 minute warning; everything deleted on expiry | Built (steps A3-9, A3-10): opening the link starts the 10 minutes and keeps its secret in a cookie on that browser; a second opening is refused; the timer turns orange at 5 minutes; past the time the session is wiped on its next request, and by the daily job otherwise; Send may finish up to 90 seconds late | `openGuestLink`, `guestFromCookie`, `cleanUpGuests` in `src/server/services/guestReceipts.ts`; `guestMayAct`, `timeLeft` in `src/domain/guest.ts`; `guest/[token]/route.ts`; `guest/GuestScreen.tsx`; keep-alive job |
| 40 | Several requests per session; one session per helper | Built (step A3-9): up to 10 requests, more are refused (contract 0.6); a new session closes the helper's open ones | `checkSessionBody`, `createGuestSession` |
| 41 | Guest reading limits checked before the redirect | Built (step A3-9): 20 a day per helper email and 100 a day for all guests, from midnight in Portugal; the reading itself is counted in step A3-10 | `guestLimitReached`, `startOfLisbonDay` in `src/domain/guest.ts`; `createGuestSession` |
| 42 | Guest screen: scan, review, sent, time's up | Built (step A3-10) as its own screen, not the member review form in a guest mode: the guest corrects only store, date and time and answers matches, so a smaller screen was simpler | `guest/page.tsx`, `guest/GuestScreen.tsx`, `guestState` in `src/server/services/guestReceipts.ts` |
| 43 | Guest send, correction after refusal within the time, redirect with result | Built (step A3-10): a date or time refusal stays open for a corrected resend with the same send id; Back to OndeVai returns with sent, cancelled, not_accepted or expired | `sendGuestReceipt`, `correctGuestReceipt`, `finishGuest` in `src/server/services/guestReceipts.ts`; `resultUrl` in `src/domain/guest.ts` |
| 44 | Photo deleted after send; lines, store, date, time, total and send id kept 90 days | Built (steps A3-9, A3-10): on send the photo is deleted and lines not sent are removed; the daily job deletes guest receipts past 90 days; OndeVai can look up any send | `finishGuest`, `cleanUpGuests` in `src/server/services/guestReceipts.ts`; `requestLines` in `src/server/services/guestSessions.ts`; `ondevai_sends.body` |
| 45 | Guest data separate from group receipts | Built: own tables (migration 0018) and photos under guest/ in storage, outside any group's folder | `guest_receipts`, `guest_lines`; `guestPhotoPath` in `src/server/integrations/storage.ts` |

## Architecture rules (ARCHITECTURE.md section 3; A8 from CLAUDE.md)

| Rule | In short | Status | Enforced in |
|---|---|---|---|
| A1 | Business rules live in `src/domain` | Followed | `src/domain` |
| A2 | Only services read or write the database | Followed | `src/server/services`, `src/server/db/client.ts` |
| A3 | Every page action is also in `/api/v1` | Followed (26 routes; sign out has none, it only ends the browser session) | `src/app/api/v1`, `docs/API.md` |
| A4 | Membership checked in the service layer on every call | Followed | `getGroupForMember` in `src/server/services/groups.ts` |
| A5 | Money in integer cents, shares in basis points | Followed | `src/domain/money.ts`, `src/server/db/schema.ts` |
| A6 | Photos upload straight from the browser to storage | Built: the photo is shrunk in the browser and uploaded with a one time link | `src/server/integrations/storage.ts`, `receipts/ScanPanel.tsx` |
| A7 | Periods close when group data is loaded, no scheduled job | Built | `ensurePeriods` in `src/server/services/periodClock.ts` |
| A8 | The browser cannot read tables: Row Level Security on, no policies | Built | `src/server/db/migrations/0001_enable_rls.sql`, `0002_category_changes.sql` |

## Points to watch

- Rule 2c: members of one group in different time zones may see the date change at different times. Accepted as simple enough (6 Nov).
- Rule 2e: rules are not dated, so changing a rule after someone left also changes earlier items in the same open period; a leaver who never agrees blocks their last period. Both accepted (10 Nov).
- Rules 13a and 22: before everyone agrees a closed period, a rule change made for the new period also moves the closed one and clears its agreements. Accepted (10 Nov).
- Rule 24: if the payer never records a payment, the person owed cannot mark it paid. Accepted (10 Nov).
- Rule 18: any member can move the close date, again and again; the screen shows who changed it last. Accepted (10 Nov).
- Rule 8a: the model's own "unsure" flag is not reliable; the sum check and the suggested price are the backstop.
- Rule 8: a receipt that correctly does not add up (a charge or discount the reading leaves out, a line that cannot be read at all) can only be saved by changing a number until it matches, and the accounts cannot tell that number from a read one. None found in testing; to be handled when one is (16 Nov).
- Rule 8b: a price half typed when the corrections are kept comes back as the number the box showed, not empty: "1,2" returns as 1,20.
- Rule 21a: one person's unfinished receipt holds up the whole group's settle up until they save or delete it. Accepted as the point of the rule (16 Nov).
- Rule 21a: a receipt whose photo never finished uploading does not block Agree and is not listed anywhere; it stays in the period unseen.
