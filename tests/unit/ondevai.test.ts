// Unit tests for src/domain/ondevai.ts: connecting an OndeVai account (SPEC.md rules 27 to 29,
// API contract section 2). The exchange answer is checked against OndeVai's example file shape.

import { describe, expect, it } from "vitest";
import {
  CALLBACK_PATH, connectMessage, connectPageUrl, errorCode, parseConnection, parseOutcome, readCallback,
} from "@/domain/ondevai";

describe("connectPageUrl", () => {
  it("opens OndeVai's connect page with the state and Distill's callback", () => {
    const url = new URL(connectPageUrl("abc123", "https://distill-ma7f.vercel.app"));
    expect(url.origin + url.pathname).toBe("https://ondevai.onrender.com/connect/distill");
    expect(url.searchParams.get("state")).toBe("abc123");
    expect(url.searchParams.get("returnUrl")).toBe(`https://distill-ma7f.vercel.app${CALLBACK_PATH}`);
  });
});

describe("readCallback", () => {
  const q = (s: string) => new URLSearchParams(s);
  it("accepts a code when the state matches", () => {
    expect(readCallback(q("code=k7Qp2xVb9LmA&state=s1"), "s1")).toEqual({ kind: "code", code: "k7Qp2xVb9LmA" });
  });
  it("refuses a code when the state differs, is missing, or Distill has none", () => {
    expect(readCallback(q("code=k7&state=other"), "s1").kind).toBe("invalid");
    expect(readCallback(q("code=k7"), "s1").kind).toBe("invalid");
    expect(readCallback(q("code=k7&state=s1"), null).kind).toBe("invalid");
  });
  it("reads a cancel from OndeVai", () => {
    expect(readCallback(q("error=cancelled&state=s1"), "s1")).toEqual({ kind: "cancelled" });
  });
  it("refuses a matching state with no code", () => {
    expect(readCallback(q("state=s1"), "s1").kind).toBe("invalid");
    expect(readCallback(q("code=%20&state=s1"), "s1").kind).toBe("invalid");
  });
});

describe("parseConnection", () => {
  it("keeps the connection id, email in lower case and first name", () => {
    expect(parseConnection({ connectionId: "con_4e8a9c21", ondevaiEmail: "Ana@Example.com", firstName: "Ana" }))
      .toEqual({ connectionId: "con_4e8a9c21", ondevaiEmail: "ana@example.com", firstName: "Ana" });
  });
  it("allows a missing first name", () => {
    expect(parseConnection({ connectionId: "con_1", ondevaiEmail: "a@b.pt" })?.firstName).toBeNull();
  });
  it("refuses an answer without a connection id or a real email", () => {
    expect(parseConnection({ ondevaiEmail: "a@b.pt" })).toBeNull();
    expect(parseConnection({ connectionId: "con_1", ondevaiEmail: "nope" })).toBeNull();
    expect(parseConnection(null)).toBeNull();
    expect(parseConnection("con_1")).toBeNull();
  });
});

describe("errorCode", () => {
  it("reads the code from OndeVai's error shape", () => {
    expect(errorCode({ error: { code: "code_invalid", message: "x" } })).toBe("code_invalid");
  });
  it("returns null for any other shape", () => {
    expect(errorCode({ error: "code_invalid" })).toBeNull();
    expect(errorCode(undefined)).toBeNull();
  });
});

describe("connect outcomes", () => {
  it("names the OndeVai account when connected", () => {
    expect(connectMessage("connected", "ana@example.com")).toBe("Done. Your OndeVai account ana@example.com is connected.");
  });
  it("reads only known outcomes from the address", () => {
    expect(parseOutcome("expired")).toBe("expired");
    expect(parseOutcome("hacked")).toBeNull();
    expect(parseOutcome(undefined)).toBeNull();
  });
});
