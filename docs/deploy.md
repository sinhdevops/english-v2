# Deploy lên Vercel

App khóa toàn bộ bằng password (`src/proxy.ts` → `/unlock`), nên có thể deploy
công khai mà vẫn riêng tư. Bạn tự thao tác trên Vercel (tôi không có quyền).

## Trước khi deploy

- `pnpm build` chạy pass ở máy (cần `.env.local`).
- Schema đã áp lên Supabase và `pnpm seed:content` đã chạy (xem
  `docs/verify-report.md`). Nếu chưa, app deploy vẫn lên nhưng dữ liệu học
  chưa có.
- **Đổi `APP_ACCESS_PASSWORD`** thành mật khẩu thật (mặc định dev đang là
  `engpath-dev-2026`).

## Các bước trên Vercel

1. Đẩy repo lên GitHub (hoặc GitLab/Bitbucket).
2. Vào https://vercel.com → **Add New… → Project** → import repo `english-v2`.
3. Framework preset: **Next.js** (tự nhận). Build command / output để mặc định.
4. Mục **Environment Variables**, dán đúng các biến sau (lấy giá trị từ
   `.env.local` của bạn — **không** commit file này):

   | Biến | Ghi chú |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | URL project Supabase |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | anon key |
   | `SUPABASE_SERVICE_ROLE_KEY` | service role — **để scope Production**, không bật cho Preview nếu lo ngại |
   | `AI_API_KEY` | Gemini API key |
   | `AI_MODEL_CHEAP` | `gemini-2.5-flash` |
   | `AI_MODEL_SMART` | `gemini-2.5-flash` (pro không có free tier) |
   | `APP_ACCESS_PASSWORD` | mật khẩu khóa app (đặt mạnh) |
   | `APP_FIXED_USER_ID` | UUID user cố định (như trong `.env.local`) |

   Không cần `SUPABASE_DB_PASSWORD` trên Vercel (chỉ dùng lúc `db push` ở máy).

5. **Deploy**. Chờ build xong.

## Verify production (sau khi bạn deploy, báo tôi URL)

Tôi sẽ kiểm và ghi kết quả vào `docs/verify-report.md`:

- `GET https://<app>.vercel.app/api/health` → `{ ok: true, db: true }`.
- Mở `https://<app>.vercel.app/` → bị chuyển tới `/unlock`.
- Nhập `APP_ACCESS_PASSWORD` → vào được, mở `/dev` gọi thử action.

## Ghi chú vận hành

- Supabase free tier tạm dừng project sau ~1 tuần không hoạt động — học hằng
  ngày thì không sao; nếu app "chết" sau thời gian nghỉ, vào dashboard bấm
  resume.
- Đổi mật khẩu app: đổi `APP_ACCESS_PASSWORD` trên Vercel → redeploy → cookie cũ
  tự hết hiệu lực (token cookie = hash của mật khẩu).
- Vercel Hobby đủ cho app 1 người; không cần cấu hình thêm.
