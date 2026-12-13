// Integration tests for use case 1 (SPEC.md rules 29 to 37): a member's receipt with lines for
// Joana's OndeVai request, against a scratch database and a fake OndeVai. Includes OndeVai asleep,
// down, refusing, and a disconnect made in OndeVai.

import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { HAVE_DB, installFakeNetwork, matchLine, memberWithReceipt, net, resetNet, saveInput, sql } from "./fakes";

describe.skipIf(!HAVE_DB)("use case 1: a member's receipt for the household and Joana", () => {
  let ondevaiR: typeof import("@/server/services/ondevaiReceipts");
  let receipts: typeof import("@/server/services/receipts");
  let connections: typeof import("@/server/services/ondevai");

  beforeAll(async () => {
    installFakeNetwork();
    ondevaiR = await import("@/server/services/ondevaiReceipts");
    receipts = await import("@/server/services/receipts");
    connections = await import("@/server/services/ondevai");
  });
  beforeEach(() => resetNet());

  /** A saved receipt: milk and eggs for Joana, bread for the household. */
  async function savedReceipt() {
    const m = await memberWithReceipt([
      { name: "LEITE MG MIMOSA 1L", priceCents: 178, quantity: 2, brand: "Mimosa" },
      { name: "OVOS SOLO M 12UN", priceCents: 329, brand: "Solo" },
      { name: "PAO DE FORMA", priceCents: 440 },
    ]);
    await ondevaiR.chooseRequests(m.userId, m.receiptId, ["JNA2P7EF"]);
    await matchLine(m.items[0].id, 101);
    await matchLine(m.items[1].id, 103);
    await receipts.saveReceipt(m.userId, m.receiptId, await saveInput(m.receiptId));
    return m;
  }

  it("asks the question only when connected, in euros, with an accepted request", async () => {
    const m = await memberWithReceipt([{ name: "PAO", priceCents: 100 }]);
    expect((await ondevaiR.requestsForReceipt(m.userId, m.groupId)).availability).toBe("ok");
    net.ondevai.accepted = { status: 200, body: { requests: [] } };
    expect((await ondevaiR.requestsForReceipt(m.userId, m.groupId)).availability).toBe("none");
    const notConnected = await memberWithReceipt([{ name: "PAO", priceCents: 100 }], false);
    expect((await ondevaiR.requestsForReceipt(notConnected.userId, notConnected.groupId)).availability).toBe("not_connected");
  });

  it("keeps Joana's lines out of the household split and sends only them", async () => {
    const m = await savedReceipt();
    const saved = await sql`select name, category_id, ondevai_request_code from items where receipt_id = ${m.receiptId} order by position`;
    expect(saved.filter((s) => s.ondevai_request_code === "JNA2P7EF")).toHaveLength(2);
    expect(saved.find((s) => s.name === "PAO DE FORMA")?.category_id).not.toBeNull();
    expect(saved.filter((s) => s.ondevai_request_code).every((s) => s.category_id === null)).toBe(true);

    const block = await ondevaiR.sendToOndevai(m.userId, m.receiptId);
    expect(block.requests[0].sendStatus).toBe("sent");
    const put = net.ondevai.sent.find((s) => s.method === "PUT")!;
    expect(put.actingUser).toBe("pedro@example.com");
    expect(put.key).toBe("Bearer test-ondevai-key");
    expect(put.body!.totalCents).toBe(507);
    expect(put.body!.storeNameAsPrinted).toBe("CONTINENTE V NV GAIA");
    expect((put.body!.items as { outcome: string }[]).map((i) => i.outcome)).toEqual(["bought", "skipped", "alternative"]);
    expect(JSON.stringify(put.body)).not.toContain("PAO DE FORMA");
  });

  it("refuses to save while a match is unsure", async () => {
    const m = await memberWithReceipt([{ name: "OVOS SOLO M 12UN", priceCents: 329, brand: "Solo" }]);
    await ondevaiR.chooseRequests(m.userId, m.receiptId, ["JNA2P7EF"]);
    await matchLine(m.items[0].id, 103, true);
    await expect(receipts.saveReceipt(m.userId, m.receiptId, await saveInput(m.receiptId))).rejects.toThrow("Confirm the lines marked for OndeVai");
    await ondevaiR.answerMatch(m.userId, m.items[0].id, "keep");
    await expect(receipts.saveReceipt(m.userId, m.receiptId, await saveInput(m.receiptId))).resolves.toBeDefined();
  });

  it("OndeVai asleep or down: waits, then sends with the same send id", async () => {
    const m = await savedReceipt();
    net.ondevai.receiptMatch = { status: 503, body: { error: { code: "unavailable", message: "Down" } } };
    let block = await ondevaiR.sendToOndevai(m.userId, m.receiptId);
    expect(block.requests[0].sendStatus).toBe("waiting");
    expect(block.requests[0].canSendAgain).toBe(true);
    expect(block.requests[0].reason).toBe("OndeVai did not answer. Tap Send again in a minute.");

    net.ondevai.receiptMatch = "timeout";
    block = await ondevaiR.sendToOndevai(m.userId, m.receiptId);
    expect(block.requests[0].sendStatus).toBe("waiting");

    net.ondevai.receiptMatch = { status: 200, body: { status: "bought" } };
    block = await ondevaiR.sendToOndevai(m.userId, m.receiptId);
    expect(block.requests[0].sendStatus).toBe("sent");
    const ids = new Set(net.ondevai.sent.filter((s) => s.method === "PUT").map((s) => s.body!.sendId));
    expect(ids.size).toBe(1);
  });

  it("OndeVai not answering when asked for requests: the member is told, nothing is lost", async () => {
    const m = await memberWithReceipt([{ name: "PAO", priceCents: 100 }]);
    net.ondevai.accepted = "timeout";
    await expect(ondevaiR.requestsForReceipt(m.userId, m.groupId)).rejects.toThrow("OndeVai did not answer");
    const [{ n }] = await sql`select count(*)::int n from ondevai_connections where user_id = ${m.userId}`;
    expect(n).toBe(1);
  });

  it("a wrong partner key waits instead of being shown as a refusal", async () => {
    const m = await savedReceipt();
    net.ondevai.receiptMatch = { status: 401, body: { error: { code: "invalid_key", message: "Wrong key" } } };
    const block = await ondevaiR.sendToOndevai(m.userId, m.receiptId);
    expect(block.requests[0].sendStatus).toBe("waiting");
    expect(block.requests[0].canMove).toBe(false);
  });

  it("a cancelled request can be moved back to the household, and is logged", async () => {
    const m = await savedReceipt();
    net.ondevai.receiptMatch = { status: 409, body: { error: { code: "request_not_accepted", message: "No longer waiting." } } };
    const block = await ondevaiR.sendToOndevai(m.userId, m.receiptId);
    expect(block.requests[0].sendStatus).toBe("cancelled");
    expect(block.requests[0].reason).toBe("Joana's request was cancelled on OndeVai. These lines weren't sent.");
    await ondevaiR.moveToHousehold(m.userId, m.receiptId, "JNA2P7EF");
    const [{ n }] = await sql`select count(*)::int n from items where receipt_id = ${m.receiptId} and ondevai_request_code is not null`;
    const logged = await sql`select 1 from item_changes c join items i on i.id = c.item_id where i.receipt_id = ${m.receiptId} and c.summary like 'Moved to the household%'`;
    expect(n).toBe(0);
    expect(logged).toHaveLength(2);
  });

  it("a sent request cannot be moved to the household", async () => {
    const m = await savedReceipt();
    await ondevaiR.sendToOndevai(m.userId, m.receiptId);
    await expect(ondevaiR.moveToHousehold(m.userId, m.receiptId, "JNA2P7EF")).rejects.toThrow("Only lines OndeVai did not accept");
  });

  it("a disconnect made in OndeVai is noticed on the Group screen and when sending", async () => {
    const m = await memberWithReceipt([{ name: "PAO", priceCents: 100 }]);
    net.ondevai.accepted = { status: 503 };
    expect((await connections.checkConnection(m.userId)).connection).not.toBeNull();
    net.ondevai.accepted = { status: 403, body: { error: { code: "not_connected", message: "Not connected" } } };
    const checked = await connections.checkConnection(m.userId);
    expect(checked.disconnected).toBe(true);
    expect(await connections.getConnection(m.userId)).toBeNull();

    resetNet();
    const s = await savedReceipt();
    net.ondevai.receiptMatch = { status: 403, body: { error: { code: "not_connected", message: "Not connected" } } };
    const block = await ondevaiR.sendToOndevai(s.userId, s.receiptId);
    expect(block.requests[0].sendStatus).toBe("waiting");
    expect(block.requests[0].reason).toContain("Reconnect OndeVai");
  });
});
