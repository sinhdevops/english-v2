import { z } from "zod";

/**
 * Public env: safe to import from client components. Next.js inlines
 * `NEXT_PUBLIC_*` at build time, so each var must be referenced by its
 * literal `process.env.NEXT_PUBLIC_X` — never through a dynamic key.
 */
const publicEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.string().url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(1),
});

export const publicEnv = publicEnvSchema.parse({
  NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
});

/**
 * Server-only env. Importing this file from a client component is a bug —
 * `server-only` makes that a build error instead of a leaked secret.
 */
import "server-only";

const serverEnvSchema = z.object({
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  AI_API_KEY: z.string().min(1),
  AI_MODEL_CHEAP: z.string().min(1),
  AI_MODEL_SMART: z.string().min(1),
  APP_ACCESS_PASSWORD: z.string().min(1),
  APP_FIXED_USER_ID: z.string().uuid(),
});

export const serverEnv = serverEnvSchema.parse({
  SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
  AI_API_KEY: process.env.AI_API_KEY,
  AI_MODEL_CHEAP: process.env.AI_MODEL_CHEAP,
  AI_MODEL_SMART: process.env.AI_MODEL_SMART,
  APP_ACCESS_PASSWORD: process.env.APP_ACCESS_PASSWORD,
  APP_FIXED_USER_ID: process.env.APP_FIXED_USER_ID,
});
