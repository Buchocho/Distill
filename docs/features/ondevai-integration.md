# Distill: feature spec, OndeVai integration and item quantities (Assignment 3)

Author: Maduabuchi Ogugua Dibiaezue
Status: approved by Maduabuchi 10 Dec 2026 and applied to SPEC.md as rules 6c, 6d, 8c and 27 to 45 (section 9). The open questions in section 10 were approved with the proposed answers. DATA_MODEL.md gets the exact tables in build step A3-2. Built in steps A3-1 to A3-11 and tested with OndeVai on the live apps on 15 Dec 2026 (`docs/A3_LIVE_CHECKS.md`). Open: C2, connecting again needs a disconnect first.
Sources: the handover notes of 9 Dec 2026 (Claude Docs) and the API contract (`docs/API_CONTRACT.md`, draft 0.6; Simeon's markdown file is the one both sides work from, the Google Doc is no longer used). The contract decides every field, endpoint and error code; this spec decides what Distill does and shows.

## 1. Problem

Distill assumes every line on a receipt belongs to the group, and stores "3 x 1,50" as one line of 4,50. Both break when one receipt holds shopping for more than one party: the payer's household and a neighbour, or two people in the same flat. Assignment 3 integrates Distill with OndeVai (neighbours bring along groceries for others) so that one receipt, scanned once, is split correctly: the neighbour's lines go to OndeVai as a checked repayment, and the rest is split in Distill as before.

## 2. Two use cases

- **Use case 1, the helper uses Distill.** A Distill member who has accepted a neighbour's list on OndeVai scans the receipt in Distill. Lines that match the list are marked for the neighbour, left out of the group's split, and sent to OndeVai. The rest is split by the category rules.
- **Use case 2, the helper does not use Distill.** An OndeVai helper taps "Upload receipt" in OndeVai and is redirected into a guest session in Distill. Distill reads the receipt, matches it against the list, the helper confirms, and Distill sends the lines to OndeVai. No Distill account and no group are involved.

## 3. Rules: quantities and splitting a line (all users)

**Q1. Quantity on every line.** The reading also returns, per line, a quantity, a unit (`each` or `kg`), a unit price and the brand where it can be read. `price_cents` stays what was paid for the line and is still the only figure that is summed and split (rules 6, 8, 15). Quantity and unit price are information and the basis for splitting. When quantity times unit price does not equal the line price (an offer such as "3 for 2"), the line price wins.

**Q2. Brand.** Brand is stored when the receipt shows one, and is shown on the line. Matching never relies on brand alone, because receipts shorten brand names.

**Q3. Splitting a line.** On the review screen, the person who scanned the receipt (rule 4) can split a line whose unit is `each` and whose quantity is a whole number above 1 into two lines: "How many go to a new line?".
- Each part gets its own category and follows its own rule. There are still no splits inside an item (rule 13).
- The parts' prices add up to the original line price exactly. Each part gets quantity times unit price; any difference from an offer is divided with the largest remainder method (rule 15).
- A discount on the line (information only, rule 6) is divided across the parts in proportion to their prices.
- Lines in `kg` cannot be split: the quantity is a weight, not a count.
- After saving, lines cannot be split.
- The split shows in each part's history ("Split from 3 x Arroz agulha by Ana", rule 14).
- The sum check (rule 8) is unaffected, because a split never changes the total.

**Q4. Purchase time.** The reading also returns the time printed on the receipt (HH:MM, as printed, no time zone). It can be corrected on the review screen like the date. It is shown on the saved receipt and sent to OndeVai, which checks that the purchase came after the request was accepted. When no time can be read, the field is empty and marked to check.

## 4. Rules: connecting an OndeVai account (use case 1)

**C1. Connect once.** A user connects their Distill account to one OndeVai account from the Group screen (0f), in a section "OndeVai". The connection belongs to the user, not to a group.
- Distill opens OndeVai's connect page. The user signs in to OndeVai if needed and confirms. OndeVai sends them back with a one-time code, and Distill exchanges it for the connection (contract, "Connecting accounts").
- No email is sent. Signing in to OndeVai proves the account is theirs.
- Distill stores the OndeVai email, first name, connection id and the date connected.

**C2. One to one.** One Distill account connects to one OndeVai account. Connecting again replaces the old connection.

**C3. Disconnect.** "Disconnect" in Distill calls OndeVai and removes the connection on both sides. If the user disconnects in OndeVai instead, Distill learns it on its next call (`403 not_connected`), removes its copy and shows "Reconnect OndeVai". Receipts already sent are not changed.

## 5. Rules: a receipt for OndeVai (use case 1)

**O1. The question.** When a member scans a receipt, Distill asks "Is this receipt for OndeVai?" while the receipt is read, only when all of these hold: the member is connected, the group's currency is EUR (OndeVai works in euros, rule 2b), and OndeVai returns at least one request the member has accepted. Otherwise the question is not shown and nothing changes.
- **No:** the receipt continues as today.
- **Yes:** the member picks which accepted requests this receipt covers (one or more).
- **OndeVai does not answer** (asleep or down): the screen says so, with "Try again" and "Continue without OndeVai".

**O2. Matching.** For the chosen requests, Distill matches receipt lines to list items.
- The model decides which line corresponds to which list item. Code does the counting: the list asks for 2, the receipt has 3, so 2 go to the neighbour and 1 stays with the household, with the line split as in Q3. Matching is done this way so the counts are exact and testable.
- Each line, or part of a split line, goes to at most one request.
- A line the model cannot place for certain (two kinds of milk when the list says any brand) is marked for the member to confirm.
- A different brand on an "only this brand" item is not given to the neighbour. The line stays with the household and the item is sent as skipped.
- A list item with no matching line is sent as skipped. A matched item is bought, or alternative when another brand was taken where the list allows it.
- Saving is blocked while any match is waiting for confirmation.

**O3. Neighbour lines leave the group's split.** Lines matched to a request are marked on the review screen "For Joana (OndeVai)". They have no category, are not split, and are not in the balance or the period's accounts. They still count in the sum check (rule 8): the group's lines and the OndeVai lines together must equal the printed total.

**O4. Sending.** Saving the receipt saves the group's lines at once, as today. Distill then sends each request's lines to OndeVai. The save never waits for OndeVai.
- While sending: "Sending to OndeVai…". If OndeVai is waking up, Distill keeps trying for about 90 seconds.
- Still no answer: the receipt shows "Waiting to send to OndeVai" with "Send again", and Distill tries again whenever the member opens the receipt.
- A retry is the same send (same send id), so OndeVai never records it twice.

**O5. When OndeVai refuses.**
- Checks failed (bought before the request was accepted, date or time missing, and similar): "Not accepted by OndeVai" with OndeVai's reason. The receipt is saved, so it cannot be corrected.
- Request cancelled or expired: "Joana's request was cancelled on OndeVai. These lines weren't sent."
- Request already delivered: "Send to OndeVai before marking it delivered."
- In all three cases the member can tap "Move to household" (O6).

**O6. Move to household.** Only the person who scanned the receipt can move OndeVai lines back into the group's split, while the period is open. The lines then take categories like any other line: the reading's proposal, or unsorted. The move is logged on each line (rule 14).

**O7. Status from OndeVai.** The saved receipt shows the OndeVai lines in their own block, with the send status (Sent, Waiting to send, Not accepted) and the request's status read from OndeVai (bought, delivered, repaid).

**O8. Privacy.** Only lines matched to a request are ever sent to OndeVai. The household's own lines, its categories, members and balances are never sent. Rule 1b's Privacy page is updated to say what is shared with OndeVai and when.

## 6. Rules: guest sessions (use case 2)

**G1. Started only by OndeVai.** A guest session is created only through Distill's API (`POST /guest-sessions`), called by OndeVai with its partner key when a helper taps "Upload receipt". OndeVai redirects the helper straight to the link. There is no Google sign in and no Distill account.

**G2. Time limits.**
- The link works once, and expires after 2 minutes if it is never opened.
- Once opened, the helper has 10 minutes to scan, check and send. The screen shows the time left and warns at 5 minutes.
- A Send tapped before the limit completes even if it finishes a few seconds after.
- When time runs out, the session ends and everything is deleted: photo, reading and corrections. The helper starts again from OndeVai.

**G3. One session per helper, several requests.** A session covers every request OndeVai includes, so one receipt can be matched against several neighbours' lists. Creating a new session for the same helper email closes the old one.

**G4. Reading limits.** A guest reading counts toward the 20 readings a day (rule 10a), counted per helper email. All guest readings together also count toward a daily total per partner key (number to agree). Both are checked when OndeVai asks for the session, before the redirect. A retry after expiry uses another reading.

**G5. What the guest sees.** One screen in four states: scan (Take photo, timer, the requests covered); review (read lines with matches to confirm, store, date and time editable; no categories); sent ("Sent, returning to OndeVai"); time's up ("Go back to OndeVai and tap Upload again"). The review state reuses the review form in a guest mode.

**G6. Sending and refusals.** Send uses the same call as O4. If OndeVai refuses with failed checks, the guest sees OndeVai's reason and can correct a misread date or time and send again, within the 10 minutes. The store is not checked by OndeVai (O-store below). Then Distill redirects back to OndeVai with the session id and the result (sent, expired, cancelled, not accepted).

**O-store. Store name.** Distill sends the store name as printed (`storeNameAsPrinted`), or none. OndeVai shows it to the requester, who checks the store. No app matches it against a list: one Continente receipt prints the branch only on the card slip ("CONTINENTE V NV GAIA"), another prints a short name at the top ("CBD Campo 24 Agosto"). Agreed with Simeon on 10 Dec 2026 (contract 0.5). SPEC.md rule 32a.

**G7. What is kept.** After a successful send the photo is deleted at once. Distill keeps the matched lines, store, date, time, total and send id, so the same receipt cannot complete another request later and OndeVai can look up a request's lines by its code (`GET /requests/{code}/lines`). Lines the guest did not send to a request are not kept. How long the kept data stays is an open question (section 10).

**G8. Guest data is separate.** Guest receipts and lines are stored apart from group receipts. They never appear in any group, period, balance or history.

## 7. Screens

| # | Screen | Route | New or changed |
|---|---|---|---|
| 0f | Group: new "OndeVai" section with Connect OndeVai, or "Connected to OndeVai as ana@example.com" with Disconnect, or "Reconnect OndeVai" | /groups/[id]/invite | Changed |
| 0g | Connect callback: exchanges the code, then returns to the Group screen with a confirmation or an error | /connect/ondevai/callback | New |
| 2 | Receipts: "Is this receipt for OndeVai?" and the request picker while the receipt is read (O1) | /groups/[id]/receipts | Changed |
| 3 | Review receipt: quantity and unit price on each line, Split (Q3), purchase time, "For Joana (OndeVai)" lines and matches to confirm (O2, O3) | /groups/[id]/receipts/[receiptId] | Changed |
| 3a | Saved receipt: OndeVai block with send status, request status, Send again and Move to household (O4 to O7) | /groups/[id]/receipts/[receiptId] | Changed |
| 8 | Guest receipt: scan, review, sent, time's up (G5) | /guest/[token] | New |
| 7 | Privacy: what is shared with OndeVai (O8) | /privacy | Changed |

## 8. Stored data (outline; DATA_MODEL.md gets the exact tables in build step 2)

- **items:** quantity (numeric), unit (`each` or `kg`), unit price in cents, brand, the item it was split from, and for OndeVai lines the request code and OndeVai item id it is assigned to (an item with an assignment has no category).
- **receipts:** purchase time.
- **ondevai_connections:** user, OndeVai connection id, OndeVai email, first name, connected at.
- **ondevai_sends:** send id, receipt, request code, status (sending, sent, waiting, not accepted, cancelled), OndeVai's last error, attempts, sent at.
- **guest_sessions:** id, hashed link token, helper email, requests as received, return address, link expiry, opened at, session expiry, status.
- **guest_receipts and guest_lines:** the kept result of a guest send (G7), separate from group receipts (G8).

## 9. SPEC.md edits on approval

| Where | Edit |
|---|---|
| Header | Course line adds Assignment 3 (integration with OndeVai), presentation 18 Dec 2026, report 23 Dec 2026. |
| Rule 1b | Privacy page also says what is shared with OndeVai (O8). |
| Rule 6 | The reading also returns quantity, unit, unit price, brand where readable, and the purchase time (Q1, Q2, Q4). |
| New 6c | Q1 and Q2. |
| New 8c | Q3, splitting a line. |
| Rule 8 | The sum check counts the group's lines and OndeVai lines together (O3). |
| Rule 10a | Guest readings count per helper email, plus a daily total per partner key (G4). |
| Rule 13 | Add: "A line can be divided into separate items by quantity before saving (rule 8c); each part follows its own category." |
| New section "OndeVai integration", rules 27 to 45 | C1 to C3, O1 to O8, G1 to G8, numbered in that order. |
| Section 5 | Rows 0f, 0g, 2, 3, 3a, 7 and 8 as in section 7 of this spec. |
| Section 6 | Build steps for Assignment 3, in this order: SPEC; data model; reading; quantity and split on review; matcher; shared contract examples; connect OndeVai; use case 1 end to end; Distill's two endpoints; guest screen; contract, integration and end to end tests. |
| Section 7 | Entry for Assignment 3: why the change was made, and that the linked household group and the separate upload screen in OndeVai were considered and dropped. |
| Section 8b | Add: make the date field on the review screen visibly editable (it works but cannot be seen). |
| Section 9 | The open questions in section 10 below, until answered. |

## 10. Open questions (answered 10 Dec 2026 with the proposals below)

1. How long Distill keeps the result of a guest send (G7). Proposal: 90 days, enough for OndeVai's repayment and any dispute.
2. The daily total of guest readings per partner key (G4). Proposal: 100.
3. Whether the OndeVai section belongs on the Group screen (proposed, because it holds the account settings today) or on a new account screen.

## 11. What does not change

- A receipt belongs to the period open when it is added (rule 5).
- Duplicate checks on receipt number, store, date and total (rule 9c).
- Saving is never blocked by unsorted items (rule 9); it is blocked only by unconfirmed OndeVai matches (O2) and the sum check (rule 8).
- No money moves inside Distill. Repayment between helper and neighbour happens in OndeVai, as it does today.
