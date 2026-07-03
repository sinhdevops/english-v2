import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { serverEnv } from "@/lib/env";
import { ACCESS_COOKIE, accessTokenFor } from "@/lib/access";

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

async function unlock(formData: FormData) {
  "use server";
  const password = String(formData.get("password") ?? "");
  const next = String(formData.get("next") ?? "/") || "/";

  if (password !== serverEnv.APP_ACCESS_PASSWORD) {
    redirect(`/unlock?error=1&next=${encodeURIComponent(next)}`);
  }

  const store = await cookies();
  store.set(ACCESS_COOKIE, await accessTokenFor(password), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: ONE_YEAR_SECONDS,
  });
  redirect(next.startsWith("/") ? next : "/");
}

// Plain access gate, intentionally unstyled — this is a lock screen, not UI.
export default async function UnlockPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  const params = await searchParams;
  const next = params.next ?? "/";

  return (
    <main style={{ fontFamily: "monospace", padding: 32, maxWidth: 360, margin: "0 auto" }}>
      <h1>EngPath</h1>
      <p>Nhập mật khẩu để vào app.</p>
      {params.error && <p style={{ color: "#EF4444" }}>Sai mật khẩu, thử lại.</p>}
      <form action={unlock}>
        <input type="hidden" name="next" value={next} />
        <input
          type="password"
          name="password"
          placeholder="Mật khẩu"
          autoFocus
          style={{ display: "block", width: "100%", padding: 8, marginBottom: 12 }}
        />
        <button type="submit" style={{ padding: "8px 16px" }}>
          Mở khóa
        </button>
      </form>
    </main>
  );
}
