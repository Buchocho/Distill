# Work log

One entry per build session. Evidence for the "LLM good practices" criterion.

## 2026-10-25: pre-build documents

- Goal: define stack, architecture, folder structure, data model, SPEC.md and CLAUDE.md before the first build prompt.
- Inputs: approved Assignment 1 specification, Assignment 2 brief, multi photo receipt feature spec.
- Output: docs/ARCHITECTURE.md, docs/DATA_MODEL.md, SPEC.md, CLAUDE.md, docs/features/multi-photo-receipt.md.
- Verification: reviewed by Maduabuchi before step 0 starts.
- Open: questions in SPEC.md section 9.

## 2026-10-25: hosting decision

- Considered: FEUP server with PHP and FEUP PostgreSQL; Vercel with the FEUP database; Vercel with Supabase.
- Decided: Next.js on Vercel with Supabase (Postgres, Google sign in, photo storage). Faster to build and not dependent on a teacher created account or FEUP network access.
- Risk: a free Supabase project pauses after a period of inactivity. Mitigation: a daily keep alive job on Vercel (step 0), plus regular real use of the app.
- Keep alive is done when: the job runs once a day, runs one small query, is protected by CRON_SECRET, and a successful run is visible in the Vercel logs.

## 2026-11-01: step 0, project setup

- Goal: repo, schema for all tables, migrations, keep alive job, empty app ready for Vercel.
- Changed: Next.js 15 app (TypeScript, Tailwind) scaffolded; Drizzle schema for the 12 tables in docs/DATA_MODEL.md; migration 0000 creates them, migration 0001 enables Row Level Security on all of them; `vercel-build` runs migrations before each deploy; `/api/v1/health`; daily keep alive at `/api/cron/keep-alive` protected by CRON_SECRET; `splitCents` (largest remainder) and `formatCents` with unit tests; Playwright set up at phone viewport.
- Data model changes found while writing the schema: receipt status gains `draft` and `saved`, plus `saved_at`, to enforce that photos lock once a receipt is saved; `categories.created_by` is not null; `payments.created_at` added.
- Verified here: type check passed, lint passed, 9 unit tests passed, 1 end to end test passed, production build passed.
- Not yet verified: migrations against Supabase, health check and keep alive on Vercel. This environment cannot reach Supabase, so these are checked after the first Vercel deploy.

## 2026-11-01: hosting stays on Vercel

- Netlify was tried and reverted. Its free plan allows about 20 production deploys a month (300 credits, 15 per deploy), too few for an active build. Vercel's free tier has no such limit.

## 2026-11-01: step 0 verified on Vercel

- Deployed at https://distill-ma7f.vercel.app.
- Verified by Maduabuchi: `/api/v1/health` returns status ok (the app reaches the database); Supabase shows the 12 tables, so the migrations ran during the Vercel build.
- Still to verify: the first keep alive run (daily at 06:17 UTC) in the Vercel logs.

## 2026-11-01: Google sign in in testing mode

- Google sign in stays in testing mode for now: only listed test users can sign in. Publishing needs a privacy policy and terms page.
- Before submission (step 7): add a privacy page and publish the Google consent screen, so anyone can sign in.

## 2026-11-01: UI design and approval added to the plan

- Gap found by Maduabuchi: the plan had no point where he approves the UI; the design review was only in step 7.
- Added: step 0b, a design stage (look and key screen mockups) approved before any screen is built; every step now ends with his screen approval and an LLM design check.

## 2026-11-02: category rule changes

- Decided with Maduabuchi: a category with no rule is not split; its items count as unsorted and the period cannot be agreed until every category used in it has a rule. The person who saved the receipt that created the category is prompted; any member can set the rule. Category creation and rule changes are logged and visible to all members (screen 4c). Considered and rejected: the creator paying 100% until a rule is set, because the creator is usually the main shopper and the pressure would miss the members who never scan.
- Changed: SPEC.md rules 12, 14a, 17, 20, 21, screen 4c and section 7; DATA_MODEL.md and schema gain `category_changes`; migration 0002 creates it with Row Level Security.

## 2026-11-03: UI design, step 0b

- Design canvas "Distill screens" holds all screens as a clickable prototype: loading, sign in, join, new group, home, receipts, receipt photos, review, categories, sharing rule, category history, balance (open period), closed period, payments, record a payment.
- Look: AtheriaHQ ink, paper and orange, warm greys, Open Sans; colours with one meaning each (orange act here, grey waiting, green done, red error).
- Decided with Maduabuchi: Home is a landing page outside the tabs with three sections (Receipts, Categories, Balance), dark to light, with drawn stick figures and motion; tab screens get a Home link at the top right; per person section order goes on the roadmap.

## 2026-11-03: design approved, step 1 starts

- Design approved: canvas "Distill screens", page v2. Each tab keeps its Home colour through its whole journey (Receipts dark, Categories orange, Balance white). Home shows no amounts; the Balance section says "The group's balance" with a Check balance button.
- Confirmed and added to SPEC.md: rules 3a (first sign in with no group goes to /start), 13a (rule changes apply to the open period only), 17a (Balance tab opens the open period; a closed period needing agreement shows as one card).
- Schedule: setup and design ran about two days over plan. The final week is now about three days.

## 2026-11-03: step 1, sign in and groups (built, not yet checked by hand)

- Built: Google sign in through Supabase (`/login`, `/auth/callback`, session middleware); user row created on first sign in; `/start` for users with no group; `/groups/new` with validation; invite page with share and copy; `/join/[token]`; Home in the v2 design with the three animated sections; tab screens in their colours with placeholder content; Distill mark returns to Home; loading, error and not found screens.
- API: `/me`, `/groups`, `/groups/{id}`, `/invites/{token}`, `/invites/{token}/join`, documented in docs/API.md. Accepts a bearer token so other applications can call it.
- Domain: `ledgers.ts` (close dates, first and next ledger, plain descriptions) and `groups.ts` (validation), with unit tests.
- Design change: the New group screen no longer shows an "Invite by link" button. The invite link exists only after the group is created, so the app shows it on the next screen.
- Verified here: type check, lint, 21 unit tests, 3 end to end tests (signed out flows), production build. Not verifiable here: sign in, database writes and joining, because this environment cannot reach Supabase or Google. Checked by hand on the deployed app next.

## 2026-11-05: code comments and code map

- Goal: make the code readable for Maduabuchi and the marker without changing what it does, and make build progress traceable rule by rule.
- Prompt: comment all code so a person can read what each function is, what it does and the business logic behind it; keep a guideline document mapping what is in each file and where each function lives.
- Changed: a header comment on every source file and a comment on every exported function, naming the SPEC.md rules and stories it serves. New docs/CODE_MAP.md (every file, its main functions, screen status) and docs/BUSINESS_RULES.md (each SPEC.md rule with status and the files that enforce it). CLAUDE.md gains a "Comments and code documentation" section so later sessions keep both documents current. Migration files were not edited.
- Verified: every changed code file was compiled with comments removed and compared with the previous version; no code changed. Type check, lint and unit tests run after the change.
- Found while reviewing, left open: changing the display name (rule 1) and changing the close rule (rule 18) are not built, although the New group screen says "You can change it later"; dates are worked out in UTC, which is one hour behind Portugal in summer.

## 2026-11-06: step 1 changes: display name dropped, group currency, local dates, tax rule

- Goal: close the open points from 5 Nov before the hand check of step 1.
- Decisions by Maduabuchi: changing the display name is dropped from v1 (roadmap); the Google name is used. A group chooses a currency when created (display only, no conversion), from every currency with two decimal places, because the app will be sent to people in the US, Canada and Nigeria. Dates follow the local date of the device doing the action, with no stored time zone. Tax printed as its own line is an item (step 2).
- Prompts: "Drop it from v1, replace it with the ability to select a currency for a group"; "Add all the currencies that are 2 decimal places"; "tax should be a new item"; "Use the local time of the device scanning to keep things simple".
- Changed: SPEC.md rules 1, 2b, 2c, 6 and the roadmap. New `src/domain/currencies.ts` (119 currencies). `money.ts` gains `formatMoney` and formats by currency without floating point. `groups.currency` column (migration 0003) with a format check. New group form has a Currency field and sends the device date in a hidden field; the API accepts `currency` and `localDate`. The first period now starts on the creator's local date instead of the UTC date.
- Left out on purpose: currencies shown with no or three decimals (for example yen, CFA franc, Kuwaiti dinar) and withdrawn ones. A group's currency cannot be changed after creation (decided by Maduabuchi), so no edit is planned.
- Verified: type check, lint, unit tests (new tests for the currency list, formatting and the device date check), production build. Not verifiable here: the migration on Supabase and the form on the deployed app; checked in the step 1 hand check.

## 2026-11-07: step 1 closed (tentative), step 2 built: scan, read, review and save

- Step 1 hand check by Maduabuchi: sign in, group creation with the currency choice and the earlier flows work. Called a tentative pass. Joining from a second account is not tested yet (only one Google account); to be checked when his brother joins, before the demo.
- Setup done by Maduabuchi: private bucket `receipt-photos` (10 MB limit, raised from 5 MB after he raised the size of camera photos; JPEG, PNG, WebP; no policies). New Gemini API key in Vercel.
- Model: he chose Gemini 2.5 Flash. A test from his computer gave 404 for gemini-2.5-flash and gemini-2.5-flash-lite and success for gemini-3.5-flash-lite, so `GEMINI_MODEL` is gemini-3.5-flash-lite (set in Vercel by Claude with his approval). One model for now; move up if readings are poor.
- Prompts: "Use Flash 2.5"; "What about Gemini 2.5 flash-lite"; "I'm worried about this: Restrict file upload size"; "Please go ahead and set Gemini 3.5 flash lite in Vercel. Let's make progress."
- Built: Receipts screen (take a photo, choose a file, paid by, recent receipts with status); photo shrunk in the browser and uploaded with a one time link; reading through Gemini with the group's category names; review screen (edit store, date, total, paid by, names and prices; choose, propose or skip categories; sum check); save (creates proposed categories and logs them); failed reading with Retry; saved receipt view; live Receipts line on Home. API routes for each action. Migration 0004 adds `items.proposed_category`.
- Verified here: type check, lint, 46 unit tests (new: reading checks with two sample answers, amounts in both styles, sum check, category matching, save checks), 5 end to end tests (signed out only), production build. Not verifiable here: upload, Gemini reading and saving, because this environment cannot reach Supabase or Gemini. Checked by hand on the deployed app next.
- Left open: changing items after saving, item change log and sharing rules (step 3); more photos per receipt (step 4); whether 2500 px is enough for long receipts.

## 2026-11-09: step 2 fixes from Maduabuchi's testing

- Goal: fix the issues he listed while testing the receipt screens on his phone (7 and 9 Nov). Each fix was agreed one by one before any code was changed; the review layout was agreed as a mockup first ("Review receipt v3" on the Distill screens canvas, approved 9 Nov).
- Prompts: "you are treating a discount as an individual expense"; "there needs to be a delete photo"; "See photo ... error page"; "the app is giving me details like soft drinks, when it is nectar laranja"; "the date ... needs to go up to the top of the tile ... prices bigger ... drop down more aesthetically pleasing"; "we need to be able to change the name"; "I approve of the new mockup ... proceed with executing the other changes".
- Changed:
  1. Discounts: each item has a price paid (summed and split) and a discount (information only), whichever way the shop prints it. Whole-receipt vouchers stay a negative line; proper handling moved to the roadmap. Migration 0005 adds `items.discount_cents`. SPEC rule 6.
  2. Delete: an unsaved receipt can be deleted with its photo after an in-app confirm, from the review and "couldn't read" screens. Saved receipts cannot. SPEC rule 9b.
  3. Photo link: "See photo" now goes through `/api/v1/receipts/<id>/photos/1`, which makes a fresh link on every tap. Cause of the error: links were made when the page loaded and expired after 10 minutes.
  4. Categories: Gemini is told to use product types (Orange juice, Cola), never shop aisles (Soft drinks) or brands. SPEC rule 7.
  5. Review layout rebuilt to mockup v3: date at the top of the card, larger store and total, item name on its own line, a full width category dropdown beside the price, prices larger with the currency symbol, discount under the price, Delete beside Save.
  6. Missing store and item names: cause found. The name fields and price fields shared a full width style that overrode the price field's fixed width, so the price field took the whole row and the name field shrank to nothing. Fixed in the new layout; checked by rendering the form in a browser at 390 px.
  7. Display name: restored to v1. "Your name in Distill" on the members screen; pages and API now use the stored name, not the Google name. SPEC rule 1.
- Verified: type check, lint, 49 unit tests, end to end tests (signed out), production build, and a browser render of the new review form and its delete confirm with sample data. Not verifiable here: real reading, upload, delete and name change against Supabase and Gemini; checked by hand next.
- Left open: whether the new category instructions give the right level on real receipts; whole-receipt discounts (roadmap).

## 2026-11-09 (evening): second round of step 2 fixes

- His test results on the first round: name change, delete, discount, photo link passed; layout good. Failed or new: opening a saved receipt showed "Something went wrong"; See photo did not look clickable; leaving an item unsorted meant picking "Choose a category"; an Intermarché date printed year first (26/10/18) was read as 26 Oct; duplicate receipts could be saved. The Categories tab saying "No categories yet" is expected: it is the step 3 screen.
- Decisions: block a duplicate only on the same store and receipt number (a number is unique per shop, not across shops); warn, not block, on the same store, date and total, because two genuine identical shops happen and there is no manual entry to recover a wrongly blocked receipt. He asked whether to block all duplicates and then chose this. Duplicate warning moved from the roadmap into v1 (rule 9c).
- Prompts: "#4 Failed ... #5 ... #7 ... more intuitive way"; "the date was structured as 26/10/18"; "the app is accepting and saving duplicate receipts"; "should we block duplicate receipts"; "can't we track the receipts by their ID"; "Yes".
- Changed: date formatting moved from a browser only file into `src/domain/dates.ts` (cause of the saved receipt error, seen 10 times in the Vercel logs); See photo underlined; "Leave unsorted" option in the category dropdown with a dashed grey state, "Skip for now" link removed; Gemini told today's date and that some shops print year first; "Check the date" shown for a future date or one over 60 days old; receipt number read, stored (migration 0006), shown and editable; duplicate banner on review (block or warning, "Save anyway"), and the block enforced again on save.
- Verified: type check, lint, 58 unit tests, end to end tests, build, and a browser render of the warning, the unsorted state and the underlined link with sample data. Not verifiable here: real readings of dates and receipt numbers.
- Left open: how reliably Gemini reads receipt numbers on real receipts.

## 2026-11-09 (late): duplicate check missed a receipt

- Found by Maduabuchi: a Continente receipt saved, then scanned again, could be saved a second time with no block or warning. The saved copy had number FS AMM004/514739; the new scan read FS AMW004/514739 (one letter misread).
- Cause: the block worked as written (the numbers differ). The logic error was that the store, date and total warning ran only when one receipt had no number, so two different numbers were taken to mean two different receipts.
- Changed (he asked for the trace plus the store, date and total check "in case a cropped receipt is added"): the warning now runs whenever store, date and total match, whatever the numbers say; store names are compared without accents, capitals or punctuation (`storeKey`). SPEC rule 9c updated.
- Verified: type check, lint, 60 unit tests (new: the AMM/AMW case, accents), end to end tests, build.
- Test fix: the sign in error end to end test was flaky (failed 1 run in 3): Next.js sometimes adds its own role="alert" announcer, so the test now picks the alert by its text. Passed 3 runs in a row after the fix.
- Left open: misread letters in receipt numbers cannot be prevented by instructions; the warning is the safety net.

## 2026-11-09: step 2 passed

- Hand check by Maduabuchi on the deployed app, all passed: scan and read, review layout (mockup v3), item discounts, delete before saving, See photo, categories at product type level, Leave unsorted, dates, display name, duplicate block and warning (including the misread number case). His brother has joined the group by invite link, which closes the open step 1 check.
- Design: the "Review receipt v3" artboard on the Distill screens canvas was updated to match what was built (Leave unsorted, receipt number, underlined See photo) and renamed "approved, built".
- Deferred by his decision: a receipt stuck in "reading" (a reading cut off by the 60 second limit or a lost connection) cannot be retried or deleted from the screen; rare, to fix later. Long receipts at 2500 px are untested (no long receipt to hand); step 4 (several photos) addresses them.
- Known gap: signed in flows have no automated end to end tests because tests cannot sign in with Google; covered by his hand checks.

## 2026-11-09 (night): scan for yourself, and step 3 built: sharing rules, item changes, open period balance

- Decisions by Maduabuchi before building:
  - After saving, only an item's category can change; name and price are fixed, as protection against a member changing what someone else bought.
  - A member scans only their own receipts; the payer is always the person scanning (SPEC rule 4 changed). Pros and cons were discussed: it removes wrong or dishonest "paid by" and makes "Whoever paid" safe; it changes the approved spec and is a weaker fit for the low-effort persona, who must now scan their own receipts. Workaround for a receipt in the wrong pocket: send the photo to the payer to upload.
  - A rule kind he asked for: "Whoever paid" (each person pays for their own chocolate bars), so rules are Everyone equal, Whoever paid, One person, Custom. Shortcuts accepted.
  - One "needs sorting" flag, shown only when at least one item is unsorted or in a category without a rule, not one per item.
- Prompts: "What does Step 3 involve?"; "flag uncategorized items ... just have a tab whenever there is at least one"; "whoever bought it pays for it"; "only change the category"; "you can only scan ... for that person"; "Yes, proceed".
- Built: scan for yourself (Paid by removed; only the scanner reviews, saves or deletes an unsaved receipt; others see "still adding"); rule kinds (migration 0007, `categories.rule_kind`); Categories tab with the needs sorting flag, rules in words, History, Add category; Sharing rule screen with the four options, Split evenly and the 100% check; Category history; Needs sorting screen; changing a saved item's category with its history shown under the item; Balance tab with your position, netted lines and left out items; live Categories line on Home. API routes for each.
- Verified: type check, lint, 76 unit tests (new: rules and balance, including Whoever paid moving no money, netting, vouchers, left out items), end to end tests (signed out), build, and a browser render of the rule form. Not verifiable here: the screens against real data; checked by hand next.
- Left open: closing a period and Agree (step 5), payments (step 6). The stuck "reading" fix stays deferred.

## 2026-11-10: step 3 passed

- Hand check by Maduabuchi, with his brother, on the deployed app: rules (Everyone equal, Whoever paid), the needs sorting flag and Sort screen, the balance from both members' receipts with netting, changing a saved item's category with its history, category History, and another member seeing "still adding" on an unsaved receipt. All seven passed; he called it a pass "for now".

## 2026-11-10: step 5 built: closing periods, sorting leftovers, agreeing

- Order: Step 4 (several photos per receipt) moved after steps 5 to 7, to be built only if time is left; long receipts are rare and he has none to test with.
- Decisions: two stage settling, his idea: while a closed period is not yet agreed by all, its amounts follow the current rules and any change clears agreements; when the last member agrees the amounts are frozen (stage 1); when everything is confirmed paid the period is settled and read only (stage 2, step 6). Weak point accepted: before everyone agrees, a rule change made for the new period also moves the closed one (and clears its agreements). Assumptions he accepted: only the payer can remove a leftover item, logged; closing uses the device's date; the close date can be changed on the members screen.
- Prompts: "let's move on to step 5"; "we can freeze partially on one and more completely on the second"; "Yes".
- Built: period closing on group load with the device's date (cookie set by `DeviceDate`), skipping unused periods; closed period screen with leftovers (sort, or remove by payer), categories without a rule, amounts, who agreed, and Agree (closed while anything is left to sort); freeze on the last agreement; agreements cleared by rule changes, sorting and removing; Balance cards per closed period; "Accounts close" setting on the members screen; saved receipts follow the period stage (only unsorted items can change once closed, nothing once agreed; removed items struck through). Migration 0008.
- Verified: type check, lint, 83 unit tests (new: period stages, period for today, Agree check), end to end tests (signed out), build. Not verifiable here: a real period closing; to test by hand, the close date must pass (for example set "Every week" on today's weekday and wait a day, or a day of the month).
- Left open: Home does not yet mention a closed period waiting for agreement.

## 2026-11-10: two fixes found while testing step 5

- Found by Maduabuchi: an item sorted after saving (Needs sorting screen) could only go into an existing category; new categories could only be made while scanning or from the Categories tab. And with more than about 10 categories, Add category was pushed off the bottom of the screen.
- Prompts: "You should be able to create a category when you are trying to assign categories"; "move that button ... to just above the categories".
- Changed: the item dropdown used on the Needs sorting screen, saved receipts and the closed period screen has "New category...", which creates the category (or reuses one with the same name) and moves the item into it; the new category starts with no rule, so it then shows as needing one. Add category moved above the category list, under the needs sorting flag.
- Verified: type check, lint, unit tests, end to end tests, build.

## 2026-11-10: rule screen returned to the wrong place

- Found by Maduabuchi: from Balance, a closed period, "Flour needs a rule", setting Whoever paid and saving went back to Categories instead of the closed period.
- Cause: the rule screen's Save and Back always led to Categories.
- Changed: links to a rule from the closed period screen and from Needs sorting add `?from=` with the page to return to; the rule screen's Back and Save go there (only paths inside the same group are accepted), otherwise to Categories.
- Verified: type check, lint, unit tests, end to end tests, build.

## 2026-11-10: period breakdown and past periods

- Found by Maduabuchi while testing step 5: the closed period asked him to agree to 0,79 € with no way to see where it came from. He asked for a breakdown before agreeing, and a list of every past period on the Balance tab, mockup first.
- Design iterations on the Distill screens canvas: a receipt by receipt version was rejected ("why would somebody want to look at it as receipts"); a category version with paid and share per card was cut down; approved version: per category, the person's share as the large figure, "Bought N times · total", and the split in words ("Split 50/50 with Izu", "Izu pays 100%", "You 20% · Izu 80%", "Each pays for their own · you bought 1 of 3"); purchases and who paid on tap; totals paid, share, owed; a You / Izu switch. His examples drove the wording: a category he buys for Izu shows 0,00 € with "Izu pays 100%". I kept "Each pays for their own" for mixed Whoever paid categories, because "You pay 100%" would be wrong when both bought.
- Prompts: "I need a breakdown page here in balance"; "you've missed the point ... category by category"; "I don't like the you paid and your share"; "That largest figure there should be my share"; "Approved, move on".
- Built: `src/domain/breakdown.ts` (same arithmetic as the balance, tested to reconcile with it); breakdown on the period screen, now also for the open period ("See the breakdown"); Past periods list on Balance with amount and status (Agree, Waiting, Agreed, Settled); rules frozen with the amounts when everyone agrees (migration 0009), so a past breakdown keeps matching.
- Verified: type check, lint, 88 unit tests (new: breakdown shares, ordering, left out items, reconciliation with the balance, split wording from both sides), end to end tests, build, and a browser render of the breakdown with sample data.


## 2026-11-10: step 6, payments (story US9)

- Goal: record payments between members, confirmed by the person paid, and settle a period when everything is paid (stage 2 of settling, rule 22a).
- Decisions by Maduabuchi: payments only once everyone agreed the period; part payments allowed ("No, I want to allow part payments"); a payment can never be more than is left for that pair in that period, counting payments still waiting; while waiting the payer can cancel and the person paid can decline, confirmed payments never change; one payment covers one period. I pushed back on part payments (more states to show and test); he kept them.
- First build followed the approved RecordPayment2 design with one change of mine (pick the amount owed instead of payer, receiver and period). He rejected the whole approach: "I can't really be recording a payment from Rui to me. I can only confirm that payment." Agreed flow: from Balance open the past period, check the breakdown, agree, then on your own line record what you paid, or on money owed to you confirm or decline what was recorded. Only the payer records (SPEC rule 24 changed). Weakness I raised and he accepted: if the payer never records, the person owed cannot mark it paid. He kept rule 26, so the Payments screen stays for waiting payments, history and yearly totals, with no Record button.
- Designs approved on the canvas: AgreedPeriod, AgreedPeriodRecord (form opens under the line), Payments3. The pick list screen was removed.
- Prompts: "What does Step 6 involve?"; "1. Agreed 2. Let's discuss this 3. Agreed 4. Agreed 5. Agreed"; "No, I want to allow part payments"; "I need to see the pick the amount owed form"; "I can only confirm that payment"; "Keep rule 26"; "I approve. Build it."
- Built: `src/domain/payments.ts` (confirmed, waiting and left per amount; the cap check; settled check; year totals); `src/server/services/payments.ts`; API routes (group payments list, period payments list and record, confirm, cancel or decline); on the agreed period: confirmed and left per line, Record a payment on your own debt, Confirm / Decline / Cancel on waiting payments, link to all payments; Payments screen (waiting for you, all payments, confirmed this year per pair); Payments link on Balance with a count to confirm; Settled banner. A period agreed with nothing owed is settled at once. No schema change.
- Verified: type check, lint, 94 unit tests, end to end tests (signed out), build. The signed in flow is for Maduabuchi and Izu to test by hand.
- Left open: Home does not show payments waiting to be confirmed; removed payments leave no record; periods agreed before this change with nothing owed stay Agreed.

## 2026-11-10: Home Balance line, declined payments kept

- Asked by Maduabuchi after step 6: Home's Balance section always said "October closes in 28 days", which people already know. It should say what is waiting, the way the Categories section does, for example "Confirm payment from Izu", and only show the close date when nothing is pressing. And a declined or cancelled payment must not just disappear: the payer has to see it was rejected. He chose to leave periods agreed before today with nothing owed as Agreed.
- Prompts: "home needs to mention payments ... to be confirmed"; "we should only show it's closing 28 days when there are no other pressing issues"; "You need to add it in the log for payment".
- Built: `src/domain/home.ts` (`balanceLine`: confirm a payment from X, Y declined your payment for October, October is closed · agree your amount, Record your payment to Y for October, otherwise the close date; no amounts, as the approved Home design); `balanceSituation` in the payments service; Home uses it, in bold orange when it asks for action, counted with the device's date (Home used the server's date for the close days before, against rule 2c). Payments are no longer deleted when cancelled or declined: migration 0010 adds `removed_at` and `removed_by`; Payments shows "Declined by Izu" or "Cancelled by you" with the amount struck through; the period line shows "Izu declined your payment of 5,00 ... record it again" until the payer records again. No new mockup: the wording sits in the existing Home and period layouts.
- Verified: type check, lint, 98 unit tests (new: Home line priority and wording), end to end tests, build.
- Left open: periods agreed before today with nothing owed stay Agreed (his decision).

## 2026-11-10: settled periods worded in the past

- Found by Maduabuchi after testing payments with Izu (all step 6 tests passed): Past periods showed November as Settled and "You are owed 1,10 €" at the same time. "You can't be saying you are owed and settled at the same time."
- Changed: `positionWords` and `debtWords` in `src/domain/periods.ts` give the past tense once a period is settled: "You were owed", "You owed", "Izu owed you". Used on the Past periods list and on the period screen (big figure and each line). Open, closed and agreed periods keep the present tense.
- Verified: type check, lint, 100 unit tests (new: both tenses), end to end tests, build.

## 2026-11-10: sign out

- Found by Maduabuchi: there was no way to sign out. He suggested the Invite people screen. I agreed with one caveat: the screen is named for inviting, so sign out is not where someone would first look; it is still the right place, because it already holds the person's own settings (their name in Distill) and the avatar on Home opens it.
- Prompt: "we didn't create a way to sign out. I believe we can easily house that in the Invite people page".
- Built: `SignOutButton` at the bottom of Invite people, under Go to Home, with "Signed in with Google as ..." above it; ends the Supabase session in the browser and replaces the page with Sign in. SPEC rule 1a added. No API route: signing out ends the browser session; API callers with a token simply stop sending it.
- Verified: type check, lint, unit tests, end to end tests, build.

## 2026-11-10: close date applies now, periods named by their dates

- Found by Maduabuchi: changing when accounts close only applied from the next period, so he could not close November out on 11 Nov. And with weekly closes several periods end in the same month, so naming every period by its end month ("November") cannot work.
- Agreed after discussion ("Yes to both"): a rule change applies now, the open period ending on the new rule's first close date from today (today counts, never in the past), with no separate one-off date picker; periods are named automatically from their dates, not typed. Weakness I raised: any member can move the close date, again and again (no admin). Mitigation: the setting shows who changed it last and when.
- Built: `endAfterRuleChange` in `src/domain/ledgers.ts`; `setCloseRule` moves the open period's end and records who and when (migration 0011); the Accounts close form shows "This period will now end on 11 Nov 2026" before saving and "Last changed by Izu on 10 Nov 2026". `periodLabel` in `src/domain/periods.ts`: "October" for a whole calendar month, otherwise "4–10 Nov" or "11 Oct – 10 Nov", year added when not this year. Used on Home (header and Balance line), the Balance header, Past periods, the period screen and its breakdown, and Payments. This also fixes monthly periods closing on a day other than the last, which were named by their end month only.
- Verified: type check, lint, 104 unit tests (new: period names, new end after a rule change), end to end tests, build.

## 2026-11-10: choose the Google account at sign in

- Found by Maduabuchi: after signing out, Continue with Google let him straight back in with the same account; he needs to sign out and in with another account at once. He accepted the weakness on close date changes (any member can keep moving it).
- Cause: signing out of Distill does not sign out of Google, and Google reuses the account it remembers.
- Changed: sign in asks Google for its account chooser every time (`prompt=select_account`). Cost: one extra tap at each sign in, which is rare because sessions last. Distill does not sign anyone out of Google itself.
- Verified: type check, lint, unit tests, end to end tests, build. The chooser itself can only be checked by hand.

## 2026-11-10: step 6 passed; step 7 started: Privacy, Terms, stuck readings

- Step 6 (payments, US9) tested by Maduabuchi with Izu: record, part payment, cap, decline, cancel, confirm, settled, yearly totals, Home line. Passed.
- Step 7 order agreed: Privacy page and Google sign in out of testing mode first (the only part that depends on Google), then the stuck reading fix, demo data later with the demo script, then signed in tests, design review and screen check, documents last. Step 4 (several photos) proposed to be dropped.
- Prompts: "build out the Privacy page and other pages required as well as fixing the receipts getting stuck on reading. Leave Demo Data for later."; contact address chosen: his FEUP address.
- Built: public `/privacy` and `/terms` (shared `LegalPage` layout), linked from Sign in; the Sign in page doubles as the home page Google asks for. Privacy names what is kept, Supabase and Vercel in Ireland, Google sign in, receipt photos sent to Google Gemini under its API terms, two cookies, deletion by email, the CNPD. Rule 1b added.
- Stuck readings: a reading that runs past the server's 60 second limit is cut off before it can mark the receipt failed, so it stayed "reading" and the screen waited forever. Now each reading records when it started (migration 0012); a receipt still "reading" 90 seconds later is shown as failed, with Retry, on the receipt and in the Receipts list. Receipts already stuck have no start time and show as failed at once. The reading screen reloads its state when the status changes.
- Not legal advice: the privacy text was written for a student project and should be read by Maduabuchi; whether Google may use photos sent on the free Gemini quota depends on the Gemini API terms for the EEA, so the page points to those terms rather than promising either way.
- Verified: type check, lint, unit tests, end to end tests (new: Privacy and Terms open signed out), build.

## 2026-11-10: which account is signed in

- Found by Maduabuchi while checking sign in for others: signing in with Izu's account landed on Start ("create a group"), although Izu is in the group. Opening the invite link with that account showed Butch and Izu already in the group, so the account picked was a different Google account from the one Izu joined with (each Google account is its own Distill user). Not a bug in the routing, but nothing on screen showed which account was in use, and Start had no way out.
- Prompt: "on the invites page under members, I want to see the emails for the people signing in ... in lighter fonts".
- Changed: Invite people lists each member's Google email under their name, in grey (rule 2a; the Privacy page now says members see each other's name and email). Start shows "Signed in with Google as ..." with Sign out and a hint that they may be using a different account. Sign out moved to `src/components/SignOutButton.tsx` with a dark version for Start.
- Verified: type check, lint, unit tests, end to end tests, build.

## 2026-11-10: breakdown switch starts with "You"

- Found by Maduabuchi on Izu's account: the breakdown's person switch read "Butch, You". It now starts with the reader ("You"), then the others in the order they joined. The statement shown first was already the reader's.
- Verified: type check, lint, unit tests, build.

## 2026-11-10: several groups per user

- Found by Maduabuchi: "A user can only join one group." The database already allowed several groups and an invite link adds a second one, but after sign in the app always opened the first group joined, and no screen listed groups or allowed creating another. SPEC rule 1 already assumed several groups ("once for all their groups").
- Decided: build now. "Once you sign in you should see your groups and then we can select." My adjustment, to check with him: a person in only one group goes straight to its Home, since a list of one is an extra tap on every visit; two or more see the list.
- Built: Your groups screen at /groups (each group with its members' first names, Create a group, how to join another, signed in account and Sign out); `/` sends to Start, the only group's Home, or Your groups; the group name on Home opens Your groups. Rule 3b and screen 0d added. No mockup first: he asked for the build at once; it follows the dark Start screen.
- Verified: type check, lint, unit tests, end to end tests (new: Your groups needs sign in), build.

## 2026-11-10: leaving and removing members; splits by purchase day

- Found by Maduabuchi after several groups were added: people need to leave groups or be removed. Pressure tested together: almost nobody could have left under "no history" (any saved split-equally receipt involves every member). While checking I found a bug: "split equally" used whoever is in the group now, so someone joining mid-period was charged for receipts from before they joined.
- Decided: membership has dates; split equally covers members on the purchase day. Any member can leave or remove another at any time (no vote). A leaver is out of new splits from that day, still owes or is owed for what came before, still agrees and pays, can see everything but not add receipts or change categories, rules or items. A leaver who never agrees blocks their last period: left open, a bad actor is outside what Distill can resolve. A leaver brings their exit forward with Accounts close (a separate "end this period on" was designed, then dropped by him as less versatile).
- Designs approved on the canvas (row "Groups and members · leaving"): Members, LeaveConfirm, RemoveConfirm, YourGroupsLeft, LeftBalance.
- Prompts: "We need a way for people to be removed from groups or for them to leave"; "if you're added to a group, maybe someone else has signed in receipts ... the person can't leave"; "Implement the full solution but I need to see and approve the design pages first"; "any member can remove themselves or another"; "a leaver can still look at the breakdown and receipts ... but they still need to accept the price and confirm payments"; "Start building".
- Built: migration 0013 (`joined_on`, `left_on`, `removed_by`; existing creators count from the group's first day, others from the day they joined); `src/domain/members.ts`; balance and breakdown split by each item's sharers; periods, agreeing and past periods use the period's members; `removeMember` and DELETE /api/v1/groups/{id}/members/{userId}; read only checks for people who left (receipts, categories, rules, items); Invite people with Remove, Leave and people who left in grey; Your groups marks a group you left "Settle up" until settled; Home sends a leaver to Balance, which shows a red notice; scan, add category, rule editing and item pickers hidden for leavers.
- Effect on existing test data: periods not yet agreed are recalculated with join dates, so someone who joined a test group after its first receipts stops paying for those. Agreed periods are frozen and do not change.
- Known limits, in SPEC 2e: rules are not dated (changing a rule after someone left also changes earlier items in the open period); rejoining replaces the first stay's dates.
- Verified: type check, lint, unit tests (new: membership dates, period members, item day, rules naming someone gone, a joiner not paying for earlier items), end to end tests, build. Signed in flows to be tested by hand with two accounts.

## 2026-11-10: the reading never makes up a number; Invite renamed Group

- Found by a beta tester: on a faded Coldstone receipt (Abuja, naira) Gemini read the first item as 9.10 when the digits could not be read; the real price, from the receipt's own numbers, is 10,000.00 - 900.00 - 1,111.11 = 7,988.89. The sum check showed the gap but not where it was.
- Decided with Maduabuchi, design Review receipt v4 approved: Gemini is told never to fill in faded or cut off digits, to say per price, total and date whether it was unsure, and to leave an unreadable price empty. The review screen shows a notice at the top, marks unsure values in orange, shows an empty price as empty, and when exactly one price is in doubt and the total is known, offers "Should this be 7,988.89?" with a Use button. Save is blocked only while a price is empty. Weak point raised: a model's own "unsure" is not reliable; the sum check and the arithmetic suggestion are the backstop.
- Also approved: "Invite" on the Receipts tab and the "Invite people" title are now "Group", since that screen holds members, settings, leaving and sign out.
- Prompts: "The app actually creates imaginary numbers, we want to add a stop to that"; "Yes to 1 & 2".
- Built: answer format and instructions in `gemini.ts`; `parseReading` keeps named lines with unreadable prices as missing and reads the unsure flags; `suggestPrice`; migration 0014; `ReviewForm` marks, empty price, suggestion, notice, Save blocked while a price is empty; flags cleared on save.
- Verified: type check, lint, unit tests (new: flags read, missing kept, the Coldstone suggestion, no suggestion with two doubtful prices or no total), end to end tests, build. Reading a real faded receipt can only be checked by hand.
- Waiting for approval: the Home header (group name larger with the arrow, period under it).

## 2026-11-10: Home header; Back from New group

- Found by Maduabuchi on his phone: the switch-group arrow sat far from the group name, small and grey next to the B, so it read as broken; and Back from New group opened the first group's Home instead of Your groups.
- Built, design Home header (arrow in the name's colour and weight, approved after he asked for it to match): the group name is large and bold with the arrow right after its last word, the whole name opens Your groups, the period ("Period 3–15 Nov") is on its own line underneath; B unchanged. Back on New group goes to Your groups when already in a group, otherwise to Start.
- Verified: type check, lint, unit tests, end to end tests, build.

## 2026-11-10: removed member with nothing in the period still listed

- Found by Maduabuchi: after removing a member (the wrong account), they still showed on the period screen (breakdown switch and the agreement list) with nothing paid and no share. Cause: a period's people were everyone who was a member on any of its days, so someone who joined and was removed still counted, and would have had to agree.
- Changed: `periodPeople` keeps current members and only those leavers the period involves (paid for or share an item). Used for the breakdown switch, who has agreed, who must agree, and Past periods. If removing someone leaves everyone else already agreed, the period is frozen as agreed the next time it is opened or listed (`freezeIfAllAgreed`). SPEC 2e updated.
- Verified: type check, lint, unit tests (new: removed with nothing drops out, leaver sharing an item stays), end to end tests, build.

## 2026-11-10: tax already inside the prices

- Pointed out by Maduabuchi on the Coldstone receipt: the shop's item prices already include the tax ("Bill Amount 8,888.89, Tax 1,111.11, Payable 10,000.00"; the items come to 10,000.00). Listing the tax as an item charged it twice, and my earlier suggested price of 7,988.89 was wrong for the same reason: the first item is 10,000.00 - 900.00 = 9,100.00 (read as 9.10, the thousands lost).
- Prompt: "You need to add a logic that verifies the final billable amount plus tax.. And compare to the products."
- Built: Gemini now returns the subtotal, the tax total and whether tax is inside the prices, is told not to list included tax as an item, and is told amounts may group thousands with a comma or point. `reconcileTax` decides from the receipt's own sums: items alone make the total, tax is inside; items plus tax make the total, or items make the subtotal, tax is on top; otherwise (a price missing or misread) the reading's own answer. Included tax is removed from the items, kept on the receipt (migration 0015) and shown on the review screen: "Tax of 1,111.11 is already in these prices, so it is not added again." The one-price suggestion then gives 9,100.00. Rule 6a added.
- No mockup: one line of text on the approved Review v4 screen.
- Verified: type check, lint, unit tests (new: Coldstone read right, tax on top kept, missing price with the reading's answer gives 9,100.00, tax only in the tax total), end to end tests, build.

## 2026-11-10: a leaver with nothing to settle loses the group

- Found by Maduabuchi: he joined a group and left it the same day with no receipts added; Your groups still listed it as Settle up, opening it offered nothing to do, and the Group screen still showed the invite link.
- Cause: a group stayed listed while any unsettled period overlapped the membership, including the open period, whether or not it involved the person.
- Changed: a group someone left stays listed, and opens, only while a period not yet settled involves them (agreed: the frozen amounts name them; open or closed: they paid for an item, or an item was bought while they were a member). Otherwise it drops off and its pages say Not found, like any group they are not in. The invite link is hidden from people who left; the Group screen tells them they left and where to settle.
- Verified: type check, lint, unit tests, end to end tests, build.

## 2026-11-10: tax added on top spread over the items

- Asked by Maduabuchi how included tax is split: with each item, by its rule. I pointed out that tax added on top was still one Tax item with one rule, so the same shopping split differently depending on how the shop printed the receipt (example: Izu paying tax on Butch's own shampoo). Options: keep, or spread on top tax over the items by price. My recommendation was to wait until after the demo; he chose: "Spread it across the items proportionally". This reverses his earlier choice of tax as its own item.
- Built: `spreadTax` (largest remainder, by positive price, vouchers carry none, total unchanged to the cent); on save the tax lines are removed and each item's price includes its share (`items.tax_share_cents`, `receipts.tax_added_cents`, migration 0016); a Tax category is no longer created by saving. Review screen: a line saying tax will be spread on save; saved receipt: "Includes x tax" per item and a note with the total spread. Receipts saved before keep their Tax item. Rule 6b.
- Verified: type check, lint, unit tests (new: even spread, largest remainder with a voucher, no tax), end to end tests, build.

## 2026-11-10: limits on receipt readings

- Asked by Maduabuchi whether Distill had rate or call limits: it had none of its own. The risk is the Gemini quota or bill: reading is the one action a member can repeat at will. Proposed three limits; he chose 20 readings a day per person instead of my 30.
- Built: `readings` table (migration 0017, RLS on; rows kept when a receipt is deleted); `readingBlockedBy` (20 a day by the device's date, Retry included; one at a time, a double tap included); over a limit `readReceipt` refuses with 429 before calling Gemini; a Gemini 429 (quota or spend cap) is shown as "Receipt reading is busy right now. Try again in a minute." The reading screen shows the reason instead of blaming the photo. Rule 10a.
- Also gave him the steps to set a monthly spend cap on the Gemini project in AI Studio and a budget alert in Google Cloud Billing; only he can set those.
- Verified: type check, lint, unit tests (new: the limits), end to end tests, build.

## 2026-11-10: SPEC.md and the registers brought up to date

- Goal: make SPEC.md carry every decision from 6 to 10 Nov, and check BUSINESS_RULES.md and CODE_MAP.md against SPEC.md and the code.
- Prompt: "Please update spec MD with the decision made on 6th and 7th, even 8th and 9th today. 10th, add all of them."
- Found: the copy of the project on Maduabuchi's computer (`distill-app`) stopped on 25 Oct and has no `src` or registers; the repository on GitHub is the current one, and BUSINESS_RULES.md and CODE_MAP.md exist there since 5 Nov.
- SPEC.md: status line updated. Contradictions fixed: rule 6 still made tax its own item (replaced by 6b); rule 11 split Everyone equal by current members (now by purchase day, 2d); rule 13a said closed periods never change (rule 22 lets a closed period not yet agreed follow the current rules); rule 17a said there is no past periods list (23a added one); screen 2 still had "paid by" (rule 4). "Invite people" renamed "Group" in rules 1a, 2a, 18 and the screens. Screens table now lists the Group screen, rule editor, Needs sorting, period screen, Privacy and Terms. Build order has a status column. Section 7 lists every change from the approved specification with its rule and reason. Roadmap: moving to a stronger reading model when a reading fails.
- BUSINESS_RULES.md: stale "from step 2 / step 5" statuses on 2b, 2c, 5, 13a, 17a, A3, A6, A7 corrected; rule 6 row no longer says tax lines are items; rows put in rule order; Points to watch lists the accepted weaknesses from 6 to 10 Nov.
- CODE_MAP.md: table count 14, stale "planned, not yet created" line removed, three test files and four functions added.
- Verified: every rule number in SPEC.md has a row in BUSINESS_RULES.md; every file in `src` and `tests` and every exported function in `src/domain` and `src/server/services` is named in CODE_MAP.md. No code changed.

## 2026-11-16: a receipt is saved only when it adds up

- Goal: stop a misread number from reaching the accounts. Asked by Maduabuchi on 13 Nov: when the items do not add up to the total, the person must correct it before saving; the receipt stays on file but is not added to the accounts.
- Discussed first. I raised receipts that do not add up for a correct reason (charges or discounts left out of the reading) and lines that cannot be read at all; these were assumptions, not checked against Distill's receipts. His decision: every receipt tested so far adds up, so build the block now and adapt when a case is found. No rounding tolerance: amounts are whole cents, so the match is exact. The delivery date moved to 23 Nov, 08:00.
- Prompts: "We need to add a blocker of sorts in the process of adding a receipt"; "All the receipts we've tested with have added up, so let's implement now and if we uncover edgecases that don't match we will adapt."
- Built: `sumBlock` in `src/domain/receipts.ts`; `validateReview` now takes the total and refuses a receipt that does not add up or has no total, so `saveReceipt` and the API refuse it too; `ReviewForm` keeps Save closed and says what to do. No table change: an unsaved receipt already stays as "Review and save" with its photo and is not in the balance. Rule 8 rewritten, 8a adjusted; BUSINESS_RULES, CODE_MAP and API.md updated. Due date corrected in SPEC.md and CLAUDE.md.
- Decided by me, to confirm: a receipt with an empty total cannot be saved either. Otherwise clearing the total would get round the check.
- No mockup: Save disabled and one line of text on the approved Review v4 screen.
- Verified: type check, lint, unit tests (new: exact match, one cent off either way, voucher line, no total, refused by `validateReview`), end to end tests, build. To check by hand on a phone: change one price on a receipt, Save is closed and the message shows; correct it, Save opens; clear the total, Save is closed.
- Left open: a receipt that correctly does not add up; corrections are lost if the screen is left before saving.

## 2026-11-16: corrections are kept, and Agree waits for every receipt

- Goal: the two holes rule 8 opened on 16 Nov. Correcting a receipt is now the only way into the accounts, so the work must survive leaving the screen; and a receipt nobody finishes must not be left out of a period that everyone has agreed.
- Prompt: "I believe we will also need persisting drafting, we don't want users starting all over when coming back to save a receipt"; "we need to also make sure that a period cannot be closed and agreed upon until every receipt within that period has been saved. So go with the stronger fix."
- Discussed first: drafts in the browser or on the receipt. Chose the receipt: the browser loses them on a device change, and every query behind the balance already takes saved receipts only, so there is nowhere for them to leak. No table change was needed (an empty price is kept the way the reading leaves one it cannot read, rule 8a). For the stranded receipt he chose the stronger fix: Agree closed, not just a count shown.
- Built, rule 8b: `validateCorrections` beside `validateReview` (both now share one set of field checks); `keepCorrections` in the receipts service; `PATCH /api/v1/receipts/{id}/review`; `ReviewForm` sends about a second after typing stops and again when the screen is hidden (keepalive), and says "Corrections kept".
- Built, rule 21a: `agreeBlockedBy` takes the number of receipts still in review; `periodBalance` counts them (statuses reading, ready, failed, so a receipt whose photo never finished uploading cannot block the group for good); `getPeriod` returns the list and the period screen shows "Still in review" with Finish for the payer; `agree` and `freezeIfAllAgreed` apply the same check, so the API cannot be used around it.
- Verified: type check, lint, unit tests (135; new: Agree closed by a receipt in review, corrections kept with no total and an empty price, corrections still refusing a bad date or two categories on one line), end to end tests, build. To check by hand on the phone: correct two prices, wait a second, close the tab, open the receipt again (the corrections and the cleared orange marks are there); then leave a receipt unsaved, let the period close, and check that Agree is off and the receipt is listed with Finish.
- Left open: a price half typed when the corrections are kept comes back as the number shown, not empty ("1,2" returns as 1,20). One person's unfinished receipt holds up the whole group's settle up, which is the point of rule 21a but will be felt. Google sign in is still in testing mode as far as this repository records (1 Nov entry), so only listed test users can sign in.

## 2026-11-16: record corrected, Google sign in is published

- Maduabuchi published the Google consent screen himself after the 10 Nov session, following the steps given there, so sign in has been out of testing mode since then: anyone can sign in, not only listed test users. Nothing in the repository was updated at the time, so the step 7 line still listed it as outstanding and I repeated that as current. Step 7 corrected; the 1 Nov entry stands as the history.

## 2026-11-16: three screens added to the list for redesign

- Raised by Maduabuchi after the deploy: Sign in is too plain for anyone outside the group to see, the Group screen (reached from the initial on Home) is under designed and does not match the other screens, and the Receipts tab could look better.
- Prompt: "For these, I would like you to just create some mock-ups so that I can look at them and maybe give feedback and we can start iterating on that."
- No code changed. Mockups made on a design canvas, following the tokens in `src/app/globals.css`: Sign in on ink with the product shown as a tagged receipt; the Group screen with an ink header, one invite card, roomier member rows, name and close date as list rows, and leave and sign out set apart; the Receipts tab with the scan card, a NEEDS YOU section above RECENT, and rows carrying the payer and the total.
- Added to step 7 as work waiting on his feedback. Nothing is built until he picks what to keep.

## 2026-11-16: branded loading screens (Distill by Atheria)

- Goal: replace the plain "Loading..." text and the receipt reading spinner with the branded Distill-by-Atheria mark and animated orange bar, matching the design mockups.
- Prompt: "I want you to use the loading screen in between pages... Including it should also be included in when we are uploading a receipt and it's taking some time to be read."
- Decision on the fade-in: Butch said most screens load fast, so the loading screen should appear only for slow loads and not have a delay. Removed the 0.25s fade-in from the mockup.
- Built: `src/app/loading.tsx` now shows the Distill wordmark (54px), animated orange underline bar (same `underline` keyframe the app already uses), and "by Atheria" with the Atheria wordmark image. `ReadingStep.tsx` now shows the same mark at 44px instead of the dark card with a CSS spinner, with the "Reading your receipt" text and Delete link below. The failure state (Retry and Delete) is unchanged.
- Added `public/atheria-wordmark.png` (cropped from the logo pack) as a static asset.
- Verified: type check, lint, 135 unit tests, 8 end to end tests. To check by hand: navigate between pages and watch for the branded loading screen on slow connections; upload a receipt and see the animated mark while it reads.

## 2026-11-16: screen redesigns (sign in, group, receipts tab)

- Goal: implement the three approved mockup redesigns from the design canvases.
- Prompt: "I chose sign in D. I approved the group page. I approved the receipts page."

### Sign in (option D)
- `src/app/login/page.tsx`: full rewrite. Ink background, 72px Distill wordmark with animated bar, "by Atheria" with wordmark image, tagline, receipt illustration with clipPath torn edge, three step pills, white "Continue with Google" button, privacy and terms links.
- `src/app/login/SignInButton.tsx`: white bg, rounded-[14px], removed border.

### Group page
- `src/app/groups/[groupId]/invite/page.tsx`: full rewrite. Ink rounded header with back arrow, "GROUP" label, group name, avatar stack (cycling orange/paper/sand), member count and period. Paper body with InviteCard, members card, settings card, leave and sign out row.
- `src/app/groups/[groupId]/invite/InviteCard.tsx`: new component. Orange-tint card with headline, URL in white pill, Share (navigator.share) and Copy buttons.
- `src/app/groups/[groupId]/invite/DisplayNameForm.tsx`: rewrite. Collapsed row (label + current name + orange chevron) expanding to inline form on tap.
- `src/app/groups/[groupId]/invite/CloseRuleForm.tsx`: rewrite. Same collapsed/expanded pattern with ruleLabel helper.
- `src/app/groups/[groupId]/invite/MemberActions.tsx`: Remove and Leave changed to plain red text (no border or background).
- `src/components/SignOutButton.tsx`: right-aligned, Sign out button above email in smaller text.

### Receipts tab
- `src/app/groups/[groupId]/receipts/page.tsx`: full rewrite. Custom dark header (not TabScreen) with small DistillMark, "RECEIPTS" label, group name, period, avatar button. Receipts split into "NEEDS YOU" (orange label, count badge, orange left border rows with action badges) and "RECENT" (payer avatar circle with initial, store, date with "you" for own receipts, amount, status badge). Bottom tab bar.
- `src/app/groups/[groupId]/receipts/ScanPanel.tsx`: redesigned as dark-card with camera icon in rounded square, "Bought something? Scan it." headline, orange photo button, underlined file link.
- `src/server/services/receipts.ts`: added `paidBy` to `listReceipts` select query so receipts page can show "you" vs payer name.

### Verification
- Type check: clean. Lint: clean. Unit tests: 135 passed. End to end tests not run (no visual changes to test logic).
- To check by hand: open sign in page (should see receipt illustration and step pills); open group page (ink header, collapsible settings rows, avatar stack); open receipts tab (scan card, needs-you section above recent, payer avatars).

## 2026-11-21: Receipts tab checked against the approved design; "Needs you" renamed

- Goal: confirm the Receipts tab matches the approved canvas (Receipts.dc.html, 16 Nov) and replace the "NEEDS YOU" label, which wrongly suggests every listed receipt is the reader's to act on.
- Prompts: "check the latest approved design of this receipt page and confirm that this matches"; "needs you ... could also need somebody else in the group ... It has to better represent what action needs to be done there"; "Yes implement".
- Found: the scan card was built stacked and centred with a full width button, while the design is one compact row; this pushed the Recent list below the fold. Rows said "Review and save this receipt" where the design gives the specific reason. Behind the label there was a real fault: the section lists every member's unfinished receipts, but a receipt in review can only be finished by its scanner (rule 4), so other members saw a "Finish" button they could not use. Left as they are: the orange pill on the active tab (shared tab bar, used on all three tabs) and the underline on the Distill mark.
- Changed:
  - `src/domain/receipts.ts`: new `unfinishedRow`. In review and yours: the reason (total missing, prices not read, items more or less than the total by how much) and Finish. In review and someone else's: "Izu needs to review and save" and Waiting. Unsorted items: "N items without a category" and Sort for current members, Waiting for someone who left.
  - `src/server/services/receipts.ts`: `listReceipts` also returns what the items add up to and how many prices could not be read.
  - `receipts/page.tsx`: section renamed "UNFINISHED"; rows use `unfinishedRow`; Waiting rows have a grey left border instead of orange.
  - `receipts/ScanPanel.tsx`: scan card rebuilt as the approved compact row ("choose a file" beside "Take a photo").
  - Tests: `unfinishedRow` cases in `tests/unit/receipts.test.ts`. CODE_MAP and BUSINESS_RULES (rule 4) updated.
- Verified: type check clean, lint clean, unit tests 139 passed (4 new), end to end tests 8 passed.
- To check by hand: Receipts tab on a phone (scan card is one short row and Recent starts higher); your own receipt in review shows its reason and Finish; a receipt another member left in review shows "<name> needs to review and save" with Waiting; a saved receipt with unsorted items shows Sort for everyone.

## 2026-11-21: phone frame for laptops; Portuguese version planned

- Goal: the teacher may open Distill on a laptop first. Every screen was a 480 px column in the middle of an empty dark page, which works but looks unfinished.
- Prompts: "we only have screens for mobile devices ... I worry that the teacher's first attempt to access the app will be via laptop. What are our options"; "Let's go with your recommendation"; "I also want to discuss if we can have a portuguese version"; "add it to post submission and then you can implement the show the app as a phone on laptops".
- Options discussed: leave it; a phone frame with a side panel (chosen: layout only, every screen stays as tested); real laptop layouts (about 15 screens, not in SPEC.md, too much risk before 23 Nov; added to later versions).
- Changed:
  - `src/app/layout.tsx` and `globals.css`: from 1024 px wide, screens sit in a phone-sized frame (410 px wide, up to 864 px tall, never taller than the window) that scrolls on its own. Screens fill the frame instead of the window, so each tab bar stays at the bottom of the frame; the frame contains pop-up panels (Leave and Remove), which otherwise would cover the whole window. Phones and tablets are unchanged.
  - New `LaptopPanel` beside the frame: what Distill does, three steps, "Made for your phone" with the site address (`PhoneAddress`, read from the browser so it is right on previews too), and "choose a file" for adding a receipt from a computer.
  - SPEC.md: section 5 notes the frame; 8b adds the Portuguese version and full-width laptop layouts as later versions.
- Not done: a QR code in the panel (needs a new dependency or a third party image service; the address is shown as text instead). Sign in has no separate laptop design: it shows in the frame with the panel beside it, which covers the first impression.
- Verified: type check clean, lint clean, unit tests 139 passed, end to end tests 8 passed. Screenshots at 1440x900, 1280x720, 900 px (tablet) and 390 px (phone): sign in, Privacy, and a temporary test screen (removed) with a long list, the tab bar and a pop-up panel.
- To check by hand on a laptop: sign in, Receipts, the review screen of a receipt, Balance, and Leave on the Group screen (the panel stays inside the frame). On a phone: nothing should have changed.

## 2026-11-22: multi photo receipts taken out of the current scope

- Goal: the build report says multi photo receipts moved to a later version, but SPEC.md still listed them as a change to the spec and rule 9a still said a receipt can have any number of photos. A grader comparing the report with the repository would find the mismatch.
- Prompt: "push the change to the spec.md tonight. Now, actually, that multi-photo receipts are not within the current scope and may be included in future versions of the App."
- Changed (documents only, no code):
  - SPEC.md: rule 9a now says one photo per receipt in this version; build step 4 marked as taken out of the current scope on 22 Nov; section 7 records the decision; section 8b lists multi photo receipts as a later version.
  - `docs/features/multi-photo-receipt.md`: status line updated; the proposal is kept for a later version.
  - CODE_MAP and BUSINESS_RULES (rule 9a) updated to match.
- Verified: the app already takes one photo per receipt (the camera and file inputs in `ScanPanel.tsx` accept a single file), so no code change is needed. Unit tests 139 passed.
- To check by hand: nothing; screens are unchanged.


## 2026-11-29: signed in end to end checklist

- Goal: the teacher asks to see testing checks and traceability from requirement to test (Class 2 slides, "Traceability: from requirement to test"). The automated end to end tests only cover signed out access, so signed in flows needed a written checklist with recorded results.
- Prompts: "include a checklist for different things that should be confirmed in the signed-in end to end tests"; "fill in the completed results from the ones already completed"; "add tests for the favicon, which should fail ... and a test for users leaving and rejoining a group".
- Changed (documents only, no code):
  - New `docs/E2E_CHECKLIST.md`: 68 checks in tables by user story (US1 to US9), sign in and access, and leaving, removing and rejoining. Each check names its SPEC.md rule. Results: 31 Pass, 2 Fail, 35 Pending. Passes from 7 to 10 Nov come from the hand checks recorded in this log; passes and the failure dated 29 Nov come from alpha testers.
  - CODE_MAP lists the new file.
- Failures found, left open on purpose so they are fixed in view:
  - E-00-03: signing out on one device also signs out the other. Likely cause: `auth.signOut()` in `src/components/SignOutButton.tsx` uses Supabase's default scope, which ends every session; rule 1a says this device only. Likely fix: `signOut({ scope: "local" })`.
  - E-00-07: no Distill favicon; the tab shows the default icon from the project setup.
- Expected to fail when run (from reading the code, not yet tested): rejoining (E-10-07, E-10-09). `joinByToken` in `src/server/services/groups.ts` reuses the same membership row, so the user id is kept, but it overwrites `joined_on` and clears `left_on` and `removed_by`. The first stay is lost: in a period not yet agreed, the rejoiner's share of items bought before they left moves to the others, and who removed them is no longer shown.
- Verified: documents only. Unit tests 139 passed, type check and lint clean on this commit before the change.
- Left open: run the 35 pending checks; fix sign out scope, favicon and rejoining; signed in Playwright tests.

## 2026-12-10: Assignment 3, step A3-1: SPEC change for the OndeVai integration

- Goal: Assignment 3 asks for two course products to be integrated through REST APIs. Distill is paired with OndeVai (Simeon Killemaes), where neighbours bring along groceries for others. Before any code, the rules had to be written and approved.
- How it was reached: several working sessions with Claude on 5 to 10 Dec 2026, including a meeting with Simeon on 9 Dec. Two joint proposal drafts, a handover note (Claude Docs) and a living API contract (Google Doc) record the decisions. Options considered and dropped: a merger, a linked household group in OndeVai, an upload screen inside OndeVai, account linking by email confirmation.
- Prompts: "Execute 1" (write the SPEC change), then "Approved".
- Changed (documents only, no code):
  - New `docs/features/ondevai-integration.md`: the approved feature spec.
  - SPEC.md: new rules 6c (quantity, unit price, brand), 6d (purchase time), 8c (splitting a line) and 27 to 45 (connecting accounts, use case 1, guest sessions); rules 1b, 6, 8, 10a and 13 extended; screens 0g, 3a and 8 added and 0f, 2, 3 and 7 changed; build steps A3-1 to A3-11; section 7 records the change; section 8b adds the date field visibility fix.
  - BUSINESS_RULES.md: a row for every new or changed rule, all Not built, with the build step.
- Decisions taken with the approval: guest results kept 90 days; 100 guest readings a day per partner key; the OndeVai section sits on the Group screen.
- Verified: documents only; no code changed, so tests were not run.
- Next: step A3-2, data model.

## 2026-12-10: Assignment 3, step A3-2: data model for quantities and the OndeVai integration

- Goal: the tables and checks for SPEC.md rules 6c, 6d, 8c and 27 to 45, before any screen or service uses them.
- Prompts: "What changes do we need to make to the data model?", then "We were working on the data model. Let's get back to that."
- Changed:
  - `src/server/db/schema.ts`: items gain quantity, unit, unit price, brand, the line a split came from, the OndeVai request and item, and the match state, with checks `items_quantity_positive`, `items_split_each_only`, `items_ondevai_pair`, `items_ondevai_no_category`; receipts gain purchase time and `time_unclear`; readings can belong to a guest helper by email (check `readings_one_reader`); six new tables: `ondevai_connections`, `receipt_ondevai_requests`, `guest_sessions`, `guest_receipts`, `guest_lines`, `ondevai_sends`.
  - New migration `0018_ondevai_integration.sql`, generated by drizzle-kit, with Row Level Security switched on for the six new tables. Existing items become quantity 1, unit each, so saved receipts do not change.
  - DATA_MODEL.md, CODE_MAP.md, BUSINESS_RULES.md (rules prepared; rule 45 built by the table design) and SPEC.md (step A3-2 done) updated.
- Design choices: guest receipts in their own tables instead of making `receipts.group_id`, `ledger_id` and `paid_by` optional, so every group check stays as strict as before (rule 45); contract ids (`rcp_`, `ln_`) built from existing ids; outcome per OndeVai item worked out when sending, not stored; only a hash of the guest link token stored.
- Verified: all 19 migrations (0000 to 0018) applied in order to an empty PostgreSQL 16 database; all 20 tables have Row Level Security on; the new checks refuse a reading with no reader or two readers, a session opened without an expiry, and a send with no receipt. Type check and lint clean; unit tests 139 passed.
- Not yet applied to Supabase: migration 0018 runs on the next Vercel deploy after this is merged.
- Next: step A3-3, the reading returns quantity, unit, unit price, brand, purchase time and the store's branch name (contract draft 0.3).

## 2026-12-10: Assignment 3, step A3-3: the reading returns quantities, brand, time and branch

- Goal: each receipt line carries quantity, unit, unit price and brand (SPEC.md rule 6c), and the receipt its purchase time (rule 6d) and the store's own branch name, which OndeVai needs for its store check.
- Prompts: "What do we need to get started here?", then a photo of a real Continente receipt, then "Start step A3-3".
- Found on the real receipt (Continente, Vila Nova de Gaia, 29 Nov 2026): the top prints only the company (Modelo Continente Hipermercados) and its head office, the same on every Continente receipt. The branch appears only in the card payment slip, shortened ("CONTINENTE V NV GAIA"). It cannot match OndeVai's store names as the contract stood, and a cash receipt may not show it. Raised with Simeon on 10 Dec; the store check waits for his answer.
- Changed:
  - `src/server/integrations/gemini.ts`: the answer format and instructions ask for the store's own name as printed (never the head office), the time next to the receipt's number and date, and each line's quantity, unit, unit price and brand, with the count (2 X 0,89) and weight (0,640 X 1,19) layouts spelled out.
  - `src/domain/receipts.ts`: `parseReading` keeps the new fields; `parseQuantity` (a weight of "0,640" is 0.64, not thousands) and `isClockTime`. A doubtful quantity falls back to 1 `each`; a unit price is never worked out, except that a line of one unit has its printed price as unit price; a missing time is marked to check.
  - `src/server/services/receipts.ts`: the reading stores the new fields; saving keeps them by line id (the review screen now sends ids), or by position for API callers.
  - Save route and review form send the line id; docs/API.md updated.
  - New fixture `tests/fixtures/reading-continente-gaia.json` from the real receipt; 6 new unit tests.
- Verified: type check and lint clean; unit tests 145 passed (139 before). The real-receipt fixture adds up to its printed total, 13,53.
- Not checked yet: a live reading by Gemini with the new instructions. Check by hand on the preview deployment: scan the Gaia receipt and confirm the store reads "CONTINENTE V NV GAIA", the time 20:34 and the banana 0,64 kg.
- Open: a real receipt with a counted line (the count test is constructed); a cash receipt, to see whether the branch prints; OndeVai's decision on store names.

## 2026-12-10: Assignment 3, step A3-3 checked by hand

- Maduabuchi scanned a real Continente receipt on the live app after the merge: the store read as "CONTINENTE V NV GAIA", from the card slip. Before the merge he had tested the old code by mistake: Google sign in on a preview address returns to the live app, because Supabase only allows listed addresses. To test previews, add `https://distill-ma7f-*-buchi10.vercel.app/**` to Supabase's redirect URLs.

## 2026-12-10: Assignment 3, step A3-4: quantities, splitting a line, and visible date and time

- Goal: the review screen shows what the reading now saves (rules 6c, 6d) and lets the payer split a line by quantity (rule 8c). Also fixes the date field, which was invisible and could not be used with a mouse on a laptop (found by Maduabuchi on 10 Dec).
- Prompts: "Okay, what next?", then "Yes" to start step A3-4.
- Changed:
  - New `src/domain/lines.ts`: `canSplit`, `splitLine` (prices add up to the line exactly; offers divided by quantity with the largest remainder; discount in proportion) and `quantityLabel`. New `tests/unit/lines.test.ts`, 12 tests.
  - `src/server/services/receipts.ts`: `splitItem` (payer only, before saving, whole units only; the new line sits just below and keeps the category); `saveReceipt` rebuilds split links after saving and writes "Split from 3 x …" to each part's history (rule 14); corrections and saving take the purchase time.
  - New route `POST /api/v1/items/{itemId}/split`; the review and save routes accept `purchaseTime`.
  - `ReviewForm.tsx`: visible date and time fields (the receipt number moved next to "Paid by you" to make room), "Check the time" when the time is missing or unsure, the quantity under each line, and a Split panel ("How many go to a new line?") showing both prices before splitting. Unsaved corrections are kept before a split, then the screen reloads with the new line.
  - Saved receipt: the time next to the date and the quantity under each item.
  - SPEC.md (A3-3 checked, A3-4 built, date field removed from section 8b), BUSINESS_RULES, CODE_MAP and API.md.
- Verified: type check and lint clean; unit tests 157 passed (145 before). The review form was drawn at 375 px with sample data (a weighed banana, three bags of rice) and looked at, closed and with the Split panel open; the preview page used for that was removed.
- Not checked yet: splitting against the real database and Gemini. To check by hand on the live app: the date and time fields open with a mouse; the Gaia receipt shows "1,195 kg × 1,19 €" under the banana; a receipt with a "2 X" line shows Split, the two new prices add up, each part can take its own category, and after saving each part says "Split from …".
- Then, at Maduabuchi's request ("Fix the layout so the full name of the shop shows"): the store name has its own line and wraps, and the printed total moved to the line below with a "Printed total" label. Checked at 375 px with "CONTINENTE V NV GAIA" (one line) and "CONTINENTE BOM DIA CAMPO 24 DE AGOSTO" (two lines), both shown in full.
- Open: no real receipt with a counted line yet.

## 2026-12-10: fix: "1,000 ×" under single items, and tax band letters in names

- Found by Maduabuchi on the live app after step A3-4: every single item showed "1,000 × 0,99 €", and names began with "(C)" or "(A)".
- Cause: the database stores quantities with three decimals and gives "1.000" back, while the screen expected "1". The same form would also have hidden Split on every counted line ("3.000" was not read as a whole number), which the unit tests missed because they used "1" and "3". The "(A)"/"(C)" is the tax band Portuguese receipts print before each name, which the new reading instructions let through.
- Changed: `plainQuantity` in `src/domain/lines.ts` drops trailing zeros and is used by `canSplit`, `splitLine` and `quantityLabel`; `parseReading` drops a single capital letter in brackets at the start of a name; the reading instructions say to leave the tax band out. Tests use quantities as the database returns them.
- Verified: type check and lint clean; unit tests 160 passed.
- To check by hand: rescan the Gaia receipt; single items show no quantity, the banana shows "1,195 kg × 1,19 €", names have no "(C)".

## 2026-12-10: Assignment 3, step A3-4 checked; step A3-5: the OndeVai matcher

- Step A3-4 checked by hand on the live app by Maduabuchi ("It all works"), after the quantity display fix.
- Store check (raised with Simeon 10 Dec): receipts print the branch in different places and spellings ("CONTINENTE V NV GAIA" in the card slip at Gaia; "CBD Campo 24 Agosto" at the top at Campo 24 de Agosto, with no card slip). Simeon proposed store ids; Maduabuchi proposed dropping the store check, since a self chosen store id proves nothing and a misread name would block an honest helper. Distill would send the store name as printed, for the requester to see. Waiting for Simeon's draft 0.5; SPEC rule 34 is updated once he agrees.
- Goal of step A3-5: decide which receipt lines belong to which chosen OndeVai request (SPEC.md rule 31).
- Prompt: "Message sent, what next?" after the choices proposed earlier: a separate text only call to the model, not counted in the 20 readings a day.
- Changed:
  - New `src/domain/matching.ts`: `parsePairings` (only real lines and list items; a line on two items is kept on the first, unsure), `planMatch` (counting per list item, splitting a line only partly for a request, brand rule, outcomes bought, alternative, skipped), `brandKey`. New `tests/unit/matching.test.ts`, 12 tests on OndeVai's real demo lists (Joana's coffee, sugar and cheese; Rui's detergent, nappies and two packs of yoghurt).
  - `src/server/integrations/gemini.ts`: the call to Gemini is now `generateJson`, shared by the reading and the matching. New `geminiMatch.ts`: `pairLinesWithLists` sends lines and lists as text and asks only for pairings, never for counts.
  - `src/server/services/receipts.ts`: the split itself is `insertSplit`, shared with matching.
  - New `src/server/services/matching.ts`: `matchReceipt` writes the plan onto the lines (request and list item, no category, unsure marked) and splits lines only partly for a request. New route `POST /api/v1/receipts/{id}/match`.
  - SPEC (A3-4 done, A3-5 built), BUSINESS_RULES (rule 31 partly built), CODE_MAP, API.md.
- Verified: type check and lint clean; unit tests 172 passed (160 before).
- Not checked yet: the model's pairings on real receipts and lists. That needs the requests chosen on a receipt, which step A3-8 adds.
- Left for step A3-8, before any receipt with OndeVai lines is saved: saving must keep each line's request and list item (it rewrites the lines today), Save must stay closed while a line is unsure, and lines for a request must be left out of the unsorted count, the balance and the Agree check (rule 32), or they would block agreeing the period.

## 2026-12-10: contract 0.5, store check removed

- Goal: record OndeVai's agreement to drop the store check and bring every document in line with it.
- Prompts: "Simeon has agreed, update all the documentation." Simeon's words: "Good for me! You can change the contract and then just send the last version to me".
- Changed:
  - `docs/API_CONTRACT.md` replaced by draft 0.5, written from Simeon's 0.4: `storeName` becomes `storeNameAsPrinted` (information only, shown to the requester); `store_unknown`, `store_not_allowed` and the name matching rule removed; sections 5 to 8 updated; Distill's callback path `/connect/ondevai/callback` and the Vercel variable names `ONDEVAI_PARTNER_KEY` and `DISTILL_INBOUND_KEY` confirmed. `allowedStores` stays in OndeVai's request data for information.
  - SPEC.md: new rule 32a; rules 34 and 43 no longer mention a wrong store; the contract reference points to `docs/API_CONTRACT.md` instead of the Google Doc; A3-3 note updated.
  - `docs/features/ondevai-integration.md`: new O-store note; refusal examples updated; contract source updated.
  - `src/server/integrations/gemini.ts` header (comment only), BUSINESS_RULES (rule 32a), CODE_MAP.
- Verified: type check, lint and unit tests run after the change (no code behaviour changed).
- Open: Simeon updates his endpoint and example files (`error-store_unknown.json` and `error-store_not_allowed.json` removed, `storeNameAsPrinted` in the three receipt-match examples) before step A3-6 copies them; Render variable names; the contract's final approval date.

## 2026-12-11: Assignment 3, step A3-7: Connect OndeVai

- Goal: a user connects their Distill account to their OndeVai account from the Group screen, and can disconnect (SPEC.md rules 27 to 29, contract section 2).
- Prompts: "It is saved, so go with A3-7" (the partner key added in Vercel as `ONDEVAI_PARTNER_KEY`, Production and Preview, by Maduabuchi; it is not in the code or this repository).
- Changed:
  - New `src/domain/ondevai.ts` (connect page address, reading OndeVai's redirect back with the state check, checking the exchange answer, notices) and `tests/unit/ondevai.test.ts` (12 tests).
  - New `src/server/integrations/ondevai.ts`: `callOndevai`, the one function for every OndeVai call (partner key, acting user, 30 seconds, errors).
  - New `src/server/services/ondevai.ts`: `getConnection`, `connectOndevai`, `disconnectOndevai`. `ServiceError` gets `unavailable` (503).
  - New routes `/connect/ondevai/start` and `/connect/ondevai/callback` with a 10-minute server-only cookie holding the state and the group; new `GET, POST, DELETE /api/v1/me/ondevai`.
  - Group screen: new ONDEVAI section (`invite/OndevaiSection.tsx`) between members and settings, for current members.
  - `.env.example`: `ONDEVAI_PARTNER_KEY` (empty). New `tests/e2e/ondevai.spec.ts`.
  - SPEC (A3-7 built), BUSINESS_RULES (27 and 28 built, 29 partly), CODE_MAP (also lists the unit test files for lines and matching, missed in earlier steps), API.md.
- Verified: type check and lint clean; unit tests 184 passed (172 before). End to end: the API test passed; the two browser tests could not run here (Playwright's browser download is blocked in this workspace), so the same redirects were checked with curl against the dev server: Connect and the callback send a signed out visitor to sign in, and Connect with a bad group id goes to Your groups.
- Not checked: the Group screen section was not looked at in a browser, and nothing has called OndeVai yet. Connecting works only from the live address, because OndeVai accepts only `https://distill-ma7f.vercel.app/` as the way back.
- Open: reacting to `403 not_connected` (rule 29, "Reconnect OndeVai") comes in step A3-8 with the first calls that can get it.

## 2026-12-11: Assignment 3, step A3-8: use case 1 end to end

- Goal: Ana scans one receipt with her household's shopping and Joana's OndeVai request; Joana's lines leave the household split and are sent to OndeVai (SPEC.md rules 29 to 37, contract 3.1 to 3.3).
- Prompts: "Go ahead and push and merge the commits to live" (A3-7 live, PR #7); hand check of A3-7 on live; "Just take note of it" (a disconnect made in OndeVai shows in Distill only on its next call; raised with Simeon); "I'm not doing that" (step A3-6 dropped: test against OndeVai on live instead); "Yes" (start A3-8).
- Changed:
  - New `src/domain/ondevaiSend.ts` (read accepted requests, outcomes, the 3.2 body, refusal messages) and `tests/unit/ondevaiSend.test.ts` (12 tests). `matching.ts` service uses the shared `parseRequest`.
  - New `src/server/services/ondevaiReceipts.ts`: question, choosing requests, answering matches, sending, the saved block, Move to household. `OndevaiRefusedError` now carries OndeVai's message.
  - `receipts.ts`: corrections and Save keep each line's OndeVai request and item and never give such a line a category; Save is refused while a match is unsure; Save creates one send per request with one send id; OndeVai lines are not counted as unsorted. `categories.ts` and `groups.ts`: OndeVai lines left out of the balance, Categories counts and period checks; their category cannot be changed or the line removed.
  - Screens: `OndevaiQuestion.tsx` (asked while reading, and from the review screen); `ReadingStep.tsx` matches after the question; `ReviewForm.tsx` marks lines "For Joana (OndeVai)", asks about unsure lines, Not for Joana, Match again, blocks Save while unsure; saved receipt leaves OndeVai lines out of the items and shows `OndevaiBlock.tsx` (sends on opening, status, Send again, Move to household). Privacy page says what is shared with OndeVai and mentions the 10-minute connect cookie.
  - Six API routes (see API.md); `match` route gets a 60 second limit.
  - SPEC (A3-6 dropped, A3-7 done, A3-8 built), BUSINESS_RULES (29 to 37), CODE_MAP, API.md.
- Verified: type check and lint clean; unit tests 196 passed (184 before); end to end API test for the new routes passed. A script outside the repository ran the services against a scratch Postgres database with a fake OndeVai: question shown, requests chosen, a 3-milk line split 1 + 2, Save refused while the eggs were unsure, then saved with both of Joana's lines kept and no category, only the household's category created, unsorted and Categories counts without Joana's lines, the sent body matched contract 3.2 (total 507, bought, skipped, alternative, `storeNameAsPrinted`), a retry reused the send id, a 409 request_not_accepted showed as cancelled with Move to household, the move logged on each line, and a 403 not_connected forgot the connection. All passed. Afterwards: a 404 not_found or 405 from OndeVai (endpoint not there yet) now leaves the send waiting, so Send again works once OndeVai's 3.2 is live.
- Not checked: the screens were not seen in a browser (Playwright's browser cannot be downloaded here); the model's pairing on a real receipt; anything against the real OndeVai.
- Open: OndeVai's 3.2 endpoint must be live (asked of Simeon); a request Pedro accepted before the test receipt's purchase time; a real receipt with a counted line such as "2 X".

## 2026-12-12: step A3-8 checked by hand on live; status text contrast

- Goal: check use case 1 against the real OndeVai, and fix what the check showed.
- Prompts: "I'm testing A3-8" (screenshots); "1, 2 and 3 all passed".
- Checked by hand on the live app with OndeVai and Pedro's demo account (date and time corrected on the review screen to after the request was accepted):
  - A receipt from Continente Vila Nova de Gaia, all three lines for Pedro's request (3,40 €, including a weighed banana), was sent; the saved receipt showed Sent to OndeVai, then Bought, Delivered and Repaid as the request moved on in OndeVai.
  - A mixed receipt (5,81 €): one line matched to Pedro (Pifocas, 0,89 €), three household lines kept their categories; the sum check counted all four. After saving, the household lines were in the item list, Categories and Balance, and Pedro's line only in the OndeVai block.
- Changed: the "Sent to OndeVai" status was dark green on the dark card (2.6:1, below WCAG AA). New colour `--color-green-on-dark` (8.8:1) in `src/app/globals.css`, used in `OndevaiBlock.tsx`. SPEC marks A3-8 done.
- Verified: type check and lint clean; the new colour is in the built stylesheet.
- Not checked live: splitting a counted line for a request, an unsure match, a refusal with Move to household. "ASAS FRANGO ASSADAS KG" showed no weight: Maduabuchi confirmed the receipt prints it as one packaged item with no weight, so the reading was right.

## 2026-12-12: Assignment 3, step A3-9: the endpoints OndeVai calls

- Goal: Distill's side of contract section 4, so OndeVai can start use case 2 and recover any send.
- Prompts: "Push and get started on A3-9" (also: the chicken line has no weight because the receipt sells it as a packaged item).
- Changed:
  - New `src/domain/guest.ts` and `tests/unit/guest.test.ts` (10 tests): checking OndeVai's body, the return address on OndeVai's site only, reading limits, the day in Portugal, session times, lines status.
  - New `src/server/partnerApi.ts`: `withPartner` checks `DISTILL_INBOUND_KEY` and X-Acting-User, logs each call, answers in the contract's error shape.
  - New `src/server/services/guestSessions.ts` (`createGuestSession`, `requestLines`) and routes `POST /api/v1/guest-sessions`, `GET /api/v1/requests/{code}/lines`.
  - Migration 0019: `ondevai_sends.acting_email` and `body`; member sends now keep both, and older sends are rebuilt (`rebuildMemberSend`).
  - `.env.example` (`DISTILL_INBOUND_KEY`), Playwright test key, e2e test, DATA_MODEL, CODE_MAP, BUSINESS_RULES (38, 40, 41 built; 39, 44 partly), API.md, SPEC.
- Verified: type check and lint clean; unit tests 206 passed; the three OndeVai e2e API tests passed. A script outside the repository called both routes against a scratch database: 401 without or with a wrong key, 400 without X-Acting-User or with a foreign return address, 201 with a gs_ id and a link (only its hash stored), lines in progress then expired, none for an unknown code, a new session closing the old one, a member send returned with its body to its helper and 403 not_the_helper to another, and 429 at the 21st reading. All passed.
- Not checked: calls from OndeVai's server. The link leads to /guest/{token}, which does not exist until step A3-10.
- Open: Maduabuchi generates the key, sets DISTILL_INBOUND_KEY on Vercel (Production and Preview) and sends it to Simeon privately. Timestamps are sent with Z, which is ISO 8601 with offset; to confirm OndeVai reads them.

## 2026-12-12: Assignment 3, step A3-10: the guest screen

- Goal: an OndeVai helper with no Distill account scans, checks and sends one receipt within 10 minutes (SPEC.md rules 38 to 45).
- Prompts: "Sent to Simeon. Push to live and let's get started on A3-10." (Maduabuchi generated `DISTILL_INBOUND_KEY`, set it on Vercel and sent it to Simeon privately.)
- Changed:
  - New `src/server/services/guestReceipts.ts`, `src/server/guestApi.ts`, `/guest/[token]` (opens the link, sets a cookie with its secret, 15 minutes) and `/guest` (GuestScreen: timer, scan, review with store, date and time, matches to confirm, send, refusal with resend, back to OndeVai, time's up), and seven routes under `/api/v1/guest`.
  - `guestPhotoPath` in storage (guest photos under guest/). Guest clean-up added to the daily keep-alive job. Privacy page says what is kept for guests.
  - `src/domain/guest.ts`: `resultUrl`, `guestMayAct`, `timeLeft`, `SEND_GRACE_SECONDS`, `KEEP_SENT_DAYS`; 3 more unit tests; e2e API test for the guest routes.
  - Rule 42 says the guest review reuses the member review form in a guest mode. Built as its own smaller screen instead, because the guest edits only store, date and time and answers matches; recorded in BUSINESS_RULES.
- Verified: type check and lint clean; unit tests 209 passed; the four OndeVai e2e API tests passed. A script outside the repository ran the guest flow against a scratch database with fake Gemini, storage and OndeVai, using the Continente Gaia reading with Twix changed to 2: the link opened once and refused a second time; the reading counted for the helper; matching gave 3 lines to the request and split the Twix line 1 + 1; Send was refused while a line was unsure; OndeVai's refusal (bought before acceptance) showed with its reason; the corrected resend used the same send id and was sent; the session ended as sent with the photo deleted, only the 3 sent lines kept for 90 days, and OndeVai could look the send up; a second session past its 10 minutes was expired with everything deleted; the daily clean-up removed due sessions and old receipts. One bug found and fixed on the way: a new guest receipt starts as "reading", which blocked its first reading.
- Not checked: the screen in a browser; a real Gemini reading and OndeVai through a guest link.
- Open: OndeVai to call POST /guest-sessions from "Upload receipt" and redirect to the link; then a live test end to end.

## 2026-12-13: Group screen notices a disconnect made in OndeVai

- Goal: the Group screen kept saying "Connected" after a user disconnected on OndeVai's side (found by Maduabuchi on 11 Dec). Simeon agreed to option (a): Distill checks when the Group screen opens; no contract change.
- Prompts: Simeon's reply (3.2 live for contract 0.5, option (a) agreed, Z timestamps fine, draft 0.6 adds the 10 request limit); "Yes, you may proceed".
- Changed: `checkConnection` in `src/server/services/ondevai.ts` (asks for the accepted requests; 403 not_connected forgets the connection; OndeVai asleep keeps it); `GET /api/v1/me/ondevai?check=1`; `OndevaiSection.tsx` runs the check in the background when connected and switches to Connect OndeVai with a notice; Disconnect from Distill clears the section at once. BUSINESS_RULES rule 29, SPEC A3-7 note, CODE_MAP, API.md.
- Verified: type check and lint clean; unit tests 209 passed. A script outside the repository ran `checkConnection` against the scratch database with a fake OndeVai: nothing asked when not connected; kept when OndeVai answers; kept when OndeVai is asleep; forgotten on 403 not_connected.
- Not checked: in a browser, and against the real OndeVai.
- Open: contract draft 0.6 from Simeon, to replace `docs/API_CONTRACT.md` (0.5); his Upload receipt calling POST /guest-sessions; step A3-11.

## 2026-12-13: Assignment 3, step A3-11: tests, including OndeVai down

- Goal: test both use cases with OndeVai answering every way it can, including asleep and down, and record what has been checked on the live apps.
- Prompts: "Commence on A3-11".
- Changed:
  - New integration tests: `tests/integration/useCase1.test.ts` (9 tests) and `useCase2.test.ts` (6 tests), with `fakes.ts`, `setup.ts`, `serverOnly.ts`, `vitest.integration.config.ts` and `npm run test:integration`. They run the real services and partner routes against a scratch database (`TEST_DATABASE_URL`) with fake OndeVai, Gemini and storage; skipped without a database. No new dependency.
  - Two bugs found and fixed in `src/domain/ondevaiSend.ts`: a 401 invalid_key from OndeVai marked lines "Not accepted" for good (now Waiting to send, Send again offered); a send waiting because OndeVai did not answer said "OndeVai did not accept these lines" (now "OndeVai did not answer. Tap Send again in a minute."), while a guest's date or time refusal keeps its own reason. Unit tests extended.
  - New `docs/A3_LIVE_CHECKS.md`. CLAUDE.md lists the integration test command. SPEC A3-11, BUSINESS_RULES rule 34, CODE_MAP.
- Verified: type check and lint clean; unit tests 209 passed; integration tests 15 passed against a fresh database built from migrations 0000 to 0019; without a database the 15 are skipped.
- Not checked: the Playwright page tests (the browser cannot be downloaded here); use case 2 through OndeVai's Upload receipt.
- Open: OndeVai's Upload receipt; contract draft 0.6 file; the live checks listed in docs/A3_LIVE_CHECKS.md.


## 2026-12-19: Continente poupança read as money off

- Problem: a tester scanned a Continente receipt and got "items are 0,40 less than the total". The beer line was 2 X 0,79 = 1,58 with POUPANCA 0,40 under it; the reading returned the beer at 1,18. Another photo of the same receipt read correctly.
- Cause: Poupança is credited to the Cartão Continente, not taken off what was paid (the VAT table and the card payment both come to 22,51). The Gemini instructions only described discounts already in the price or taking money off, and the poupança line has no minus sign, so the model could read it either way depending on the photo.
- Prompts: "Investigate", "Open, do your thing", "deploy", after agreeing that only the price column counts and the poupança is shown as a saving.
- Changed:
  - `src/server/integrations/gemini.ts`: instructions say loyalty savings are not money off, with the poupança example.
  - `src/domain/receipts.ts`: new `restoreUnpaidDiscounts`, called by `parseReading`. When every price is clear and the items fall short of the total by exactly the item discounts (all of them, or one item's), the prices are put back. Guards against the model still getting it wrong.
  - Review and saved receipt screens: the discount note reads "Saved 0,40 € (the price shown is what was paid)", true for both kinds of saving.
  - SPEC.md rule 6, docs/BUSINESS_RULES.md, docs/CODE_MAP.md.
- Verified: type check and lint clean; unit tests 214 passed (5 new). Not yet verified: a fresh reading of the tester's photo on the live app.
- Known limit: a receipt short by an unrelated amount that happens to equal one item's discount would also be corrected; every price must be clear for this, and the person still sees each price before saving.

## 2026-12-23: contract 0.6

- Goal: hold the same contract as OndeVai before the integration report is submitted; this repository still had draft 0.5.
- Prompts: Simeon's `API_CONTRACT.md` (0.6) and his answer on the 10 request limit, passed on by Maduabuchi.
- Changed:
  - `docs/API_CONTRACT.md` replaced by draft 0.6, identical to the file in OndeVai's repository.
  - SPEC.md rule 40 names the limit; docs/CODE_MAP.md, docs/BUSINESS_RULES.md, docs/features/ondevai-integration.md and the comment in `src/server/db/schema.ts` point to 0.6.
- The only new rule in 0.6 is at most 10 requests per guest session. Distill already refuses more with 400 `invalid_body` (`MAX_SESSION_REQUESTS` in `src/domain/guest.ts`, step A3-9), so no behaviour changed. OndeVai sends the request of the task page and the 9 most recently accepted.
- Verified: compared 0.5 and 0.6 line by line; type check and lint clean; unit tests 214 passed.
- Open: contract section 7 says both repositories keep the example files in `docs/contract-examples/`. Only OndeVai's does (step A3-6 was dropped). Copied later the same day, see the next entry.

## 2026-12-23: documents brought up to date for the integration report

- Goal: make the documents in this repository agree with the integration report (Assignment 3).
- Prompts: "it was only the one fail test. I have corrected the report. check it and then update all the docs in github so they are up to date".
- Changed:
  - `docs/A3_LIVE_CHECKS.md`: joint test of 15 Dec added (45 manual tests, 44 passed, 1 failed, as reported by Maduabuchi); the "Still to check" list replaced by the failed test.
  - `docs/BUSINESS_RULES.md`: rules 1b, 6d, 8, 10a, 27, 30 and 31 were built but still marked as not built or not checked; rule 28 set to partly built because of the failed test.
  - `docs/contract-examples/`: example files copied from OndeVai's repository, as contract section 7 says. No test reads them.
  - SPEC.md step table, README.md, docs/CODE_MAP.md and docs/features/ondevai-integration.md.
- Cause of the failed test: while an OndeVai account is connected, the Group screen shows only Disconnect, so a second account cannot be connected without disconnecting first. No code changed.
- Verified: type check and lint clean; 214 unit, 15 integration and 14 end to end tests passed.
- Open: rule 28 on the Group screen; the pending checks in `docs/E2E_CHECKLIST.md` (Assignment 2).
