/**
 * Database schema: every table, column and database level check.
 *
 * What it holds: the 20 tables described in docs/DATA_MODEL.md (14 for groups and receipts, 6 added in
 * Assignment 3 for the OndeVai integration, SPEC.md rules 27 to 45). That document explains each
 * table in plain terms; this file is the code version. Change both together (CLAUDE.md).
 *
 * How a change reaches the database: edit this file, run `npm run db:generate -- --name <what>`
 * to create a migration in ./migrations, and the migration runs on the next Vercel deploy.
 * Every new table also needs Row Level Security switched on in its migration (CLAUDE.md).
 *
 * Conventions: money is integer cents (_cents). Shares are basis points (_bp, 10000 = 100%).
 * Some business rules are also enforced here as database checks, so bad data is refused even
 * if the app code has a bug. Each one names the rule it protects.
 */

import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  check,
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  smallint,
  text,
  time,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

/** Standard "created at" column: set by the database to the moment the row is added. */
const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

/** One row per signed in person, created on first Google sign in (SPEC.md rule 1). */
export const users = pgTable("users", {
  // Equals the Supabase Auth user id.
  id: uuid("id").primaryKey(),
  email: text("email").notNull().unique(),
  displayName: text("display_name").notNull(),
  createdAt: createdAt(),
});

/**
 * A household or any set of people who shop together (story US1).
 * The check below allows only valid close choices (SPEC.md rule 18), same as src/domain/ledgers.ts.
 * currency (rule 2b) is display only; the list of allowed codes is in src/domain/currencies.ts.
 * Groups made before the currency column existed get EUR.
 */
export const groups = pgTable(
  "groups",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    closeRule: text("close_rule", { enum: ["month_end", "month_day", "weekly"] }).notNull(),
    closeDay: smallint("close_day"),
    // Who last changed when accounts close, and when, shown under the setting (SPEC.md rule 18).
    closeRuleChangedBy: uuid("close_rule_changed_by").references(() => users.id),
    closeRuleChangedAt: timestamp("close_rule_changed_at", { withTimezone: true }),
    currency: text("currency").notNull().default("EUR"),
    inviteToken: text("invite_token").notNull().unique(),
    createdBy: uuid("created_by").notNull().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    check(
      "groups_close_day_valid",
      sql`(${t.closeRule} = 'month_end' and ${t.closeDay} is null)
        or (${t.closeRule} = 'month_day' and ${t.closeDay} between 1 and 28)
        or (${t.closeRule} = 'weekly' and ${t.closeDay} between 0 and 6)`,
    ),
    // Rule 2b: a three letter currency code. The full list is checked in the app.
    check("groups_currency_code", sql`${t.currency} ~ '^[A-Z]{3}$'`),
  ],
);

/** Who is in which group. No role column: every member has the same rights (SPEC.md rule 3). */
export const groupMembers = pgTable(
  "group_members",
  {
    groupId: uuid("group_id").notNull().references(() => groups.id, { onDelete: "cascade" }),
    userId: uuid("user_id").notNull().references(() => users.id),
    joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
    // Membership has dates (SPEC.md rules 2d and 2e): "split equally" covers everyone who was a
    // member on the purchase day. Joined and left are the device's dates (rule 2c).
    joinedOn: date("joined_on").notNull().default(sql`current_date`),
    // The day they left or were removed; null while still in the group. The row is kept, so their
    // receipts, agreements and payments stay, and they can still settle what they owe.
    leftOn: date("left_on"),
    // Who removed them, when someone else did; null when they left themselves.
    removedBy: uuid("removed_by").references(() => users.id),
  },
  (t) => [primaryKey({ columns: [t.groupId, t.userId] })],
);

/**
 * Periods, called ledgers in the code. A group has many; at most one is open at a time, enforced
 * by the unique index below (SPEC.md rule 19). End date is included in the period.
 */
export const ledgers = pgTable(
  "ledgers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    groupId: uuid("group_id").notNull().references(() => groups.id, { onDelete: "cascade" }),
    startsOn: date("starts_on").notNull(),
    endsOn: date("ends_on").notNull(),
    status: text("status", { enum: ["open", "closed"] }).notNull().default("open"),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    // Stage 1 of settling (agreed with Maduabuchi on 10 Nov 2026): set when the last member agrees.
    // From then the period's amounts are frozen in frozen_lines, and later rule changes do not
    // touch it (SPEC.md rule 22a). Null while not everyone has agreed.
    agreedAt: timestamp("agreed_at", { withTimezone: true }),
    // The balance lines at the moment everyone agreed: [{ from, to, cents }] (src/domain/balance.ts).
    frozenLines: jsonb("frozen_lines").$type<{ from: string; to: string; cents: number }[]>(),
    // The sharing rules at the moment everyone agreed, by category id, so the period's breakdown
    // keeps matching its frozen amounts after rules change (SPEC.md rule 22a).
    frozenRules: jsonb("frozen_rules").$type<Record<string, { kind: "everyone" | "payer" | "shares"; shares: { userId: string; bp: number }[] } | null>>(),
    // Stage 2: set when every amount owed in the period is confirmed paid (step 6). Then read only.
    settledAt: timestamp("settled_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("ledgers_one_open_per_group").on(t.groupId).where(sql`${t.status} = 'open'`),
    check("ledgers_dates_valid", sql`${t.endsOn} >= ${t.startsOn}`),
  ],
);

/**
 * A group's categories (for example Bread, Snacks). Names are unique per group ignoring capitals,
 * so "milk" and "Milk" cannot both exist (SPEC.md rule 7).
 */
export const categories = pgTable(
  "categories",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    groupId: uuid("group_id").notNull().references(() => groups.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    // For a category proposed by the reading step: the user who saved the receipt.
    createdBy: uuid("created_by").notNull().references(() => users.id),
    createdAt: createdAt(),
    // The kind of sharing rule (src/domain/rules.ts, SPEC.md rule 11): everyone (equal between all
    // members), payer (whoever paid carries it), shares (the rows in category_shares). Null means
    // no rule yet: the category's items stay out of the balance (rule 12).
    ruleKind: text("rule_kind", { enum: ["everyone", "payer", "shares"] }),
  },
  (t) => [
    uniqueIndex("categories_name_per_group").on(t.groupId, sql`lower(${t.name})`),
    check("categories_rule_kind", sql`${t.ruleKind} is null or ${t.ruleKind} in ('everyone', 'payer', 'shares')`),
  ],
);

// The people and percentages of a category whose rule kind is "shares". Shares for one category
// must total 10000 (100%, SPEC.md rule 11), checked in src/domain/rules.ts before saving. Other
// rule kinds have no rows here.
export const categoryShares = pgTable(
  "category_shares",
  {
    categoryId: uuid("category_id")
      .notNull()
      .references(() => categories.id, { onDelete: "cascade" }),
    userId: uuid("user_id").notNull().references(() => users.id),
    shareBp: integer("share_bp").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.categoryId, t.userId] }),
    check("category_shares_bp_range", sql`${t.shareBp} between 1 and 10000`),
  ],
);

/**
 * One shop. Belongs to the period open when it was added, not the printed date (SPEC.md rule 5).
 * Status: draft (photos being added), reading, ready (under review), failed (can retry,
 * SPEC.md rule 10), saved (in the ledger; photos locked, SPEC.md rule 9a).
 */
export const receipts = pgTable(
  "receipts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    groupId: uuid("group_id").notNull().references(() => groups.id, { onDelete: "cascade" }),
    ledgerId: uuid("ledger_id").notNull().references(() => ledgers.id),
    paidBy: uuid("paid_by").notNull().references(() => users.id),
    storeName: text("store_name"),
    // The receipt's own number as printed (for example "FS 0123/456789"), used to block saving the same
    // receipt twice in a group (SPEC.md rule 9c). Not a tax number. Null when none could be read.
    receiptNumber: text("receipt_number"),
    purchaseDate: date("purchase_date"),
    // The time printed on the receipt, as printed, no time zone (SPEC.md rule 6d). Sent to OndeVai,
    // which checks the purchase came after its request was accepted (rule 33). Null until read.
    purchaseTime: time("purchase_time"),
    totalCents: integer("total_cents"),
    status: text("status", { enum: ["draft", "reading", "ready", "failed", "saved"] })
      .notNull()
      .default("draft"),
    createdBy: uuid("created_by").notNull().references(() => users.id),
    createdAt: createdAt(),
    savedAt: timestamp("saved_at", { withTimezone: true }),
    // The reading was unsure of the printed total or the date (SPEC.md rule 8a); shown as "check".
    totalUnclear: boolean("total_unclear").notNull().default(false),
    // Tax already inside the item prices, printed on the receipt for information (SPEC.md rule 6a).
    // Never an item and never added again; null when tax is added on top or there is none.
    taxIncludedCents: integer("tax_included_cents"),
    // Tax that was added on top and spread over the items when saving (SPEC.md rule 6b); null if none.
    taxAddedCents: integer("tax_added_cents"),
    dateUnclear: boolean("date_unclear").notNull().default(false),
    // The reading was unsure of the time, or could not read it; shown as "check" (rules 6d, 8a).
    timeUnclear: boolean("time_unclear").notNull().default(false),
    // When the current reading started. A reading still going long after this was cut off by the
    // server time limit, so the receipt is shown as failed with Retry (SPEC.md rule 10).
    readingStartedAt: timestamp("reading_started_at", { withTimezone: true }),
  },
  (t) => [index("receipts_ledger").on(t.ledgerId)],
);

/** The photos of one receipt, in order. A long receipt can be several photos (SPEC.md rule 9a). */
export const receiptPhotos = pgTable(
  "receipt_photos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    receiptId: uuid("receipt_id")
      .notNull()
      .references(() => receipts.id, { onDelete: "cascade" }),
    position: smallint("position").notNull(),
    storagePath: text("storage_path").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("receipt_photos_position").on(t.receiptId, t.position),
    check("receipt_photos_position_positive", sql`${t.position} >= 1`),
  ],
);

/**
 * One line on a receipt. Follows its category's sharing rule; there are no per item splits
 * (SPEC.md rule 13). A line can be divided by quantity into separate items before saving (rule 8c),
 * and a line matched to an OndeVai request belongs to that request instead of a category (rule 32).
 */
export const items = pgTable(
  "items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    receiptId: uuid("receipt_id")
      .notNull()
      .references(() => receipts.id, { onDelete: "cascade" }),
    position: smallint("position").notNull(),
    name: text("name").notNull(),
    // Negative for discount lines.
    priceCents: integer("price_cents").notNull(),
    // Null means unsorted, unless proposedCategory is set.
    categoryId: uuid("category_id").references(() => categories.id),
    // Discount printed for this item, as a positive number of cents. Information only: price_cents
    // is already what was paid after the discount, and only price_cents is summed and split
    // (SPEC.md rule 6). Null when the item had no discount.
    discountCents: integer("discount_cents"),
    // A new category name suggested by the reading step, while the receipt is under review. It
    // becomes a real category only when the receipt is saved, and is then cleared (SPEC.md rule 7).
    proposedCategory: text("proposed_category"),
    // How sure the reading was of the price (SPEC.md rule 8a): null when clear, "unclear" when the
    // digits were hard to read, "missing" when they could not be read at all (price_cents is then
    // 0 and the review screen shows an empty price that must be filled before saving).
    readingFlag: text("reading_flag", { enum: ["unclear", "missing"] }),
    // This item's share of tax added on top, already included in price_cents (SPEC.md rule 6b).
    // Shown as "incl. tax"; 0 when the receipt had no tax on top.
    taxShareCents: integer("tax_share_cents").notNull().default(0),
    // How many were bought, and in what unit (SPEC.md rule 6c). price_cents stays the amount paid
    // for the line and the only figure summed and split; quantity is information and the basis
    // for splitting a line (rule 8c). Lines saved before Assignment 3 are 1 "each".
    quantity: numeric("quantity", { precision: 8, scale: 3 }).notNull().default("1"),
    unit: text("unit", { enum: ["each", "kg"] }).notNull().default("each"),
    // Price of one unit (or one kg) as printed; null when the receipt does not show it (rule 6c).
    unitPriceCents: integer("unit_price_cents"),
    // Brand as read from the line, when the receipt shows one. Never matched on alone (rule 6c).
    brand: text("brand"),
    // The line this item was split from on the review screen, so its history can say
    // "Split from 3 x Arroz agulha" (SPEC.md rules 8c and 14).
    splitFromItemId: uuid("split_from_item_id").references((): AnyPgColumn => items.id, {
      onDelete: "set null",
    }),
    // The OndeVai request and list item this line was matched to (SPEC.md rules 31, 32). Such a
    // line has no category, is not split and is not in the balance. Both set or both null.
    ondevaiRequestCode: text("ondevai_request_code"),
    ondevaiItemId: integer("ondevai_item_id"),
    // "unclear" when the matcher could not place the line for certain; Save is blocked until the
    // person confirms it (rule 31). Null when there is nothing to confirm.
    matchState: text("match_state", { enum: ["unclear"] }),
    // Null when set by the reading step.
    updatedBy: uuid("updated_by").references(() => users.id),
    // A leftover item removed by its payer in a closed period (SPEC.md rule 20). Kept, not erased,
    // so the removal stays in the item's history; deleted items are left out everywhere else.
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("items_receipt").on(t.receiptId),
    index("items_category").on(t.categoryId),
    // An item has an existing category or a proposed one, never both.
    check("items_one_category", sql`${t.categoryId} is null or ${t.proposedCategory} is null`),
    check("items_discount_positive", sql`${t.discountCents} is null or ${t.discountCents} > 0`),
    check("items_quantity_positive", sql`${t.quantity} > 0`),
    // Rule 8c: only lines counted in units can be split, so a split part is never in kg.
    check("items_split_each_only", sql`${t.splitFromItemId} is null or ${t.unit} = 'each'`),
    // Rule 32: a line matched to OndeVai names both the request and the list item.
    check(
      "items_ondevai_pair",
      sql`(${t.ondevaiRequestCode} is null) = (${t.ondevaiItemId} is null)`,
    ),
    // Rule 32: a line for OndeVai has no category and no proposed category.
    check(
      "items_ondevai_no_category",
      sql`${t.ondevaiRequestCode} is null or (${t.categoryId} is null and ${t.proposedCategory} is null)`,
    ),
    index("items_ondevai_request").on(t.ondevaiRequestCode),
  ],
);

/** History of edits to an item, shown to every member (SPEC.md rule 14, story US4). */
export const itemChanges = pgTable(
  "item_changes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    itemId: uuid("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "cascade" }),
    changedBy: uuid("changed_by").notNull().references(() => users.id),
    summary: text("summary").notNull(),
    changedAt: timestamp("changed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("item_changes_item").on(t.itemId)],
);

/** History of category creation and rule changes, shown on screen 4c (SPEC.md rule 14a). */
export const categoryChanges = pgTable(
  "category_changes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => categories.id, { onDelete: "cascade" }),
    changedBy: uuid("changed_by").notNull().references(() => users.id),
    summary: text("summary").notNull(),
    changedAt: timestamp("changed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("category_changes_category").on(t.categoryId)],
);

/**
 * Who agreed to their amount for a period (SPEC.md rule 22, story US8). Rows are deleted when
 * the period's items change, which resets agreement.
 */
export const agreements = pgTable(
  "agreements",
  {
    ledgerId: uuid("ledger_id")
      .notNull()
      .references(() => ledgers.id, { onDelete: "cascade" }),
    userId: uuid("user_id").notNull().references(() => users.id),
    agreedAt: timestamp("agreed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.ledgerId, t.userId] })],
);

/**
 * Money one member says they paid another. No money moves in the app. Shown as paid only once
 * confirmed_at is set by the other person (SPEC.md rules 24, 25, story US9). The checks below
 * refuse zero amounts, paying yourself, and a payment recorded by someone not involved.
 */
export const payments = pgTable(
  "payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ledgerId: uuid("ledger_id")
      .notNull()
      .references(() => ledgers.id, { onDelete: "cascade" }),
    fromUser: uuid("from_user").notNull().references(() => users.id),
    toUser: uuid("to_user").notNull().references(() => users.id),
    amountCents: integer("amount_cents").notNull(),
    paidOn: date("paid_on").notNull(),
    recordedBy: uuid("recorded_by").notNull().references(() => users.id),
    createdAt: createdAt(),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    // Set when a waiting payment is cancelled by the payer or declined by the person paid. The row
    // is kept so both people see what happened in the payment history (SPEC.md rule 25, 10 Nov 2026).
    removedAt: timestamp("removed_at", { withTimezone: true }),
    removedBy: uuid("removed_by").references(() => users.id),
  },
  (t) => [
    index("payments_ledger").on(t.ledgerId),
    check("payments_confirmed_or_removed", sql`${t.confirmedAt} is null or ${t.removedAt} is null`),
    check("payments_amount_positive", sql`${t.amountCents} > 0`),
    check("payments_different_people", sql`${t.fromUser} <> ${t.toUser}`),
    check(
      "payments_recorded_by_party",
      sql`${t.recordedBy} = ${t.fromUser} or ${t.recordedBy} = ${t.toUser}`,
    ),
  ],
);

/**
 * One row per receipt reading sent to Gemini, for the daily limit per person (SPEC.md rule 10a,
 * 20 a day, decided 10 Nov 2026). Retry counts too. Kept when the receipt is deleted, so deleting
 * receipts does not give more readings. A guest reading for OndeVai (rule 41) has no Distill user:
 * it is counted by the helper's email instead, and all guest readings count toward the daily total
 * per partner key.
 */
export const readings = pgTable(
  "readings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").references(() => users.id),
    // Set instead of user_id for a guest reading (SPEC.md rule 41).
    helperEmail: text("helper_email"),
    receiptId: uuid("receipt_id").references(() => receipts.id, { onDelete: "set null" }),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("readings_user_started").on(t.userId, t.startedAt),
    index("readings_helper_started").on(t.helperEmail, t.startedAt),
    // Every reading is counted against exactly one person: a member or a guest helper.
    check("readings_one_reader", sql`(${t.userId} is null) <> (${t.helperEmail} is null)`),
  ],
);

/* ---------------------------------------------------------------------------------------------
 * OndeVai integration (Assignment 3, SPEC.md rules 27 to 45). Field names and ids follow the
 * shared API contract with OndeVai (docs/API_CONTRACT.md, contract 0.5).
 * ------------------------------------------------------------------------------------------- */

/**
 * A member's link to their OndeVai account (SPEC.md rules 27 to 29). One per user and one per
 * OndeVai account (rule 28); connecting again replaces the row. Deleted on Disconnect. The OndeVai
 * email is what Distill sends as the acting user in use case 1.
 */
export const ondevaiConnections = pgTable("ondevai_connections", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id),
  connectionId: text("connection_id").notNull().unique(),
  ondevaiEmail: text("ondevai_email").notNull().unique(),
  firstName: text("first_name"),
  connectedAt: timestamp("connected_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * The OndeVai requests a member chose for one receipt (SPEC.md rule 30), with a copy of each
 * request as OndeVai returned it (items, brand rules, allowed stores, first name). The copy lets
 * matching and the saved receipt work while OndeVai is asleep.
 */
export const receiptOndevaiRequests = pgTable(
  "receipt_ondevai_requests",
  {
    receiptId: uuid("receipt_id")
      .notNull()
      .references(() => receipts.id, { onDelete: "cascade" }),
    requestCode: text("request_code").notNull(),
    request: jsonb("request").notNull(),
    fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.receiptId, t.requestCode] })],
);

/**
 * A guest session for an OndeVai helper with no Distill account (SPEC.md rules 38 to 40). Created
 * only through the API by OndeVai. Only a hash of the link token is stored, so the database alone
 * cannot open a session. The link works once and lapses 2 minutes after creation if never opened;
 * once opened the session lasts 10 minutes (rule 39). A new session for the same helper closes the
 * old one (rule 40).
 */
export const guestSessions = pgTable(
  "guest_sessions",
  {
    // "gs_" followed by random characters, as in the contract.
    id: text("id").primaryKey(),
    tokenHash: text("token_hash").notNull().unique(),
    helperEmail: text("helper_email").notNull(),
    // The requests OndeVai sent, in the shape of contract section 3.1.
    requests: jsonb("requests").notNull(),
    returnUrl: text("return_url").notNull(),
    status: text("status", {
      enum: ["created", "opened", "sent", "expired", "closed", "cancelled", "not_accepted"],
    })
      .notNull()
      .default("created"),
    createdAt: createdAt(),
    linkExpiresAt: timestamp("link_expires_at", { withTimezone: true }).notNull(),
    openedAt: timestamp("opened_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
  },
  (t) => [
    index("guest_sessions_helper").on(t.helperEmail, t.createdAt),
    // Rule 39: the session clock starts only when the link is opened.
    check("guest_sessions_expiry_when_opened", sql`(${t.openedAt} is null) = (${t.expiresAt} is null)`),
  ],
);

/**
 * A receipt read in a guest session (SPEC.md rules 42 to 45). Kept apart from group receipts, so it
 * can never appear in a group, period or balance (rule 45). The photo path is cleared when the photo
 * is deleted after Send; a sent receipt is kept until delete_after (90 days, rule 44); an unsent one
 * is deleted with its session when time runs out (rule 39). Its contract reference is "rcp_" + id.
 */
export const guestReceipts = pgTable("guest_receipts", {
  id: uuid("id").primaryKey().defaultRandom(),
  sessionId: text("session_id")
    .notNull()
    .references(() => guestSessions.id, { onDelete: "cascade" }),
  storeName: text("store_name"),
  purchaseDate: date("purchase_date"),
  purchaseTime: time("purchase_time"),
  totalCents: integer("total_cents"),
  photoPath: text("photo_path"),
  status: text("status", { enum: ["reading", "ready", "failed", "sent"] })
    .notNull()
    .default("reading"),
  createdAt: createdAt(),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  deleteAfter: timestamp("delete_after", { withTimezone: true }),
});

/**
 * One line of a guest receipt. While the session is open every read line is here; at Send the
 * lines not matched to a request are deleted, so only sent lines are kept (SPEC.md rule 44).
 */
export const guestLines = pgTable(
  "guest_lines",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    guestReceiptId: uuid("guest_receipt_id")
      .notNull()
      .references(() => guestReceipts.id, { onDelete: "cascade" }),
    position: smallint("position").notNull(),
    name: text("name").notNull(),
    brand: text("brand"),
    quantity: numeric("quantity", { precision: 8, scale: 3 }).notNull().default("1"),
    unit: text("unit", { enum: ["each", "kg"] }).notNull().default("each"),
    unitPriceCents: integer("unit_price_cents"),
    priceCents: integer("price_cents").notNull(),
    ondevaiRequestCode: text("ondevai_request_code"),
    ondevaiItemId: integer("ondevai_item_id"),
    matchState: text("match_state", { enum: ["unclear"] }),
  },
  (t) => [
    index("guest_lines_receipt").on(t.guestReceiptId),
    check("guest_lines_quantity_positive", sql`${t.quantity} > 0`),
    check(
      "guest_lines_ondevai_pair",
      sql`(${t.ondevaiRequestCode} is null) = (${t.ondevaiItemId} is null)`,
    ),
  ],
);

/**
 * One send of a receipt's lines for one OndeVai request (SPEC.md rules 33, 34, 36 and 43). All
 * requests sent from one receipt share a send id, and a retry reuses it, so OndeVai never records a
 * send twice. The row belongs to exactly one member receipt or one guest receipt. OndeVai's lookup
 * by request code (contract 4.2) reads from here.
 */
export const ondevaiSends = pgTable(
  "ondevai_sends",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // "snd_" followed by random characters, as in the contract.
    sendId: text("send_id").notNull(),
    receiptId: uuid("receipt_id").references(() => receipts.id),
    guestReceiptId: uuid("guest_receipt_id").references(() => guestReceipts.id, {
      onDelete: "cascade",
    }),
    requestCode: text("request_code").notNull(),
    status: text("status", {
      enum: ["sending", "sent", "waiting", "not_accepted", "cancelled", "moved_to_household"],
    })
      .notNull()
      .default("sending"),
    // OndeVai's error code and message from the last refusal, shown to the member (rule 34).
    lastErrorCode: text("last_error_code"),
    lastErrorMessage: text("last_error_message"),
    // The OndeVai email the send was made for (X-Acting-User) and the body sent, so OndeVai can
    // look a send up by request code with GET /requests/{code}/lines (contract 4.2, rule 44).
    actingEmail: text("acting_email"),
    body: jsonb("body"),
    attempts: integer("attempts").notNull().default(0),
    lastAttemptAt: timestamp("last_attempt_at", { withTimezone: true }),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("ondevai_sends_send_request").on(t.sendId, t.requestCode),
    index("ondevai_sends_request").on(t.requestCode),
    // A send belongs to a member receipt or a guest receipt, never both and never neither.
    check("ondevai_sends_one_receipt", sql`(${t.receiptId} is null) <> (${t.guestReceiptId} is null)`),
  ],
);
