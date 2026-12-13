// Unit tests for src/domain/ondevaiSend.ts: what Distill sends to OndeVai for a request (SPEC.md
// rules 30, 31, 34 and 37; API contract 3.1 and 3.2). Uses the shape of OndeVai's demo request
// JNA2P7EF (Joana: milk any brand x2, Delta coffee only, Continente eggs any brand).

import { describe, expect, it } from "vitest";
import {
  lineReference, outcomesFor, parseAcceptedRequests, parseRequest, receiptMatchBody, receiptReference,
  refusalMessage, refusalOutcome, type SendLine,
} from "@/domain/ondevaiSend";

const joana = {
  code: "JNA2P7EF",
  status: "accepted",
  requesterFirstName: "Joana",
  acceptedAt: "2026-12-12T17:05:00+00:00",
  items: [
    { itemId: 101, position: 1, product: "Leite meio-gordo", brand: null, rule: "other_brand_ok", quantity: 2 },
    { itemId: 102, position: 2, product: "Café", brand: "Delta", rule: "only_this_brand", quantity: 1 },
    { itemId: 103, position: 3, product: "Ovos", brand: "Continente", rule: "other_brand_ok", quantity: 1 },
  ],
};
const request = parseRequest(joana)!;

const line = (id: string, ondevaiItemId: number, priceCents: number, extra: Partial<SendLine> = {}): SendLine => ({
  id, name: `LINE ${id}`, brand: null, quantity: "1.000", unit: "each", unitPriceCents: priceCents, priceCents, ondevaiItemId, ...extra,
});

const receipt = {
  id: "3f2a9c1e-5b7d-4e8a-9c21-7d4e5f6a8b9c",
  storeName: " CONTINENTE BOM DIA FOZ ",
  purchaseDate: "2026-12-12",
  purchaseTime: "18:42:00",
  totalCents: 4732,
};

describe("parseRequest and parseAcceptedRequests", () => {
  it("reads OndeVai's request with its items and acceptance time", () => {
    expect(request.code).toBe("JNA2P7EF");
    expect(request.requesterFirstName).toBe("Joana");
    expect(request.acceptedAt).toBe("2026-12-12T17:05:00+00:00");
    expect(request.items.map((i) => [i.itemId, i.rule, i.quantity])).toEqual([
      [101, "other_brand_ok", 2], [102, "only_this_brand", 1], [103, "other_brand_ok", 1],
    ]);
  });
  it("leaves out malformed items and requests", () => {
    const odd = parseRequest({ code: "X1", items: [{ itemId: "7", product: "x" }, { itemId: 8, product: "Arroz", quantity: 0 }] });
    expect(odd?.items).toEqual([{ itemId: 8, position: 0, product: "Arroz", brand: null, rule: "other_brand_ok", quantity: 1 }]);
    expect(parseRequest({ items: [] })).toBeNull();
    expect(parseAcceptedRequests({ requests: [joana, { code: "" }, null] })).toHaveLength(1);
    expect(parseAcceptedRequests({ requests: [] })).toEqual([]);
    expect(parseAcceptedRequests("nope")).toEqual([]);
  });
});

describe("outcomesFor", () => {
  it("is skipped with no line, bought with the listed brand or no listed brand", () => {
    const o = outcomesFor(request, [line("a", 101, 178, { brand: "Mimosa" }), line("b", 102, 449, { brand: "Delta" })]);
    expect(o.get(101)).toBe("bought");
    expect(o.get(102)).toBe("bought");
    expect(o.get(103)).toBe("skipped");
  });
  it("is alternative only for another brand on an item that allows it", () => {
    expect(outcomesFor(request, [line("c", 103, 329, { brand: "Solo" })]).get(103)).toBe("alternative");
    expect(outcomesFor(request, [line("c", 103, 329, { brand: "CONTINENTE" })]).get(103)).toBe("bought");
    // A brand the receipt did not show is not counted as another brand.
    expect(outcomesFor(request, [line("c", 103, 329)]).get(103)).toBe("bought");
    // "Only this brand" is never alternative: the member confirmed the line is the requested one.
    expect(outcomesFor(request, [line("d", 102, 449, { brand: "Nicola" })]).get(102)).toBe("bought");
  });
});

describe("receiptMatchBody", () => {
  const lines = [
    line("9c217d4e-0000-0000-0000-000000000001", 101, 178, { name: "LEITE MG MIMOSA 1L", brand: "Mimosa", quantity: "2.000", unitPriceCents: 89 }),
    line("9c217d4e-0000-0000-0000-000000000002", 103, 329, { name: "OVOS SOLO M 12UN", brand: "Solo" }),
  ];
  const body = receiptMatchBody(receipt, request, lines, "snd_5b7d4e8a", "distill_member")!;

  it("sends every item once, with only the matched lines", () => {
    expect(body.items.map((i) => [i.itemId, i.outcome, i.lines.length])).toEqual([
      [101, "bought", 1], [102, "skipped", 0], [103, "alternative", 1],
    ]);
    expect(body.totalCents).toBe(507);
    expect(body.receiptTotalCents).toBe(4732);
  });
  it("uses the contract's ids, field names and formats", () => {
    expect(body.receiptReference).toBe("rcp_3f2a9c1e5b7d4e8a9c217d4e5f6a8b9c");
    expect(body.sendId).toBe("snd_5b7d4e8a");
    expect(body.source).toBe("distill_member");
    expect(body.storeNameAsPrinted).toBe("CONTINENTE BOM DIA FOZ");
    expect(body.purchaseDate).toBe("2026-12-12");
    expect(body.purchaseTime).toBe("18:42");
    expect(body.items[0].lines[0]).toEqual({
      lineId: "ln_9c217d4e000000000000000000000001", name: "LEITE MG MIMOSA 1L", brand: "Mimosa",
      quantity: 2, unit: "each", unitPriceCents: 89, priceCents: 178,
    });
    expect(Object.keys(body)).not.toContain("storeName");
  });
  it("sends a weighed line's quantity as a decimal number", () => {
    const kg = receiptMatchBody(receipt, request, [line("e", 101, 142, { unit: "kg", quantity: "1.195" })], "snd_1", "distill_member")!;
    expect(kg.items[0].lines[0].quantity).toBe(1.195);
    expect(kg.items[0].lines[0].unit).toBe("kg");
  });
  it("leaves out lines for another request and sends nothing when none are for this one", () => {
    const other = line("f", 999, 500);
    expect(receiptMatchBody(receipt, request, [...lines, other], "snd_1", "distill_member")!.totalCents).toBe(507);
    expect(receiptMatchBody(receipt, request, [other], "snd_1", "distill_member")).toBeNull();
  });
  it("sends an empty store name as null", () => {
    expect(receiptMatchBody({ ...receipt, storeName: "  " }, request, lines, "snd_1", "distill_member")!.storeNameAsPrinted).toBeNull();
  });
  it("builds the references from ids", () => {
    expect(receiptReference("a-b")).toBe("rcp_ab");
    expect(lineReference("c-d")).toBe("ln_cd");
  });
});

describe("refusals", () => {
  it("maps OndeVai's error codes to what happens to the send", () => {
    expect(refusalOutcome("request_not_accepted")).toBe("cancelled");
    expect(refusalOutcome("request_not_found")).toBe("cancelled");
    expect(refusalOutcome("not_connected")).toBe("waiting");
    expect(refusalOutcome("not_found")).toBe("waiting");
    expect(refusalOutcome("invalid_key")).toBe("waiting");
    expect(refusalOutcome("purchased_before_acceptance")).toBe("not_accepted");
    expect(refusalOutcome(null)).toBe("not_accepted");
  });
  it("says what happened in plain words", () => {
    expect(refusalMessage("cancelled", "request_not_accepted", "Joana", null, null)).toBe("Joana's request was cancelled on OndeVai. These lines weren't sent.");
    expect(refusalMessage("cancelled", "request_not_accepted", "Joana", "delivered", null)).toBe("Send to OndeVai before marking it delivered.");
    expect(refusalMessage("not_accepted", "purchased_before_acceptance", "Joana", null, null)).toContain("before you accepted Joana's request");
    expect(refusalMessage("not_accepted", "brand_rule_broken", "Joana", null, "OndeVai says no.")).toBe("OndeVai says no.");
    expect(refusalMessage("waiting", "not_connected", "Joana", null, null)).toContain("Reconnect OndeVai");
    expect(refusalMessage("waiting", "unavailable", "Joana", null, null)).toBe("OndeVai did not answer. Tap Send again in a minute.");
    // A guest's date or time refusal waits for a correction, and keeps its own reason.
    expect(refusalMessage("waiting", "purchased_before_acceptance", "Joana", null, null)).toContain("before you accepted Joana's request");
  });
});
