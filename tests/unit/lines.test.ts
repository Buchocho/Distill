/** Tests for src/domain/lines.ts: splitting a line by quantity and showing quantities (SPEC.md rules 6c, 8c). */
import { describe, expect, it } from "vitest";
import { canSplit, plainQuantity, quantityLabel, splitLine } from "@/domain/lines";

const rice = { quantity: "3", unit: "each" as const, unitPriceCents: 150, priceCents: 450, discountCents: null };

describe("canSplit", () => {
  it("allows a count of two or more", () => {
    expect(canSplit(rice)).toBe(true);
    expect(canSplit({ ...rice, quantity: "2" })).toBe(true);
  });
  it("refuses one unit, a weight, a fraction, a voucher and an empty price", () => {
    expect(canSplit({ ...rice, quantity: "1" })).toBe(false);
    expect(canSplit({ ...rice, quantity: "1.195", unit: "kg" })).toBe(false);
    expect(canSplit({ ...rice, quantity: "2", unit: "kg" })).toBe(false);
    expect(canSplit({ ...rice, quantity: "2.5" })).toBe(false);
    expect(canSplit({ ...rice, priceCents: -100 })).toBe(false);
    expect(canSplit({ ...rice, priceCents: 0 })).toBe(false);
  });
});

describe("splitLine", () => {
  it("gives each part its quantity times the unit price", () => {
    const r = splitLine(rice, 1);
    expect(r.kept).toEqual({ quantity: "2", priceCents: 300, discountCents: null });
    expect(r.moved).toEqual({ quantity: "1", priceCents: 150, discountCents: null });
  });

  it("divides an offer by quantity, and the parts always add up to the line", () => {
    // "3 for 2": three at 1,50 printed, 3,00 paid. The 1,50 off is shared 2 to 1.
    const r = splitLine({ ...rice, priceCents: 300 }, 1);
    expect(r.kept.priceCents + r.moved.priceCents).toBe(300);
    expect(r.kept.priceCents).toBe(200);
    expect(r.moved.priceCents).toBe(100);
  });

  it("rounds odd cents with the largest remainder, never losing one", () => {
    const r = splitLine({ quantity: "3", unit: "each", unitPriceCents: 33, priceCents: 100, discountCents: null }, 2);
    expect(r.kept.priceCents + r.moved.priceCents).toBe(100);
  });

  it("divides the line price by quantity when no unit price was printed", () => {
    const r = splitLine({ ...rice, unitPriceCents: null, priceCents: 500 }, 2);
    expect(r.kept).toMatchObject({ quantity: "1", priceCents: 167 });
    expect(r.moved).toMatchObject({ quantity: "2", priceCents: 333 });
  });

  it("divides the discount in proportion to the new prices", () => {
    const r = splitLine({ ...rice, discountCents: 30 }, 1);
    expect(r.kept.discountCents).toBe(20);
    expect(r.moved.discountCents).toBe(10);
  });

  it("refuses to move nothing, everything, or part of a unit", () => {
    expect(() => splitLine(rice, 0)).toThrow();
    expect(() => splitLine(rice, 3)).toThrow();
    expect(() => splitLine(rice, 1.5)).toThrow();
    expect(() => splitLine({ ...rice, unit: "kg" }, 1)).toThrow();
  });
});

describe("quantities as the database gives them back, with three decimals", () => {
  it("drops trailing zeros", () => {
    expect(plainQuantity("1.000")).toBe("1");
    expect(plainQuantity("3.000")).toBe("3");
    expect(plainQuantity("0.640")).toBe("0.64");
    expect(plainQuantity("1.195")).toBe("1.195");
    expect(plainQuantity("2")).toBe("2");
  });
  it("shows nothing for one unit and lets a count of three be split", () => {
    expect(quantityLabel({ quantity: "1.000", unit: "each", unitPriceCents: 99 }, "EUR")).toBeNull();
    expect(quantityLabel({ quantity: "3.000", unit: "each", unitPriceCents: 150 }, "EUR")).toMatch(/^3 × 1,50\s€$/);
    expect(quantityLabel({ quantity: "1.195", unit: "kg", unitPriceCents: 119 }, "EUR")).toMatch(/^1,195 kg/);
    expect(canSplit({ quantity: "3.000", unit: "each", priceCents: 450 })).toBe(true);
    expect(splitLine({ quantity: "3.000", unit: "each", unitPriceCents: 150, priceCents: 450, discountCents: null }, 1).moved.quantity).toBe("1");
  });
});

describe("quantityLabel", () => {
  it("shows nothing for one unit", () => {
    expect(quantityLabel({ quantity: "1", unit: "each", unitPriceCents: 99 }, "EUR")).toBeNull();
  });
  it("shows a weight with a comma for the euro", () => {
    expect(quantityLabel({ quantity: "1.195", unit: "kg", unitPriceCents: 119 }, "EUR")).toMatch(/^1,195 kg × 1,19\s€$/);
  });
  it("shows a count, and units when no unit price was printed", () => {
    expect(quantityLabel({ quantity: "2", unit: "each", unitPriceCents: 89 }, "EUR")).toMatch(/^2 × 0,89\s€$/);
    expect(quantityLabel({ quantity: "3", unit: "each", unitPriceCents: null }, "EUR")).toBe("3 units");
  });
  it("uses a point for the dollar", () => {
    expect(quantityLabel({ quantity: "0.5", unit: "kg", unitPriceCents: 400 }, "USD")).toBe("0.5 kg × $4.00");
  });
});
