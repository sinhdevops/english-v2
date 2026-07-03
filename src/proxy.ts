import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { ACCESS_COOKIE, accessTokenFor } from "@/lib/access";

/**
 * Whole-app password gate (Next 16 proxy, formerly middleware). Any request
 * without a valid access cookie is redirected to /unlock. Single-user app —
 * this is a lock, not real auth.
 *
 * If APP_ACCESS_PASSWORD is unset the gate is disabled (local dev without the
 * var), so the app never bricks; on Vercel the var is always set.
 */
export async function proxy(request: NextRequest) {
  const password = process.env.APP_ACCESS_PASSWORD;
  if (!password) return NextResponse.next();

  const cookie = request.cookies.get(ACCESS_COOKIE)?.value;
  const expected = await accessTokenFor(password);
  if (cookie === expected) return NextResponse.next();

  const url = new URL("/unlock", request.url);
  url.searchParams.set("next", request.nextUrl.pathname);
  return NextResponse.redirect(url);
}

// Gate everything except the unlock page itself, the public health check, and
// Next's own static assets.
export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|unlock|api/health).*)"],
};
