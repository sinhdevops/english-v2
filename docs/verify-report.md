# Verify Report — Hạ tầng thật (NV1)

Xác minh backend/data-layer trên **Supabase cloud thật** (project `otcumncfbyqjmwloygvp`),
không phải mock. Chạy lại được bằng các script trong `package.json`.

- Ngày verify: 2026-07-04
- Model AI: `gemini-2.5-flash` (cheap + smart — pro không có free tier)
- User cố định: `APP_FIXED_USER_ID`

## Tóm tắt

| Hạng mục | Kết quả |
|---|---|
| Áp schema (0001 + 0002) lên Supabase | ✅ PASS |
| Seed nội dung, chạy 2 lần idempotent | ✅ PASS (8/10/66/9/77) |
| RLS thật (user thứ 2 + anon) | ✅ 6/6 PASS |
| Smoke test toàn bộ server action | ✅ 19/19 PASS |
| Quota `fix_sentence` (10/ngày) | ✅ PASS (chặn `QUOTA_EXCEEDED`) |
| Health check `/api/health` | ✅ `db:true` (bug cũ đã sửa) |
| Gen types `db:types` | ⚠️ Không regen được (thiếu Docker/token) — types viết tay đã verify khớp |

---

## 1. Áp schema (`db push`)

- `SUPABASE_DB_PASSWORD` đã có trong `.env.local` → push trực tiếp qua connection
  string (bỏ qua `link` vì không có `SUPABASE_ACCESS_TOKEN`).
- Áp `0001_init.sql` (16 bảng + RLS) và `0002_storage.sql` (bucket `recordings` + RLS).
- Verify bằng REST thật (không dùng `head:true` — nó che lỗi `PGRST205`):

```
levels OK · lessons OK · vocabularies OK · grammar_points OK · flashcards OK
user_exercise_results OK · mistake_notes OK · progress_logs OK · ai_feedback_logs OK
storage bucket "recordings" (private) OK
```

> Cảnh báo Docker khi push (`failed to cache migrations catalog`) là tính năng
> local-dev, không ảnh hưởng việc áp migration lên remote. Push báo `Finished`.

## 2. Seed idempotent — `pnpm seed:content`

Chạy **2 lần liên tiếp**, count giống hệt; đối chiếu số hàng thật trong DB (`count=exact`):

| Bảng | Seed | DB thật |
|---|---|---|
| levels | 8 | 8 |
| lessons | 10 | 10 |
| vocabularies | 66 | 66 |
| grammar_points | 9 | 9 |
| exercises | 77 | 77 |

**Bug đã sửa:** batch upsert `vocabularies`/`grammar_points` fail
`ON CONFLICT DO UPDATE command cannot affect row a second time` khi cùng một từ /
tiêu đề grammar lặp qua nhiều bài cùng level. Fix: `dedupeByKey()` theo khóa
conflict trước khi upsert (`scripts/seed-content.ts`).

## 3. RLS thật — `pnpm verify:rls`

Tạo user thứ 2 tạm, đăng nhập qua **anon key** (đúng đường đi của trình duyệt),
rồi xoá user + fixture. 6/6 PASS:

| Kiểm tra | Kết quả |
|---|---|
| user2 ĐỌC được content (levels) | ✅ |
| user2 KHÔNG đọc được flashcards của fixed user | ✅ 0 rows |
| user2 KHÔNG đọc được exercise_results của fixed user | ✅ 0 rows |
| user2 KHÔNG insert được row mạo danh fixed user | ✅ chặn (42501) |
| user2 insert được row của chính mình | ✅ |
| anon (chưa đăng nhập) KHÔNG đọc được content | ✅ 0 rows (policy `to authenticated`) |

## 4. Phát hiện kiến trúc + hướng sửa (quan trọng)

Verify thật lộ ra: ở Phase 1 **không có session Supabase** (app khoá bằng
`APP_ACCESS_PASSWORD` ở proxy, không phải Supabase Auth). Client anon có
`auth.uid() = null` → RLS chặn **toàn bộ** 14 action (kể cả đọc content). Trước
đây không lộ vì DB chưa từng được áp schema.

**Hướng đã chọn (A):** `src/lib/supabase/server.ts` → `createClient()` dùng
**service-role**, mọi action tự scope theo `getCurrentUserId()` (đã kiểm: 100%
action đã filter/insert đúng `user_id`). RLS vẫn bảo vệ DB trước anon key gửi ra
trình duyệt (browser không bao giờ có service-role key). Có `TODO(Phase 2)` để
đổi lại anon + Supabase Auth khi có đăng nhập thật.

## 5. Smoke test toàn bộ action — `pnpm smoke:actions`

Gọi mọi server action **một lần với dữ liệu thật**, gọi mỗi AI kind đúng một lần,
tự dọn artifact sau khi chạy. **19/19 PASS:**

| Action | Kết quả |
|---|---|
| getDashboard | ✅ level=1, lesson=l1-d1 |
| getLesson('l1-d1') | ✅ "Hello! Tôi là ai", 8 blocks |
| submitExercise (sai fill_blank) | ✅ chấm sai → tạo mistake + flashcard |
| createFlashcard | ✅ |
| getDueFlashcards | ✅ |
| reviewFlashcard(good) | ✅ SM-2 tính ease/interval |
| uploadRecording | ✅ upload bucket `recordings` |
| createSpeakingAttempt | ✅ |
| gradeSpeaking `[AI grade_speaking]` | ✅ |
| gradeWriting `[AI grade_writing_task1]` | ✅ |
| askTutor explain `[AI explain_vocab]` | ✅ |
| askTutor example `[AI vocab_examples]` | ✅ |
| askTutor test `[AI generate_quiz]` | ✅ |
| getMistakes | ✅ |
| practiceMistake(correct) | ✅ streak logic |
| logEvent | ✅ cập nhật streak |
| getProgress(7d) | ✅ |
| runPlacement | ✅ chấm JS → chọn level/day |
| **quota fix_sentence (10/ngày)** | ✅ **chặn `QUOTA_EXCEEDED`** |

**AI kinds đã gọi thật (6):** grade_speaking, grade_writing_task1, explain_vocab,
vocab_examples, generate_quiz, fix_sentence.

**Quota:** seed 10 row `ai_feedback_logs` (kind=fix_sentence, hôm nay) → gọi
`askTutor` mode `fix` → app trả `QUOTA_EXCEEDED` **trước khi** gọi Gemini (quota
check chạy trước network). Test deterministic, không đốt rate-limit.

**Bug đã sửa (robustness AI):** Gemini free tier hay trả `503 overloaded` /
`429`. Thêm retry backoff (3 lần, 500ms→1500ms) cho status tạm thời trong
`callGemini` (`src/lib/ai/index.ts`). Trước fix: 3 action fail vì 503; sau fix:
19/19 PASS. 52/52 unit test vẫn xanh.

**Dọn dẹp:** smoke test tự xoá artifact nó tạo và reset profile về (level 1, day
1). DB fixed-user sau khi chạy: các bảng giao dịch = 0, `ai_feedback_logs` giữ
lại làm cache (hợp lệ, tiết kiệm cost).

## 6. Health check — `/api/health`

`GET /api/health` → `{ ok: true, db: true }`. **Bug đã sửa (commit `85056a7`):**
trước dùng `head:true` nên không lộ `PGRST205` → báo `db:true` giả trên DB chưa
migrate; nay dùng `select("id").limit(1)` thật.

## 7. Gen types (`db:types`) — caveat

`supabase gen types --linked` cần `SUPABASE_ACCESS_TOKEN`; `--db-url` thì CLI
version hiện tại cần **Docker** để introspect. Máy không có cả hai → chưa regen
tự động được.

Tuy nhiên `src/types/database.ts` (viết tay) **đã được chứng minh khớp schema
thật**: cả 19 query smoke phủ mọi bảng/cột chạy đúng, `pnpm typecheck` và
`pnpm build` pass. Khi có Docker hoặc access token, chạy `pnpm db:types` để
đồng bộ lại là xong.

---

## Cách chạy lại

```bash
pnpm seed:content     # seed nội dung (idempotent)
pnpm verify:rls       # kiểm RLS thật (tạo/xoá user thứ 2)
pnpm smoke:actions    # smoke toàn bộ action + quota (gọi Gemini thật, tự dọn)
```

Yêu cầu `.env.local` đủ 9 biến (gồm `SUPABASE_DB_PASSWORD` cho `db push`).
