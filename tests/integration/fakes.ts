// Fakes and helpers for the integration tests (step A3-11): a fake network for OndeVai, Gemini
// and photo storage, OndeVai's demo request JNA2P7EF, and rows for a group with one receipt.
// Each test sets how OndeVai answers, so OndeVai asleep, down or refusing can be tested on purpose.

import postgres from "postgres";
import { readFileSync } from "node:fs";

/** True when a scratch database was given; otherwise the integration tests are skipped. */
export const HAVE_DB = Boolean(process.env.TEST_DATABASE_URL);

/** A direct connection, for setting up rows and checking results. */
export const sql = postgres(process.env.TEST_DATABASE_URL ?? "postgres://skipped", { max: 2 });

/** OndeVai's demo request for Joana (contract 3.1): milk any brand x2, Delta coffee only, Continente eggs. */
export const joana = {
  code: "JNA2P7EF",
  status: "accepted",
  requesterFirstName: "Joana",
  acceptedAt: "2026-11-29T18:00:00+00:00",
  items: [
    { itemId: 101, position: 1, product: "Leite meio-gordo", brand: null, rule: "other_brand_ok", quantity: 2 },
    { itemId: 102, position: 2, product: "Café", brand: "Delta", rule: "only_this_brand", quantity: 1 },
    { itemId: 103, position: 3, product: "Ovos", brand: "Continente", rule: "other_brand_ok", quantity: 1 },
  ],
};

/** The reading Gemini gives for the Continente Gaia receipt (tests/fixtures). */
export function gaiaReading() {
  return JSON.parse(readFileSync(new URL("../fixtures/reading-continente-gaia.json", import.meta.url), "utf8"));
}

type Answer = { status: number; body?: unknown } | "timeout";

/** How the fakes answer, and what was sent to OndeVai. Tests change these. */
export const net = {
  ondevai: {
    accepted: { status: 200, body: { requests: [joana] } } as Answer,
    receiptMatch: { status: 200, body: { code: "JNA2P7EF", status: "bought" } } as Answer,
    status: { status: 200, body: { code: "JNA2P7EF", status: "bought", repaid: false } } as Answer,
    sent: [] as { path: string; method: string; actingUser: string | undefined; key: string | undefined; body: Record<string, unknown> | null }[],
  },
  gemini: { reading: null as unknown, pairings: [] as unknown[] },
};

/** Sets OndeVai's answers back to the happy case and forgets what was sent. */
export function resetNet() {
  net.ondevai.accepted = { status: 200, body: { requests: [joana] } };
  net.ondevai.receiptMatch = { status: 200, body: { code: "JNA2P7EF", status: "bought" } };
  net.ondevai.status = { status: 200, body: { code: "JNA2P7EF", status: "bought", repaid: false } };
  net.ondevai.sent = [];
  net.gemini.reading = gaiaReading();
  net.gemini.pairings = [];
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body ?? null), { status, headers: { "content-type": "application/json" } });

/** Turns a test answer into a response, or a network failure like a fetch that times out. */
function reply(answer: Answer): Response {
  if (answer === "timeout") throw new DOMException("The operation timed out.", "TimeoutError");
  return json(answer.status, answer.body);
}

/** Replaces the network for the services under test. Anything unexpected fails the test. */
export function installFakeNetwork() {
  globalThis.fetch = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = String(input instanceof Request ? input.url : input);
    const method = init.method ?? "GET";
    if (url.startsWith("https://ondevai.onrender.com/api/v1/")) {
      const headers = (init.headers ?? {}) as Record<string, string>;
      const path = url.slice("https://ondevai.onrender.com/api/v1".length);
      net.ondevai.sent.push({ path, method, actingUser: headers["X-Acting-User"], key: headers.Authorization, body: init.body ? JSON.parse(String(init.body)) : null });
      if (path.startsWith("/helpers/me/requests")) return reply(net.ondevai.accepted);
      if (path.endsWith("/receipt-match")) return reply(net.ondevai.receiptMatch);
      if (path.startsWith("/requests/")) return reply(net.ondevai.status);
      if (path.startsWith("/connections/")) return new Response(null, { status: 204 });
    }
    if (url.includes("generativelanguage.googleapis.com")) {
      const asked = String(init.body);
      const answer = asked.includes("inline_data") ? net.gemini.reading : { pairings: net.gemini.pairings };
      return json(200, { candidates: [{ content: { parts: [{ text: JSON.stringify(answer) }] } }] });
    }
    if (url.startsWith("http://storage.test/storage/v1/")) {
      if (url.includes("/upload/sign/")) return json(200, { url: "/object/upload/sign/receipt-photos/x?token=tok" });
      if (method === "DELETE") return json(200, []);
      return new Response(new Uint8Array([255, 216, 255]), { status: 200, headers: { "content-type": "image/jpeg" } });
    }
    throw new Error(`Unexpected network call in a test: ${method} ${url}`);
  }) as typeof fetch;
}

/** A unique email, so tests never collide with each other or with earlier runs. */
export const uniqueEmail = (name: string) => `${name}.${Date.now()}.${Math.floor(Math.random() * 1e6)}@test.distill`;

/**
 * A member with a euro group, an open period and one receipt in review with the given lines,
 * connected to OndeVai as pedro@example.com when `connected`. Returns the ids.
 */
export async function memberWithReceipt(lines: { name: string; priceCents: number; quantity?: number; brand?: string | null }[], connected = true) {
  const [user] = await sql`insert into users (id, email, display_name) values (gen_random_uuid(), ${uniqueEmail("ana")}, 'Ana') returning id`;
  const [group] = await sql`insert into groups (name, currency, close_rule, invite_token, created_by) values ('Flat', 'EUR', 'month_end', ${uniqueEmail("t")}, ${user.id}) returning id`;
  await sql`insert into group_members (group_id, user_id, joined_on) values (${group.id}, ${user.id}, '2026-12-01')`;
  const [ledger] = await sql`insert into ledgers (group_id, starts_on, ends_on, status) values (${group.id}, '2026-12-01', '2026-12-31', 'open') returning id`;
  const total = lines.reduce((sum, l) => sum + l.priceCents, 0);
  const [receipt] = await sql`insert into receipts (group_id, ledger_id, paid_by, created_by, status, store_name, purchase_date, purchase_time, total_cents)
    values (${group.id}, ${ledger.id}, ${user.id}, ${user.id}, 'ready', 'CONTINENTE V NV GAIA', '2026-12-12', '18:42', ${total}) returning id`;
  const items: { id: string; name: string }[] = [];
  for (const [i, l] of lines.entries()) {
    const quantity = l.quantity ?? 1;
    const [item] = await sql`insert into items (receipt_id, position, name, price_cents, quantity, unit, unit_price_cents, brand)
      values (${receipt.id}, ${i + 1}, ${l.name}, ${l.priceCents}, ${quantity}, 'each', ${Math.round(l.priceCents / quantity)}, ${l.brand ?? null}) returning id, name`;
    items.push(item as { id: string; name: string });
  }
  if (connected) {
    await sql`delete from ondevai_connections where ondevai_email = 'pedro@example.com'`;
    await sql`insert into ondevai_connections (user_id, connection_id, ondevai_email, first_name) values (${user.id}, ${"con_" + Date.now()}, 'pedro@example.com', 'Pedro')`;
  }
  return { userId: user.id as string, groupId: group.id as string, receiptId: receipt.id as string, items };
}

/** Marks a receipt line as matched to a list item of Joana's request, as the matcher would. */
export async function matchLine(itemId: string, listItemId: number, unclear = false) {
  await sql`update items set ondevai_request_code = 'JNA2P7EF', ondevai_item_id = ${listItemId}, match_state = ${unclear ? "unclear" : null}, category_id = null where id = ${itemId}`;
}

/** The body Save needs: every current line of the receipt, with a category name for household lines. */
export async function saveInput(receiptId: string) {
  const rows = await sql`select id, name, price_cents from items where receipt_id = ${receiptId} order by position`;
  return {
    storeName: "CONTINENTE V NV GAIA",
    receiptNumber: null,
    purchaseDate: "2026-12-12",
    purchaseTime: "18:42",
    totalCents: rows.reduce((sum, r) => sum + r.price_cents, 0),
    items: rows.map((r) => ({ id: r.id, name: r.name, priceCents: r.price_cents, discountCents: null, categoryId: null, proposedCategory: "Groceries" })),
  };
}
