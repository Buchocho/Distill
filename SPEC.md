# Distill: build specification (SPEC.md)

Author: Maduabuchi Ogugua Dibiaezue
Course: Information Systems Architecture, Assignment 2 (MVP), due 23 Nov 2026 at 08:00 (moved from 15 Nov) Assignment 3 (integration with OndeVai): presentation 18 Dec 2026, report due 23 Dec 2026, built from the approved feature spec `docs/features/ondevai-integration.md`.
Source: the approved Assignment 1 specification (Distill, 14 slides), plus the changes listed in section 7.
Status: living document. First written 25 Oct 2026; last updated 23 Dec 2026. Rules added or changed after the approved specification carry the date they were decided.

## 1. Product in one paragraph

A group of people who shop together scan their receipts. Each item gets a category, each category carries a sharing rule, and the app works out who owes whom. On a date the group chooses, the period closes, every member agrees to their amount, and payments between members are recorded once both people confirm. No money moves inside the app.

## 2. Users

- **Main shopper (Ana):** buys most of the food, wants to be paid back in full and on time.
- **Light user (Rui):** buys little, uses fewer shared items, wants to pay only for what he uses.
- **Low-effort member (Sam):** rarely shops, does not sort items, wants one amount to check and agree to.

## 3. User stories (all must have for this MVP)

| # | Story | Accepted when |
|---|---|---|
| US1 | As a group member, I want to create a group and invite the others by link, so that we all work from the same record. | The invite link adds a member. All members see the same data. |
| US2 | As the main shopper, I want to scan a receipt instead of typing it, so that adding a shop takes one photo. | Each item has a price and a category. Items sum to the total. |
| US3 | As the light user, I want to set a sharing rule for each category, so that I only pay for what I use. | Any split across any members. Shares total 100%. |
| US4 | As the light user, I want to see how each item was shared and change it, so that I can correct a split I disagree with. | Any member can change an item. The change is visible to all. |
| US5 | As the low-effort member, I want to skip an item that has no category, so that I am not stopped from saving the receipt. | The receipt still uploads. The item joins the unsorted list. |
| US6 | As a group member, I want to choose the date accounts close, so that we settle on a schedule we agreed. | The period freezes on the date. The next opens automatically. |
| US7 | As the main shopper, I want leftover items sorted or deleted at the close, so that the amount I am owed is final. | The balance is final only when the unsorted list is empty. |
| US8 | As the low-effort member, I want one amount to check and agree to, so that settling takes one tap. | Each member's agreement is recorded. A change resets it. |
| US9 | As the main shopper, I want a payment recorded once both of us confirm it, so that there is a history of what I was paid back. | Shown as paid only when both people confirm. |

Not in this MVP (should and could from Assignment 1): spending by category, rename or merge categories, close date reminder, export of the payment record.

## 4. Business rules

Term: a period in the app is stored as a ledger in the database.

**Groups and members**
1. Signing in uses a Google account. The Google name is shown at first; a user can change the name they are shown as (1 to 30 characters), once for all their groups, and signing in again does not overwrite it.
1a. A member can sign out on the Group screen (called Invite people until 10 Nov 2026), which also holds their name in Distill, and on Start and Your groups (added 10 Nov 2026). Signing out ends the session on that device only; nothing in the group changes. Signing in always shows Google's account chooser, so a person can sign out and straight back in with another Google account.
1b. Privacy and Terms pages are public (no sign in) and linked from Sign in (added 10 Nov 2026, build step 7). They are needed to take Google sign in out of testing mode. Contact: the project's FEUP address. The Privacy page also says what is shared with OndeVai and when (rule 37, added 10 Dec 2026).
2. The group creator is a member. Anyone with the invite link who signs in becomes a member.
2a. Members see each other's name and Google email on the Group screen, so they can tell which account joined (decided 10 Nov 2026). The Start screen shows which account is signed in, with Sign out.
2d. Membership has dates (decided 10 Nov 2026). "Split equally" splits an item between everyone who was a member on the day it was bought (the printed date, or the day it was saved; never before the period started). Someone who joins mid-period does not pay for earlier receipts. A period's members are everyone who was in the group on at least one of its days; they agree it.
2e. Any member can leave, or remove another member, at any time, from the Group screen (called Invite people until 10 Nov 2026); there is no admin and no vote. From that day they are in no new splits. Nothing is deleted: they still owe, or are owed, their share of what was bought before, still agree the periods they were part of, and still record and confirm payments. They can see the group's receipts, categories and breakdowns, but not add receipts or change categories, rules or items. Rules naming them (One person, Custom) need redoing for items bought after they left. Everyone sees who left or was removed, by whom and when. Someone who left with nothing in a period (paid nothing, shares nothing) is not part of it: they do not appear in its breakdown or agreement, and do not have to agree it. The group stays on their list, marked Settle up, and open to them, only while a period not yet settled involves them; with nothing to settle it drops off at once. People who left do not see the invite link. Someone who left can rejoin with the invite link, from that day. Accepted weaknesses: a leaver who never agrees blocks their last period (a bad actor is outside what Distill can resolve); rules are not dated, so changing a rule after someone left also changes earlier items in the same open period.
2b. The group chooses a currency when it is created (default euro). It is display only: amounts are shown in that currency and nothing is converted. Only currencies with two decimal places are offered, so money stays in whole cents. The currency cannot be changed after the group is created.
2c. Dates follow the local date of the device doing the action (for example creating a group or scanning a receipt), not the server's date. No time zone is stored.
3. Every member has the same rights. There is no admin.
3a. After sign in, a user with no group sees a short choice: create a group or join one with a link. A user with a group goes straight to Home.
3b. A user can belong to several groups (decided 10 Nov 2026). After sign in, a user in one group goes straight to its Home; a user in two or more sees Your groups and picks one. Tapping the group name on Home opens Your groups, to switch group or create another. Joining another group is through its invite link.

**Receipts**
4. A member adds only their own receipts: the payer is always the person who scans it, and only they can review, save or delete it before it is saved. Someone holding another member's receipt sends them a photo to upload. (Changed 9 Nov 2026 from "any member chooses who paid", so nobody can record a purchase as someone else's.)
5. A receipt belongs to the period that is open when it is added, whatever date is printed on it.
6. The reading step returns store, date, printed total, receipt number, and items with name, price and discount. Dates are read using the device's date to settle the order (some shops print year first, 26/10/18 for 18 Oct 2026); the review screen asks to check a date in the future or more than 60 days ago. An item's price is what was paid for it after its own discount, however the shop prints it; the discount is kept for information only and is never summed or split. A discount on the whole receipt that belongs to no item (a voucher) stays its own line with a negative price. Tax printed as a separate line is never an item of its own: tax already inside the prices follows rule 6a, tax added on top follows rule 6b. (Decided 6 Nov 2026 that tax was its own item; replaced by rule 6b on 10 Nov 2026.) Decided 10 Dec 2026: the reading also returns, per line, quantity, unit, unit price and brand where readable (rule 6c), and the purchase time (rule 6d). Decided 19 Dec 2026: a loyalty saving printed under an item (Continente's Poupança) goes onto the shop's card and is not taken off what was paid; the item keeps its printed price and the saving is kept as its discount, for information only. If a reading takes it off anyway and the items then fall short of the printed total by exactly that saving, the price is put back.
6a. Tax is an item only when it is added on top of the item prices. When the item prices already include it (the items alone add up to the payable total, with the tax printed only to show how much of it was tax), the tax is not an item: it is shown on the review screen as "already in these prices" and never added again. The receipt's own sums decide; when a price is missing or misread, the reading's own answer does (added 10 Nov 2026, found by a beta tester on a Nigerian receipt).
6b. Tax added on top of the item prices is spread over the items in proportion to their prices when the receipt is saved, so each item's tax follows that item's sharing rule, the same as tax inside the prices (decided 10 Nov 2026, replacing tax as a separate item). Rounding uses the largest remainder method, so the total does not change; a voucher carries no tax. Each saved item shows "Includes x tax" and the receipt says how much tax was spread.
6c. Quantity on every line (decided 10 Dec 2026). Each line has a quantity, a unit ("each" or "kg"), a unit price and, when the receipt shows one, a brand. The line price is still what was paid and the only figure summed and split (rules 6, 8, 15); quantity and unit price are information and the basis for splitting a line (rule 8c). When quantity times unit price does not equal the line price (an offer such as "3 for 2"), the line price wins. Brand is shown on the line; matching never relies on brand alone, because receipts shorten brand names.
6d. Purchase time (decided 10 Dec 2026). The reading also returns the time printed on the receipt (HH:MM, as printed, no time zone). It can be corrected on the review screen like the date, is shown on the saved receipt, and is sent to OndeVai, which checks the purchase came after the request was accepted. When no time can be read the field is empty and marked to check.
7. Each item is given a category from the group's list. Categories are at the level of the product type (Cola, Orange juice, Apple juice, Milk, Oat milk), never a shop aisle (Soft drinks, Dairy) and never a brand or pack size, because the sharing rule is set per category and products one person buys only for themselves need their own category. If none fits, the reading step may propose a new category name. A proposed category is created only when the receipt is saved; saving counts as confirming it. After that it is reused for later receipts. If the reading step cannot choose, the item is unsorted.
8. The review screen shows the sum check: items total against printed total, and the difference if they do not match. The user can edit names, prices and the total. A receipt is saved only when its items add up to the printed total exactly, in cents; a receipt with no total cannot be saved either, since there is nothing to check against. Until it is corrected the receipt stays in the list as "Review and save" with its photo, and is not part of the period's accounts. The same check is applied by the API. (Changed 16 Nov 2026 from "the screen shows the difference and the person decides": a difference means a number was read wrong, and a wrong number would be split between people. Every receipt tested so far adds up; a receipt that correctly does not add up will be handled when one is found.) Lines matched to OndeVai requests (rule 32) count in the sum check together with the group's lines (added 10 Dec 2026).
8b. Corrections to a receipt in review are kept as they are made, on the receipt itself, so leaving the screen never loses them: the same corrections come back on any device, with the prices already checked no longer marked. They are not in the group's accounts until the receipt is saved, and only the person who scanned it can make or see them (rule 4). An empty price is kept as empty (added 16 Nov 2026, because rule 8 now means a receipt may need several goes before it can be saved).
8a. The reading never makes up a number (added 10 Nov 2026, found by a beta tester on a faded receipt). For each price, the total and the date it says whether it was unsure; a price it cannot read is left empty. The review screen marks unsure values in orange with a notice at the top, shows empty prices as empty, and when exactly one price is in doubt and the total is known, offers the price that makes the items match the total, which the person can use. Saving is blocked while a price is empty, and by rule 8 while the items do not add up to the total.
8c. Splitting a line (decided 10 Dec 2026). On the review screen, the person who scanned the receipt (rule 4) can split a line whose unit is "each" and whose quantity is a whole number above 1 into two lines ("How many go to a new line?"). Each part gets its own category and follows its own rule. The parts' prices add up to the original line price exactly: each part gets quantity times unit price, and any difference from an offer is divided with the largest remainder method (rule 15). A discount on the line (information only, rule 6) is divided across the parts in proportion to their prices. Lines in "kg" cannot be split, because the quantity is a weight. After saving, lines cannot be split. The split shows in each part's history ("Split from 3 x Arroz agulha by Ana", rule 14). The sum check is unaffected, because a split never changes the total.
9. Saving is never blocked by unsorted items (US5).
9a. In this version a receipt has one photo. Once it is saved into the ledger, no photos can be added or removed. Receipts made of several photos are not in the current scope (section 7) and may come in a future version (section 8b).
9b. A receipt that is not saved yet can be deleted with its photo, after a confirm step. A saved receipt cannot be deleted.
9c. The reading step also returns the receipt's own number (document or transaction number, not a tax number). A receipt with the same store and receipt number as a saved receipt in the group cannot be saved. Otherwise, a receipt with the same store, date and total as a saved one shows a warning, even when the receipt numbers differ (a number can be misread or cropped), and the person can delete it or save it anyway. Store names are compared without accents, capitals or punctuation.
10. If reading fails, the receipt is kept with its photos and status "failed", and the user can retry. A reading cut off by the server time limit (still "reading" 90 seconds after it started) is shown as failed, with Retry (fixed 10 Nov 2026).
10a. Readings are limited per person (decided 10 Nov 2026): 20 a day by the device's date, Retry included, and one at a time. Over a limit the screen says why and nothing is sent to Gemini. When Gemini's own quota or spend cap is reached, the screen says reading is busy and to try again in a minute. Deleting receipts does not give more readings. Guest readings (rule 41) count per helper email, and all guest readings together count toward a daily total of 100 per partner key (added 10 Dec 2026).

**Sharing**
11. A category's rule is one of: Everyone equal (split between everyone who was a member on the day the item was bought, rule 2d); Whoever paid (the receipt's payer carries the item, so it moves no money, for example each person's own chocolate bars); One person (always the same member); Custom (chosen members and percentages totalling exactly 100%).
12. A category with no rule is not split. Its items are treated like unsorted items: left out of the balance and flagged as needing a rule. One "needs sorting" flag on the Categories tab and a line on Home show how many items are unsorted or without a rule, whenever there is at least one; any member can set the rule.
13. Any member can change a saved item's category while its period is open. After saving, the item's name and price cannot change. An item always follows its category's rule; there are no per item splits. A line can be divided into separate items by quantity before saving (rule 8c, added 10 Dec 2026); each part follows its own category.
13a. A rule change applies to every item in that category in the open period, including items already added. It also moves a closed period that not everyone has agreed yet (rule 22). Periods everyone has agreed are frozen and do not change (rule 22a).
14. Every change to an item is logged with who made it and when, and shown on the item (US4).
14a. Any member can create a category or change its rule. Every creation and rule change is logged with who made it and when. All members can see this history from the Categories screen. (Notifications about these changes are for a later version.)
15. Shares are calculated in cents. Rounding uses the largest remainder method, so the shares of an item always add up to its price exactly.

**Balance**
16. For each sorted item, every sharer other than the payer owes the payer their share. Debts between two people are netted, giving at most one line per pair: "Rui owes Ana 18,40".
17. Unsorted items, and items in categories without a rule, are not in the balance. The balance screen shows how many there are.
17a. The Balance tab opens on the open period. A closed period that still needs agreement is shown as one card linking to it. Below it, every past period is listed with the reader's amount and status (rule 23a; added 10 Nov 2026, replacing the Assignment 1 decision to leave the list out of version 1).

**Periods and closing**
18. The group chooses the close rule: last day of the month, a day of the month (1 to 28), or a day of the week. Any member can change it on the Group screen. Decided 10 Nov 2026: the change applies now; the open period ends on the new rule's first close date from today (today counts, never a date in the past), and later periods follow the rule. The screen shows the new end date before saving, and who last changed the setting and when.
19. A period runs from its start date to its end date inclusive. After the end date passes, it closes and the next period opens the following day (US6). Closing is checked whenever group data is loaded, using the device's date (rule 2c). Periods in which nobody used the app are skipped.
19a. A period is named from its dates (decided 10 Nov 2026): a period that is exactly one calendar month by the month ("October"), any other period by its range ("4–10 Nov", "11 Oct – 10 Nov"), with the year when it is not the current year. The name is used everywhere a period is shown.
20. A closed period takes no new receipts and no edits, with two exceptions: its unsorted items can be given a category (any member) or removed (only the person who paid for that receipt; logged), and rules can be set for categories that have none (US7).
21. The Agree button for a period is active only when that period has no unsorted items and every category used in it has a rule (US7).
21a. Agree is also closed while any receipt in the period is still in review, so no period is agreed without the money it holds (added 16 Nov 2026). The period screen lists them; the person who scanned each one saves it or deletes it. A receipt whose photo never finished uploading is left out, since nobody can see it to act on it. No new receipt can enter a closed period (rule 20), so once they are all saved the period is complete.
22. Each member agrees to their own amount. Until everyone has agreed, the period's amounts follow the current rules, and any change that can move them (sorting or removing a leftover item, setting or changing a rule) clears all agreements for the period (US8).
22a. Settling has two stages (agreed 10 Nov 2026). Stage 1: when the last member agrees, the period's amounts are frozen; later rule changes do not touch it. Stage 2: when every amount owed is confirmed paid (rule 25), the period is settled and read only.
23. The next period opens on time whether or not anyone agreed.
23a. Every period, open or closed, has a breakdown a member can check before agreeing (approved design 10 Nov 2026): for each category, the person's share as the main figure, how many times it was bought and the total, and how it was split in words; each purchase and who paid it on tap; and totals (paid, share, owed) that match the period's amount. Any member's statement can be viewed. The Balance tab lists all past periods with the reader's amount and status.

**Payments**
24. The person who paid records a payment against a ledger: who paid, who received, amount, date. Decided 10 Nov 2026: only the payer records, from the agreed period's screen, on their own line ("You owe Rui"); the person paid confirms. Accepted weakness: if the payer never records, the person owed cannot mark it paid. Payments can be recorded only once everyone has agreed the period (stage 1, rule 22a) and until it is settled; one payment covers one period; part payments are allowed, but a payment can never be more than is left for that pair in that period after payments already waiting; the date cannot be in the future.
25. It shows as paid only after the other person confirms it (US9). Until then it shows as waiting. A confirmed payment reduces what is owed between those two people in that ledger. While it is waiting, the payer can cancel it and the person paid can decline it; a cancelled or declined payment stops counting but stays in the history marked as such, and a declined one shows on the period's line until the payer records again; a confirmed payment cannot change. When confirmed payments cover every amount owed in a period, the period is settled (rule 22a). A period agreed with nothing owed is settled at once.
26. The payment screen shows the history and a total per pair for the current year. Payments waiting for the reader to confirm are listed first. The period screen shows confirmed and left on each amount.

**OndeVai integration (Assignment 3, decided 10 Dec 2026)**
Distill and OndeVai stay separate products and use each other through REST APIs. Every field, endpoint and error code is set by the shared API contract (`docs/API_CONTRACT.md`, a copy of the markdown file both sides keep; the Google Doc is no longer used); these rules set what Distill does and shows. Full reasoning: `docs/features/ondevai-integration.md`. Use case 1: a Distill member who has accepted a neighbour's list on OndeVai scans the receipt in Distill. Use case 2: an OndeVai helper without Distill uploads the receipt through a guest session in Distill.
27. A user connects their Distill account to one OndeVai account from the OndeVai section of the Group screen. The connection belongs to the user, not to a group. Distill opens OndeVai's connect page; the user signs in to OndeVai if needed and confirms; OndeVai returns a one-time code, which Distill exchanges for the connection. No email is sent: signing in to OndeVai proves the account is theirs. Distill stores the OndeVai email, first name, connection id and the date connected.
28. One Distill account connects to one OndeVai account. Connecting again replaces the old connection.
29. Disconnect in Distill removes the connection on both sides. If the user disconnects in OndeVai instead, Distill learns it on its next call, removes its copy and shows "Reconnect OndeVai". Receipts already sent are not changed.
30. When a member scans a receipt, Distill asks "Is this receipt for OndeVai?" while it is read, only when the member is connected, the group's currency is EUR (OndeVai works in euros, rule 2b), and OndeVai returns at least one request the member has accepted. Otherwise nothing changes. No: the receipt continues as before. Yes: the member picks which accepted requests the receipt covers, one or more. If OndeVai does not answer, the screen says so, with Try again and Continue without OndeVai.
31. For the chosen requests, Distill matches receipt lines to list items. The model decides which line corresponds to which item; code does the counting (the list asks for 2, the receipt has 3: 2 go to the neighbour, 1 stays, with the line split as in rule 8c). Each line, or part of a split line, goes to at most one request. A line the model cannot place for certain is marked for the member to confirm, and saving is blocked until every one is confirmed. A different brand on an "only this brand" item stays with the household and the item is sent as skipped. A list item with no matching line is sent as skipped; a matched item is bought, or alternative when another brand was taken where the list allows it.
32. Lines matched to a request are marked "For Joana (OndeVai)" on the review screen. They have no category, are not split, and are not in the balance or the period's accounts. They count in the sum check (rule 8).
32a. Distill sends the store name as printed on the receipt (or none) for OndeVai to show the requester, who checks the store. Neither app compares it with a list of stores, because receipts print branch names in different places and forms (agreed with OndeVai, contract 0.5, 10 Dec 2026).
33. Saving saves the group's lines at once; Distill then sends each request's lines to OndeVai. The save never waits for OndeVai. While sending the screen shows "Sending to OndeVai…" and keeps trying for about 90 seconds if OndeVai is waking up. If it still fails, the receipt shows "Waiting to send to OndeVai" with Send again, and Distill tries again whenever the member opens the receipt. A retry is the same send (same send id), so OndeVai never records it twice.
34. When OndeVai refuses: failed checks (bought before the request was accepted, date or time missing, and similar) show "Not accepted by OndeVai" with its reason, and the receipt cannot be corrected because it is saved; a cancelled or expired request shows "Joana's request was cancelled on OndeVai. These lines weren't sent."; a request already delivered shows "Send to OndeVai before marking it delivered." In each case the member can Move to household (rule 35).
35. Only the person who scanned the receipt can move OndeVai lines back into the group's split, while the period is open. The lines then take categories like any other line (the reading's proposal, or unsorted). The move is logged on each line (rule 14).
36. The saved receipt shows the OndeVai lines in their own block, with the send status (Sent, Waiting to send, Not accepted) and the request's status read from OndeVai (bought, delivered, repaid).
37. Only lines matched to a request are ever sent to OndeVai. The household's own lines, categories, members and balances are never sent.
38. A guest session is created only through Distill's API, called by OndeVai with its partner key when a helper taps "Upload receipt"; OndeVai redirects the helper straight to the link. There is no Google sign in and no Distill account.
39. The link works once and expires after 2 minutes if never opened. Once opened, the helper has 10 minutes to scan, check and send; the screen shows the time left and warns at 5 minutes. A Send tapped before the limit completes. When time runs out the session ends and everything is deleted (photo, reading, corrections); the helper starts again from OndeVai.
40. A session covers every request OndeVai includes (at most 10, contract 0.6; a session with more is refused), so one receipt can be matched against several neighbours' lists. A new session for the same helper email closes the old one.
41. A guest reading counts toward the 20 readings a day (rule 10a) per helper email, and all guest readings together count toward 100 a day per partner key. Both are checked when OndeVai asks for the session, before the redirect. A retry after expiry uses another reading.
42. The guest screen has four states: scan (Take photo, timer, the requests covered); review (read lines with matches to confirm; store, date and time editable; no categories); sent ("Sent, returning to OndeVai"); time's up ("Go back to OndeVai and tap Upload again"). The review state reuses the review form in a guest mode.
43. Send uses the same call as rule 33. If OndeVai refuses with failed checks, the guest sees the reason and can correct a misread date or time and send again within the 10 minutes. Distill then redirects back to OndeVai with the session id and the result (sent, expired, cancelled, not accepted).
44. After a successful send the photo is deleted at once. Distill keeps the matched lines, store, date, time, total and send id for 90 days, so the same receipt cannot complete another request and OndeVai can look up a request's lines by its code. Lines not sent to a request are not kept.
45. Guest receipts and lines are stored apart from group receipts and never appear in any group, period, balance or history.

## 5. Screens

All screens are designed at phone width first. On a laptop or desktop (1024 px and up) the same screens are shown in a phone-sized frame with a short panel beside it saying what Distill is and how to open it on a phone (added 21 Nov 2026); there are no separate laptop layouts. Bottom tab bar on every screen inside a group: Receipts, Categories, Balance. Sign in, New group and Join lead to Home. Home sits outside the tabs; on the first screen of each tab, tapping the Distill mark at the top left goes back to Home.

| # | Screen | Route | Stories |
|---|---|---|---|
| 0 | Sign in with Google | /login | US1 |
| 0a | Start: create a group or join one (first sign in, no group yet) | /start | US1 |
| 0d | Your groups: every group the user is in, Create a group, signed in account and Sign out | /groups | US1 |
| 0f | Group (called Invite people until 10 Nov 2026): members with name and Google email, invite link (hidden from people who left), your name in Distill, when accounts close, Leave and Remove, Sign out; OndeVai section: Connect OndeVai, or "Connected to OndeVai as …" with Disconnect, or Reconnect (rules 27 to 29, added 10 Dec 2026) | /groups/[id]/invite | US1, US6 |
| 0g | Connect OndeVai callback: exchanges the one-time code, returns to the Group screen with a confirmation or an error (rule 27) | /connect/ondevai/callback | none |
| 0e | Leave group and Remove member: confirmation panels on the Group screen | /groups/[id]/invite | US1 |
| 0b | Join a group from an invite link | /join/[token] | US1 |
| 0c | Home: landing page outside the tabs, three sections stacked dark to light: Receipts (scan), Categories (what needs a rule), Balance (the most pressing thing waiting in Balance: confirm a payment from someone, a declined payment, a closed period to agree, a payment to record; only otherwise when the open period closes; no amounts, decided 10 Nov 2026). Each shows a live one line status and opens its tab. Drawn stick figures with motion, no photos | /groups/[id] | US1 to US9 |
| 1 | New group: name, members by invite link, close rule, currency | /groups/new | US1, US6 |
| 2 | Receipts: take a photo, choose a file (the person scanning is the payer, rule 4), recent receipts with status; "Is this receipt for OndeVai?" and the request picker while the receipt is read (rule 30) | /groups/[id]/receipts | US2 |
| 2a | Receipt photos: one or more sections, reorder, retake | /groups/[id]/receipts/capture | US2 |
| 3 | Review receipt: header, items with price, category and who shares, sum check, save; quantity, unit price, Split (8c), purchase time (6d), "For Joana (OndeVai)" lines and matches to confirm (31, 32) | /groups/[id]/receipts/[receiptId] | US2, US4, US5 |
| 3a | Saved receipt: OndeVai block with send status, request status, Send again and Move to household (rules 33 to 36) | /groups/[id]/receipts/[receiptId] | none |
| 4 | Categories and sharing rules, needs sorting flag, Add category | /groups/[id]/categories | US3 |
| 4a | Sharing rule editor for one category | /groups/[id]/categories/[categoryId] | US3 |
| 4b | Needs sorting: unsorted items and categories without a rule | /groups/[id]/categories/sort | US5, US7 |
| 4c | Category history: who created or changed which rule, and when | /groups/[id]/categories/history | US3 |
| 5 | Balance: open period balance; card for a closed period to agree; past periods list | /groups/[id]/balance | US6, US7, US8 |
| 5a | Period: breakdown by category per person, leftovers to sort, amounts, Agree, and once agreed, payments per line | /groups/[id]/balance/[ledgerId] | US7, US8, US9 |
| 6 | Payments: waiting for you (confirm, decline), history, yearly total. Recording is on the agreed period screen (5a) | /groups/[id]/balance/payments | US9 |
| 7 | Privacy and Terms, public (rule 1b); Privacy says what is shared with OndeVai (rule 37) | /privacy, /terms | none |
| 8 | Guest receipt for OndeVai helpers: scan, review, sent, time's up (rules 38 to 45) | /guest/[token] | none |

Every form shows validation errors next to the field. Every screen has a loading state and an error state with a retry.

## 6. Build order

Each step works end to end, with tests, before the next starts. A step is done only when Maduabuchi has approved its screens against the approved design and the Assignment 1 wireframes, and the LLM design check (hierarchy, contrast, spacing, consistency, accessibility, phone fit) has been run on them.

| Step | Content | Target date | Status on 10 Nov 2026 |
|---|---|---|---|
| 0 | Repo, Supabase project, migrations for all tables, Google sign in set up, keep alive job, empty app deployed to Vercel | 27 Oct | Done 1 Nov |
| 0b | UI design: approved 3 Nov. Design canvas "Distill screens", page v2 (colour journeys: Receipts dark, Categories orange, Balance white) is the reference | 3 Nov | Approved 3 Nov |
| 1 | US1: sign in, create group, invite link, join | 29 Oct | Passed 7 Nov; joining from a second account checked 9 Nov |
| 2 | US2 and US5 with one photo: capture, reading, review, save, unsorted items | 1 Nov | Passed 9 Nov |
| 3 | US3 and US4: categories, rules, item changes and change log; open period balance | 3 Nov | Passed 10 Nov |
| 4 | Multi photo receipts (section 7). Moved after steps 5 to 7 on 10 Nov; built only if time is left | 4 Nov | Not built. Taken out of the current scope on 22 Nov; may be included in a future version (section 8b) |
| 5 | US6, US7, US8: close rule, closing, sorting leftovers, agree | 6 Nov | Built 10 Nov; tested by hand with step 6, no separate pass recorded |
| 6 | US9: payments | 8 Nov | Passed 10 Nov |
| 7 | Remaining tests, UX review by the LLM against the Assignment 1 mockups, manual check of every screen, privacy page and Google sign in published (out of testing mode), data tables PDF, screenshots, demo script and rehearsal | 9 to 15 Nov | In progress. Done: Privacy and Terms, Google sign in published and out of testing mode (by Maduabuchi, Nov 2026, so anyone can sign in), stuck readings, reading limits, receipts must add up (rule 8), corrections kept (8b), Agree waits for every receipt (21a). Left: redesign of Sign in, the Group screen and the Receipts tab (raised 16 Nov: too plain for people outside the group, and the Group screen does not match the other screens; mockups made, waiting on feedback, then build), demo data, signed in tests, design review, screen check, data tables PDF, screenshots, demo script and rehearsal |
| A3-1 | Assignment 3: SPEC change for the OndeVai integration and item quantities | 10 Dec | Approved 10 Dec |
| A3-2 | Data model: quantity, unit, unit price, brand, split origin and OndeVai assignment on items; purchase time; connections, sends, guest sessions, guest receipts | 11 Dec | Done 10 Dec (migration 0018) |
| A3-3 | Reading returns quantity, unit, unit price, brand and purchase time (6c, 6d) | 11 Dec | Done 10 Dec; checked by hand on the live app 10 Dec (real receipt read as CONTINENTE V NV GAIA); store check dropped by agreement with OndeVai (rule 32a) |
| A3-4 | Review: quantity on each line and Split (8c); visible date and time fields (6d) | 12 Dec | Done 10 Dec; checked by hand on the live app |
| A3-5 | Matcher: model pairs lines with list items, code counts (31) | 13 Dec | Built 10 Dec, unit tested on OndeVai's demo lists; model pairing checked live with real receipts 12 and 15 Dec |
| A3-6 | Shared contract example JSON files, agreed with OndeVai | 13 Dec | Dropped 11 Dec by Maduabuchi: tested against OndeVai on the live app instead. The send body was checked against the contract's 3.2 example in unit tests. OndeVai's files were copied to `docs/contract-examples` on 23 Dec for reference |
| A3-7 | Connect OndeVai (27 to 29) | 14 Dec | Done. Checked by hand on the live app 11 Dec with OndeVai's demo account: connect, cancel and disconnect from Distill work. A disconnect made in OndeVai now shows on the Group screen when it opens (13 Dec, agreed with OndeVai). Open: connecting a second OndeVai account without disconnecting first (rule 28), the one failed test of 15 Dec |
| A3-8 | Use case 1 end to end (30 to 37) | 15 Dec | Done. Checked by hand on the live app 12 Dec with OndeVai: a receipt all for Pedro's request sent and followed through bought, delivered and repaid; a mixed receipt sent one line to Pedro while the household's lines kept their categories and stayed in Categories and Balance, without Pedro's line. The remaining cases were part of the joint test with OndeVai on the live apps 15 Dec (`docs/A3_LIVE_CHECKS.md`) |
| A3-9 | Distill endpoints: GET /requests/{code}/lines, POST /guest-sessions | 15 Dec | Built 12 Dec; checked on a scratch database. Needs DISTILL_INBOUND_KEY on Vercel and the key sent to OndeVai. The link leads to the guest screen of step A3-10 |
| A3-10 | Guest screen (38 to 45) | 16 Dec | Built 12 Dec; checked on a scratch database with fake Gemini, storage and OndeVai. Checked in the joint test with OndeVai on the live apps 15 Dec (`docs/A3_LIVE_CHECKS.md`) |
| A3-11 | Contract, integration and end to end tests on the live apps, including OndeVai down | 17 Dec | Built 13 Dec: 15 integration tests (both use cases, OndeVai asleep, down, wrong key, refusals, disconnect, time running out) against a scratch database with fakes; live checks recorded in docs/A3_LIVE_CHECKS.md. Joint test 15 Dec: 45 manual tests, 44 passed, 1 failed (rule 28). Distill's tests do not read the shared contract example files (A3-6) |

## 7. Change from the approved specification

Multi photo receipts (proposed 25 Oct 2026, not built): a receipt made of one or more photos taken in sections, read together as one receipt, because a long receipt in one photo is too small to read. Decided 22 Nov 2026: multi photo receipts are not within the current scope and may be included in a future version of the app (section 8b). In this version a receipt has one photo (rule 9a). The proposal is kept in `docs/features/multi-photo-receipt.md`.

Category rules (agreed 2 Nov 2026): the approved specification split a category with no rule evenly between everyone. Now a category with no rule is not split; its items count as unsorted until someone sets a rule, and the period cannot be agreed until every category used in it has one. Reason: an even split hides the missing decision, and the period should not settle on a guess. Category creation and rule changes are also logged and visible to every member.

Assignment 3, integration with OndeVai (approved 10 Dec 2026): Distill and OndeVai, a classmate's app where neighbours bring along groceries for others, are integrated through REST APIs in both directions. One receipt can now hold the household's shopping and a neighbour's; matched lines go to OndeVai as a checked repayment and the rest is split as before (rules 27 to 45). Items gained quantity, unit price and brand, and a line can be split by quantity (6c, 8c), which also helps households where units of one line belong to different people. Considered and dropped: linking a Distill household as a private OndeVai group (housemates already message each other; most expensive part to build) and a separate upload screen inside OndeVai (replaced by the guest session in Distill). Full reasoning in `docs/features/ondevai-integration.md`.

Other changes, 6 to 10 Nov 2026 (each is in section 4 with its date):

| Change | Rules | Reason |
|---|---|---|
| A group has a currency, chosen once, display only | 2b | The app will be used outside Europe (US, Canada, Nigeria) |
| Dates follow the device's local date | 2c | Keeps late night receipts in the right period without storing time zones |
| The person scanning is always the payer | 4 | Nobody can record a purchase as someone else's |
| A receipt is saved only when its items add up to the printed total (16 Nov) | 8 | A misread number must be corrected before it is split between people |
| Corrections to a receipt in review are kept as they are made (16 Nov) | 8b | Rule 8 can take several goes; the work must survive leaving the screen |
| Agree is closed while a receipt in the period is still in review (16 Nov) | 21a | A period must not be agreed without the money an unsaved receipt holds |
| New rule kind "Whoever paid" | 11 | Each person pays for their own items without a rule per person |
| Item discounts are information only; tax inside prices is not added again; tax on top is spread over the items | 6, 6a, 6b | The split stays the same however the shop prints the receipt |
| The reading never makes up a number | 8a | A faded receipt produced an invented price |
| Duplicate receipts blocked or warned | 9c | Moved from "should have" into this MVP after a receipt was saved twice |
| Limit of 20 readings a day per person | 10a | Protects the Gemini quota and bill |
| Several groups per user; leaving and removing members; splits by purchase day | 2d, 2e, 3b | People live in more than one sharing group and groups change |
| Past periods listed, with a breakdown by category before agreeing | 17a, 23a | A member could not see where an amount came from |
| Two stage settling: frozen when all agree, settled when all paid | 22a | Agreed amounts must not move when rules change later |
| Changing the close date applies now; periods named by their dates | 18, 19a | A group could not close the current period early; weekly periods share a month |
| Sign out, account chooser, Privacy and Terms | 1a, 1b | Needed for real use with more than one Google account and for Google sign in out of testing mode |

## 8. Demo data

Group "Rua das Flores 12" with members Ana, Rui and Sam. A seed script loads categories with rules, a closed period with receipts, and one pending payment, so the demo can show every story in 5 minutes.

## 8b. Later versions (roadmap, not in this MVP)

- Multi photo receipts: a long receipt photographed in sections and read as one receipt (`docs/features/multi-photo-receipt.md`). Taken out of the current scope on 22 Nov 2026.
- Home section order per person: each member can reorder the three Home sections to put what matters to them first. For now the order is fixed: Receipts, Categories, Balance.
- Notifications when a category is created or its rule changes.
- Whole-receipt discounts (vouchers, coupons on the total) spread across the items or shared by rule. Until then they are a negative line (rule 6).
- Rename or merge categories, spending by category, close date reminder, export of the payment record.
- Portuguese version (European Portuguese), after the 23 Nov submission: all interface text moved into English and Portuguese dictionaries (a translation library needs approval as a new dependency), language from the phone with a switch on the Group screen, category names in the group's language (likely chosen when the group is created), Privacy and Terms translated with care, and a review by a native speaker. Raised 21 Nov 2026 to test interest in Portugal.
- Laptop layouts that use the full width (for example the receipt list beside the open receipt). For now laptops get the phone frame.
- Reading: start with a cheaper model and move to a more capable one when a reading fails. For now one model (`gemini-3.5-flash-lite`, ARCHITECTURE.md).

## 9. Open questions

None at present.
