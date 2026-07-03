// lib/env.ts validates process.env at import time, so tests need dummy
// values in place before any module under test imports it. None of these
// are real credentials — lib/ai tests mock `fetch` and never make a real
// network call.
process.env.NEXT_PUBLIC_SUPABASE_URL ??= "https://test-project.supabase.co";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= "test-anon-key";
process.env.SUPABASE_SERVICE_ROLE_KEY ??= "test-service-role-key";
process.env.AI_API_KEY ??= "test-ai-api-key";
process.env.AI_MODEL_CHEAP ??= "gemini-2.5-flash";
process.env.AI_MODEL_SMART ??= "gemini-2.5-pro";
process.env.APP_ACCESS_PASSWORD ??= "test-password";
process.env.APP_FIXED_USER_ID ??= "00000000-0000-0000-0000-000000000000";
