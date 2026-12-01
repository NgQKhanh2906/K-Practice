# Quy Trình Quản Lý Mã Nguồn (Git Workflow) — K-Practice

## 1. Chiến lược Phân nhánh (Branching Strategy)

Với quy mô **Solo Student Developer** triển khai cùng **Google Antigravity** và tự động deploy lên Render Free từ nhánh chính, dự án sử dụng chiến lược phân nhánh tinh gọn **GitHub Flow mở rộng**:

| Nhánh | Vai trò | Quy tắc bảo vệ |
| :--- | :--- | :--- |
| `main` | Nhánh Production luôn ở trạng thái chạy ổn định; mỗi lần merge vào `main` sẽ tự động kích hoạt GitHub Actions CI và auto-deploy lên Render Free. | Không push trực tiếp code chưa kiểm thử; chỉ merge khi CI xanh và đã chạy `npm run typecheck && npm test`. |
| `develop` | Nhánh tích hợp theo từng Giai đoạn (Phase 1 -> Phase 5) trước khi gom lên `main` để hạn chế làm Render Free build lại liên tục quá nhiều lần trong ngày. | Có thể tạo Pull Request từ các nhánh `feature/*` vào `develop`, sau khi quaVerification Gate của cả giai đoạn mới merge `develop` -> `main`. |
| `feature/<ten-tinh-nang>` | Nhánh phát triển từng nhóm Task độc lập từ `roadmap.md`. | Đặt tên viết thường, gạch nối (`kebab-case`). Ví dụ: `feature/mysql-drizzle-schema`, `feature/sql-judge-sandbox`. |
| `fix/<ten-loi>` | Nhánh sửa lỗi phát sinh trong quá trình kiểm thử `/browser` hoặc trên Production. | Ví dụ: `fix/sql-dql-decimal-diff`, `fix/katex-overflow-mobile`. |
| `docs/<ten-tai-lieu>` | Nhánh cập nhật tài liệu đặc tả, `worklog.md`, `README.md`. | Ví dụ: `docs/update-worklog-phase-1`. |
| `chore/<ten-cau-hinh>` | Nhánh cấu hình CI/CD, cập nhật `.env.example`, GitHub Actions. | Ví dụ: `chore/github-actions-cron`. |

---

## 2. Chuẩn Viết Commit Message (Conventional Commits)

Mọi commit trong dự án phải tuân thủ nghiêm ngặt định dạng:
```text
<type>(<scope>): <mô tả ngắn gọn bằng động từ nguyên mẫu, không viết hoa đầu câu, không dấu chấm cuối>
```

### 2.1. Danh sách `type` chuẩn
- `feat`: Thêm tính năng mới hoặc luồng xử lý mới.
- `fix`: Sửa lỗi logic, lỗi giao diện hoặc lỗi bảo mật.
- `docs`: Cập nhật tài liệu (`docs/*.md`, `README.md`, `AGENTS.md`).
- `refactor`: Tái cấu trúc mã nguồn không làm thay đổi hành vi đầu ra.
- `test`: Thêm hoặc sửa unit test / integration test trong `tests/`.
- `chore`: Cập nhật cấu hình dự án, scripts, `package.json`, `render.yaml`.
- `ci`: Thay đổi tệp trong `.github/workflows/`.

### 2.2. Danh sách `scope` quy chuẩn của K-Practice
`db`, `auth`, `subjects`, `ingest`, `verify`, `quiz`, `cbt`, `essay`, `sql-lab`, `fsrs`, `planner`, `anki`, `mcp`, `ui`, `deploy`.

### 2.3. Ví dụ Commit Message đạt chuẩn
- `feat(db): add drizzle mysql 8.0 schema and dual connection pools`
- `feat(sql-lab): implement dql, dml, and ddl sandbox judge comparator`
- `feat(planner): add dynamic scheduler with largest remainder rounding`
- `feat(essay): add feynman self-explanation gate for leech cards`
- `fix(sql-lab): enforce drop temporary schema inside finally block`
- `fix(ui): prevent katex formula overflow on 390px mobile viewport`
- `test(fsrs): verify retention boost from 0.90 to 0.95 within 14 days`
- `ci(github): add daily cron workflow for render wake-up and tidb health`

---

## 3. Quy trình Thực thi Chuẩn cho Một Task

1. Cập nhật nhánh nền mới nhất: `git checkout develop && git pull origin develop` (hoặc từ `main`).
2. Tạo nhánh làm việc theo đúng mã Task: `git checkout -b feature/sql-judge-sandbox`.
3. Triển khai code theo đúng yêu cầu kỹ thuật trong `docs/roadmap.md`.
4. Chạy bộ kiểm chứng bắt buộc trước khi commit:
   ```powershell
   npm run typecheck
   npm run lint
   npm test
   ```
5. Nếu có thay đổi giao diện, chạy `/browser` trong Antigravity kiểm tra cả `1280px` và `390px`.
6. Cập nhật trạng thái Task từ `IN_PROGRESS` sang `DONE` trong `docs/worklog.md`.
7. Stage có chọn lọc (không dùng `git add .` khi có khả năng dính tệp nháp hoặc `.env`), kiểm tra `git status` và `git diff --staged`, sau đó commit theo chuẩn Conventional Commits.

---

## 4. Checklist Trước Khi Merge Vào `main`

- [ ] Toàn bộ test (`npm test`), kiểm tra kiểu (`npm run typecheck`) và `npm run build` đều chạy thành công với `0` lỗi.
- [ ] Không có khóa bí mật (`GEMINI_API_KEY`, `DATABASE_URL`, `BETTER_AUTH_SECRET`, `ENCRYPTION_SECRET`) bị đưa vào mã nguồn hay lịch sử commit.
- [ ] Mọi thay đổi schema đã kiểm chứng thành công trên MySQL Workbench 8.0 Local trước khi đẩy lên TiDB Cloud.
- [ ] Đã cập nhật đầy đủ bảng tiến độ trong `docs/worklog.md`.

---

## 5. Quy tắc An toàn Git Khi Làm Việc Với Google Antigravity

- **Không tự động commit/push:** Agent chỉ đề xuất commit message ở cuối mỗi nhiệm vụ; chỉ chạy `git commit` hoặc `git push` khi người dùng yêu cầu trực tiếp.
- **Cấm lệnh phá hủy lịch sử:** Tuyệt đối không chạy `git push --force`, `git reset --hard`, hoặc `git clean -fd` trên nhánh làm việc chính khi chưa có xác nhận rõ ràng của người dùng.
- **Kiểm soát `.gitignore`:** Trước lần commit đầu tiên của dự án, bắt buộc xác minh `.env`, `.env.local`, `.env.production` nằm trong danh sách loại trừ của `.gitignore`.
