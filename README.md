# Distill

Shared shopping, sorted. The fair way to split grocery bills.

MVP for the Information Systems Architecture course (FEUP), by Maduabuchi Ogugua Dibiaezue.

Assignment 3 integrates Distill with [OndeVai](https://github.com/SimeonKillemaes/Ondevai), by Simeon Killemaes: a helper's receipt, read by Distill, sets the amount a neighbour repays in OndeVai.

- What is built: [SPEC.md](SPEC.md)
- Architecture and folders: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- Data tables: [docs/DATA_MODEL.md](docs/DATA_MODEL.md)
- Where each file and function lives: [docs/CODE_MAP.md](docs/CODE_MAP.md)
- Business rules and build progress: [docs/BUSINESS_RULES.md](docs/BUSINESS_RULES.md)
- Integration with OndeVai: [feature spec](docs/features/ondevai-integration.md), [API contract](docs/API_CONTRACT.md), [test results](docs/A3_LIVE_CHECKS.md)
- Rules for the LLM agent: [CLAUDE.md](CLAUDE.md)
- Work log: [docs/WORKLOG.md](docs/WORKLOG.md)

## Run locally

1. `npm install`
2. Copy `.env.example` to `.env.local` and fill in the values.
3. `npm run db:migrate`
4. `npm run dev` and open http://localhost:3000

Tests: `npm test` (unit), `npm run test:integration` (needs a scratch database in `TEST_DATABASE_URL`), `npm run test:e2e` (phone size browser).

## Stack

Next.js on Vercel, PostgreSQL with sign in and photo storage on Supabase, Gemini for reading receipts.
