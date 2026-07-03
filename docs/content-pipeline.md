# Content pipeline — soạn bài học hằng tuần

Mục tiêu: mỗi tuần chỉ cần vài lệnh để có thêm 7 bài học đúng chuẩn, có audio,
đã vào DB. Nội dung bài do model sinh nhưng **luôn** được validate bằng
`LessonSchema` (`src/types/content.ts`) trước khi lưu, nên không có bài hỏng
lọt vào repo.

## Điều kiện

- `.env.local` đủ biến (xem README). `AI_MODEL_SMART` nên là `gemini-2.5-flash`
  cho setup ~0đ (pro không có trên free tier).
- Python + edge-tts + ffmpeg cho audio (xem `scripts/gen-audio/README.md`).
- Curriculum của level đã có: `content/curriculum/level-<N>.json`. Level 1 đã
  soạn đủ 30 ngày; muốn thêm level mới thì soạn file curriculum tương ứng trước.

## Quy trình 4 bước (ví dụ: soạn tuần tiếp theo, ngày 11–17)

### Bước 1 — Generate (máy sinh, có validate + retry an toàn)

```bash
pnpm generate:lesson --level 1 --days 11-17
```

- Đọc curriculum ngày 11–17, dùng 2 bài cũ (d1, d2) làm few-shot, gọi model
  SMART sinh JSON đúng `LessonSchema`.
- Bài nào sai schema → retry 1 lần (feed lỗi zod cho model). Vẫn sai → ghi vào
  `content/_rejected/l1-dN.json` (+ `.error.txt`) để bạn xem, **không làm hỏng
  cả batch**. Bài đã tồn tại được bỏ qua (xoá file nếu muốn sinh lại).
- Cuối batch tự chạy lại manifest audio và in số token + chi phí ước tính.

### Bước 2 — Duyệt tay (bắt buộc)

Đọc các file `content/lessons/l1-d11.json` … `l1-d17.json`. Kiểm nhanh:

- Từ vựng đúng chủ đề, đúng 6–8 từ, nghĩa tiếng Việt chuẩn.
- Điểm ngữ pháp khớp `grammarPoint` của curriculum.
- Câu ví dụ/nghe tự nhiên, không có từ ngoài phạm vi A1 (trừ từ đang dạy).
- `explainVi` của từng exercise dễ hiểu.

Sửa tay trực tiếp file JSON nếu cần. Có gì trong `content/_rejected/` thì sửa
tay rồi chuyển sang `content/lessons/`. Sau khi sửa, chạy lại
`pnpm audio:manifest` để đồng bộ path audio.

### Bước 3 — Gen audio (idempotent)

```bash
pnpm gen:audio
```

Chỉ sinh mp3 còn thiếu cho các bài mới; bài cũ được bỏ qua. Nếu bạn sửa text
sau khi đã có audio, xoá file mp3 cũ tương ứng (hoặc `--force`) rồi chạy lại.

### Bước 4 — Seed vào DB (idempotent)

```bash
pnpm seed:content
```

Upsert levels/lessons/vocab/grammar/exercises. Chạy nhiều lần không nhân đôi.
Cảnh báo (không lỗi) nếu có `audioFile` chưa có file trên đĩa.

## Tóm tắt lệnh (copy-paste)

```bash
pnpm generate:lesson --level 1 --days 11-17   # 1. sinh
# 2. đọc & sửa tay content/lessons/l1-d11..17.json
pnpm gen:audio                                # 3. audio
pnpm seed:content                             # 4. vào DB
```

## Ghi chú

- Sinh lại 1 bài: xoá `content/lessons/l1-dN.json` rồi
  `pnpm generate:lesson --level 1 --day N`.
- Đổi giọng/tốc độ audio: sửa `RATE_BY_LEVEL` / hằng số voice trong
  `scripts/extract-audio-manifest.ts`, rồi `pnpm audio:manifest && pnpm gen:audio --force`.
- Chi phí: ~$0.01/bài với gemini-2.5-flash (~10k token/bài). Cả tuần 7 bài ~$0.10.
- Bản quyền: nội dung do model sinh là nguyên bản; không chép đề Cambridge/bài
  mẫu của người khác (xem plan §13).
