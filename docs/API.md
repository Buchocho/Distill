# Distill API (v1)

Base path: `/api/v1`. Every endpoint returns JSON. Errors return `{ "error": "...", "fields": { ... } }` with status 400, 401, 403 (a member, but not the one allowed, for example saving someone else's receipt), 404 or 500.

Authentication: the browser session cookie, or `Authorization: Bearer <Supabase access token>` for other applications.

| Method | Path | What it does |
|---|---|---|
| GET | /health | App and database status. No sign in needed. |
| GET | /me | The signed in user (with the name they are shown as) and their groups. |
| PATCH | /me | Change the name the user is shown as in every group. Body `{ "displayName": "Butch" }`, 1 to 30 characters. |
| GET | /me/ondevai | The user's OndeVai connection: `{ "connection": { "ondevaiEmail", "firstName", "connectedAt" } }`, or `{ "connection": null }` (SPEC.md rule 27). With `?check=1` OndeVai is asked first: `{ "connection", "checked", "disconnected" }`; a disconnect made in OndeVai is forgotten (rule 29). |
| POST | /me/ondevai | Exchange a one-time code from OndeVai's connect page for the connection. Body `{ "code" }`. Replaces any older connection (rule 28). 400 when the code is unknown, used or expired; 503 when OndeVai does not answer. The Group screen uses `/connect/ondevai/start` and `/connect/ondevai/callback` instead, which also check the state. |
| DELETE | /me/ondevai | Disconnect on both sides: OndeVai first, then Distill (rule 29). Harmless when not connected. 503 when OndeVai does not answer; the connection is then kept. |
| GET | /groups | The user's groups. |
| POST | /groups | Create a group. Body: `{ "name": "Rua das Flores 12", "closeRule": "month_end" \| "month_day" \| "weekly", "closeDay": number \| null, "currency": "EUR", "localDate": "2026-11-06" }`. `currency` is optional (default `EUR`) and must be a two decimal code from `src/domain/currencies.ts`. `localDate` is optional: the caller's own date, which starts the first ledger; without it the UTC date is used, and a date more than one day from UTC is refused. Opens the first ledger. |
| GET | /groups/{groupId} | Group, members (`id`, `name`, `email`, `joinedOn`, `leftOn`, `removedBy`, including people who left) and open ledger. Members, current or past, only. |
| DELETE | /groups/{groupId}/members/{userId} | Your own id leaves the group; another member's id removes them, from today. Any current member can do it. Nothing is deleted: they keep their share of what was bought before and still agree and settle. Afterwards they can read the group, agree and pay, but writing (receipts, categories, rules, items) is refused with 403. |
| GET | /invites/{token} | Group name, members, close rule and currency behind an invite link. |
| POST | /invites/{token}/join | Join the group behind an invite link. Joining twice is harmless. |
| GET | /groups/{groupId}/receipts | The group's receipts, newest first (30 at most): status, store, date, total, who paid, number of items with no category. Receipts still uploading are left out. Members only. |
| POST | /groups/{groupId}/receipts | Start a receipt in the open period, paid by the caller (members add only their own receipts). Returns `{ "receiptId", "upload": { "path", "token" } }`. Upload the photo (JPEG, at most 10 MB) to Supabase Storage bucket `receipt-photos` with `uploadToSignedUrl(path, token, file)`, then call `/receipts/{id}/read`. |
| GET | /groups/{groupId}/categories | Categories with their rule in words and item count in the open period; `needsSorting`, `unsortedItems`, `noRuleItems`. |
| POST | /groups/{groupId}/categories | Add a category. Body `{ "name" }`. Starts with no rule. |
| GET | /groups/{groupId}/categories/history | Category creations and rule changes, newest first, with who and when. |
| GET | /groups/{groupId}/to-sort | Items with no category and categories with items but no rule, in the open period. |
| GET | /groups/{groupId}/balance | Open period balance: `lines` (`from`, `to`, `cents`, names), `myNet` (positive: owed to the caller), `unsortedCount`, `noRuleCount`, `receiptCount`, `currency`. |
| GET | /categories/{categoryId} | One category with its rule, the members and the latest change. |
| PUT | /categories/{categoryId}/rule | Set the rule. Body `{ "kind": "everyone" \| "payer" \| "shares", "shares": [{ "userId", "bp" }] }`; `bp` is basis points (10000 = 100%), used only for `shares`, totalling 10000. Logged. |
| PATCH | /items/{itemId} | Move a saved item to another category, or to unsorted with `null`. Body `{ "categoryId" }`. Any item in the open period; only an unsorted item in a closed period not yet agreed. Logged. |
| DELETE | /items/{itemId} | Remove a leftover unsorted item from a closed period not yet agreed. Only the receipt's payer (403 otherwise). Logged. |
| POST | /items/{itemId}/split | Split one line of a receipt in status `ready` into two items by quantity (SPEC.md rule 8c). Body `{ "count" }`: how many units move to a new line placed just below. Only the person who scanned the receipt; only a line in whole units (`each`), with a quantity of 2 or more and a price; not a weight. The two prices add up to the original line exactly (each part gets quantity times unit price, any offer divided by quantity with the largest remainder); the discount is divided in proportion. Returns `{ "itemId", "kept", "moved" }`. Refused (400) when the line cannot be split or `count` is not between 1 and the quantity minus 1; 403 for anyone else. |
| POST | /receipts/{receiptId}/match | Match a receipt in status `ready` against the OndeVai requests its helper chose (SPEC.md rule 31). No body. A line for a request names the request and list item and has no category (rule 32); a line only partly for a request is split first (rule 8c); unsure lines get `matchState: "unclear"`. Returns `{ "outcomes": { "<code>:<itemId>": "bought" \| "alternative" \| "skipped" }, "matchedLines", "toConfirm" }`. Running it again starts again from the reading's lines. Only the person who scanned the receipt; refused (400) after saving or with no request chosen, and when the model cannot answer ("Matching is busy" on a quota refusal). |
| GET | /groups/{groupId}/ondevai-requests | Whether to ask "Is this receipt for OndeVai?" for a receipt in this group: `{ "availability", "requests" }`. `availability` is `ok`, `not_connected`, `disconnected` (the user disconnected in OndeVai; the connection is forgotten), `not_eur` or `none`; `requests` are OndeVai's accepted requests (contract 3.1). 503 when OndeVai does not answer (SPEC.md rule 30). |
| PUT | /receipts/{receiptId}/ondevai-requests | Choose the requests this receipt covers. Body `{ "codes": ["JNA2P7EF"] }`; `[]` means not for OndeVai and gives matched lines back to the household. Requests are checked with OndeVai again. Payer only, before saving (rule 30). |
| PATCH | /items/{itemId}/ondevai | Answer on a matched line in review. Body `{ "action": "keep" }` (it is the neighbour's) or `{ "action": "household" }` (rules 31, 32). |
| GET | /receipts/{receiptId}/ondevai | The OndeVai block: per request `code`, `requesterFirstName`, `lines`, `totalCents`, `sendStatus` (`sending`, `sent`, `waiting`, `not_accepted`, `cancelled`, `moved_to_household`, `nothing`), `reason`, `requestStatus`, `repaid`, `canMove`, `canSendAgain`. `?live=1` asks OndeVai for the request status (payer only) (rule 36). |
| POST | /receipts/{receiptId}/ondevai/send | Send, or send again, what is not sent yet; one call per request with the save's send id. Payer only. Returns the block (rules 33, 34). |
| POST | /receipts/{receiptId}/ondevai/{code}/move | Move a refused or cancelled request's lines into the household's split, logged on each line. Payer only, open period (rule 35). |
| PATCH | /groups/{groupId} | Change when accounts close. Body `{ "closeRule", "closeDay" }`. Applies now: the open period ends on the new rule's first close date from today. Returns `endsOn`, the open period's new end. |
| GET | /groups/{groupId}/periods | Past (closed) periods, newest first, up to 24: `stage` (`closed`, `agreed`, `settled`), `myNet`, `iAgreed`, `agreedCount`, `memberCount`. |
| GET | /periods/{ledgerId} | One period, open or closed: `stage`, `lines`, `myNet`, `items` (each with category, price, payer, date, store and rule, for the breakdown), `unsorted`, `noRule`, `members` with `agreed`, `agreeBlockedBy`. | Also returns `inReview`: the receipts in the period not yet saved (id, store, status, payer), which close Agree.
| POST | /periods/{ledgerId}/agree | Agree to your amount. Refused (400) while any receipt in the period is still in review (rule 21a) or items are left to sort. Returns the `stage`; `agreed` when the last member agreed and the amounts were frozen (`settled` at once when nothing is owed). |
| GET | /groups/{groupId}/payments | `payments` (newest first: `from`, `to`, names, `amountCents`, `paidOn`, `recordedBy`, `confirmed`, `status` (`confirmed`, `waiting`, `cancelled`, `declined`), `ledgerId`, `endsOn`), `totals` (confirmed per pair in `year`), `currency`. |
| GET | /periods/{ledgerId}/payments | `debts` (per amount owed: `from`, `to`, `cents`, `confirmedCents`, `pendingCents`, `leftCents`, `capCents` the most a new payment can be) `waiting` (unconfirmed payments: `id`, `from`, `to`, `amountCents`, `paidOn`) and `declined` (per amount owed, the last declined payment when nothing was recorded after it). Empty until the period is agreed. |
| POST | /periods/{ledgerId}/payments | Record a payment you made. Body `{ "toUser", "amountCents", "paidOn": "YYYY-MM-DD" }`. You are always the payer. The period must be agreed and not settled; you must owe `toUser` in it; the amount above 0 and at most `capCents`; the date not in the future. Waits for `toUser` to confirm. |
| POST | /payments/{paymentId}/confirm | Confirm a waiting payment. Only the person paid (403 otherwise). Settles the period when everything is paid. |
| DELETE | /payments/{paymentId} | Take back a waiting payment: the payer cancels, the person paid declines. It stops counting and stays in the history as `cancelled` or `declined`. Confirmed payments are refused (400). |
| POST | /receipts/{receiptId}/read | Read the photo with Gemini. Optional body `{ "localDate": "YYYY-MM-DD" }`, the caller's date, used to read dates printed year first. Returns `{ "status": "ready" }` or `{ "status": "failed" }` (with `"reason": "busy"` when Gemini's quota is reached). Calling it again is Retry. Refused with 429 over the limits: 20 readings a day per person, one at a time. Can take up to a minute. Not allowed once the receipt is saved. |
| GET | /receipts/{receiptId} | The receipt, its items (with `discountCents`, and `categoryId` or `proposedCategory`), the group's categories and members, the group `currency`, `photoCount`, and `saved` (the group's other saved receipts: store, date, total, receipt number, who paid) for duplicate checking. Members only. |
| DELETE | /receipts/{receiptId} | Delete a receipt that is not saved yet, with its photos. A saved receipt is refused (400). |
| GET | /receipts/{receiptId}/photos/{n} | Redirects to a fresh 10 minute link to photo n (1 is the first). Members only. |
| PATCH | /receipts/{receiptId}/review | Keep the corrections made so far on a receipt in status `ready`, with optional `purchaseTime` (`"HH:MM"` or null) and `timeUnclear` (rule 6d), before it is saved (rule 8b). Body: `{ "storeName", "receiptNumber" \| null, "purchaseDate", "totalCents" \| null, "totalUnclear", "dateUnclear", "items": [{ "id", "name", "priceCents" \| null, "discountCents" \| null, "categoryId" \| null, "proposedCategory" \| null, "unclear" }] }`. A null `priceCents` is a price not filled in yet. The lines are the ones the reading made, matched by `id`; lines cannot be added or removed. Nothing here enters the group's balance, which counts only saved receipts. The payer only. |
| POST | /receipts/{receiptId}/save | Save a receipt in status `ready`. Body: `{ "storeName", "receiptNumber" \| null, "purchaseDate": "YYYY-MM-DD" \| null, "purchaseTime"?: "HH:MM" \| null, "totalCents": number \| null, "items": [{ "id"?, "name", "priceCents", "discountCents" \| null, "categoryId" \| null, "proposedCategory" \| null }] }`. `id` is the line's id from the reading (optional); it keeps the line's quantity, unit, unit price and brand, which the review screen does not edit (rule 6c). Without ids, they are kept by position when the number of lines is unchanged, otherwise the line is saved as 1 `each`. Prices are whole cents, the price paid after the item's discount; `discountCents` is information only. Negative only for a whole-receipt discount. Items may have no category. Proposed categories are created, reusing one with the same name. A receipt is saved once. Refused (400, field `totalCents`) when `totalCents` is null or the item prices do not add up to it exactly (rule 8). Refused (400) when the same store and receipt number is already saved in the group. |

## Endpoints OndeVai calls (Assignment 3, API contract section 4)

These two are not for signed in members. Only OndeVai's server calls them, with Distill's partner key and the helper's OndeVai email:

```
Authorization: Bearer <Distill partner key>
X-Acting-User: rui@example.com
```

Errors use the contract's shape, not the one above: `{ "error": { "code": "invalid_key", "message": "..." } }`. Every endpoint: 401 `invalid_key` for a missing or wrong key, 400 `invalid_body` for a missing X-Acting-User, 500 `internal_error`.

| Method | Path | What it does |
|---|---|---|
| POST | /guest-sessions | A one-time link for a helper with no Distill account (SPEC.md rules 38 to 41). Body `{ "returnUrl": "https://ondevai.onrender.com/deliveries/8", "requests": [ ...as in contract 3.1 ] }`, at most 10 requests. Answers 201 `{ "sessionId", "url", "linkExpiresAt", "sessionMinutes": 10 }`. The link works once and lapses after 2 minutes unopened; a new session closes the helper's older one. 400 `invalid_body` (return address not on OndeVai's site, no requests, a request without items or twice); 429 `reading_limit_reached` (20 readings today for this helper) or `partner_limit_reached` (100 guest readings today). |
| GET | /requests/{code}/lines | What Distill sent for a request, in either use case (rule 44): `{ "code", "status", "sessionId", "sentAt", "match" }`. `status` is `sent` (with `match`, the body sent to OndeVai), `in_progress` (the helper's session is live), `expired` (it ran out) or `none`. `sessionId` is null for a member's send and for `none`. 403 `not_the_helper` when the lines were sent for another helper. |

## Guest screen (Assignment 3, use case 2)

Used only by Distill's own guest screen at `/guest`, for an OndeVai helper with no Distill account. No sign in: the session is found from the cookie set when the helper opened OndeVai's one-time link `/guest/{token}` (SPEC.md rules 38, 39). Without a live session every call answers 403. Errors use Distill's own shape `{ "error": "..." }`. After the 10 minutes only `send` still works, for 90 seconds, to finish a Send tapped in time.

| Method | Path | What it does |
|---|---|---|
| GET | /guest | The screen's state: `sessionId`, `status`, `expiresAt`, `returnTo` (OndeVai addresses for each result), `requests` (with `sendStatus` and `reason` after a send), `receipt` with its `lines` (`requestCode`, `unclear`). |
| POST | /guest/photo | Start the receipt and get a one-time upload link `{ receiptId, upload: { path, token } }`. A new photo replaces the previous one. |
| POST | /guest/read | Read the photo. Body `{ localDate }`. Counts toward 20 readings a day per helper and 100 for all guests (429 over). Returns `{ status: "ready" \| "failed", reason? }`. |
| POST | /guest/match | Match the lines to the requests' lists; a line partly for a request is split (rule 31). |
| PATCH | /guest/receipt | Correct `storeName`, `purchaseDate` (YYYY-MM-DD), `purchaseTime` (HH:MM). |
| PATCH | /guest/lines/{lineId} | `{ "action": "keep" }` confirms a matched line; `"drop"` takes it off the request. |
| POST | /guest/send | Send each request's lines to OndeVai (contract 3.2, `source: distill_guest`), one send id for the receipt. `{ sent, unavailable }`. When all are sent the session ends: photo deleted, only sent lines kept 90 days. |
| POST | /guest/finish | Leave: `{ "result": "cancelled" \| "not_accepted" \| "sent" }`. Deletes what was not sent. Returns `{ returnTo }`, OndeVai's page with `?sessionId=...&result=...`. |

