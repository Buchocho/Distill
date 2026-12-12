# Distill: data model

Author: Maduabuchi Ogugua Dibiaezue
Status: first written 25 Oct 2026, before any screen was built. Updated 10 Dec 2026 for Assignment 3 (migration 0018: item quantities and the OndeVai integration, SPEC.md rules 6c, 6d, 8c, 27 to 45).

Implemented in `src/server/db/schema.ts`, migrations in `src/server/db/migrations`. Row Level Security is enabled on every table with no policies.

Conventions: primary keys are UUIDs unless noted. Money is integer cents (`_cents`). Shares are basis points (`_bp`, 10000 = 100%). All timestamps are `timestamptz`.

## Tables

### users
One row per signed-in person, created on first Google sign in. The id is the Supabase Auth user id.

| Column | Type | Key / rule |
|---|---|---|
| id | uuid | PK, equals the Supabase Auth user id |
| email | text | unique, not null; from the Google account |
| display_name | text | not null |
| created_at | timestamptz | default now() |

### groups
| Column | Type | Key / rule |
|---|---|---|
| id | uuid | PK |
| name | text | not null |
| close_rule | text | not null, one of `month_end`, `month_day`, `weekly` |
| close_day | smallint | null for `month_end`; 1 to 28 for `month_day`; 0 to 6 (Monday = 0) for `weekly` |
| close_rule_changed_by | uuid | FK users.id; who last changed when accounts close, shown under the setting (migration 0011) |
| close_rule_changed_at | timestamptz | when that was |
| currency | text | not null, default `EUR`; three capital letters (check `groups_currency_code`); allowed codes listed in `src/domain/currencies.ts`. Display only (SPEC.md rule 2b) |
| invite_token | text | unique, not null; can be regenerated |
| created_by | uuid | FK users.id |
| created_at | timestamptz | |

### group_members
| Column | Type | Key / rule |
|---|---|---|
| group_id | uuid | PK part, FK groups.id |
| user_id | uuid | PK part, FK users.id |
| joined_at | timestamptz | |
| joined_on | date | the day they joined, by the device's date; they share items bought from then on (migration 0013) |
| left_on | date | the day they left or were removed; null while in the group |
| removed_by | uuid | FK users.id; who removed them, or null when they left themselves |

### ledgers

`agreed_at` timestamptz and `frozen_lines` jsonb (`[{from, to, cents}]`): set when the last member agrees; the period's amounts are frozen there (SPEC.md rule 22a, stage 1). `frozen_rules` jsonb (category id to rule): the rules in force when everyone agreed, so the breakdown keeps matching the frozen amounts. `settled_at` timestamptz: set when every amount is confirmed paid (stage 2, step 6).

Shown in the app as a period. One group has many ledgers; at most one is open.

| Column | Type | Key / rule |
|---|---|---|
| id | uuid | PK |
| group_id | uuid | FK groups.id |
| starts_on | date | not null |
| ends_on | date | not null, inclusive |
| status | text | `open` or `closed` |
| closed_at | timestamptz | null while open |

Rule: at most one `open` ledger per group (partial unique index on group_id where status = 'open').

### categories

`rule_kind` text: `everyone`, `payer` or `shares` (check `categories_rule_kind`); null means no rule yet (SPEC.md rules 11, 12). Only `shares` has rows in `category_shares`.

| Column | Type | Key / rule |
|---|---|---|
| id | uuid | PK |
| group_id | uuid | FK groups.id |
| name | text | not null; unique per group, case insensitive |
| created_by | uuid | FK users.id, not null; for a category proposed by the reading step, the user who saved the receipt |
| created_at | timestamptz | |

### category_shares
The sharing rule. No rows for a category means it has no rule yet: its items are left out of the balance, like unsorted items.

| Column | Type | Key / rule |
|---|---|---|
| category_id | uuid | PK part, FK categories.id, cascade delete |
| user_id | uuid | PK part, FK users.id |
| share_bp | integer | 1 to 10000; rows for one category sum to 10000 |

### receipts
| Column | Type | Key / rule |
|---|---|---|
| id | uuid | PK |
| group_id | uuid | FK groups.id |
| ledger_id | uuid | FK ledgers.id; the ledger open when the receipt was added |
| paid_by | uuid | FK users.id |
| store_name | text | null until read |
| purchase_date | date | null until read |
| total_cents | integer | printed total, null until read |
| status | text | `draft` (photos being added), `reading`, `ready` (read, under review), `failed`, `saved` (in the ledger; photos locked) |
| created_by | uuid | FK users.id |
| created_at | timestamptz | |
| saved_at | timestamptz | null until saved |
| reading_started_at | timestamptz | when the current reading started; a receipt still "reading" 90 seconds later is shown as failed (migration 0012) |
| total_unclear | boolean | the reading was unsure of the printed total; cleared on save (migration 0014) |
| date_unclear | boolean | the reading was unsure of the date; cleared on save |
| tax_included_cents | integer | tax already inside the item prices, for information; never an item and never added again (migration 0015) |
| tax_added_cents | integer | tax added on top and spread over the items on save (migration 0016) |
| receipt_number | text | the receipt's own number as printed, null if none was read; same store plus same number cannot be saved twice in a group (SPEC.md rule 9c, checked in the service) |
| purchase_time | time | the time printed on the receipt, as printed, no time zone; null until read or when unreadable (SPEC.md rule 6d, migration 0018). Sent to OndeVai |
| time_unclear | boolean | the reading was unsure of the time; cleared on save (rules 6d, 8a) |

### receipt_photos
| Column | Type | Key / rule |
|---|---|---|
| id | uuid | PK |
| receipt_id | uuid | FK receipts.id, cascade delete |
| position | smallint | 1 and up, no upper limit; unique with receipt_id |
| storage_path | text | path in the private bucket |
| created_at | timestamptz | |

### items
| Column | Type | Key / rule |
|---|---|---|
| id | uuid | PK |
| receipt_id | uuid | FK receipts.id, cascade delete |
| position | smallint | order on the receipt |
| name | text | as printed |
| price_cents | integer | negative allowed for discount lines |
| category_id | uuid | FK categories.id, null = unsorted |
| discount_cents | integer | discount printed for this item, positive; information only, never summed or split (SPEC.md rule 6). Check `items_discount_positive` |
| deleted_at | timestamptz | set when the payer removes a leftover unsorted item from a closed period (SPEC.md rule 20); removed items are left out of balances and lists but kept for the history |
| proposed_category | text | a new category name suggested by the reading while the receipt is under review; becomes a real category on save and is then cleared (SPEC.md rule 7). Check `items_one_category`: never set together with category_id |
| reading_flag | text | null when the price was read clearly, `unclear` when hard to read, `missing` when it could not be read (price_cents is then 0 until the person fills it in); cleared on save (migration 0014) |
| tax_share_cents | integer | this item's share of tax added on top, already inside price_cents; 0 when none (migration 0016) |
| updated_by | uuid | FK users.id, null when set by the reading step |
| updated_at | timestamptz | |
| quantity | numeric(8,3) | not null, default 1, more than 0 (check `items_quantity_positive`); a count, or a weight in kg (SPEC.md rule 6c, migration 0018) |
| unit | text | `each` or `kg`, default `each` |
| unit_price_cents | integer | price of one unit or one kg as printed; null when not shown. `price_cents` stays the amount paid and the only figure summed and split |
| brand | text | as read from the line, null when none is shown; never matched on alone |
| split_from_item_id | uuid | FK items.id, set null on delete; the line this item was split from on the review screen (rule 8c). Check `items_split_each_only`: only `each` lines are split |
| ondevai_request_code | text | the OndeVai request this line was matched to (rules 31, 32); indexed |
| ondevai_item_id | integer | the OndeVai list item it covers. Check `items_ondevai_pair`: both set or both null. Check `items_ondevai_no_category`: such a line has no category and no proposed category, so it is never split or in the balance |
| match_state | text | `unclear` while the matcher could not place the line for certain; Save is blocked until it is confirmed (rule 31) |

### item_changes
Makes changes visible to all members (US4).

| Column | Type | Key / rule |
|---|---|---|
| id | uuid | PK |
| item_id | uuid | FK items.id, cascade delete |
| changed_by | uuid | FK users.id |
| summary | text | for example "Category: Snacks to Bread" |
| changed_at | timestamptz | |

### category_changes
History of category creation and rule changes, visible to all members.

| Column | Type | Key / rule |
|---|---|---|
| id | uuid | PK |
| category_id | uuid | FK categories.id, cascade delete |
| changed_by | uuid | FK users.id |
| summary | text | for example "Created Cleaning" or "Rule: Ana 30%, Rui 70%" |
| changed_at | timestamptz | |

### agreements
| Column | Type | Key / rule |
|---|---|---|
| ledger_id | uuid | PK part, FK ledgers.id |
| user_id | uuid | PK part, FK users.id |
| agreed_at | timestamptz | |

Rule: any change to an item in a closed ledger deletes that ledger's agreements (US8, "a change resets it").

### payments
| Column | Type | Key / rule |
|---|---|---|
| id | uuid | PK |
| ledger_id | uuid | FK ledgers.id; the ledger this payment settles |
| from_user | uuid | FK users.id, the person who paid |
| to_user | uuid | FK users.id, the person paid; different from from_user |
| amount_cents | integer | greater than 0 |
| paid_on | date | |
| recorded_by | uuid | FK users.id; must be from_user or to_user |
| created_at | timestamptz | |
| confirmed_at | timestamptz | null until the other person confirms; a confirmed payment never changes |
| removed_at | timestamptz | set when a waiting payment is cancelled or declined; never together with confirmed_at (migration 0010) |
| removed_by | uuid | FK users.id; the payer means cancelled, the person paid means declined |

Rules kept by the service (step 6): a payment is recorded only by its payer (so `recorded_by` always equals `from_user` from step 6 on), only on an agreed, unsettled ledger, for a pair that owes in its frozen amounts, and never above what is left after waiting payments. A cancelled or declined payment is kept with `removed_at` and no longer counts. `ledgers.settled_at` is set when confirmed payments cover every frozen amount, or at agreement when nothing is owed. Step 6 schema change: migration 0010 (`removed_at`, `removed_by`).

### readings
| Column | Type | Key / rule |
|---|---|---|
| id | uuid | PK |
| user_id | uuid | FK users.id, who started the reading; null for a guest reading (migration 0018) |
| helper_email | text | the OndeVai helper's email for a guest reading (SPEC.md rule 41). Check `readings_one_reader`: exactly one of user_id and helper_email is set |
| receipt_id | uuid | FK receipts.id, set to null when the receipt is deleted, so deleting does not reset the count |
| started_at | timestamptz | indexed with user_id; counted for the daily limit of 20 (SPEC.md rule 10a) |

Row Level Security on, no policies (migration 0017). Guest readings are counted per `helper_email`, and all guest readings together toward 100 a day for the partner key (rule 10a).

## OndeVai integration (Assignment 3, migration 0018)

Six tables for SPEC.md rules 27 to 45. Field names and ids follow the shared API contract with OndeVai. Ids the contract shows with a prefix are built from these: a member receipt's `receiptReference` is `rcp_` plus `receipts.id`, a guest receipt's is `rcp_` plus `guest_receipts.id`, and a `lineId` is `ln_` plus the item or guest line id. Row Level Security on for all six, no policies.

### ondevai_connections
A member's link to their OndeVai account (rules 27 to 29). Deleted on Disconnect.

| Column | Type | Key / rule |
|---|---|---|
| user_id | uuid | PK, FK users.id; one connection per user |
| connection_id | text | unique; OndeVai's id, used to disconnect |
| ondevai_email | text | unique, so one OndeVai account connects to one Distill account (rule 28); sent as the acting user in use case 1 |
| first_name | text | shown as "Connected to OndeVai as …" |
| connected_at | timestamptz | |

### receipt_ondevai_requests
The requests a member chose for one receipt (rule 30), with a copy of each as OndeVai returned it, so matching and the saved receipt work while OndeVai is asleep.

| Column | Type | Key / rule |
|---|---|---|
| receipt_id | uuid | PK part, FK receipts.id, cascade delete |
| request_code | text | PK part; OndeVai's 8 character code |
| request | jsonb | the request as in contract section 3.1: items, brand rules, allowed stores, first name |
| fetched_at | timestamptz | |

### ondevai_sends
One send of a receipt's lines for one request (rules 33, 34, 36, 43). OndeVai's lookup by request code (contract 4.2) reads from here.

| Column | Type | Key / rule |
|---|---|---|
| id | uuid | PK |
| send_id | text | `snd_` plus random characters; shared by every request sent from one receipt and reused on retry, so OndeVai never records a send twice. Unique with request_code |
| receipt_id | uuid | FK receipts.id, for use case 1 |
| guest_receipt_id | uuid | FK guest_receipts.id, cascade delete, for use case 2. Check `ondevai_sends_one_receipt`: exactly one of the two is set |
| request_code | text | indexed |
| status | text | `sending`, `sent`, `waiting`, `not_accepted`, `cancelled`, `moved_to_household` |
| last_error_code, last_error_message | text | OndeVai's code and message from the last refusal (rule 34) |
| acting_email | text | The OndeVai email the send was made for (X-Acting-User). Added in migration 0019 |
| body | jsonb | The body sent to OndeVai, returned by GET /requests/{code}/lines (contract 4.2). Added in migration 0019; null for sends before 12 Dec 2026, which are rebuilt from the saved lines |
| attempts | integer | default 0 |
| last_attempt_at, sent_at, created_at | timestamptz | |

### guest_sessions
A session for an OndeVai helper with no Distill account (rules 38 to 40). Created only by OndeVai through the API.

| Column | Type | Key / rule |
|---|---|---|
| id | text | PK; `gs_` plus random characters |
| token_hash | text | unique; only a hash of the link token is stored, so the database alone cannot open a session |
| helper_email | text | the acting user; indexed with created_at; one open session per helper (rule 40, checked in the service) |
| requests | jsonb | the requests OndeVai sent, as in contract section 3.1 |
| return_url | text | where the helper goes back to; must start with OndeVai's origin (checked in the service) |
| status | text | `created`, `opened`, `sent`, `expired`, `closed` (replaced by a newer session), `cancelled`, `not_accepted` |
| created_at | timestamptz | |
| link_expires_at | timestamptz | 2 minutes after creation; the link is refused after it if never opened (rule 39) |
| opened_at, expires_at | timestamptz | set together when the link is opened; expires 10 minutes later. Check `guest_sessions_expiry_when_opened` |

### guest_receipts
A receipt read in a guest session. Kept apart from group receipts, so it never appears in a group, period or balance (rule 45).

| Column | Type | Key / rule |
|---|---|---|
| id | uuid | PK |
| session_id | text | FK guest_sessions.id, cascade delete; deleting an expired session deletes its receipt and lines (rule 39) |
| store_name, purchase_date, purchase_time, total_cents | | as read and corrected |
| photo_path | text | cleared when the photo is deleted after Send (rule 44) |
| status | text | `reading`, `ready`, `failed`, `sent` |
| created_at, sent_at | timestamptz | |
| delete_after | timestamptz | 90 days after Send (rule 44); the daily keep alive job deletes it after that |

### guest_lines
One line of a guest receipt. While the session is open every read line is here; at Send the unmatched lines are deleted, so only sent lines are kept (rule 44).

| Column | Type | Key / rule |
|---|---|---|
| id | uuid | PK |
| guest_receipt_id | uuid | FK guest_receipts.id, cascade delete; indexed |
| position | smallint | order on the receipt |
| name, brand | text | as read |
| quantity, unit, unit_price_cents, price_cents | | as on items |
| ondevai_request_code, ondevai_item_id | | the request and item matched; both set or both null (check `guest_lines_ondevai_pair`) |
| match_state | text | `unclear` until the helper confirms |

## Relations

```
users 1..* group_members *..1 groups
groups 1..* ledgers
groups 1..* categories 1..* category_shares *..1 users
groups 1..* receipts *..1 ledgers
receipts 1..* receipt_photos
receipts 1..* items *..0..1 categories
items 1..* item_changes
categories 1..* category_changes
ledgers 1..* agreements *..1 users
ledgers 1..* payments
users 1..* readings *..0..1 receipts
items 0..1 split_from_item_id ..* items
users 1..0..1 ondevai_connections
receipts 1..* receipt_ondevai_requests
receipts 1..* ondevai_sends *..0..1 guest_receipts
guest_sessions 1..* guest_receipts 1..* guest_lines
```

## Derived, not stored

- Balances are calculated from items, category shares, receipts and confirmed payments each time. They are never stored, so they cannot go out of date.
- An item is unsorted when `category_id` is null.
- Sharing rules live only on categories. An item always follows its category's rule.
- A receipt's sum check compares the sum of `price_cents` with `total_cents`, counting the group's lines and OndeVai lines together (rule 8).
- Bought, alternative or skipped for an OndeVai item is worked out from its matched lines when sending; it is not stored.
