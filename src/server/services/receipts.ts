/**
 * Receipts service: everything that reads or writes receipts, their photos and their items.
 *
 * What it holds: list a group's receipts, start a receipt and get an upload link for its photo,
 * read the photo with Gemini, load a receipt for review, give a fresh link to its photo, save it,
 * and delete it while it is not yet saved.
 *
 * Why it matters: this is the scan, review and save flow of stories US2 and US5. A receipt goes
 * draft (photo being uploaded) -> reading -> ready (under review) -> saved, or to failed with a
 * retry (SPEC.md rule 10). Services are the only layer that touches the database (architecture
 * rule 2), and every function checks group membership first (architecture rule 4).
 *
 * Business rules: SPEC.md rules 4 (a member adds only their own receipts; the payer is the person
 * who scans, and only they can review, save or delete it before saving), 5 (a receipt
 * belongs to the period open when it is added), 6 to 9 (reading, categories, sum check, saving
 * never blocked by unsorted items), 9a (photos locked once saved), 10 (failed readings can be
 * retried) and 14a (creating a category is logged). Deleting an unsaved receipt and its photo was
 * agreed with Maduabuchi on 9 Nov 2026 (rule 9b); saved receipts cannot be deleted. The same day,
 * duplicate checking (rule 9c): the same store and receipt number cannot be saved twice.
 * Step 2 handles one photo per receipt; more photos come in step 4.
 */

import "server-only";
import { randomBytes } from "node:crypto";
import { and, asc, count, desc, eq, gte, inArray, isNotNull, ne, sql } from "drizzle-orm";
import { db } from "@/server/db/client";
import { categories, categoryChanges, groups, itemChanges, items, ledgers, ondevaiSends, readings, receiptPhotos, receipts, users } from "@/server/db/schema";
import { canSplit, splitLine } from "@/domain/lines";
import { categoryKey, findDuplicate, isTaxLine, readingBlockedBy, matchCategory, parseReading, type ReviewItem, shownStatus, spreadTax, validateCorrections, validateReview } from "@/domain/receipts";
import { GeminiBusyError, readReceiptPhotos } from "@/server/integrations/gemini";
import { createUploadLink, deletePhotos, downloadPhoto, photoPath, viewLink } from "@/server/integrations/storage";
import { assertCurrentMember, assertMember, getGroupForMember, UUID } from "./groups";
import { itemHistory } from "./categories";
import { ensurePeriods, requestToday } from "./periodClock";
import { periodStage } from "@/domain/periods";
import { ServiceError } from "./errors";

/** How many receipts the Receipts screen lists. */
const RECENT_LIMIT = 30;

/**
 * Loads a receipt for a member of its group, or stops with "not found". Anyone who is not a member
 * gets the same answer as for a receipt that does not exist (architecture rule 4).
 */
export async function receiptForMember(userId: string, receiptId: string) {
  if (!UUID.test(receiptId)) throw new ServiceError("not_found", "Receipt not found.");
  const [receipt] = await db.select().from(receipts).where(eq(receipts.id, receiptId));
  if (!receipt) throw new ServiceError("not_found", "Receipt not found.");
  await assertMember(userId, receipt.groupId).catch(() => {
    throw new ServiceError("not_found", "Receipt not found.");
  });
  return receipt;
}

/**
 * Stops unless the user is the one who scanned the receipt. Only they can read, review, save or
 * delete it before it is saved: it is their purchase (SPEC.md rule 4). Other members can view it.
 */
export function assertOwnReceipt(receipt: { createdBy: string }, userId: string) {
  if (receipt.createdBy !== userId) {
    throw new ServiceError("forbidden", "Only the person who scanned this receipt can change it.");
  }
}

/**
 * The Receipts screen list (screen 2): newest first, with who paid, the total, how many items
 * have no category, and for receipts in review what the items add up to and how many prices are
 * missing (shown as the reason in the Unfinished section). Receipts whose photo is still being uploaded (draft) are left out.
 */
export async function listReceipts(userId: string, groupId: string) {
  await assertMember(userId, groupId);
  // Lines for an OndeVai neighbour have no category on purpose and are not unsorted (rule 32).
  const unsorted = sql<number>`count(${items.id}) filter (where ${items.categoryId} is null and ${items.deletedAt} is null and ${items.ondevaiRequestCode} is null)`.mapWith(Number);
  // For the Unfinished reason on a receipt in review (rules 8 and 8a): what the items add up to,
  // and how many prices the reading could not see.
  const itemsCents = sql<number>`coalesce(sum(${items.priceCents}) filter (where ${items.deletedAt} is null), 0)`.mapWith(Number);
  const missingPrices = sql<number>`count(${items.id}) filter (where ${items.readingFlag} = 'missing' and ${items.deletedAt} is null)`.mapWith(Number);
  const rows = await db
    .select({
      id: receipts.id,
      status: receipts.status,
      readingStartedAt: receipts.readingStartedAt,
      storeName: receipts.storeName,
      purchaseDate: receipts.purchaseDate,
      totalCents: receipts.totalCents,
      paidBy: receipts.paidBy,
      paidByName: users.displayName,
      createdAt: receipts.createdAt,
      unsortedCount: unsorted,
      itemsCents,
      missingPrices,
    })
    .from(receipts)
    .innerJoin(users, eq(users.id, receipts.paidBy))
    .leftJoin(items, eq(items.receiptId, receipts.id))
    .where(and(eq(receipts.groupId, groupId), ne(receipts.status, "draft")))
    .groupBy(receipts.id, users.displayName)
    .orderBy(desc(receipts.createdAt))
    .limit(RECENT_LIMIT);
  // A reading cut off by the server time limit is shown as failed, not "reading" forever (rule 10).
  const now = new Date();
  return rows.map(({ readingStartedAt, ...r }) => ({ ...r, status: shownStatus(r.status, readingStartedAt, now) }));
}

/**
 * Starts a receipt when a member takes or chooses a photo (SPEC.md rules 4 and 5).
 * Creates the receipt in the group's open period, paid by the person scanning: a member adds
 * only their own receipts, so nobody can record a purchase as someone else's (rule 4, decided
 * 9 Nov 2026). Returns a one time link for the browser to upload the photo straight to storage
 * (architecture rule 6).
 */
export async function startReceipt(userId: string, groupId: string) {
  await assertCurrentMember(userId, groupId);
  // A receipt goes into the period open now, so close an ended one first (rules 5 and 19).
  await ensurePeriods(groupId, await requestToday());
  const paidBy = userId;
  const [openLedger] = await db
    .select()
    .from(ledgers)
    .where(and(eq(ledgers.groupId, groupId), eq(ledgers.status, "open")));
  if (!openLedger) throw new ServiceError("invalid", "This group has no open period.");

  return db.transaction(async (tx) => {
    const [receipt] = await tx
      .insert(receipts)
      .values({ groupId, ledgerId: openLedger.id, paidBy, createdBy: userId })
      .returning();
    const path = photoPath(groupId, receipt.id, 1);
    await tx.insert(receiptPhotos).values({ receiptId: receipt.id, position: 1, storagePath: path });
    const upload = await createUploadLink(path);
    return { receiptId: receipt.id, upload };
  });
}

/**
 * Reads a receipt's photo with Gemini and fills in its items for review (SPEC.md rules 6 and 7).
 * localToday is the device's date (rule 2c); Gemini uses it to read dates printed in an unusual order.
 *
 * Each item's category name is matched to the group's list; a name that is not on the list is
 * kept as a proposal and only becomes a category when the receipt is saved (rule 7). Any earlier
 * reading of the same receipt is replaced, which is what Retry does (rule 10).
 * If anything goes wrong the receipt is marked "failed" and kept with its photo; the result says so
 * rather than throwing, so the screen can show Retry. When Gemini's quota is reached the result
 * says "busy", so the screen can ask to try again in a minute.
 *
 * Limits (rule 10a, decided 10 Nov 2026): each person can start 20 readings a day, Retry included,
 * and one at a time. Over a limit the reading is refused with "too_many" (HTTP 429) and nothing is
 * sent to Gemini.
 */
export async function readReceipt(
  userId: string,
  receiptId: string,
  localToday: string,
): Promise<{ status: "ready" | "failed"; reason?: "busy" }> {
  const receipt = await receiptForMember(userId, receiptId);
  assertOwnReceipt(receipt, userId);
  // Someone who left cannot add receipts (rule 2e).
  await assertCurrentMember(userId, receipt.groupId);
  if (receipt.status === "saved") throw new ServiceError("invalid", "This receipt is already saved.");

  // One reading at a time per person, including a double tap on this receipt (rule 10a).
  const now = new Date();
  const running = await db
    .select({ id: receipts.id, status: receipts.status, startedAt: receipts.readingStartedAt })
    .from(receipts)
    .where(and(eq(receipts.createdBy, userId), eq(receipts.status, "reading")));
  const otherRunning = running.some((r) => shownStatus(r.status, r.startedAt, now) === "reading");
  // Readings started since the start of the person's day (device date, rule 2c).
  const [{ n }] = await db
    .select({ n: count() })
    .from(readings)
    .where(and(eq(readings.userId, userId), gte(readings.startedAt, new Date(`${localToday}T00:00:00Z`))));
  const blocked = readingBlockedBy(n, otherRunning);
  if (blocked) throw new ServiceError("too_many", blocked);

  await db.insert(readings).values({ userId, receiptId });
  // The start time lets a reading cut off by the server time limit show as failed later (rule 10).
  await db.update(receipts).set({ status: "reading", readingStartedAt: now }).where(eq(receipts.id, receiptId));

  try {
    const photos = await db
      .select()
      .from(receiptPhotos)
      .where(eq(receiptPhotos.receiptId, receiptId))
      .orderBy(asc(receiptPhotos.position));
    const groupCategories = await db
      .select({ id: categories.id, name: categories.name })
      .from(categories)
      .where(eq(categories.groupId, receipt.groupId));
    const files = await Promise.all(photos.map((p) => downloadPhoto(p.storagePath)));
    const reading = parseReading(await readReceiptPhotos(files, groupCategories.map((c) => c.name), localToday));

    await db.transaction(async (tx) => {
      await tx.delete(items).where(eq(items.receiptId, receiptId));
      await tx.insert(items).values(
        reading.items.map((item, i) => {
          const match = matchCategory(item.category, groupCategories);
          return {
            receiptId,
            position: i + 1,
            name: item.name,
            priceCents: item.priceCents,
            discountCents: item.discountCents,
            categoryId: match?.categoryId ?? null,
            proposedCategory: match?.proposed ?? null,
            // Unsure or unreadable prices are marked for the review screen (rule 8a).
            readingFlag: item.flag,
            // Quantity, unit, unit price and brand as read (rule 6c).
            quantity: item.quantity,
            unit: item.unit,
            unitPriceCents: item.unitPriceCents,
            brand: item.brand,
          };
        }),
      );
      await tx
        .update(receipts)
        .set({
          status: "ready",
          storeName: reading.storeName,
          receiptNumber: reading.receiptNumber,
          purchaseDate: reading.purchaseDate,
          purchaseTime: reading.purchaseTime,
          totalCents: reading.totalCents,
          totalUnclear: reading.totalUnclear,
          dateUnclear: reading.dateUnclear,
          timeUnclear: reading.timeUnclear,
          taxIncludedCents: reading.taxIncludedCents,
        })
        .where(eq(receipts.id, receiptId));
    });
    return { status: "ready" };
  } catch (error) {
    console.error("Receipt reading failed", receiptId, error);
    await db.update(receipts).set({ status: "failed" }).where(eq(receipts.id, receiptId));
    return error instanceof GeminiBusyError ? { status: "failed", reason: "busy" } : { status: "failed" };
  }
}

/**
 * Everything the review screen (screen 3) needs: the receipt, its items in printed order, the
 * group's categories and members to choose from, the group's currency (rule 2b), how many photos
 * it has, the group's other saved receipts, so the screen can flag a duplicate (rule 9c), and for a
 * saved receipt the change history of its items (rule 14). Photo links are not made here: they expire, so each is made when it is tapped (photoLink).
 */
export async function getReceipt(userId: string, receiptId: string) {
  const stored = await receiptForMember(userId, receiptId);
  // A reading cut off by the server time limit is shown as failed, so Retry appears (rule 10).
  const receipt = { ...stored, status: shownStatus(stored.status, stored.readingStartedAt, new Date()) };
  const [group] = await db.select({ name: groups.name, currency: groups.currency }).from(groups).where(eq(groups.id, receipt.groupId));
  const lines = await db.select().from(items).where(eq(items.receiptId, receiptId)).orderBy(asc(items.position));
  const groupCategories = await db
    .select({ id: categories.id, name: categories.name })
    .from(categories)
    .where(eq(categories.groupId, receipt.groupId))
    .orderBy(asc(categories.name));
  const [{ photoCount }] = await db.select({ photoCount: count() }).from(receiptPhotos).where(eq(receiptPhotos.receiptId, receiptId));
  const { members } = await getGroupForMember(userId, receipt.groupId);
  const saved = receipt.status === "saved" ? [] : await savedReceiptsFor(receipt.groupId, receiptId);
  // On a saved receipt, each item's change history is shown under it (SPEC.md rule 14).
  const history = receipt.status === "saved" ? await itemHistory(receiptId) : [];
  // The stage of the receipt's period decides which items can still change category (rules 13, 20).
  const [ledger] = await db.select().from(ledgers).where(eq(ledgers.id, receipt.ledgerId));
  return {
    receipt,
    currency: group.currency,
    items: lines,
    categories: groupCategories,
    members,
    photoCount,
    saved,
    history,
    periodStage: periodStage(ledger),
  };
}

/**
 * The group's saved receipts, without the one being reviewed, with what duplicate checking needs
 * (SPEC.md rule 9c) and who paid, so the warning can say which receipt it matches.
 * Limited to the latest 500, which covers months of normal use.
 */
async function savedReceiptsFor(groupId: string, exceptId: string) {
  return db
    .select({
      id: receipts.id,
      storeName: receipts.storeName,
      purchaseDate: receipts.purchaseDate,
      totalCents: receipts.totalCents,
      receiptNumber: receipts.receiptNumber,
      paidByName: users.displayName,
    })
    .from(receipts)
    .innerJoin(users, eq(users.id, receipts.paidBy))
    .where(and(eq(receipts.groupId, groupId), eq(receipts.status, "saved"), ne(receipts.id, exceptId)))
    .orderBy(desc(receipts.savedAt))
    .limit(500);
}

/**
 * A fresh link to one photo of a receipt, made at the moment it is asked for, for members only.
 * The link lasts 10 minutes; because a new one is made on every tap, an old page never shows an
 * expired link (issue found in testing on 7 Nov 2026).
 */
export async function photoLink(userId: string, receiptId: string, position: number): Promise<string> {
  const receipt = await receiptForMember(userId, receiptId);
  const [photo] = await db
    .select()
    .from(receiptPhotos)
    .where(and(eq(receiptPhotos.receiptId, receipt.id), eq(receiptPhotos.position, position)));
  const link = photo ? await viewLink(photo.storagePath) : null;
  if (!link) throw new ServiceError("not_found", "Photo not found.");
  return link;
}

/**
 * Deletes a receipt that has not been saved, with its items and its photos (SPEC.md rule 9b).
 * For a wrong photo, a test, or a receipt that cannot be read. A saved receipt is part of its
 * period's balance and cannot be deleted. The database row goes first, so if removing the photo
 * file fails the receipt is still gone for every member; the file is then only orphaned storage.
 */
export async function deleteReceipt(userId: string, receiptId: string): Promise<void> {
  const receipt = await receiptForMember(userId, receiptId);
  assertOwnReceipt(receipt, userId);
  // Someone who left cannot add receipts (rule 2e).
  await assertCurrentMember(userId, receipt.groupId);
  if (receipt.status === "saved") throw new ServiceError("invalid", "A saved receipt cannot be deleted.");
  const photos = await db.select().from(receiptPhotos).where(eq(receiptPhotos.receiptId, receiptId));
  // Photos and items are removed with the receipt (cascade in the database).
  await db.delete(receipts).where(and(eq(receipts.id, receiptId), ne(receipts.status, "saved")));
  await deletePhotos(photos.map((p) => p.storagePath)).catch((error) => console.error("Photo delete failed", receiptId, error));
}

/** One line as the review screen sends it while correcting (rule 8b). A null price is an empty box. */
export interface CorrectionInput {
  id: string;
  name: string;
  priceCents: number | null;
  discountCents: number | null;
  categoryId: string | null;
  proposedCategory: string | null;
  /** True while the reading's own doubt about this price still stands (rule 8a). */
  unclear: boolean;
}

/** What the review screen sends as the person corrects a receipt, before Save (rule 8b). */
export interface CorrectionsInput {
  storeName: string;
  receiptNumber: string | null;
  purchaseDate: string | null;
  /** The time printed on the receipt, HH:MM, or null (rule 6d). Optional for older callers. */
  purchaseTime?: string | null;
  totalCents: number | null;
  totalUnclear: boolean;
  dateUnclear: boolean;
  timeUnclear?: boolean;
  items: CorrectionInput[];
}

/**
 * Keeps the corrections made so far on a receipt still in review (SPEC.md rule 8b, added
 * 16 Nov 2026, after rule 8 began refusing receipts that do not add up).
 *
 * Why it exists: correcting a receipt is now the only way into the accounts, and the work used to
 * live only in the phone's memory. A call, a closed tab or a flat battery meant starting again
 * from the reading. The corrections are written to the receipt itself, where the review screen
 * finds them again on any device.
 *
 * It cannot touch the accounts: every query behind the balance and the category counts takes only
 * receipts with status "saved" (src/server/services/categories.ts), and this refuses any receipt
 * that is not still "ready". Only the payer can correct their own receipt (rule 4).
 * An empty price is kept the same way the reading leaves one it could not read: zero with the flag
 * "missing", so the box comes back empty rather than showing a number nobody typed (rule 8a).
 */
export async function keepCorrections(userId: string, receiptId: string, input: CorrectionsInput) {
  const receipt = await receiptForMember(userId, receiptId);
  assertOwnReceipt(receipt, userId);
  await assertCurrentMember(userId, receipt.groupId);
  if (receipt.status !== "ready") throw new ServiceError("invalid", "This receipt is no longer being reviewed.");
  const errors = validateCorrections(input);
  if (input.receiptNumber !== null && input.receiptNumber.trim().length > 60) errors.receiptNumber = "Check the receipt number.";
  const chosenIds = [...new Set(input.items.map((i) => i.categoryId).filter((id): id is string => id !== null))];
  if (chosenIds.length > 0) {
    if (chosenIds.some((id) => !UUID.test(id))) errors.items = "A chosen category no longer exists.";
    else {
      const [{ n }] = await db
        .select({ n: count() })
        .from(categories)
        .where(and(eq(categories.groupId, receipt.groupId), inArray(categories.id, chosenIds)));
      if (n !== chosenIds.length) errors.items = "A chosen category no longer exists.";
    }
  }
  if (input.items.some((i) => !UUID.test(i.id))) errors.items = "This receipt has changed. Open it again.";
  if (Object.keys(errors).length > 0) throw new ServiceError("invalid", "Check the receipt.", errors);

  await db.transaction(async (tx) => {
    await tx
      .update(receipts)
      .set({
        storeName: input.storeName.trim() || null,
        receiptNumber: input.receiptNumber?.trim() || null,
        purchaseDate: input.purchaseDate,
        // Older callers that send no time leave the stored one as it is (rule 6d).
        ...(input.purchaseTime !== undefined ? { purchaseTime: input.purchaseTime } : {}),
        totalCents: input.totalCents,
        // A value the person has checked loses its mark for good, on this device and any other.
        totalUnclear: input.totalUnclear,
        dateUnclear: input.dateUnclear,
        ...(input.timeUnclear !== undefined ? { timeUnclear: input.timeUnclear } : {}),
      })
      .where(and(eq(receipts.id, receiptId), eq(receipts.status, "ready")));
    // The lines are the ones the reading made: corrected in place, so their ids and order hold.
    // A line matched to an OndeVai request never takes a category (rule 32).
    const forOndevai = new Set(
      (await tx.select({ id: items.id }).from(items).where(and(eq(items.receiptId, receiptId), isNotNull(items.ondevaiRequestCode)))).map((l) => l.id),
    );
    for (const item of input.items) {
      const neighbour = forOndevai.has(item.id);
      await tx
        .update(items)
        .set({
          name: item.name.trim(),
          priceCents: item.priceCents ?? 0,
          discountCents: item.discountCents,
          categoryId: neighbour ? null : item.categoryId,
          proposedCategory: neighbour || item.categoryId !== null ? null : item.proposedCategory,
          readingFlag: item.priceCents === null ? "missing" : item.unclear ? "unclear" : null,
        })
        .where(and(eq(items.id, item.id), eq(items.receiptId, receiptId)));
    }
  });
  return { receiptId, keptAt: new Date().toISOString() };
}

/**
 * Splits one line of a receipt in review into two items by quantity (SPEC.md rule 8c, decided
 * 10 Dec 2026): `count` units move to a new line placed just below, the rest stay. Each part keeps
 * the name, brand, unit price and category, and can then be given its own category, so units of one
 * line that belong to different people are shared correctly while every item still follows one
 * rule (rule 13). The two prices always add up to the original, so the sum check does not move.
 *
 * Only the person who scanned the receipt (rule 4), only before it is saved, and only a line
 * counted in whole units with a price (no weights, rule 8c). A part split again stays linked to
 * the first line, so its history names the whole original line. Returns the new line's id.
 */
export async function splitItem(userId: string, itemId: string, count: number) {
  if (!UUID.test(itemId)) throw new ServiceError("not_found", "Item not found.");
  const [line] = await db.select().from(items).where(eq(items.id, itemId));
  if (!line) throw new ServiceError("not_found", "Item not found.");
  const receipt = await receiptForMember(userId, line.receiptId);
  assertOwnReceipt(receipt, userId);
  await assertCurrentMember(userId, receipt.groupId);
  if (receipt.status !== "ready") throw new ServiceError("invalid", "Lines can only be split before the receipt is saved.");
  if (line.readingFlag === "missing" || !canSplit(line)) throw new ServiceError("invalid", "This line cannot be split.");
  if (!Number.isInteger(count) || count < 1 || count > Number(line.quantity) - 1) {
    throw new ServiceError("invalid", "Check how many go to the new line.", { count: `Choose 1 to ${Number(line.quantity) - 1}.` });
  }
  return db.transaction((tx) => insertSplit(tx, line, count, userId));
}

/** A database transaction, as the services pass it around. */
export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Does the split itself inside a transaction the caller holds (SPEC.md rule 8c): moves `count`
 * units of the line to a new line just below it and gives both their part of the price and
 * discount (splitLine). Shared by splitItem (the helper taps Split) and OndeVai matching (rule 31),
 * which splits a line when only some of its units are for a request. The caller has already checked
 * who may do it and that the line can be split. Returns the new line's id and both parts.
 */
export async function insertSplit(tx: Tx, line: typeof items.$inferSelect, count: number, userId: string) {
  const parts = splitLine(line, count);
  // Make room just below the line, so the new part sits next to it on the screen.
  await tx
    .update(items)
    .set({ position: sql`${items.position} + 1` })
    .where(and(eq(items.receiptId, line.receiptId), sql`${items.position} > ${line.position}`));
  await tx
    .update(items)
    .set({ quantity: parts.kept.quantity, priceCents: parts.kept.priceCents, discountCents: parts.kept.discountCents, updatedBy: userId, updatedAt: new Date() })
    .where(eq(items.id, line.id));
  const [created] = await tx
    .insert(items)
    .values({
      receiptId: line.receiptId,
      position: line.position + 1,
      name: line.name,
      brand: line.brand,
      unit: line.unit,
      unitPriceCents: line.unitPriceCents,
      quantity: parts.moved.quantity,
      priceCents: parts.moved.priceCents,
      discountCents: parts.moved.discountCents,
      categoryId: line.categoryId,
      proposedCategory: line.proposedCategory,
      readingFlag: line.readingFlag,
      splitFromItemId: line.splitFromItemId ?? line.id,
      updatedBy: userId,
    })
    .returning({ id: items.id });
  return { itemId: created.id, kept: parts.kept, moved: parts.moved };
}

/**
 * Quantity, unit, unit price and brand to keep for a saved line (SPEC.md rule 6c). A line the
 * reading did not make (only possible through the API) is 1 "each" with no unit price or brand.
 */
function lineDetailsFrom(line: { quantity: string; unit: "each" | "kg"; unitPriceCents: number | null; brand: string | null } | undefined) {
  return line
    ? { quantity: line.quantity, unit: line.unit, unitPriceCents: line.unitPriceCents, brand: line.brand }
    : { quantity: "1", unit: "each" as const, unitPriceCents: null, brand: null };
}

/** What the review screen sends when Save receipt is tapped. */
export interface SaveReceiptInput {
  storeName: string;
  receiptNumber: string | null;
  purchaseDate: string | null;
  /** The time printed on the receipt, HH:MM, or null (rule 6d). Left as read when not sent. */
  purchaseTime?: string | null;
  totalCents: number | null;
  items: ReviewItem[];
}

/**
 * Saves a reviewed receipt into its period (SPEC.md rules 7, 8, 9 and 9a, stories US2 and US5).
 *
 * In one transaction: proposed categories become real categories (reusing one of the same name if
 * it already exists) and each creation is logged (rule 14a); the items are replaced with the
 * reviewed ones; the receipt is marked saved, which locks its photos (rule 9a).
 * Items with no category are saved as unsorted: saving is never blocked by them (rule 9).
 * A receipt whose items do not add up to its printed total is refused (rule 8): it stays unsaved,
 * with its photo, outside the period's accounts until the payer corrects it.
 * A receipt can be saved once; changes after that are item edits (step 3).
 */
export async function saveReceipt(userId: string, receiptId: string, input: SaveReceiptInput) {
  const receipt = await receiptForMember(userId, receiptId);
  assertOwnReceipt(receipt, userId);
  // Someone who left cannot add receipts (rule 2e).
  await assertCurrentMember(userId, receipt.groupId);
  if (receipt.status !== "ready") throw new ServiceError("invalid", "This receipt cannot be saved now.");
  const errors = validateReview(input);
  if (input.receiptNumber !== null && input.receiptNumber.trim().length > 60) errors.receiptNumber = "Check the receipt number.";
  // The same store and receipt number is already saved: refuse, whatever the screen showed (rule 9c).
  const duplicate = findDuplicate(
    { storeName: input.storeName, purchaseDate: input.purchaseDate, totalCents: input.totalCents, receiptNumber: input.receiptNumber },
    await savedReceiptsFor(receipt.groupId, receiptId),
  );
  if (duplicate?.kind === "block") throw new ServiceError("invalid", "This receipt is already saved in the group.");
  const chosenIds = [...new Set(input.items.map((i) => i.categoryId).filter((id): id is string => id !== null))];
  if (chosenIds.length > 0) {
    if (chosenIds.some((id) => !UUID.test(id))) errors.items = "A chosen category no longer exists.";
    else {
      const [{ n }] = await db
        .select({ n: count() })
        .from(categories)
        .where(and(eq(categories.groupId, receipt.groupId), inArray(categories.id, chosenIds)));
      if (n !== chosenIds.length) errors.items = "A chosen category no longer exists.";
    }
  }
  if (Object.keys(errors).length > 0) throw new ServiceError("invalid", "Check the receipt.", errors);
  // A line the matcher was unsure of waits for the member's answer before saving (rule 31).
  const [{ unclear }] = await db
    .select({ unclear: count() })
    .from(items)
    .where(and(eq(items.receiptId, receiptId), eq(items.matchState, "unclear")));
  if (unclear > 0) throw new ServiceError("invalid", "Confirm the lines marked for OndeVai first.");

  return db.transaction(async (tx) => {
    // Lock the receipt first, so two people tapping Save at once cannot both save it.
    const locked = await tx
      .update(receipts)
      .set({
        status: "saved",
        savedAt: new Date(),
        storeName: input.storeName.trim() || null,
        receiptNumber: input.receiptNumber?.trim() || null,
        purchaseDate: input.purchaseDate,
        ...(input.purchaseTime !== undefined ? { purchaseTime: input.purchaseTime } : {}),
        totalCents: input.totalCents,
        // Saving means the person checked the values (rule 8a).
        totalUnclear: false,
        dateUnclear: false,
        timeUnclear: false,
      })
      .where(and(eq(receipts.id, receiptId), eq(receipts.status, "ready")))
      .returning({ id: receipts.id });
    if (locked.length === 0) throw new ServiceError("invalid", "This receipt was already saved.");

    // Tax added on top is spread over the items by price, so it follows each item's rule (rule 6b).
    const groupCats = await tx.select({ id: categories.id, name: categories.name }).from(categories).where(eq(categories.groupId, receipt.groupId));
    const catName = (item: (typeof input.items)[number]) =>
      item.proposedCategory ?? groupCats.find((c) => c.id === item.categoryId)?.name ?? null;
    // Quantity, unit, unit price and brand are not edited on the review screen, so they are taken
    // from the lines the reading made (rule 6c): by id, or by position for a caller that sends no ids.
    const readLines = await tx
      .select({ id: items.id, name: items.name, quantity: items.quantity, unit: items.unit, unitPriceCents: items.unitPriceCents, brand: items.brand, splitFromItemId: items.splitFromItemId, ondevaiRequestCode: items.ondevaiRequestCode, ondevaiItemId: items.ondevaiItemId })
      .from(items)
      .where(eq(items.receiptId, receiptId))
      .orderBy(asc(items.position));
    const sameCount = readLines.length === input.items.length;
    const lineFor = (item: (typeof input.items)[number], i: number) =>
      (item.id ? readLines.find((l) => l.id === item.id) : undefined) ?? (sameCount ? readLines[i] : undefined);
    // A line matched to an OndeVai request keeps its request and list item, and has no category,
    // so it stays out of the household's split (rules 31 and 32). The screen does not send these.
    const withDetails = input.items.map((item, i) => {
      const read = lineFor(item, i);
      const neighbour = read?.ondevaiRequestCode != null;
      return {
        ...item,
        ...lineDetailsFrom(read),
        categoryId: neighbour ? null : item.categoryId,
        proposedCategory: neighbour ? null : item.proposedCategory,
        ondevaiRequestCode: read?.ondevaiRequestCode ?? null,
        ondevaiItemId: read?.ondevaiItemId ?? null,
        readId: read?.id ?? null,
      };
    });
    const spread = spreadTax(withDetails, (item) => isTaxLine({ name: item.name, category: catName(item) }));
    if (spread.taxCents !== 0) {
      await tx.update(receipts).set({ taxAddedCents: spread.taxCents }).where(eq(receipts.id, receiptId));
    }

    // Proposed categories become real ones (rule 7). Same name ignoring capitals reuses the existing one.
    // Only for items that stay: a tax line spread over the items does not make a Tax category.
    const idByKey = new Map<string, string>();
    for (const name of new Set(spread.items.map((i) => i.proposedCategory?.trim()).filter((n): n is string => Boolean(n)))) {
      const key = categoryKey(name);
      if (idByKey.has(key)) continue;
      const [existing] = await tx
        .select({ id: categories.id })
        .from(categories)
        .where(and(eq(categories.groupId, receipt.groupId), sql`lower(${categories.name}) = ${key}`));
      if (existing) {
        idByKey.set(key, existing.id);
        continue;
      }
      const [created] = await tx
        .insert(categories)
        .values({ groupId: receipt.groupId, name: name.replace(/\s+/g, " "), createdBy: userId })
        .returning({ id: categories.id });
      await tx.insert(categoryChanges).values({ categoryId: created.id, changedBy: userId, summary: `Created when saving a receipt` });
      idByKey.set(key, created.id);
    }

    await tx.delete(items).where(eq(items.receiptId, receiptId));
    const inserted = await tx.insert(items).values(
      spread.items.map((item, i) => ({
        receiptId,
        position: i + 1,
        name: item.name.trim(),
        priceCents: item.priceCents,
        taxShareCents: item.taxShareCents,
        discountCents: item.discountCents,
        quantity: item.quantity,
        unit: item.unit,
        unitPriceCents: item.unitPriceCents,
        brand: item.brand,
        categoryId: item.categoryId ?? (item.proposedCategory ? idByKey.get(categoryKey(item.proposedCategory)) ?? null : null),
        proposedCategory: null,
        ondevaiRequestCode: item.ondevaiRequestCode,
        ondevaiItemId: item.ondevaiItemId,
      })),
    ).returning({ id: items.id });

    // One send to OndeVai per chosen request that has lines, all with one send id, so a retry is
    // never recorded twice (rule 33). Sending happens after the save, never inside it.
    const withLines = [...new Set(spread.items.map((i) => i.ondevaiRequestCode).filter((c): c is string => c !== null))];
    if (withLines.length > 0) {
      const sendId = `snd_${randomBytes(8).toString("hex")}`;
      await tx.insert(ondevaiSends).values(withLines.map((requestCode) => ({ sendId, receiptId, requestCode })));
    }

    // Lines split on the review screen keep their link to the line they came from, and each part
    // shows "Split from 3 x ARROZ AGULHA" in its history (rules 8c and 14). Saving gives the lines
    // new ids, so the links are rebuilt from the read lines.
    const newIdByReadId = new Map<string, string>();
    spread.items.forEach((item, i) => {
      if (item.readId) newIdByReadId.set(item.readId, inserted[i].id);
    });
    const groupsByRoot = new Map<string, { readId: string; quantity: string }[]>();
    for (const line of readLines) {
      const root = line.splitFromItemId ?? (readLines.some((l) => l.splitFromItemId === line.id) ? line.id : null);
      if (!root) continue;
      groupsByRoot.set(root, [...(groupsByRoot.get(root) ?? []), { readId: line.id, quantity: line.quantity }]);
    }
    for (const [rootReadId, members] of groupsByRoot) {
      const root = readLines.find((l) => l.id === rootReadId);
      const newRoot = newIdByReadId.get(rootReadId);
      if (!root || !newRoot) continue;
      const originalQuantity = members.reduce((n, m) => n + Number(m.quantity), 0);
      for (const member of members) {
        const newId = newIdByReadId.get(member.readId);
        if (!newId) continue;
        if (newId !== newRoot) await tx.update(items).set({ splitFromItemId: newRoot }).where(eq(items.id, newId));
        await tx.insert(itemChanges).values({ itemId: newId, changedBy: userId, summary: `Split from ${originalQuantity} x ${root.name}` });
      }
    }
    return { receiptId, status: "saved" as const };
  });
}
