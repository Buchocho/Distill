# Assignment 3: checks on the live apps

Last updated: 23 Dec 2026 (results of the joint test of 15 Dec added).

What has been checked by hand on the live apps (Distill on Vercel, OndeVai on Render), and what is still open. The automatic tests are listed at the end. Step A3-11 in SPEC.md.

The live checks use OndeVai's demo account `pedro@example.com` as the helper. Old receipts get a corrected date and time on the review screen, so the purchase is after the request was accepted (OndeVai checks this).

## Joint test, 15 Dec 2026

Maduabuchi and Simeon tested both apps together on the live sites. These were manual user tests: a person signed in, went through both apps in different scenarios, and compared what happened with the expected result. They used the same receipts in both apps: a request was created in OndeVai with the items on a receipt, then followed through Distill and OndeVai. The totals below are as reported by Maduabuchi.

| Tests | Passed | Failed |
|---|---|---|
| 45 | 44 | 1 |

They cover connecting accounts, use case 1 (a member's receipt), use case 2 (a guest helper), security, and data and privacy.

## Earlier checks, 11 and 12 Dec 2026

| Date | What | Result |
|---|---|---|
| 11 Dec 2026 | Connect OndeVai, Cancel on OndeVai's page, Disconnect from Distill | All three work; Disconnect also removed it on OndeVai |
| 12 Dec 2026 | Use case 1, a receipt all for Pedro's request (3 lines, 3,40 €, one weighed) | Sent; status followed Bought, Delivered, Repaid |
| 12 Dec 2026 | Use case 1, a mixed receipt (1 line for Pedro, 3 for the household, 5,81 €) | Pedro's line sent; household lines kept their categories and stayed in Categories and Balance; Pedro's line in neither |
| 12 Dec 2026 | POST /guest-sessions with Distill's key, from a terminal | 201 with a link; the key on Vercel works |

## Open: the failed test

| What | Expected | What happens | Way round it |
|---|---|---|---|
| Connect a second OndeVai account while another is connected (SPEC.md rule 28) | The new account replaces the old one | The Group screen shows only Disconnect while an account is connected, so there is no button to connect another | Disconnect first, then connect the other account |

The replacing itself is built (`connectOndevai` in `src/server/services/ondevai.ts`); the Group screen (`invite/OndevaiSection.tsx`) does not offer it. Not fixed before the report of 23 Dec.

## Automatic tests

Last run on 23 Dec 2026: 214 unit, 15 integration and 14 end to end tests, all passed.

| Command | What | Where it runs |
|---|---|---|
| `npm test` | Unit tests of every rule in `src/domain`, including the 3.2 body, outcomes, refusals, guest times and limits | Anywhere |
| `npm run test:integration` | The real services and partner routes against a scratch database, with fake OndeVai, Gemini and storage: both use cases, OndeVai asleep, down (timeout, 503), a wrong key, refusals, a cancelled request, a disconnect made in OndeVai, the 10 minutes running out | Needs `TEST_DATABASE_URL`: an empty database with the migrations applied, never the live one |
| `npm run test:e2e` | At a phone viewport: every OndeVai, partner and guest endpoint refuses a caller without sign in, key or guest link | Needs Playwright's browser for the page tests |
