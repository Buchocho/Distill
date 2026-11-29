# Distill: signed in end to end checklist

Author: Maduabuchi Ogugua Dibiaezue
Last updated: 29 Nov 2026 (alpha tester results added)

This is the checklist alpha testers work through on the deployed app while signed in. It covers what the automated end to end tests in `tests/e2e` do not cover yet: those only check signed out access. Each check names the user story and the SPEC.md rule it confirms, so a result here can be traced back to the requirement (see `docs/BUSINESS_RULES.md` for the files that enforce each rule).

Each check is written so it can later become a Playwright test in `tests/e2e`. Accounts: A creates the group, B joins by link, C is a third Google account used for the joining, leaving and access checks. Pending means no result is recorded yet.

## Sign in and access

| ID | What to do | Expected | Rule | Result |
|---|---|---|---|---|
| E-00-01 | Sign in as A with Google | Google account chooser appears; A arrives at Start (no group yet) | 1, 1a, 3a | Pass (7 Nov, step 1) |
| E-00-02 | Change A's display name on the Group screen, sign out and back in | The chosen name stays; the Google name does not overwrite it | 1 | Pass (9 Nov, step 2) |
| E-00-03 | Sign out on one device while signed in on another | Only that device is signed out | 1a | Fail (29 Nov) |
| E-00-04 | As C (not a member), open the address of A's group | Not found; no group data shown | US1, 2 | Pending |
| E-00-05 | As C, call `GET /api/v1/groups/<A's group id>` | Refused; no group data returned | US1, 2 | Pending |
| E-00-06 | Open the app on a laptop (laptop) | The app shows in a phone frame with the panel beside it | Step 7 | Pending |
| E-00-07 | Open the app in a browser tab, on a phone and a laptop | The tab shows the Distill icon | Step 7 | Fail (29 Nov): no Distill favicon yet; the tab shows the default icon from the project setup |

## US1: create a group and invite by link

| ID | What to do | Expected | Rule | Result |
|---|---|---|---|---|
| E-01-01 | As A, create a group with a name, close rule and currency | Group opens on Home; A is a member; first period starts on the device's date | 2, 2b, 2c | Pass (7 Nov, step 1) |
| E-01-02 | Try to change the group's currency afterwards | Not possible anywhere in the app | 2b | Pending |
| E-01-03 | As B, open A's invite link and sign in | B joins and lands in the group | 2 | Pass (9 Nov) |
| E-01-04 | As A and B, open the Group screen | Both see each other's name and Google email | 2a | Pass (29 Nov) |
| E-01-05 | As A, add a receipt; as B, open Receipts | B sees the same receipt and amounts as A | US1 | Pass (10 Nov, step 3) |
| E-01-06 | As B, join a second group | After sign in B sees Your groups; tapping the group name on Home switches group | 3b | Pass (29 Nov) |

## US2: scan a receipt

| ID | What to do | Expected | Rule | Result |
|---|---|---|---|---|
| E-02-01 | As A, take a photo of a clear receipt | Reading finishes; store, date, total and items shown; each item has a price | 6 | Pass (9 Nov, step 2) |
| E-02-02 | Check the categories given | Product type level (Milk, Oat milk), not aisles or brands | 7 | Pass (9 Nov, step 2) |
| E-02-03 | Check an item with a discount | The price shown is what was paid; the discount is shown for information only | 6 | Pass (9 Nov, step 2) |
| E-02-04 | Change one price so the items no longer add up, then try to save | Save is blocked; the difference is shown | 8 | Pending |
| E-02-05 | Leave the review screen mid correction, open the receipt on another device | The corrections are still there | 8b | Pending |
| E-02-06 | Correct the price so items match the total, then save | Receipt saves and appears in the period's accounts | 8 | Pending |
| E-02-07 | Scan a receipt with tax added on top (if available) | Tax is spread over the items; each item shows "Includes x tax" | 6b | Pending |
| E-02-08 | Scan a receipt with tax already inside the prices (if available) | Tax shown as "already in these prices"; not added again | 6a | Pending |
| E-02-09 | Save the same receipt twice | Same store and number: blocked. Same store, date and total: warning | 9c | Pass (9 Nov, step 2) |
| E-02-10 | As B, open a receipt A has not saved yet | B cannot review, save or delete it | 4 | Pending |
| E-02-11 | As A, delete an unsaved receipt; try to delete a saved one | Unsaved: deleted after a confirm step. Saved: no delete option | 9b | Pass for unsaved receipts (9 Nov, step 2) |
| E-02-12 | Upload a blurred photo or a non receipt | Reading fails or flags unsure values; Retry offered; no number made up | 8a, 10 | Pending |

## US3: a sharing rule per category

| ID | What to do | Expected | Rule | Result |
|---|---|---|---|---|
| E-03-01 | Set a category to Everyone equal | Its items split equally between members on the purchase day | 11, 2d | Pass (10 Nov, step 3) |
| E-03-02 | Set a category to Whoever paid | Its items move no money | 11 | Pass (10 Nov, step 3) |
| E-03-03 | Set a category to One person (B) | B carries the whole item | 11 | Pending |
| E-03-04 | Set a Custom rule that totals 90%, then 100% | 90%: refused. 100%: saved | 11 | Pending |
| E-03-05 | Change a rule with items already in the open period | The open period's balance updates for those items | 13a | Pending |
| E-03-06 | Open the category history | Each rule change shows who made it and when | 14a | Pass (10 Nov, step 3) |

## US4: see and change how an item is shared

| ID | What to do | Expected | Rule | Result |
|---|---|---|---|---|
| E-04-01 | As B, change the category of an item A saved | Allowed; the item follows the new category's rule | 13 | Pass (10 Nov, step 3) |
| E-04-02 | As A, open that item | The change shows with B's name and the time | 14 | Pass (10 Nov, step 3) |
| E-04-03 | Try to change a saved item's name or price | Not possible | 13 | Pending |

## US5: skip an item with no category

| ID | What to do | Expected | Rule | Result |
|---|---|---|---|---|
| E-05-01 | Leave one item unsorted and save | The receipt saves | 9 | Pass (9 Nov, step 2) |
| E-05-02 | Open Categories and Home | Needs sorting flag and Home line show the count | 12 | Pass (10 Nov, step 3) |
| E-05-03 | Open Balance | The unsorted item is not in the balance; the count is shown | 17 | Pending |

## US6: choose when accounts close

| ID | What to do | Expected | Rule | Result |
|---|---|---|---|---|
| E-06-01 | Change the close rule on the Group screen | New end date shown before saving; who changed it and when shown after | 18 | Pass (29 Nov) |
| E-06-02 | Set a weekly close and wait until after the end date | The period closes; the next opens the following day | 19, 23 | Pass (29 Nov) |
| E-06-03 | Try to add a receipt to the closed period | It goes into the new open period instead | 5, 20 | Pending |
| E-06-04 | Check the period's name | Named by month or date range | 19a | Pass (29 Nov) |

## US7: sort or delete leftovers at the close

| ID | What to do | Expected | Rule | Result |
|---|---|---|---|---|
| E-07-01 | Open a closed period with an unsorted item | Agree is closed; the reason is shown | 21 | Pass (29 Nov) |
| E-07-02 | As B, give the unsorted item a category | Allowed in the closed period | 20 | Pending |
| E-07-03 | As B, try to remove an item A paid for | Not allowed; only the payer can remove it | 20 | Pending |
| E-07-04 | Leave a receipt in review in the closed period | Agree stays closed until it is saved or deleted | 21a | Pending |
| E-07-05 | Leave a category without a rule in the period | Agree stays closed until a rule is set | 21 | Pending |

## US8: agree on one amount

| ID | What to do | Expected | Rule | Result |
|---|---|---|---|---|
| E-08-01 | As A, open the breakdown before agreeing | Per category share, purchases and totals that match the period's amount | 23a | Pass (29 Nov) |
| E-08-02 | As A, agree | A shown as agreed; B waiting | 22 | Pass (29 Nov) |
| E-08-03 | Change a rule used in that period | All agreements are cleared | 22 | Pending |
| E-08-04 | As A and B, both agree | Amounts freeze; a later rule change does not touch them | 22a | Pending |
| E-08-05 | Check the next period | It opened on time whether or not anyone agreed | 23 | Pending |

## US9: record a payment confirmed by both

| ID | What to do | Expected | Rule | Result |
|---|---|---|---|---|
| E-09-01 | As B (who owes), try to record before everyone agreed | Not possible | 24 | Pending |
| E-09-02 | As B, record a payment above what is owed, or with a future date | Refused | 24 | Pass for the cap; future date not recorded (10 Nov, step 6) |
| E-09-03 | As B, record a part payment | Shown as waiting, not paid | 24, 25 | Pass (10 Nov, step 6) |
| E-09-04 | As A, decline it | Stops counting; stays in the history marked declined | 25 | Pass (10 Nov, step 6) |
| E-09-05 | As B, record again; as A, confirm | Shown as paid; what is owed goes down | 25 | Pass (10 Nov, step 6) |
| E-09-06 | Pay the rest and confirm | The period is settled and read only | 22a, 25 | Pass (10 Nov, step 6) |
| E-09-07 | Open Payments | History, waiting first, and a yearly total per pair | 26 | Pass (10 Nov, step 6) |

## Leaving, removing and rejoining

| ID | What to do | Expected | Rule | Result |
|---|---|---|---|---|
| E-10-01 | C joins, A adds a receipt, then C leaves | C is in no new splits; still owes their share from before | 2e | Pending |
| E-10-02 | As C, open the group after leaving | Can view, cannot add receipts or change categories, rules or items; no invite link | 2e | Pending |
| E-10-03 | As A, open the Group screen | Shows who left, by whom and when | 2e | Pending |
| E-10-04 | C settles everything owed | The group drops off C's list | 2e | Pending |
| E-10-05 | C rejoins with the invite link, using the same Google account | C is a current member again under the same account; listed once on the Group screen, not twice | 2e | Pending |
| E-10-06 | As C, open receipts, payments and item history from before leaving | Everything C did before leaving is still shown as C's | 2e, 14 | Pending |
| E-10-07 | C left during a period not yet agreed, then rejoins; open that period's breakdown | C still carries their share of items bought before they left | 2d, 2e | Pending |
| E-10-08 | Check items bought while C was out of the group | C has no share in them | 2d | Pending |
| E-10-09 | As A, open the Group screen after C rejoins | Still shows that C left (or was removed, and by whom) and when, and that C rejoined | 2e | Pending |
| E-10-10 | As C, add a receipt and change an item's category | Allowed again from the day C rejoined | 2e | Pending |
