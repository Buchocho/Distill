// Unit tests for src/domain/guest.ts: guest sessions requested by OndeVai (SPEC.md rules 38 to 44,
// API contract 4.1 and 4.2). The body follows the contract's example for POST /guest-sessions.

import { describe, expect, it } from "vitest";
import {
  checkSessionBody, guestLimitReached, guestMayAct, isEmail, isOndevaiAddress, linesStatus, resultUrl, sessionLive, startOfLisbonDay, timeLeft,
} from "@/domain/guest";

const request = {
  code: "FRN8D3LV",
  requesterFirstName: "Fernanda",
  acceptedAt: "2026-12-12T16:40:00+00:00",
  allowedStores: [{ id: 1, name: "Continente Matosinhos" }],
  items: [{ itemId: 210, position: 1, product: "Arroz agulha", brand: null, rule: "other_brand_ok", quantity: 2 }],
};
const body = { returnUrl: "https://ondevai.onrender.com/deliveries/8", requests: [request] };

describe("checkSessionBody", () => {
  it("accepts the contract's example", () => {
    const input = checkSessionBody(body);
    expect("error" in input).toBe(false);
    if (!("error" in input)) {
      expect(input.returnUrl).toBe("https://ondevai.onrender.com/deliveries/8");
      expect(input.requests[0].code).toBe("FRN8D3LV");
      expect(input.requests[0].items[0].quantity).toBe(2);
    }
  });
  it("refuses a return address that is not on OndeVai's site", () => {
    for (const returnUrl of ["https://evil.example/", "https://ondevai.onrender.com.evil.example/x", "http://ondevai.onrender.com/x", "https://user@ondevai.onrender.com/x", "/deliveries/8"]) {
      expect(checkSessionBody({ ...body, returnUrl }), returnUrl).toHaveProperty("error");
    }
  });
  it("refuses no requests, a request without items or code, and a request twice", () => {
    expect(checkSessionBody({ ...body, requests: [] })).toHaveProperty("error");
    expect(checkSessionBody({ ...body, requests: [{ ...request, items: [] }] })).toHaveProperty("error");
    expect(checkSessionBody({ ...body, requests: [{ ...request, code: "" }] })).toHaveProperty("error");
    expect(checkSessionBody({ ...body, requests: [request, request] })).toHaveProperty("error");
    expect(checkSessionBody(null)).toHaveProperty("error");
  });
});

describe("addresses and emails", () => {
  it("knows OndeVai's site", () => {
    expect(isOndevaiAddress("https://ondevai.onrender.com/deliveries/8")).toBe(true);
    expect(isOndevaiAddress("https://ondevai.onrender.com")).toBe(false);
    expect(isOndevaiAddress("not a url")).toBe(false);
  });
  it("checks the acting user is an email", () => {
    expect(isEmail("rui@example.com")).toBe(true);
    expect(isEmail("rui")).toBe(false);
    expect(isEmail(null)).toBe(false);
  });
});

describe("guestLimitReached", () => {
  it("stops a helper at 20 readings a day, then all helpers at 100", () => {
    expect(guestLimitReached(19, 99)).toBeNull();
    expect(guestLimitReached(20, 0)).toBe("reading_limit_reached");
    expect(guestLimitReached(3, 100)).toBe("partner_limit_reached");
  });
});

describe("startOfLisbonDay", () => {
  it("is midnight UTC in winter, when Portugal is on UTC", () => {
    expect(startOfLisbonDay(new Date("2026-12-12T15:30:00Z")).toISOString()).toBe("2026-12-12T00:00:00.000Z");
  });
  it("is 23:00 UTC the day before in summer", () => {
    expect(startOfLisbonDay(new Date("2026-07-10T08:00:00Z")).toISOString()).toBe("2026-07-09T23:00:00.000Z");
    // Just after midnight in Lisbon, still the evening before in UTC.
    expect(startOfLisbonDay(new Date("2026-07-09T23:30:00Z")).toISOString()).toBe("2026-07-09T23:00:00.000Z");
  });
});

describe("session times", () => {
  const now = new Date("2026-12-12T18:30:00Z");
  const created = { status: "created", linkExpiresAt: new Date("2026-12-12T18:31:00Z"), openedAt: null, expiresAt: null };
  it("keeps an unopened link for 2 minutes and an opened session for 10", () => {
    expect(sessionLive(created, now)).toBe(true);
    expect(sessionLive({ ...created, linkExpiresAt: new Date("2026-12-12T18:29:00Z") }, now)).toBe(false);
    expect(sessionLive({ ...created, status: "opened", openedAt: now, expiresAt: new Date("2026-12-12T18:40:00Z") }, now)).toBe(true);
    expect(sessionLive({ ...created, status: "opened", openedAt: now, expiresAt: new Date("2026-12-12T18:29:59Z") }, now)).toBe(false);
    expect(sessionLive({ ...created, status: "sent" }, now)).toBe(false);
  });
  it("reports none, in progress or expired for a request with nothing sent", () => {
    expect(linesStatus([], now)).toBe("none");
    expect(linesStatus([created], now)).toBe("in_progress");
    expect(linesStatus([{ ...created, status: "closed" }], now)).toBe("expired");
  });
});

describe("ending a session", () => {
  it("returns the helper to OndeVai's page with the session and the result", () => {
    expect(resultUrl("https://ondevai.onrender.com/deliveries/8", "gs_7d4e5f6a", "sent"))
      .toBe("https://ondevai.onrender.com/deliveries/8?sessionId=gs_7d4e5f6a&result=sent");
  });
  it("lets a Send finish up to 90 seconds after the 10 minutes, and nothing else", () => {
    const end = new Date("2026-12-12T18:40:00Z");
    expect(guestMayAct(end, new Date("2026-12-12T18:39:59Z"))).toBe(true);
    expect(guestMayAct(end, new Date("2026-12-12T18:40:30Z"))).toBe(false);
    expect(guestMayAct(end, new Date("2026-12-12T18:40:30Z"), true)).toBe(true);
    expect(guestMayAct(end, new Date("2026-12-12T18:41:31Z"), true)).toBe(false);
    expect(guestMayAct(null, end)).toBe(false);
  });
  it("shows the time left and warns from 5 minutes", () => {
    const end = new Date("2026-12-12T18:40:00Z");
    expect(timeLeft(end, new Date("2026-12-12T18:30:00Z"))).toEqual({ minutes: 10, seconds: 0, warn: false });
    expect(timeLeft(end, new Date("2026-12-12T18:35:00Z"))).toEqual({ minutes: 5, seconds: 0, warn: true });
    expect(timeLeft(end, new Date("2026-12-12T18:45:00Z"))).toEqual({ minutes: 0, seconds: 0, warn: true });
  });
});
