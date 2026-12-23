# Contract examples (API contract v1, draft 0.4)

Note on this copy: copied from OndeVai's repository (`docs/contract-examples`) on 23 Dec 2026. Drafts 0.5 and 0.6 are covered: 0.5 is already in the files and 0.6 did not change them. OndeVai's automated tests read these files; Distill's do not, and check the send body against the contract's 3.2 example in `tests/unit/ondevaiSend.test.ts`. The text below is OndeVai's.

The example files of section 7 of `docs/API_CONTRACT.md`. Both sides test that they send and accept exactly these shapes. Store ids and names are OndeVai's real ones; codes, items and emails are illustrative (contract, section 1).

| File | Shows | Taken from |
|---|---|---|
| `connection-exchange-response.json` | Response 201 of `POST /connections/exchange` | Contract section 2, unchanged (file added in draft 0.3) |
| `accepted-requests.json` | Response of 3.1 with two requests | First request: contract 3.1. Second (`PDR7K4MW`): added, because the contract shows one |
| `receipt-match-member.json` | Body of 3.2, use case 1: bought, alternative, skipped | Contract 3.2, unchanged |
| `receipt-match-guest.json` | Body of 3.2, use case 2 | Added; matches the request in 4.1 (`FRN8D3LV`, item 210) |
| `receipt-match-two-lines.json` | One item covered by two receipt lines | Added; request `JNA2P7EF` of 3.1 |
| `receipt-match-weighed.json` | A line in kg | Added; request `PDR7K4MW` of `accepted-requests.json` |
| `receipt-match-response.json` | Response 200 of 3.2 | Contract 3.2, unchanged |
| `request-status.json` | Response of 3.3 | Contract 3.3, unchanged |
| `guest-session-request.json` | Body of 4.1 with two requests | First request: contract 4.1. Second (`SFA3N6WT`): added |
| `guest-session-response.json` | Response 201 of 4.1 | Contract 4.1, unchanged |
| `request-lines-sent.json` | Response of 4.2, `status: "sent"` | Contract 4.2; `match` is the body of `receipt-match-guest.json` |
| `request-lines-none.json` | Response of 4.2, `status: "none"` | Added; `sessionId` and `sentAt` are `null`, `match` is left out |

## Error files

One file per error code in sections 1 to 4. Only the message of `request_not_accepted` comes from the contract; the other messages are OndeVai's proposal. The HTTP status is not part of the body:

| File | Status | Sent by |
|---|---|---|
| `error-invalid_body.json` | 400 | both |
| `error-items_incomplete.json` | 400 | OndeVai |
| `error-invalid_key.json` | 401 | both |
| `error-not_connected.json` | 403 | OndeVai |
| `error-not_the_helper.json` | 403 | both |
| `error-request_not_found.json` | 404 | OndeVai |
| `error-not_found.json` | 404 | both |
| `error-method_not_allowed.json` | 405 | both |
| `error-request_not_accepted.json` | 409 | OndeVai |
| `error-already_matched.json` | 409 | OndeVai |
| `error-receipt_already_used.json` | 409 | OndeVai |
| `error-line_already_used.json` | 409 | OndeVai |
| `error-code_invalid.json` | 422 | OndeVai |
| `error-nothing_bought.json` | 422 | OndeVai |
| `error-purchased_before_acceptance.json` | 422 | OndeVai |
| `error-purchase_time_missing.json` | 422 | OndeVai |
| `error-brand_rule_broken.json` | 422 | OndeVai |
| `error-reading_limit_reached.json` | 429 | Distill |
| `error-partner_limit_reached.json` | 429 | Distill |
| `error-internal_error.json` | 500 | both |
| `error-unavailable.json` | 503 | both |
