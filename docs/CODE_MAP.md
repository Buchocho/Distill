# Distill: code map

Author: Maduabuchi Ogugua Dibiaezue
Last updated: 23 Dec 2026, `docs/contract-examples` added and `docs/API_CONTRACT.md` replaced by draft 0.6. Before that: 13 Dec 2026, step A3-11 (`tests/integration`, `vitest.integration.config.ts`, `npm run test:integration`, `docs/A3_LIVE_CHECKS.md`). Before that: 13 Dec 2026, `checkConnection` in `services/ondevai.ts` and the Group screen's background check. Before that: 12 Dec 2026, step A3-10 (guest screen: `guest/page.tsx`, `guest/GuestScreen.tsx`, `guest/[token]/route.ts`, `services/guestReceipts.ts`, `src/server/guestApi.ts`, seven `api/v1/guest` routes; guest clean-up in the keep-alive job). Before that: 12 Dec 2026, step A3-9 (partner endpoints: `src/domain/guest.ts`, `src/server/partnerApi.ts`, `services/guestSessions.ts`, `api/v1/guest-sessions`, `api/v1/requests/[code]/lines`, migration 0019). Before that: 12 Dec 2026, `--color-green-on-dark` in `globals.css` for the OndeVai status. Before that: 11 Dec 2026, step A3-8 (use case 1: `src/domain/ondevaiSend.ts`, `services/ondevaiReceipts.ts`, `OndevaiQuestion.tsx`, `OndevaiBlock.tsx`, six OndeVai receipt routes; `receipts.ts`, `categories.ts`, `groups.ts`, `matching.ts`, `ReadingStep.tsx`, `ReviewForm.tsx`, receipt page and Privacy changed). Before that: 11 Dec 2026, step A3-7 (Connect OndeVai: `src/domain/ondevai.ts`, `integrations/ondevai.ts`, `services/ondevai.ts`, `/connect/ondevai/start` and `/callback`, `invite/OndevaiSection.tsx`, `/api/v1/me/ondevai`). Before that: 10 Dec 2026, contract 0.5 (`API_CONTRACT.md` replaced; store check removed). Before that: 10 Dec 2026, step A3-5 (OndeVai matcher: `src/domain/matching.ts`, `geminiMatch.ts`, `services/matching.ts`, the match route). Before that: 10 Dec 2026, step A3-4 (`src/domain/lines.ts`, `splitItem`, the split route, quantity and time on the review screen). Before that: 10 Dec 2026, step A3-3 (reading returns quantity, unit, unit price, brand, purchase time and branch name). Before that: 10 Dec 2026, step A3-2 (migration 0018 and six tables for the OndeVai integration). Before that: 10 Dec 2026 (Assignment 3: ondevai-integration.md and API_CONTRACT.md added). Before that: 29 Nov 2026 (E2E_CHECKLIST.md added). Before that: 16 Nov 2026, step 7 (screen redesigns: sign in, group, receipts tab; branded loading screens, `sumBlock`, `validateCorrections`, `keepCorrections`, Agree waits for receipts in review).

This document lists every file in the repository, what it holds and the main functions in it. Use it to find where something lives before changing it. For why a rule exists, see [BUSINESS_RULES.md](BUSINESS_RULES.md). For the tables, see [DATA_MODEL.md](DATA_MODEL.md).

Keep it current: any change that adds, removes, renames or moves a file or a main function updates this document in the same commit (CLAUDE.md).

## How the code is organised

The app has three layers. Each one only calls the layer below it.

1. **Screens and API** (`src/app`): what the user sees, and the same actions offered to other applications under `/api/v1`. They hold no business rules.
2. **Services** (`src/server/services`): the only code that reads or writes the database. Every call checks that the user is a member of the group.
3. **Business rules** (`src/domain`): plain calculations such as splitting cents and working out close dates. No database, so they can be tested on their own.

Where to look when something needs changing:

| If you want to change... | Look in |
|---|---|
| How money is split or rounded | `src/domain/money.ts` |
| Which currencies a group can choose | `src/domain/currencies.ts` |
| When a period closes, what the next period is | `src/domain/ledgers.ts` |
| What the New group form accepts | `src/domain/groups.ts` |
| Who can see or join a group | `src/server/services/groups.ts` |
| What a screen shows | the `page.tsx` under `src/app` for that route |
| A table or column | `src/server/db/schema.ts`, then a new migration, then `docs/DATA_MODEL.md` |
| The colours and fonts | `src/app/globals.css` |

## Root of the repository

| File | What it is |
|---|---|
| `CLAUDE.md` | Rules the LLM agent follows in every build session. |
| `SPEC.md` | What is built: stories, business rules, screens, build order. The source of truth. |
| `README.md` | How to run the app locally, and links to the documents. |
| `package.json` | Libraries the app uses and the commands (`npm run dev`, `npm test` and so on). |
| `vercel.json` | Hosting settings: servers in Dublin, next to the database, and the daily keep alive job at 06:17 UTC. |
| `drizzle.config.ts` | Settings for the tool that creates and runs database migrations. |
| `playwright.config.ts` | End to end test settings, phone sized browser. |
| `vitest.config.ts` | Unit test settings. |
| `next.config.ts`, `tsconfig.json`, `eslint.config.mjs`, `postcss.config.mjs` | Standard setup for the framework, TypeScript, the linter and the styling tool. Not changed by hand so far. |
| `.env.example` | Names of the secret settings the app needs. The values live in `.env.local` (never committed) and on Vercel. |

## docs

| File | What it is |
|---|---|
| `ARCHITECTURE.md` | Stack, layers and the planned folder structure, written before the build. |
| `DATA_MODEL.md` | Every table and column in plain terms. |
| `API.md` | The `/api/v1` endpoints for other applications. |
| `BUSINESS_RULES.md` | Each SPEC.md rule, whether it is built, and the files that enforce it. |
| `CODE_MAP.md` | This file. |
| `WORKLOG.md` | One entry per build session: goal, what changed, how it was checked. |
| `E2E_CHECKLIST.md` | Signed in end to end checks run on the live app, one table per user story, each check naming its SPEC.md rule, with its latest result. |
| `features/multi-photo-receipt.md` | Proposal for multi photo receipts. Not in the current scope; may come in a future version (SPEC.md sections 7 and 8b). |
| `features/ondevai-integration.md` | Approved feature spec for Assignment 3: OndeVai integration, item quantities and splitting a line (SPEC.md rules 6c, 6d, 8c, 27 to 45). |
| `A3_LIVE_CHECKS.md` | Assignment 3 checks on the live apps: the joint test with OndeVai of 15 Dec 2026, earlier checks, the one failed test, and which automatic tests cover what. |
| `contract-examples/` | Example JSON files for every message and error in the API contract (section 7), copied from OndeVai's repository on 23 Dec 2026. For reference: Distill's tests do not read them. Its unit tests check the send body against the contract's 3.2 example instead. |
| `API_CONTRACT.md` | Copy of draft 0.6 of the API contract with OndeVai, 12 Dec 2026 (at most 10 requests per guest session), identical to the file in OndeVai's repository. Simeon's markdown file is the one both sides work from; the Google Doc is no longer used. This file is replaced with each new version. |

## src/domain: business rules

| File | What it holds | Main functions | Rules |
|---|---|---|---|
| `money.ts` | Splitting and showing money | `splitCents` splits an amount between people so the parts add up exactly. `formatCents` shows cents in the currency's number style (12,90 for euro, 12.90 for others). `formatMoney` adds the symbol (12,90 €, $12.90). `parseAmount` turns typed or printed amounts (12,90 or 12.90) into cents. `currencyAffix` says whether the symbol goes before or after an amount. `FULL_SHARE_BP` is 100% (10000). | 2b, 8, 11, 15 |
| `currencies.ts` | Currencies a group can choose | `CURRENCIES` lists every two decimal currency. `isSupportedCurrency` checks a code. `DEFAULT_CURRENCY` is EUR. | 2b |
| `ledgers.ts` | Period dates | `validateCloseSetting` checks a close choice. `nextCloseDate` finds the next close date. `firstLedger` and `nextLedger` give a period's start and end. `describeClose` gives the sentence shown on Join. `daysUntil` gives the days left. `endAfterRuleChange` gives the open period's new end when the close rule changes. | 18, 19 |
| `receipts.ts` | Receipt rules | `parseReading` checks Gemini's answer and turns prices into cents; it also keeps each line's quantity, unit (`each` or `kg`), unit price and brand, and the purchase time (rules 6c, 6d), falling back to 1 `each` when a quantity is doubtful. `parseQuantity` reads a quantity or weight ("0,640" is 0.64 kg, not thousands). `isClockTime` checks HH:MM. `sumCheck` gives the items total and the difference from the printed total. `sumBlock` says why a receipt cannot be saved because of its sum (no total, or items and total differ). `matchCategory` matches a read category to the group's list or keeps it as a proposal. `validateReview` checks a receipt before saving, including that it adds up. `validateCorrections` checks corrections kept while a receipt is still in review (looser: no total and empty prices allowed). `receiptStatus` gives the status shown in the list. `unfinishedRow` gives the reason and the action (Finish, Sort, or Waiting when someone else has to act) for a row in the Unfinished section of the Receipts tab (rules 4, 8, 8a, 9). `isIsoDate` checks a YYYY-MM-DD date. `categoryKey` makes category names comparable (capitals and spaces ignored). `isTaxLine` spots a tax line by its category or name. `storeKey` and `receiptNumberKey` make names and numbers comparable; `findDuplicate` finds a saved receipt with the same store and number (block) or the same store, date and total (warning, even if numbers differ). `shownStatus` shows a reading cut off by the time limit as failed. `suggestPrice` offers the one doubtful price from the total (rule 8a). `reconcileTax` decides whether tax is inside the prices (rule 6a). `spreadTax` spreads tax added on top over the items (rule 6b). `restoreUnpaidDiscounts` puts back a loyalty saving (Continente Poupança) that the reading took off a price by mistake, only when the sums prove it (rule 6). `readingBlockedBy` applies the reading limits (rule 10a). | 6, 7, 8, 9, 9c, 10, US2, US5 |
| `lines.ts` | Lines with a quantity | `canSplit` says whether a line can be split (whole units, 2 or more, a price; never a weight). `splitLine` divides a line in two so both prices add up to the original (quantity times unit price, an offer divided by quantity with the largest remainder) and divides the discount in proportion. `quantityLabel` gives "1,195 kg × 1,19 €" or "2 × 0,89 €" in the group's number style, nothing for one unit (SPEC.md rules 6c, 8c). `plainQuantity` drops the trailing zeros the database adds ("1.000" is 1), used by all three. |
| `ondevai.ts` | Connecting an OndeVai account | `connectPageUrl` builds OndeVai's connect page address with the state and Distill's callback; `readCallback` reads OndeVai's redirect back and refuses a state that does not match; `parseConnection` checks the exchange answer; `errorCode` reads OndeVai's error shape; `connectMessage` and `parseOutcome` for the Group screen notice. `ONDEVAI_ORIGIN`, `ONDEVAI_API`, `CALLBACK_PATH`. SPEC.md rules 27 to 29. |
| `guest.ts` | Guest sessions | `checkSessionBody` checks what OndeVai sends to POST /guest-sessions (return address on OndeVai's site, requests with items, none twice); `isOndevaiAddress`, `isEmail`; `guestLimitReached` (20 a day per helper, 100 a day for all guests); `startOfLisbonDay`; `sessionLive` (2 minutes unopened, 10 opened); `linesStatus` (none, in progress, expired). SPEC.md rules 38 to 41, 44. |
| `ondevaiSend.ts` | Sending to OndeVai | `parseRequest` and `parseAcceptedRequests` read OndeVai's accepted requests (contract 3.1); `outcomesFor` works out bought, alternative or skipped per list item from the saved lines; `receiptMatchBody` builds the body of 3.2 with only the request's lines (`storeNameAsPrinted`, HH:MM time, numeric quantity, `rcp_` and `ln_` ids from `receiptReference` and `lineReference`), or null when nothing is for the request; `refusalOutcome` and `refusalMessage` turn OndeVai's error codes into what the member sees. SPEC.md rules 30, 31, 34, 37. |
| `matching.ts` | OndeVai matching | `parsePairings` checks the model's answer (only real lines and list items; a line put on two items is kept on the first, marked unsure). `planMatch` counts units per list item (a line of 3 for an item asking 2 sends 2 and splits the line), applies the brand rule ("only this brand": another brand stays with the household; an unread brand is marked unsure), and gives each item bought, alternative or skipped. `brandKey`, `itemKey` (SPEC.md rule 31, contract 3.2). |
| `rules.ts` | Sharing rules | `validateRule` checks a rule (shares total 100%). `describeRule` gives "Everyone equal", "Whoever paid", "Izu 70%, Butch 30%". `weightsFor` says who carries an item. `percentToBp`, `bpToPercent`, `equalShares`. | 11, 12, 13 |
| `balance.ts` | Who owes whom | `computeBalance` splits every ruled item by its rule in cents, nets each pair to one line, and counts left out items. `netFor` gives one person's position. | 15, 16, 17 |
| `periods.ts` | Period stages and closing | `periodStage` (open, closed, agreed, settled). `periodForToday` gives the period that should be open. `agreeBlockedBy` says why Agree is closed (items to sort, categories without a rule, receipts still in review). `periodLabel` names a period from its dates ("October", "4–10 Nov"). `positionWords` and `debtWords` word amounts in the past tense once a period is settled ("You were owed", "Izu owed you"). | 18, 19, 21, 22a |
| `members.ts` | Membership over time | `isCurrent` (still in the group), `membersOn` (who was in the group on a day), `periodMembers` (who belongs to a period), `itemDay`, `ruleForDay` (a rule naming someone gone needs redoing), `withMembership` adds sharers and the day's rule to items. `periodPeople`: current members plus leavers the period involves. | 2d, 2e |
| `home.ts` | Home's Balance line | `balanceLine` picks the most pressing thing (confirm a payment, a declined payment, agree a period, record a payment), otherwise when the period closes. `needsAction`. | 0c, 24 to 26 |
| `payments.ts` | Payment rules | `debtStatus` (paid, waiting and left per amount owed), `checkPayment` (part payments allowed, never above what is left after waiting payments), `isSettled`, `yearTotals` (confirmed per pair for a year). | 22a, 24, 25, 26 |
| `breakdown.ts` | Period breakdown | `computeBreakdown` gives one person's share per category, purchases, and totals that match the balance. `splitText` words the split ("Split 50/50 with Izu", "Izu pays 100%", "You 20% · Izu 80%"). | 15, 16, 23a |
| `dates.ts` | Date style and checks, shared by server and browser | `longDate` gives 28 Sep 2026. `dateLooksWrong` flags a future date or one over 60 days old. `deviceToday` is the phone's date. | 2c, 6, 8 |
| `users.ts` | Display name check | `checkDisplayName` cleans a chosen name or gives an error. `DISPLAY_NAME_MAX` is 30. | 1 |
| `groups.ts` | New group form check, device date | `validateNewGroup` returns a message per field (name, close, currency), or none when valid. `isValidLocalDate` checks the date sent by the device. `utcToday` is the fallback date. | 2b, 2c, 18, US1 |

## src/server: data and sign in

| File | What it holds | Main functions |
|---|---|---|
| `services/groups.ts` | Groups, members, invites `myGroupsOverview` lists the user's groups with members for Your groups. `membershipsOf`, `assertCurrentMember` (read only for people who left), `removeMember` (leave or remove). | `listMyGroups`, `createGroup` (group with its currency, first member and first period starting on the device's date, in one step), `getGroupForMember` (members only), `assertMember` and `isMember` (the membership check every service uses), `getInvite`, `joinByToken`. |
| `services/receipts.ts` | Receipts, photos and items | `listReceipts`, `startReceipt` (receipt in the open period plus a one time upload link), `readReceipt` (Gemini reading, or status failed for Retry), `getReceipt` (everything the review screen needs), `photoLink` (a fresh photo link on each tap), `keepCorrections` (keeps the corrections made so far on a receipt still in review, rule 8b), `saveReceipt` (creates proposed categories, saves items, locks the receipt), `deleteReceipt` (unsaved only, with its photos). `splitItem` splits a line of a receipt in review into two items by quantity, payer only, before saving (rule 8c); `saveReceipt` keeps quantity, unit, unit price and brand by line id and rebuilds split links and their "Split from" history (rules 6c, 8c, 14); `keepCorrections` and `saveReceipt` take the purchase time (rule 6d). `insertSplit` does a split inside a transaction, shared by `splitItem` and OndeVai matching. |
| `services/ondevai.ts` | OndeVai connection | `getConnection` (the user's own connection or null), `checkConnection` (asks OndeVai whether it still stands and forgets it on 403 not_connected), `connectOndevai` (exchanges the one-time code, replaces any older connection for the user or the OndeVai account, tells OndeVai to remove a replaced one), `disconnectOndevai` (OndeVai first, then Distill's copy). SPEC.md rules 27 to 29. |
| `services/guestReceipts.ts` | The guest screen | `openGuestLink` (first opening starts the 10 minutes), `guestFromCookie` (wipes a session past its time), `guestState`, `startGuestReceipt`, `readGuestReceipt` (counts the reading), `matchGuestReceipt` (splits partly matched lines), `answerGuestLine`, `correctGuestReceipt`, `sendGuestReceipt` (one send id, corrected resend), `finishGuest` (photo deleted, only sent lines kept 90 days), `cleanUpGuests` (daily). `GUEST_COOKIE`. SPEC.md rules 31, 39 to 45. |
| `services/guestSessions.ts` | What OndeVai asks of Distill | `createGuestSession` (reading limits first, closes the helper's older sessions, stores only the link's hash, returns the link), `requestLines` (the latest send for a request with the body sent, for its helper only; otherwise in progress, expired or none), `tokenHash`. SPEC.md rules 38 to 41, 44. |
| `services/ondevaiReceipts.ts` | OndeVai on a member's receipt | `requestsForReceipt` (whether to ask the question, and the accepted requests; forgets the connection on 403 not_connected), `chooseRequests` (keeps the chosen requests on the receipt, fetched again from OndeVai), `answerMatch` (keep a matched line for the neighbour, or give it back to the household), `sendToOndevai` (one PUT per request with the save's send id; sent, waiting, not accepted or cancelled), `ondevaiBlock` (what the saved receipt shows; with `live` the request status from OndeVai), `moveToHousehold`, `rebuildMemberSend` (the body of a send made before bodies were kept). SPEC.md rules 29 to 37. |
| `services/matching.ts` | OndeVai matching | `matchReceipt` matches a receipt in review against its chosen OndeVai requests: asks the model, plans with `planMatch`, then writes each line's request and list item (and no category), splits lines only partly for a request, and marks unsure lines (SPEC.md rules 31, 32, 8c). Helper only, before saving; running it again starts from the reading's lines. |
| `integrations/gemini.ts` | Receipt reading | `readReceiptPhotos` sends photos and the group's category names to the model in `GEMINI_MODEL`, returns its JSON answer unchecked. Its instructions ask for the store's own branch name as printed (not the company or head office), the time of the sale, and each line's quantity, unit, unit price and brand (rules 6c, 6d). `generateJson` is the one call to Gemini, shared with the OndeVai matching. |
| `integrations/ondevai.ts` | Calls to OndeVai | `callOndevai` sends the partner key from `ONDEVAI_PARTNER_KEY` and the acting user, waits up to 30 seconds, and throws `OndevaiUnavailableError` (no answer, 500, 503) or `OndevaiRefusedError` (status and contract error code). |
| `integrations/geminiMatch.ts` | OndeVai matching | `pairLinesWithLists` sends the receipt's lines and the chosen lists to Gemini as text (no photo) and returns which line is which list item, unchecked. Not one of the 20 photo readings a day (rule 31). |
| `integrations/storage.ts` | Photo storage | `guestPhotoPath` (guest photos under guest/, apart from groups), `createUploadLink`, `downloadPhoto`, `viewLink` (10 minutes), `deletePhotos`, `photoPath`. Uses the service key, server only. |
| `services/users.ts` | The app's record of each person | `ensureUser` creates the user's row on first sign in and never overwrites a chosen name. `setDisplayName` changes the name shown. |
| `services/categories.ts` | Categories, rules, history, item category changes | `listCategories`, `getCategory`, `setRule` (logged), `createCategory`, `categoryHistory`, `listToSort`, `changeItemCategory` (open period, or unsorted items in a closed period; logged), `deleteItem` (payer only, closed period), `clearOpenAgreements`, `itemHistory`, `countToSort`, `rulesForGroup`, `openPeriodItems`, `ledgerItems`. |
| `services/periodClock.ts` | Closing on time | `requestToday` (device date from the `distill_today` cookie, else UTC), `ensurePeriods` closes an ended period and opens the next; called by `getGroupForMember` and `startReceipt`. |
| `services/periods.ts` | Closed periods and agreeing | `listClosedPeriods`, `getPeriod`, `agree` (freezes amounts when the last member agrees; settles at once when nothing is owed), `setCloseRule`. |
| `services/payments.ts` | Payments (step 6) | `listPayments` (history, year totals), `recordPayment` (by the payer only), `confirmPayment` (by the person paid; then settles the period when everything is paid), `removePayment` (cancel or decline while waiting), `periodPayments` (confirmed, waiting and left per amount, the waiting payments, and the last decline per amount, for the period screen), `countToConfirm`, `balanceSituation` (what is waiting for the reader, for Home). Cancelled and declined payments are kept, marked with `removed_at` and `removed_by`. |
| `services/balance.ts` | Open period balance | `getOpenBalance` works out the balance from current items and rules. |
| `services/system.ts` | Health and keep alive | `keepAlive` stops the free Supabase project from pausing. `databaseIsUp` for the health check. |
| `services/errors.ts` | Expected failures | `ServiceError` (invalid, not found, not signed in, forbidden, too many, unavailable) and `STATUS`, the HTTP code for each (unavailable is 503, for OndeVai not answering). |
| `partnerApi.ts` | Endpoints OndeVai calls | `withPartner` checks Distill's partner key (`DISTILL_INBOUND_KEY`, compared in constant time) and X-Acting-User, logs each call with the acting user, and answers errors in the contract's shape `{ error: { code, message } }`; `PartnerError`, `readPartnerJson`. |
| `guestApi.ts` | Guest screen API | `withGuest` finds the guest session from the link's cookie (Send may run 90 seconds past the time), answers in Distill's own error shape; `guestToken`. |
| `auth.ts` | Who is signed in | `currentUser` for pages, `apiUser` for the API (cookie or bearer token). |
| `session.ts` | Sign in guard for pages | `requireUser` sends signed out users to Sign in and back afterwards. |
| `pageData.ts` | Shared page loading | `groupOr404` loads a group or shows Not found. |
| `api.ts` | Shared API behaviour | `withUser` (sign in required, same error format everywhere), `readJson`. |
| `db/client.ts` | The database connection | `db`, used only by services. |
| `db/schema.ts` | All 20 tables (6 added for the OndeVai integration: `ondevaiConnections`, `receiptOndevaiRequests`, `guestSessions`, `guestReceipts`, `guestLines`, `ondevaiSends`) | One definition per table, with the database level checks that protect business rules. |
| `db/migrations/` | Database changes in order | `0000_init.sql` creates all tables. `0001_enable_rls.sql` blocks the browser from reading tables directly. `0002_category_changes.sql` adds the category history table. `0003_group_currency.sql` adds the group currency. `0004_item_proposed_category.sql` adds the proposed category on items. `0005_item_discount.sql` adds the item discount. `0006_receipt_number.sql` adds the receipt number. `0007_category_rule_kind.sql` adds the rule kind on categories. `0008_period_stages.sql` adds the agreement freeze and settled fields on ledgers and `deleted_at` on items. `0009_frozen_rules.sql` adds the frozen rules on ledgers. `0010_payment_removed.sql` adds `removed_at` and `removed_by` on payments, so cancelled and declined payments stay in the history. `0011_close_rule_changed.sql` adds who last changed when accounts close, and when, on groups. `0012_reading_started.sql` adds when a receipt's reading started, so a reading cut off by the time limit shows as failed. `0013_membership_dates.sql` adds `joined_on`, `left_on` and `removed_by` on group members, filled in for existing members. `0014_reading_flags.sql` adds how sure the reading was: `reading_flag` on items, `total_unclear` and `date_unclear` on receipts. `0015_tax_included.sql` adds `tax_included_cents` on receipts. `0016_tax_spread.sql` adds `tax_share_cents` on items and `tax_added_cents` on receipts. `0017_readings.sql` adds the readings table for the daily limit, with Row Level Security on. `0018_ondevai_integration.sql` (Assignment 3, SPEC.md rules 6c, 6d, 8c, 27 to 45) adds quantity, unit, unit price, brand, the line a split came from, the OndeVai request and item, and the match state on items; purchase time and `time_unclear` on receipts; makes `readings.user_id` optional and adds `helper_email` for guest readings; creates `ondevai_connections`, `receipt_ondevai_requests`, `guest_sessions`, `guest_receipts`, `guest_lines` and `ondevai_sends`, each with Row Level Security on. Existing items become quantity 1, unit each. Generated by the tool; once applied they are never edited. `0019_ondevai_send_body.sql` (12 Dec 2026, SPEC.md rule 44) adds `acting_email` and `body` to `ondevai_sends`, so OndeVai can look up what was sent for a request. |

## src/lib and src/middleware.ts

| File | What it holds |
|---|---|
| `lib/supabase/browser.ts` | Supabase connection in the browser, for sign in and signed photo uploads. |
| `lib/contact.ts` | `CONTACT_EMAIL`, the public contact address on Privacy and Terms. |
| `lib/photos.ts` | `preparePhoto` shrinks a photo to 2500 px and JPEG before upload; `PHOTO_BUCKET`, `PHOTO_MAX_BYTES` (10 MB). |
| `lib/supabase/server.ts` | Supabase connection on the server, to read the sign in session. |
| `middleware.ts` | Runs before every page and keeps the sign in session fresh. |

## src/app: screens

Screen numbers match SPEC.md section 5.

| Route | File | Screen | Status |
|---|---|---|---|
| `/` | `page.tsx` | No screen. Sends the user to Sign in, Start, the Home of their only group, or Your groups. | Built |
| `/login` | `login/page.tsx`, `login/SignInButton.tsx` | 0, Sign in with Google | Built |
| `/privacy` | `privacy/page.tsx` | Privacy, public | Built |
| `/terms` | `terms/page.tsx` | Terms, public | Built |
| `/start` | `start/page.tsx` | 0a, Start: create a group or use an invite link; signed in account and Sign out | Built |
| `/groups` | `groups/page.tsx` | 0d, Your groups: choose or switch group, Create a group, Sign out | Built |
| `/join/<code>` | `join/[token]/page.tsx` | 0b, Join a group | Built |
| `/groups/new` | `groups/new/page.tsx`, `groups/new/NewGroupForm.tsx` | 1, New group; Back to Your groups, or Start when in no group | Built |
| `/groups/<id>` | `groups/[groupId]/page.tsx` | 0c, Home | Built. Large group name with its arrow opens Your groups, period under it. All three status lines are live; Balance shows what is waiting before the close date |
| `/groups/<id>/invite` | `groups/[groupId]/invite/page.tsx`, `invite/InviteCard.tsx`, `invite/CopyLink.tsx`, `invite/DisplayNameForm.tsx`, `invite/CloseRuleForm.tsx`, `invite/MemberActions.tsx`, `invite/OndevaiSection.tsx` | Group: an ONDEVAI section between members and settings (Connect OndeVai, or the connected email with Disconnect, and the outcome of the last connect attempt);  ink header with group name, avatar stack and member count; invite card (orange-tint with Share and Copy); members in a white card; settings as collapsible rows (name and close date expand to inline edit on tap); leave group and sign out at the bottom. Members show their Google email; Remove and Leave with a confirmation panel; people who left listed in grey | Built |
| `/groups/<id>/receipts` | `groups/[groupId]/receipts/page.tsx`, `receipts/ScanPanel.tsx` | 2, Receipts: custom dark header (Distill mark, group name, period, avatar link), compact scan card in one row (camera icon left; headline, photo button and file link right), "UNFINISHED" section (receipts not finished yet: the reason, and Finish or Sort for whoever can act, Waiting for everyone else; was "NEEDS YOU" until 21 Nov), "RECENT" section (payer avatar, store, date, amount, status badge), bottom tab bar | Built (one photo per receipt; more in step 4) |
| `/groups/<id>/receipts/<receiptId>` | `receipts/[receiptId]/page.tsx`, `ReadingStep.tsx`, `ReviewForm.tsx`, `DeleteReceipt.tsx`, `OndevaiQuestion.tsx`, `OndevaiBlock.tsx` | 3, Review receipt: reading (branded Distill-by-Atheria mark with animated bar, replaces spinner), Retry, review and save (layout from mockup v3), delete before saving, saved view | Built. On a saved receipt any member can change an item's category; changes shown under the item The review form shows each line's quantity, a Split panel for lines in whole units, and visible date and time fields (rules 6c, 6d, 8c). |
| `/groups/<id>/categories` | `groups/[groupId]/categories/page.tsx`, `categories/AddCategory.tsx` | 4, Categories: needs sorting flag, Add category (above the list), categories with rules, History | Built |
| `/groups/<id>/categories/<categoryId>` | `categories/[categoryId]/page.tsx`, `RuleForm.tsx` | 4b, Sharing rule: Everyone equal, Whoever paid, One person, Custom | Built |
| `/groups/<id>/categories/history` | `categories/history/page.tsx` | 4c, Category history | Built |
| `/groups/<id>/categories/sort` | `categories/sort/page.tsx` | Needs sorting: items without a category, categories without a rule | Built |
| `/groups/<id>/balance` | `groups/[groupId]/balance/page.tsx` | 5, Balance: your position, who owes whom, left out items, See the breakdown, Past periods | Built; Payments link with a count to confirm |
| `/groups/<id>/balance/<ledgerId>` | `balance/[ledgerId]/page.tsx`, `AgreeButton.tsx`, `Breakdown.tsx` | 5, a period (open or closed): amounts, breakdown by category with a person switch, leftovers, who agreed, Agree; once agreed, confirmed and left per line, Record a payment on your own debt (`RecordPayment.tsx`), Confirm / Decline / Cancel on waiting payments | Built |
| `/groups/<id>/balance/payments` | `balance/payments/page.tsx`, `PaymentActions.tsx` | 6, Payments: waiting for you (Confirm, Decline), all payments with status (Cancel on your own), confirmed this year per pair. `PaymentActions` is also used on the period screen | Built |
| `/auth/callback` | `auth/callback/route.ts` | No screen. Where Google sends the user back after sign in. | Built |
| `/guest/<token>` | `guest/[token]/route.ts` | No screen. OndeVai's one-time link: starts the 10 minutes, keeps the secret in a cookie, opens /guest. | Built |
| `/guest` | `guest/page.tsx`, `guest/GuestScreen.tsx` | 8, Guest receipt for an OndeVai helper with no account: scan, review, send, time's up, or why a link cannot be used | Built |
| `/connect/ondevai/start` | `connect/ondevai/start/route.ts`, `connect/ondevai/state.ts` | No screen. Connect OndeVai: signs in if needed, sets a 10-minute state cookie with the group, sends the user to OndeVai's connect page (rule 27). | Built |
| `/connect/ondevai/callback` | `connect/ondevai/callback/route.ts` | No screen. Where OndeVai sends the user back: checks the state, exchanges the code, returns to the Group screen with `?ondevai=<outcome>`. Works on the live address only, which OndeVai accepts. | Built |

Shared screen files:

| File | What it holds |
|---|---|
| `actions.ts` | What happens when a form is submitted: `createGroupAction`, `joinGroupAction`. |
| `layout.tsx` | The frame around every screen: font, phone width, page title. On laptops and desktops (1024 px and up) every screen sits in a phone-sized frame that scrolls on its own, with `LaptopPanel` beside it (styles in `globals.css`, "Laptop and desktop"). |
| `loading.tsx`, `error.tsx`, `not-found.tsx` | Loading (branded Distill-by-Atheria mark with animated orange bar), error with retry, and not found screens. |
| `globals.css` | Colours, font and the Home animations. |

## src/app/api: API for other applications

Full detail in [API.md](API.md). Each file is a thin wrapper that calls a service.

| Address | File | Does |
|---|---|---|
| `GET /api/v1/health` | `api/v1/health/route.ts` | App and database status |
| `GET, PATCH /api/v1/me` | `api/v1/me/route.ts` | Signed in user and their groups; change display name |
| `GET, POST, DELETE /api/v1/me/ondevai` | `api/v1/me/ondevai/route.ts` | The user's OndeVai connection; exchange a code; disconnect |
| `GET, POST /api/v1/groups` | `api/v1/groups/route.ts` | List and create groups |
| `GET /api/v1/groups/<id>` | `api/v1/groups/[groupId]/route.ts` | One group, members only |
| `GET /api/v1/invites/<code>` | `api/v1/invites/[token]/route.ts` | What is behind an invite link |
| `POST /api/v1/invites/<code>/join` | `api/v1/invites/[token]/join/route.ts` | Join by invite link |
| `GET, POST /api/v1/groups/<id>/receipts` | `api/v1/groups/[groupId]/receipts/route.ts` | List receipts, start a receipt |
| `GET, DELETE /api/v1/receipts/<id>` | `api/v1/receipts/[receiptId]/route.ts` | One receipt for review; delete before saving |
| `GET /api/v1/receipts/<id>/photos/<n>` | `api/v1/receipts/[receiptId]/photos/[position]/route.ts` | Fresh link to a photo |
| `POST /api/v1/receipts/<id>/read` | `api/v1/receipts/[receiptId]/read/route.ts` | Read or retry |
| `PATCH /api/v1/receipts/<id>/review` | `api/v1/receipts/[receiptId]/review/route.ts` | Keep the corrections made so far (rule 8b) |
| `POST /api/v1/receipts/<id>/save` | `api/v1/receipts/[receiptId]/save/route.ts` | Save a reviewed receipt |
| `GET, POST /api/v1/groups/<id>/categories` | `api/v1/groups/[groupId]/categories/route.ts` | List and add categories |
| `GET /api/v1/groups/<id>/categories/history` | `.../categories/history/route.ts` | Category history |
| `GET /api/v1/groups/<id>/to-sort` | `api/v1/groups/[groupId]/to-sort/route.ts` | What needs sorting |
| `GET /api/v1/groups/<id>/balance` | `api/v1/groups/[groupId]/balance/route.ts` | Open period balance |
| `GET /api/v1/categories/<id>` | `api/v1/categories/[categoryId]/route.ts` | One category |
| `PUT /api/v1/categories/<id>/rule` | `api/v1/categories/[categoryId]/rule/route.ts` | Set a rule |
| `PATCH /api/v1/items/<id>` | `api/v1/items/[itemId]/route.ts` | Change a saved item's category |
| `POST /api/v1/items/<id>/split` | `api/v1/items/[itemId]/split/route.ts` | Split a line of a receipt in review by quantity (rule 8c), calls `splitItem` |
| `POST /api/v1/receipts/<id>/match` | `api/v1/receipts/[receiptId]/match/route.ts` | Match a receipt against its chosen OndeVai requests (rule 31), calls `matchReceipt` |
| `GET /api/v1/groups/<id>/ondevai-requests` | `api/v1/groups/[groupId]/ondevai-requests/route.ts` | Whether to ask "Is this receipt for OndeVai?" and the accepted requests (rule 30) |
| `PUT /api/v1/receipts/<id>/ondevai-requests` | `api/v1/receipts/[receiptId]/ondevai-requests/route.ts` | Choose the requests a receipt covers (rule 30) |
| `PATCH /api/v1/items/<id>/ondevai` | `api/v1/items/[itemId]/ondevai/route.ts` | Keep a matched line for the neighbour, or give it to the household (rules 31, 32) |
| `GET /api/v1/receipts/<id>/ondevai` | `api/v1/receipts/[receiptId]/ondevai/route.ts` | The saved receipt's OndeVai block (rule 36) |
| `POST /api/v1/receipts/<id>/ondevai/send` | `api/v1/receipts/[receiptId]/ondevai/send/route.ts` | Send or send again (rules 33, 34) |
| `POST /api/v1/receipts/<id>/ondevai/<code>/move` | `api/v1/receipts/[receiptId]/ondevai/[code]/move/route.ts` | Move refused lines to the household (rule 35) |
| `POST /api/v1/guest-sessions` | `api/v1/guest-sessions/route.ts` | OndeVai only, partner key: a one-time guest link for a helper (contract 4.1) |
| `GET /api/v1/requests/<code>/lines` | `api/v1/requests/[code]/lines/route.ts` | OndeVai only, partner key: what Distill sent for a request (contract 4.2) |
| `GET /api/v1/guest`, `POST .../photo`, `.../read`, `.../match`, `PATCH .../receipt`, `PATCH .../lines/<lineId>`, `POST .../send`, `.../finish` | `api/v1/guest/**/route.ts` | The guest screen's own calls, guest cookie only (rules 39 to 44) |
| `PATCH /api/v1/groups/<id>` | `api/v1/groups/[groupId]/route.ts` | Change the close date |
| `GET /api/v1/groups/<id>/periods` | `api/v1/groups/[groupId]/periods/route.ts` | Closed periods |
| `GET /api/v1/periods/<id>` | `api/v1/periods/[ledgerId]/route.ts` | One period |
| `POST /api/v1/periods/<id>/agree` | `api/v1/periods/[ledgerId]/agree/route.ts` | Agree |
| `DELETE /api/v1/groups/<id>/members/<userId>` | `api/v1/groups/[groupId]/members/[userId]/route.ts` | Leave (own id) or remove a member |
| `GET /api/v1/groups/<id>/payments` | `api/v1/groups/[groupId]/payments/route.ts` | All payments and year totals |
| `GET, POST /api/v1/periods/<id>/payments` | `api/v1/periods/[ledgerId]/payments/route.ts` | A period's payments; record one (payer only) |
| `POST /api/v1/payments/<id>/confirm` | `api/v1/payments/[paymentId]/confirm/route.ts` | Confirm a payment |
| `DELETE /api/v1/payments/<id>` | `api/v1/payments/[paymentId]/route.ts` | Cancel or decline a waiting payment |
| `GET /api/cron/keep-alive` | `api/cron/keep-alive/route.ts` | Daily keep alive, Vercel only |

## src/components: shared pieces of screen

| File | What it holds |
|---|---|
| `TabScreen.tsx` | Layout for the first screen of each tab. |
| `SubScreen.tsx` | Layout for an inner screen: Back, title, tab colour. |
| `LegalPage.tsx` | Layout for the public Privacy and Terms pages. |
| `SignOutButton.tsx` | Sign out button with email below, right-aligned. Used on Group and Start screens. |
| `ItemCategoryPicker.tsx` | Change a saved item's category, dark or light, including "New category..." to create one on the spot. |
| `RemoveItem.tsx` | Remove a leftover item from a closed period, with an in-app confirm. |
| `DeviceDate.tsx` | Puts the device's date in a cookie on every page (rule 2c). |
| `TabBar.tsx` | Bottom tab bar: Receipts, Categories, Balance. |
| `DistillMark.tsx` | The Distill wordmark, also the link back to Home. |
| `LaptopPanel.tsx` | Panel beside the phone frame on laptops: what Distill does, three steps, how to open it on a phone, and "choose a file" for a computer. Hidden below 1024 px. |
| `PhoneAddress.tsx` | The site address the visitor is on, shown in the laptop panel to type on a phone. |
| `Icon.tsx` | Line icons. |
| `Figures.tsx` | Animated stick figures on Home. |

## public (static assets)

| File | What it holds |
|---|---|
| `atheria-wordmark.png` | Atheria wordmark (paper-coloured text, orange asterisk, transparent background). Used on the loading and reading screens. |

## tests

| Folder | What it holds |
|---|---|
| `tests/unit` | One test file per file in `src/domain`: `money.test.ts`, `ledgers.test.ts`, `groups.test.ts`, `currencies.test.ts`, `receipts.test.ts`, `users.test.ts`, `dates.test.ts`, `rules.test.ts`, `balance.test.ts`, `periods.test.ts`, `breakdown.test.ts`, `members.test.ts`, `home.test.ts`, `payments.test.ts`, `lines.test.ts`, `matching.test.ts`, `ondevai.test.ts`, `ondevaiSend.test.ts`, `guest.test.ts`. |
| `tests/integration` | Integration tests for Assignment 3: `useCase1.test.ts` (a member's receipt with Joana's lines: question, save, send, OndeVai asleep and down, wrong key, cancelled and moved, disconnect), `useCase2.test.ts` (partner endpoints and the guest screen: key, link once, limits, read, split, refusal and resend, kept lines, OndeVai down, time running out); `fakes.ts` (fake OndeVai, Gemini and storage, test rows); `setup.ts`, `serverOnly.ts`. Settings in `vitest.integration.config.ts`; needs `TEST_DATABASE_URL`, skipped without it. |
| `tests/e2e` | `auth.spec.ts`: Sign in screen, redirect to sign in, sign in error. `receipts.spec.ts`: receipt, category and balance API and screens refuse signed out users. `ondevai.spec.ts`: the OndeVai connection and receipt APIs, Connect and the callback refuse or redirect signed out users; the partner endpoints refuse calls without the partner key; the guest API refuses anyone without a guest link. Signed in flows are checked by hand for now. |
| `tests/fixtures` | Sample Gemini answers: `reading-continente.json` (clean Portuguese receipt), `reading-us-tax-discount.json` (sales tax, a discount, broken lines, a false date), `reading-continente-gaia.json` (a real receipt from Continente Vila Nova de Gaia, 29 Nov 2026: branch name from the card slip, time, a weighed banana line, brands, tax included). |
