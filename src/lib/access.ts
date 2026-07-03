/**
 * Access-gate helpers shared by proxy.ts (Edge) and the /unlock server action.
 * Deliberately dependency-free and Web-Crypto-only so it is safe to import
 * from the Edge runtime — no `server-only`, no env, no node: builtins.
 */
export const ACCESS_COOKIE = "engpath_access";

/**
 * Derives the opaque cookie token from the app password, so the raw password
 * is never stored in the cookie. Same input → same token, checked per request.
 */
export async function accessTokenFor(password: string): Promise<string> {
  const data = new TextEncoder().encode(`engpath-access:${password}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
