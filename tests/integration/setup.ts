// Runs before each integration test file: points the services at the scratch database and sets
// made-up keys, so nothing can reach a real service (step A3-11).

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgres://skipped";
process.env.ONDEVAI_PARTNER_KEY = "test-ondevai-key";
process.env.DISTILL_INBOUND_KEY = "test-inbound-key";
process.env.GEMINI_MODEL = "test-model";
process.env.GEMINI_API_KEY = "test-gemini-key";
process.env.NEXT_PUBLIC_SUPABASE_URL = "http://storage.test";
process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-key";
