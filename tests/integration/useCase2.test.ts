// Integration tests for use case 2 (SPEC.md rules 38 to 45, contract section 4): OndeVai calls
// Distill's partner endpoints, and a helper with no Distill account uses the guest screen. Real
// routes and services against a scratch database, with fake OndeVai, Gemini and storage.

import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { HAVE_DB, installFakeNetwork, net, resetNet, sql, uniqueEmail } from "./fakes";

const fernanda = {
  code: "FRN8D3LV",
  requesterFirstName: "Fernanda",
  acceptedAt: "2026-11-29T18:00:00+00:00",
  items: [
    { itemId: 1, position: 1, product: "Leite", brand: null, rule: "other_brand_ok", quantity: 1 },
    { itemId: 2, position: 2, product: "Twix", brand: "Twix", rule: "other_brand_ok", quantity: 1 },
    { itemId: 3, position: 3, product: "Amendoins", brand: null, rule: "other_brand_ok", quantity: 1 },
    { itemId: 4, position: 4, product: "Café", brand: "Delta", rule: "only_this_brand", quantity: 1 },
  ],
};
const body = { returnUrl: "https://ondevai.onrender.com/deliveries/8", requests: [fernanda] };

describe.skipIf(!HAVE_DB)("use case 2: OndeVai's helper without a Distill account", () => {
  let createSession: (h: Record<string, string>, b?: unknown) => Promise<Response>;
  let lines: (code: string, who: string) => Promise<Response>;
  let guest: typeof import("@/server/services/guestReceipts");

  beforeAll(async () => {
    installFakeNetwork();
    const { POST } = await import("@/app/api/v1/guest-sessions/route");
    const { GET } = await import("@/app/api/v1/requests/[code]/lines/route");
    guest = await import("@/server/services/guestReceipts");
    createSession = (headers, b = body) =>
      POST(new Request("https://distill-ma7f.vercel.app/api/v1/guest-sessions", { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(b) }), {} as never);
    lines = (code, who) =>
      GET(new Request(`https://distill-ma7f.vercel.app/api/v1/requests/${code}/lines`, { headers: { Authorization: "Bearer test-inbound-key", "X-Acting-User": who } }), { params: Promise.resolve({ code }) });
  });
  beforeEach(() => {
    resetNet();
    // The Gaia receipt with Twix bought twice; the model pairs milk, one Twix, and is unsure of the peanuts.
    const reading = net.gemini.reading as { items: { name: string; quantity: string; price: string; unit_price: string | null; discount: string | null }[] };
    Object.assign(reading.items.find((i) => i.name.startsWith("SNACK TWIX"))!, { quantity: "2", price: "2.16", unit_price: "1.08", discount: null });
  });

  const key = { Authorization: "Bearer test-inbound-key" };

  /** OndeVai creates a session for a new helper, and the helper opens the link. */
  async function openSession(helper = uniqueEmail("rui"), sessionBody: unknown = body) {
    const res = await createSession({ ...key, "X-Acting-User": helper }, sessionBody);
    const created = await res.json();
    const token = created.url.split("/guest/")[1];
    const opened = await guest.openGuestLink(token);
    if (!("session" in opened) || !opened.session) throw new Error("link did not open");
    return { helper, token, created, session: opened.session };
  }

  /** Points the fake model at the guest's lines, as it would answer. */
  async function pairGuestLines(helper: string) {
    const rows = await sql`select l.id, l.name from guest_lines l join guest_receipts r on r.id = l.guest_receipt_id join guest_sessions s on s.id = r.session_id where s.helper_email = ${helper}`;
    const id = (prefix: string) => rows.find((r) => r.name.startsWith(prefix))!.id;
    net.gemini.pairings = [
      { line: id("LEITE"), request: "FRN8D3LV", item: 1, sure: true },
      { line: id("SNACK TWIX"), request: "FRN8D3LV", item: 2, sure: true },
      { line: id("AMENDOIM"), request: "FRN8D3LV", item: 3, sure: false },
    ];
  }

  it("refuses OndeVai's calls without the key, the helper, or with a foreign return address", async () => {
    let res = await createSession({ "X-Acting-User": "rui@example.com" });
    expect(res.status).toBe(401);
    expect((await res.json()).error.code).toBe("invalid_key");
    res = await createSession({ Authorization: "Bearer wrong", "X-Acting-User": "rui@example.com" });
    expect(res.status).toBe(401);
    res = await createSession(key);
    expect((await res.json()).error.code).toBe("invalid_body");
    res = await createSession({ ...key, "X-Acting-User": "rui@example.com" }, { ...body, returnUrl: "https://evil.example/x" });
    expect(res.status).toBe(400);
  });

  it("gives a link that opens once, stores only its hash, and closes the helper's older session", async () => {
    const { helper, token, created, session } = await openSession();
    expect(created.sessionId).toMatch(/^gs_/);
    expect(created.sessionMinutes).toBe(10);
    const [row] = await sql`select token_hash from guest_sessions where id = ${created.sessionId}`;
    expect(row.token_hash).not.toBe(token);
    expect(session.status).toBe("opened");
    expect(await guest.openGuestLink(token)).toMatchObject({ problem: "used" });
    await createSession({ ...key, "X-Acting-User": helper });
    const [old] = await sql`select status from guest_sessions where id = ${created.sessionId}`;
    expect(old.status).toBe("closed");
  });

  it("stops at 20 readings a day for a helper", async () => {
    const helper = uniqueEmail("busy");
    await sql`insert into readings (helper_email) select ${helper} from generate_series(1, 20)`;
    const res = await createSession({ ...key, "X-Acting-User": helper });
    expect(res.status).toBe(429);
    expect((await res.json()).error.code).toBe("reading_limit_reached");
  });

  it("reads, matches with a split, sends after a corrected refusal, and keeps only the sent lines", async () => {
    const { helper, token, created } = await openSession();
    let session = (await guest.guestFromCookie(token))!;
    await guest.startGuestReceipt(session);
    expect((await guest.readGuestReceipt(session, "2026-11-29")).status).toBe("ready");
    await pairGuestLines(helper);
    await guest.matchGuestReceipt(session);

    let state = await guest.guestState(session);
    const mine = state.receipt!.lines.filter((l) => l.requestCode === "FRN8D3LV");
    expect(mine).toHaveLength(3);
    expect(state.receipt!.lines.filter((l) => l.name.startsWith("SNACK TWIX")).map((l) => l.priceCents)).toEqual([108, 108]);
    await expect(guest.sendGuestReceipt(session)).rejects.toThrow("Answer the lines marked to check");
    await guest.answerGuestLine(session, mine.find((l) => l.unclear)!.id, "keep");

    net.ondevai.receiptMatch = { status: 422, body: { error: { code: "purchased_before_acceptance", message: "Before acceptance." } } };
    expect((await guest.sendGuestReceipt(session)).sent).toBe(false);
    state = await guest.guestState(session);
    expect(state.requests[0].reason).toContain("before you accepted Fernanda's request");

    await guest.correctGuestReceipt(session, { storeName: "CONTINENTE V NV GAIA", purchaseDate: "2026-11-29", purchaseTime: "20:34" });
    net.ondevai.receiptMatch = { status: 200, body: { status: "bought" } };
    session = (await guest.guestFromCookie(token))!;
    expect((await guest.sendGuestReceipt(session)).sent).toBe(true);
    const puts = net.ondevai.sent.filter((s) => s.method === "PUT");
    expect(puts[0].body!.sendId).toBe(puts[1].body!.sendId);
    expect(puts[1].body!.source).toBe("distill_guest");
    expect(puts[1].body!.totalCents).toBe(119 + 108 + 99);
    expect(puts[1].actingUser).toBe(helper);

    const [receipt] = await sql`select r.status, r.photo_path, r.delete_after > now() + interval '89 days' as kept from guest_receipts r where r.session_id = ${created.sessionId}`;
    const [{ n }] = await sql`select count(*)::int n from guest_lines l join guest_receipts r on r.id = l.guest_receipt_id where r.session_id = ${created.sessionId}`;
    expect(receipt).toMatchObject({ status: "sent", photo_path: null, kept: true });
    expect(n).toBe(3);

    const look = await lines("FRN8D3LV", helper);
    const found = await look.json();
    expect(found).toMatchObject({ status: "sent", sessionId: created.sessionId });
    expect(found.match.source).toBe("distill_guest");
    expect((await lines("FRN8D3LV", uniqueEmail("other"))).status).toBe(403);
  });

  it("OndeVai down during a guest send: the helper can send again", async () => {
    const { helper, token } = await openSession();
    const session = (await guest.guestFromCookie(token))!;
    await guest.startGuestReceipt(session);
    await guest.readGuestReceipt(session, "2026-11-29");
    await pairGuestLines(helper);
    net.gemini.pairings = (net.gemini.pairings as { sure: boolean }[]).map((p) => ({ ...p, sure: true }));
    await guest.matchGuestReceipt(session);
    net.ondevai.receiptMatch = "timeout";
    expect(await guest.sendGuestReceipt(session)).toEqual({ sent: false, unavailable: true });
    net.ondevai.receiptMatch = { status: 200, body: { status: "bought" } };
    expect((await guest.sendGuestReceipt(session)).sent).toBe(true);
  });

  it("deletes everything when the 10 minutes run out, and tells OndeVai", async () => {
    // Its own request code: a request has one helper, and FRN8D3LV was sent above by another.
    const code = `EXP${Date.now() % 100000}`;
    const { helper, token, created, session } = await openSession(uniqueEmail("late"), { ...body, requests: [{ ...fernanda, code }] });
    await guest.startGuestReceipt(session);
    expect(await (await lines(code, helper)).json()).toMatchObject({ status: "in_progress" });
    await sql`update guest_sessions set expires_at = now() - interval '1 minute' where id = ${created.sessionId}`;
    expect((await guest.guestFromCookie(token))?.status).toBe("expired");
    const [{ n }] = await sql`select count(*)::int n from guest_receipts where session_id = ${created.sessionId}`;
    expect(n).toBe(0);
    expect(await (await lines(code, helper)).json()).toMatchObject({ status: "expired" });
  });
});
