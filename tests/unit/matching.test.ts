/**
 * Tests for src/domain/matching.ts (SPEC.md rules 31, 32, 8c; contract 3.2). The requests are
 * OndeVai's real demo data (Joana's and Rui's lists, from Simeon on 10 Dec 2026).
 */
import { describe, expect, it } from "vitest";
import { brandKey, itemKey, parsePairings, planMatch, type MatchLine, type OndevaiRequest } from "@/domain/matching";

const joana: OndevaiRequest = {
  code: "JNA2P7EF",
  requesterFirstName: "Joana",
  items: [
    { itemId: 101, position: 1, product: "Café moído 250 g", brand: "Delta", rule: "only_this_brand", quantity: 1 },
    { itemId: 102, position: 2, product: "Açúcar branco 1 kg", brand: null, rule: "other_brand_ok", quantity: 1 },
    { itemId: 103, position: 3, product: "Queijo flamengo fatiado", brand: "Limiano", rule: "other_brand_ok", quantity: 1 },
  ],
};
const rui: OndevaiRequest = {
  code: "RUI9P5XC",
  requesterFirstName: "Rui",
  items: [
    { itemId: 8, position: 1, product: "Detergente da loiça", brand: "Fairy", rule: "other_brand_ok", quantity: 1 },
    { itemId: 9, position: 2, product: "Fraldas tamanho 4", brand: "Dodot", rule: "only_this_brand", quantity: 1 },
    { itemId: 10, position: 3, product: "Iogurtes naturais (pack de 4)", brand: null, rule: "other_brand_ok", quantity: 2 },
  ],
};
const line = (id: string, name: string, brand: string | null, quantity = "1.000", unit: "each" | "kg" = "each"): MatchLine => ({ id, name, brand, quantity, unit });

describe("brandKey", () => {
  it("compares brands ignoring capitals, accents and punctuation", () => {
    expect(brandKey("Lay's")).toBe(brandKey("LAY S"));
    expect(brandKey("Nestlé")).toBe("nestle");
    expect(brandKey(null)).toBeNull();
    expect(brandKey("  ")).toBeNull();
  });
});

describe("parsePairings", () => {
  const lines = [line("a", "CAFE DELTA", "Delta"), line("b", "ACUCAR", null)];
  it("keeps only pairings to real lines and real list items", () => {
    const p = parsePairings({ pairings: [
      { line: "a", request: "JNA2P7EF", item: 101, sure: true },
      { line: "zzz", request: "JNA2P7EF", item: 102, sure: true },
      { line: "b", request: "JNA2P7EF", item: 999, sure: true },
      { line: "b", request: "NOPE", item: 102, sure: true },
    ] }, lines, [joana]);
    expect(p).toEqual([{ lineId: "a", requestCode: "JNA2P7EF", itemId: 101, sure: true }]);
  });
  it("marks a line put on two items as unsure and keeps the first", () => {
    const p = parsePairings({ pairings: [
      { line: "b", request: "JNA2P7EF", item: 102, sure: true },
      { line: "b", request: "JNA2P7EF", item: 103, sure: true },
    ] }, lines, [joana]);
    expect(p).toEqual([{ lineId: "b", requestCode: "JNA2P7EF", itemId: 102, sure: false }]);
  });
  it("returns nothing for a broken answer", () => {
    expect(parsePairings(null, lines, [joana])).toEqual([]);
    expect(parsePairings({ pairings: "x" }, lines, [joana])).toEqual([]);
  });
});

describe("planMatch", () => {
  it("sends the neighbour's lines and leaves the household's alone", () => {
    const lines = [line("1", "CAFE MOIDO DELTA 250G", "Delta"), line("2", "BANANA", null, "1.195", "kg"), line("3", "ACUCAR BRANCO CNT 1KG", "Continente"), line("4", "QUEIJO FLAMENGO LIMIANO", "Limiano")];
    const plan = planMatch(lines, [joana], [
      { lineId: "1", requestCode: "JNA2P7EF", itemId: 101, sure: true },
      { lineId: "3", requestCode: "JNA2P7EF", itemId: 102, sure: true },
      { lineId: "4", requestCode: "JNA2P7EF", itemId: 103, sure: true },
    ]);
    expect(plan.assignments.map((a) => a.lineId)).toEqual(["1", "3", "4"]);
    expect(plan.assignments.every((a) => a.take === null && !a.unclear)).toBe(true);
    // Sugar was listed with no brand: Continente's own is simply "bought".
    expect(plan.outcomes).toEqual({ [itemKey("JNA2P7EF", 101)]: "bought", [itemKey("JNA2P7EF", 102)]: "bought", [itemKey("JNA2P7EF", 103)]: "bought" });
  });

  it("keeps another brand off an 'only this brand' item, and skips the item", () => {
    const plan = planMatch([line("1", "CAFE MOIDO SICAL", "Sical")], [joana], [{ lineId: "1", requestCode: "JNA2P7EF", itemId: 101, sure: true }]);
    expect(plan.assignments).toEqual([]);
    expect(plan.outcomes[itemKey("JNA2P7EF", 101)]).toBe("skipped");
  });

  it("asks the helper when the brand could not be read on an 'only this brand' item", () => {
    const plan = planMatch([line("1", "CAFE MOIDO 250G", null)], [joana], [{ lineId: "1", requestCode: "JNA2P7EF", itemId: 101, sure: true }]);
    expect(plan.assignments[0]).toMatchObject({ lineId: "1", unclear: true });
  });

  it("marks another brand on an 'other brand is fine' item as alternative", () => {
    const plan = planMatch([line("1", "QUEIJO FLAMENGO CNT", "Continente")], [joana], [{ lineId: "1", requestCode: "JNA2P7EF", itemId: 103, sure: true }]);
    expect(plan.outcomes[itemKey("JNA2P7EF", 103)]).toBe("alternative");
  });

  it("splits a line when only some of its units are for the request (rule 8c)", () => {
    // Rui asked for 2 packs of yoghurt; the receipt has 3 on one line.
    const plan = planMatch([line("1", "IOGURTE NATURAL 4X125G", "Continente", "3.000")], [rui], [{ lineId: "1", requestCode: "RUI9P5XC", itemId: 10, sure: true }]);
    expect(plan.assignments[0]).toMatchObject({ lineId: "1", take: 2 });
  });

  it("counts across lines and leaves the extra line with the household", () => {
    const lines = [line("1", "IOGURTE NATURAL", null), line("2", "IOGURTE NATURAL", null), line("3", "IOGURTE NATURAL", null)];
    const pairings = lines.map((l) => ({ lineId: l.id, requestCode: "RUI9P5XC", itemId: 10, sure: true }));
    const plan = planMatch(lines, [rui], pairings);
    expect(plan.assignments.map((a) => a.lineId)).toEqual(["1", "2"]);
  });

  it("keeps a pairing the model was unsure of, marked for the helper", () => {
    const plan = planMatch([line("1", "LEITE", null)], [rui], [{ lineId: "1", requestCode: "RUI9P5XC", itemId: 10, sure: false }]);
    expect(plan.assignments[0]).toMatchObject({ unclear: true });
  });

  it("matches against several requests on one receipt", () => {
    const lines = [line("1", "FAIRY LIMAO", "Fairy"), line("2", "CAFE DELTA", "Delta")];
    const plan = planMatch(lines, [joana, rui], [
      { lineId: "1", requestCode: "RUI9P5XC", itemId: 8, sure: true },
      { lineId: "2", requestCode: "JNA2P7EF", itemId: 101, sure: true },
    ]);
    expect(plan.assignments.map((a) => a.requestCode)).toEqual(["RUI9P5XC", "JNA2P7EF"]);
    expect(plan.outcomes[itemKey("RUI9P5XC", 9)]).toBe("skipped");
  });
});
