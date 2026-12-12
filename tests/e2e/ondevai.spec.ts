// End to end tests for connecting an OndeVai account (SPEC.md rules 27 to 29), at a phone viewport.
// The full connect flow needs a real Google sign in and OndeVai's live connect page, so it is
// checked by hand on the live app (CLAUDE.md: tests never reach real services). These tests check
// that every entry point refuses or redirects someone who is not signed in.

import { expect, test } from "@playwright/test";

const GROUP = "00000000-0000-0000-0000-000000000001";

test("the OndeVai connection API refuses callers who are not signed in", async ({ request }) => {
  for (const method of ["GET", "POST", "DELETE"] as const) {
    const res = await request.fetch("/api/v1/me/ondevai", { method, data: method === "POST" ? { code: "x" } : undefined, maxRedirects: 0 });
    expect(res.status(), method).toBe(401);
  }
});

test("Connect OndeVai sends a signed out visitor to sign in, not to OndeVai", async ({ page }) => {
  await page.goto(`/connect/ondevai/start?groupId=${GROUP}`);
  await expect(page).toHaveURL(new RegExp(`/login\\?next=${encodeURIComponent(`/groups/${GROUP}/invite`)}`));
});

test("OndeVai's callback does nothing for a signed out visitor", async ({ page }) => {
  await page.goto("/connect/ondevai/callback?code=abc&state=xyz");
  await expect(page).toHaveURL(/\/login\?next=%2Fgroups/);
});

// Use case 1 (SPEC.md rules 30 to 36): every OndeVai receipt endpoint refuses callers who are not signed in.
test("the OndeVai receipt API refuses callers who are not signed in", async ({ request }) => {
  const R = "00000000-0000-0000-0000-000000000002";
  const calls: [string, "GET" | "PUT" | "PATCH" | "POST"][] = [
    [`/api/v1/groups/${GROUP}/ondevai-requests`, "GET"],
    [`/api/v1/receipts/${R}/ondevai-requests`, "PUT"],
    [`/api/v1/items/${R}/ondevai`, "PATCH"],
    [`/api/v1/receipts/${R}/match`, "POST"],
    [`/api/v1/receipts/${R}/ondevai`, "GET"],
    [`/api/v1/receipts/${R}/ondevai/send`, "POST"],
    [`/api/v1/receipts/${R}/ondevai/JNA2P7EF/move`, "POST"],
  ];
  for (const [path, method] of calls) {
    const res = await request.fetch(path, { method, data: method === "GET" ? undefined : {}, maxRedirects: 0 });
    expect(res.status(), `${method} ${path}`).toBe(401);
  }
});

// Use case 2 (contract section 4): the endpoints OndeVai calls refuse anyone without Distill's partner key.
test("the partner endpoints refuse calls without the partner key", async ({ request }) => {
  const post = await request.post("/api/v1/guest-sessions", { data: {}, headers: { "X-Acting-User": "rui@example.com" } });
  expect(post.status()).toBe(401);
  expect((await post.json()).error.code).toBe("invalid_key");
  const get = await request.get("/api/v1/requests/FRN8D3LV/lines", { headers: { Authorization: "Bearer wrong", "X-Acting-User": "rui@example.com" } });
  expect(get.status()).toBe(401);
  expect((await get.json()).error.code).toBe("invalid_key");
});

// Use case 2 (SPEC.md rules 38, 39, 42): the guest screen and its API need a live guest link.
test("the guest API refuses anyone without a guest link, and an unknown link says so", async ({ request }) => {
  for (const [path, method] of [["/api/v1/guest", "GET"], ["/api/v1/guest/photo", "POST"], ["/api/v1/guest/send", "POST"], ["/api/v1/guest/finish", "POST"]] as const) {
    const res = await request.fetch(path, { method, data: method === "POST" ? {} : undefined });
    expect(res.status(), path).toBe(403);
  }
  const link = await request.get("/guest/short", { maxRedirects: 0 });
  expect(link.status()).toBe(307);
  expect(link.headers().location).toContain("/guest?problem=unknown");
});
