# Đặc Tả API & Cổng MCP Server (API Specification) — K-Practice

## 1. Quy chuẩn Giao tiếp & Xác thực Chung

- **Base URL:** `/api` (Next.js App Router Route Handlers).
- **Định dạng dữ liệu:** `application/json; charset=utf-8` (trừ upload file sử dụng `multipart/form-data` tại `POST /api/documents` và `POST /api/sql-lab/import-html`).
- **Quy ước phản hồi chuẩn (Response Envelope):**
  - Thành công: `{ "data": <object | array>, "meta": { "timestamp": "ISO-8601", ... } }`
  - Lỗi: `{ "error": { "code": "<APP_ERROR_CODE>", "message": "<Thông báo Tiếng Việt>", "details": <optional> } }`
- **Cơ chế Xác thực Middleware:**
  1. **User Session API:** Kiểm tra cookie phiên Better Auth (`auth.api.getSession`). Trả `HTTP 401` nếu chưa đăng nhập. Mọi truy vấn tự động gắn `user_id = session.user.id`.
  2. **MCP Server (`/api/mcp`):** Kiểm tra header `Authorization: Bearer <token>`, đối chiếu SHA-256 hash với `users.mcp_token_hash` (hoặc `MCP_SERVER_TOKEN` môi trường).
  3. **Cron Trigger (`/api/planner/daily` từ GitHub Actions):** Kiểm tra header `x-cron-secret` khớp `CRON_SECRET`.

---

## 2. Bảng Mã lỗi Chuẩn (Error Codes)

| HTTP Status | Mã lỗi (`error.code`) | Ý nghĩa & Cách xử lý |
| :---: | :--- | :--- |
| `400` | `VALIDATION_ERROR` | Dữ liệu đầu vào không khớp Zod Schema. |
| `400` | `SQL_FORBIDDEN_STATEMENT` | Câu lệnh SQL chứa từ khóa cấm (`DROP DATABASE`, `GRANT`, `SLEEP`, `OUTFILE`, `mysql.*`). |
| `401` | `UNAUTHORIZED` | Chưa đăng nhập hoặc Bearer Token MCP / Cron không hợp lệ. |
| `403` | `FEYNMAN_GATE_REQUIRED` | Thẻ leech (`lapses >= 2` hoặc sai 2 lần liên tiếp) yêu cầu giải thích qua Cổng Feynman trước khi xem đáp án. |
| `404` | `NOT_FOUND` | Không tìm thấy tài nguyên hoặc tài nguyên không thuộc về `user_id` hiện tại. |
| `409` | `DUPLICATE_DOCUMENT` | Tài liệu có cùng `content_hash` (SHA-256) đã tồn tại trong môn học này. |
| `413` | `PAYLOAD_TOO_LARGE` | Tệp tải lên vượt ngưỡng cho phép (`> 25 MB` đối với PDF/DOCX hoặc `> 5 MB` đối với ảnh/HTML). |
| `422` | `SQL_SYNTAX_ERROR` | Câu lệnh SQL người dùng nộp bị lỗi cú pháp MySQL 8.0. |
| `429` | `GEMINI_RATE_LIMITED` | Toàn bộ khóa Gemini API Free đều chạm giới hạn RPM/RPD; hàng đợi đã lưu tiến độ và tạm dừng. |
| `500` | `INTERNAL_SERVER_ERROR` | Lỗi máy chủ nội bộ không mong muốn. |
| `503` | `SANDBOX_UNAVAILABLE` | Không kết nối được `SANDBOX_DATABASE_URL` hoặc TiDB Cluster #2 đang bảo trì. |
| `504` | `SQL_EXECUTION_TIMEOUT` | Truy vấn SQL vượt quá giới hạn `3.000 ms`. |

---

## 3. Đặc tả Chi tiết Từng Nhóm API Endpoints

### Nhóm 1: Auth & Health Check

#### 1.1. `ALL /api/auth/[...all]`
- **Auth:** Public (quản lý bởi Better Auth).
- **Mô tả:** Xử lý đăng ký Email, đăng nhập Email, Google OAuth callback (kèm phạm vi `drive.file`), lấy session và đăng xuất.

#### 1.2. `GET /api/health`
- **Auth:** Public (hoặc kèm `x-cron-secret` để kích hoạt giữ ấm DB).
- **Response `200 OK`:**
```json
{
  "data": {
    "status": "healthy",
    "app_db": "connected",
    "sandbox_db": "connected",
    "uptime_sec": 142
  },
  "meta": { "timestamp": "2026-12-01T00:05:01.000Z" }
}
```

---

### Nhóm 2: Quản lý Môn học (`/api/subjects`)

#### 2.1. `GET /api/subjects`
- **Auth:** Session.
- **Response `200 OK`:**
```json
{
  "data": [
    {
      "id": "subj_csdl",
      "name": "Cơ sở dữ liệu (PTIT)",
      "code": "INT1313",
      "exam_date": "2026-12-11",
      "buffer_days": 2,
      "severity_weight": 1.4,
      "daily_unit_minutes": 5,
      "target_retention": 0.95,
      "mastery_score": 0.35,
      "color": "#2563EB",
      "days_left": 10,
      "due_cards_count": 14,
      "pending_verify_count": 1
    }
  ]
}
```

#### 2.2. `POST /api/subjects`
- **Auth:** Session.
- **Request Payload:**
```json
{
  "name": "An toàn bảo mật hệ thống thông tin",
  "code": "INT1414",
  "exam_date": "2026-12-28",
  "buffer_days": 2,
  "severity_weight": 1.3,
  "daily_unit_minutes": 4,
  "color": "#0D9488"
}
```
- **Response `201 Created`:** Trả về đối tượng `subject` vừa tạo kèm `id` UUID mới.

#### 2.3. `PATCH /api/subjects/:id`
- **Auth:** Session.
- **Request Payload:** Một phần các trường trong `POST /api/subjects` (VD: `{ "exam_date": "2026-12-30", "buffer_days": 1 }`).
- **Response `200 OK`:** Trả về bản ghi `subject` sau cập nhật và tự động đánh dấu cần tính lại `study_plans_daily`.

#### 2.4. `DELETE /api/subjects/:id`
- **Auth:** Session.
- **Response `200 OK`:** `{ "data": { "deleted": true, "id": "subj_csdl" } }` (cascade xóa tài liệu, chunks, câu hỏi và thẻ FSRS thuộc môn này).

---

### Nhóm 3: Nạp Tài liệu & Tiền xử lý (`/api/documents`)

#### 3.1. `GET /api/documents`
- **Auth:** Session.
- **Query Params:** `?subject_id=subj_csdl&status=completed`
- **Response `200 OK`:** Danh sách tài liệu kèm `parse_status`, `processed_pages`, `total_pages`.

#### 3.2. `POST /api/documents`
- **Auth:** Session.
- **Request (`multipart/form-data` hoặc `application/json` cho Google Drive Picker):**
  - FormData: `subject_id`, `title`, `source_type` (`pdf` | `image` | `docx`), `file` (tệp nhị phân).
  - JSON (Google Drive): `{ "subject_id": "subj_csdl", "title": "De_cuong_CSDL.pdf", "source_type": "gdrive", "external_id": "1AbC_DriveFileId" }`.
- **Response `201 Created`:**
```json
{
  "data": {
    "id": "doc_991a",
    "parse_status": "pending",
    "total_pages": 24,
    "processed_pages": 0,
    "pre_parsed_mode": "pdfjs_text"
  }
}
```

#### 3.3. `POST /api/documents/:id/process`
- **Auth:** Session.
- **Mô tả:** Thực thi tiếp một lô trang (tối đa 12 trang/lượt) qua Gemini Free Key Rotator, tách `document_chunks`, tạo embedding và trích xuất `study_items`. Hỗ trợ gọi lại để resume nếu trước đó bị `paused_rate_limit`.
- **Request Payload:** `{ "extract_items": true, "build_rag": true, "cooldown_ms": 5000 }`
- **Response `200 OK`:**
```json
{
  "data": {
    "document_id": "doc_991a",
    "parse_status": "processing",
    "processed_pages": 12,
    "total_pages": 24,
    "chunks_created": 18,
    "items_extracted": 15,
    "items_needing_verification": 2,
    "next_cooldown_ms": 5000
  }
}
```

#### 3.4. `GET /api/documents/:id/chunks`
- **Auth:** Session.
- **Query Params:** `?chunk_id=chunk_csdl_01` (tùy chọn lấy đích danh chunk nguồn khi bấm trích dẫn ở trang Tự luận).
- **Response `200 OK`:**
```json
{
  "data": [
    {
      "id": "chunk_csdl_01",
      "page_number": 42,
      "heading_path": "Chương 4 > Giao dịch & ACID",
      "content": "Trong hệ quản trị CSDL, một giao dịch (Transaction) phải đảm bảo 4 tính chất ACID..."
    }
  ]
}
```

---

### Nhóm 4: Ngân hàng Câu hỏi & Hậu kiểm (`/api/study-items`)

#### 4.1. `GET /api/study-items`
- **Auth:** Session.
- **Query Params:** `?subject_id=subj_csdl&item_type=sql&taxonomy_tag=02_aggregation&is_verified=false&page=1&limit=20`
- **Response `200 OK`:** Danh sách `study_items` kèm tổng số lượng trong `meta.total`.

#### 4.2. `POST /api/study-items`
- **Auth:** Session.
- **Request Payload (tạo thủ công câu trắc nghiệm hoặc tự luận):**
```json
{
  "subject_id": "subj_trr2",
  "item_type": "mcq",
  "topic_tag": "Đồ thị Euler",
  "difficulty_level": 2,
  "content_json": {
    "question_markdown": "Điều kiện để đồ thị vô hướng liên thông có chu trình Euler là gì?",
    "options": ["Mọi đỉnh bậc chẵn", "Đúng 2 đỉnh bậc lẻ", "Đồ thị phẳng", "Đồ thị đủ"],
    "correct_answer": 0,
    "explanation": "Định lý Euler."
  }
}
```
- **Response `201 Created`:** Trả về bản ghi `study_item` (`is_verified = true`) và tự động khởi tạo thẻ `fsrs_cards` trạng thái `new`.

#### 4.3. `PATCH /api/study-items/:id`
- **Auth:** Session.
- **Mô tả:** Dùng tại màn hình Hậu kiểm Split-View (`/verify`) để sửa nội dung LaTeX, đáp án và chuyển `is_verified = true`.
- **Request Payload:** `{ "is_verified": true, "topic_tag": "Chuẩn hóa", "content_json": { ... } }`
- **Response `200 OK`:** Trả về `study_item` đã cập nhật.

#### 4.4. `DELETE /api/study-items/:id`
- **Auth:** Session.
- **Response `200 OK`:** `{ "data": { "deleted": true, "id": "..." } }`

---

### Nhóm 5: Trắc nghiệm & Interleaved CBT Mode (`/api/quiz`)

#### 5.1. `POST /api/quiz/generate`
- **Auth:** Session.
- **Request Payload:**
```json
{
  "subject_id": "subj_mmt",
  "mode": "interleaved",
  "question_count": 20,
  "topic_tags": ["Chia mạng con IPv4", "TCP/UDP", "Định tuyến OSPF"],
  "time_limit_sec": 1200,
  "shuffle_options": true
}
```
- **Response `201 Created`:**
```json
{
  "data": {
    "attempt_id": "att_771c",
    "mode": "interleaved",
    "time_limit_sec": 1200,
    "questions": [
      {
        "study_item_id": "item_mmt_02",
        "topic_tag": "Chia mạng con IPv4",
        "question_markdown": "Một mạng lớp C có địa chỉ...",
        "options": ["...", "...", "...", "..."],
        "option_permutation": [2, 0, 3, 1],
        "requires_feynman_on_wrong": false
      }
    ]
  }
}
```

#### 5.2. `POST /api/quiz/submit`
- **Auth:** Session.
- **Request Payload:**
```json
{
  "attempt_id": "att_771c",
  "time_spent_sec": 845,
  "answers": [
    { "study_item_id": "item_mmt_02", "selected_index": 0, "flagged": false, "duration_ms": 28000 }
  ]
}
```
- **Response `200 OK`:**
```json
{
  "data": {
    "attempt_id": "att_771c",
    "score": 8.5,
    "correct_count": 17,
    "total_count": 20,
    "results": [
      {
        "study_item_id": "item_mmt_02",
        "is_correct": true,
        "correct_index": 0,
        "explanation": "Mượn 3 bit làm subnet...",
        "feynman_locked": false
      }
    ]
  }
}
```
*(Ghi chú: Nếu một câu trả lời sai có `lapses >= 2` hoặc `consecutive_again >= 1`, thuộc tính `feynman_locked: true` sẽ được trả về và `explanation` + `correct_index` được ẩn cho tới khi người dùng qua `POST /api/essay/feynman`.)*

---

### Nhóm 6: Tự luận RAG Tiếng Việt & Cổng Feynman (`/api/essay`)

#### 6.1. `POST /api/essay/generate`
- **Auth:** Session.
- **Request Payload:**
```json
{
  "subject_id": "subj_csdl",
  "topic_query": "Tính chất ACID của giao dịch và khóa hai pha 2PL",
  "count": 2
}
```
- **Response `201 Created`:** Trả về 2 `study_items` (`item_type = 'essay'`) kèm `rubric_checklist` đã neo chặt `source_chunk_id` và `source_page`.

#### 6.2. `POST /api/essay/grade`
- **Auth:** Session.
- **Request Payload:**
```json
{
  "study_item_id": "essay_csdl_01",
  "student_answer": "ACID gồm 4 tính chất. Atomicity là làm hết hoặc rollback toàn bộ khi chuyển khoản lỗi...",
  "duration_ms": 180000
}
```
- **Response `200 OK`:**
```json
{
  "data": {
    "study_item_id": "essay_csdl_01",
    "total_score_pct": 62.5,
    "require_self_verification": true,
    "feynman_locked": false,
    "checklist_results": [
      {
        "checklist_id": "chk_1",
        "key_concept": "Atomicity: thực hiện trọn vẹn hoặc Rollback toàn bộ khi lỗi.",
        "status": "full",
        "student_quote": "Atomicity là làm hết hoặc rollback toàn bộ khi chuyển khoản lỗi",
        "comment": "Chính xác.",
        "source_chunk_id": "chunk_csdl_01",
        "source_page": 42
      }
    ],
    "model_answer_markdown": "Giao dịch đảm bảo 4 tính chất..."
  }
}
```

#### 6.3. `POST /api/essay/feynman`
- **Auth:** Session.
- **Mô tả:** Cổng Tự giải thích kiểu Feynman dùng chung cho cả MCQ, Essay và SQL Lab khi bị khóa do `lapses >= 2` / sai lặp lại.
- **Request Payload:**
```json
{
  "study_item_id": "essay_csdl_01",
  "explanation": "Lần trước mình nhầm Isolation với Consistency vì nghĩ tính cô lập là giữ tổng số dư không đổi, thực ra Consistency mới kiểm tra ràng buộc toàn vẹn còn Isolation chống các giao dịch đọc dữ liệu trung gian của nhau."
}
```
- **Response `200 OK`:**
```json
{
  "data": {
    "unlocked": true,
    "ai_feedback": "Bạn đã phân biệt đúng điểm cốt lõi giữa Consistency (ràng buộc trạng thái) và Isolation (cô lập đồng thời).",
    "unlocked_answer": {
      "model_answer_markdown": "...",
      "reference_sql": null
    }
  }
}
```

---

### Nhóm 7: Phòng Lab SQL Chuẩn DBLab PTIT (`/api/sql-lab`)

#### 7.1. `POST /api/sql-lab/import-html`
- **Auth:** Session.
- **Request (`multipart/form-data`):** `subject_id`, `files[]` (1 hoặc nhiều tệp `.html` trích từ DBLab / `db-pshit`).
- **Response `201 Created`:**
```json
{
  "data": {
    "imported": [
      {
        "study_item_id": "sql_demo_003",
        "title": "DEMO-003 - Tính tổng doanh thu theo khách hàng",
        "taxonomy_tag": "02_aggregation",
        "grading_mode": "dql",
        "sandbox_verified": true
      }
    ],
    "failed": []
  }
}
```

#### 7.2. `POST /api/sql-lab/run`
- **Auth:** Session.
- **Mô tả:** Chạy thử truy vấn của người dùng trên schema tạm `sbx_<uuid>` (chỉ trả về bảng dữ liệu hoặc lỗi cú pháp MySQL 8.0, chưa chấm điểm FSRS).
- **Request Payload:** `{ "study_item_id": "sql_demo_003", "user_sql": "SELECT * FROM customers;" }`
- **Response `200 OK`:**
```json
{
  "data": {
    "columns": ["customer_id", "full_name"],
    "rows": [[1, "Nguyen Van An"], [2, "Tran Thi Binh"], [3, "Le Hoang Cuong"]],
    "row_count": 3,
    "execution_time_ms": 18,
    "truncated": false
  }
}
```

#### 7.3. `POST /api/sql-lab/judge`
- **Auth:** Session.
- **Mô tả:** Chấm chính thức theo chế độ `dql`, `dml` hoặc `ddl`, xóa ngay schema tạm trong khối `finally` và cập nhật `fsrs_cards` + `review_logs`.
- **Request Payload:**
```json
{
  "study_item_id": "sql_demo_003",
  "attempt_mode": "free_coding",
  "user_sql": "SELECT c.customer_id, c.full_name, SUM(o.total_amount) AS total_revenue FROM customers c JOIN orders o ON c.customer_id = o.customer_id GROUP BY c.customer_id, c.full_name;",
  "duration_ms": 95000
}
```
- **Response `200 OK` (Trường hợp `Wrong Answer` kèm bảng Diff):**
```json
{
  "data": {
    "verdict": "Wrong Answer",
    "grading_mode": "dql",
    "execution_time_ms": 24,
    "feynman_locked": false,
    "diff": {
      "columns_match": true,
      "expected_columns": ["customer_id", "full_name", "total_revenue"],
      "actual_columns": ["customer_id", "full_name", "total_revenue"],
      "row_diffs": [
        { "row_index": 0, "status": "mismatch", "actual": [1, "Nguyen Van An", "750000.00"], "expected": [1, "Nguyen Van An", "750000.00"] },
        { "row_index": 1, "status": "mismatch", "actual": [2, "Tran Thi Binh", "1200000.00"], "expected": [2, "Tran Thi Binh", "300000.00"] },
        { "row_index": 2, "status": "missing", "actual": null, "expected": [3, "Le Hoang Cuong", "0.00"] }
      ]
    },
    "fsrs_update": { "rating_applied": 1, "next_due": "2026-12-01T15:40:00.000Z" }
  }
}
```
- **Response `200 OK` (Trường hợp `Accepted`):**
```json
{
  "data": {
    "verdict": "Accepted",
    "grading_mode": "dql",
    "execution_time_ms": 21,
    "feynman_locked": false,
    "diff": null,
    "fsrs_update": { "rating_applied": 3, "next_due": "2026-12-03T08:00:00.000Z" }
  }
}
```

#### 7.4. `POST /api/sql-lab/hint`
- **Auth:** Session.
- **Request Payload:** `{ "study_item_id": "sql_demo_003", "current_sql": "SELECT ...", "hint_level": 2 }`
- **Response `200 OK`:**
```json
{
  "data": {
    "hint_level": 2,
    "hint_markdown": "Để khách hàng chưa có đơn hoàn tất không bị loại bỏ, hãy kiểm tra loại phép nối giữa `customers` và `orders` và xử lý điều kiện `'COMPLETED'` bên trong biểu thức `SUM(CASE WHEN ...)`.",
    "solution_unlocked": false
  }
}
```

---

### Nhóm 8: Lập lịch FSRS & Chia lịch Động (`/api/fsrs`, `/api/planner`)

#### 8.1. `GET /api/fsrs/due`
- **Auth:** Session.
- **Query Params:** `?subject_id=subj_csdl&limit=20`
- **Response `200 OK`:** Trả về danh sách thẻ đến hạn tách thành 2 hàng đợi `learning_queue` và `review_queue`, kèm `effective_target_retention` (`0.95` nếu $D_{\text{left}} \le 14$).

#### 8.2. `POST /api/fsrs/review`
- **Auth:** Session.
- **Request Payload:** `{ "card_id": "card_101", "rating": 3, "duration_ms": 24000 }`
- **Response `200 OK`:** Trả về trạng thái mới của `fsrs_cards` (sau khi đã đẩy mốc `due` tránh `22:00–07:59`) và `review_log_id` vừa thêm.

#### 8.3. `GET /api/planner/daily`
- **Auth:** Session (hoặc `x-cron-secret` kèm `?user_id=...`).
- **Response `200 OK`:**
```json
{
  "data": {
    "plan_date": "2026-12-01",
    "daily_budget_mins": 240,
    "overload_ratio": 1.21,
    "recovery_mode": "none",
    "recovery_options": [
      { "mode": "increase_budget", "label": "Tăng quỹ hôm nay lên 291 phút (+51 phút)" },
      { "mode": "compress_buffer", "label": "Giảm ngày đệm môn Toán rời rạc 2 từ 3 xuống 1 ngày" },
      { "mode": "core_80_20", "label": "Chuyển môn Toán rời rạc 2 sang chế độ cốt lõi 80/20" }
    ],
    "allocations": [
      {
        "subject_id": "subj_csdl",
        "subject_name": "Cơ sở dữ liệu (PTIT)",
        "allocated_mins": 120,
        "target_retention": 0.95,
        "pomodoro_blocks": [
          { "label": "Phiên Pomodoro 1", "minutes": 25, "focus_task": "Ôn 8 thẻ FSRS đến hạn", "done": false }
        ]
      }
    ]
  }
}
```

#### 8.4. `POST /api/planner/recover`
- **Auth:** Session.
- **Request Payload:** `{ "recovery_mode": "increase_budget", "new_budget_mins": 291 }`
- **Response `200 OK`:** Trả về bản kế hoạch `study_plans_daily` vừa được tính toán lại bằng Largest Remainder Method.

---

### Nhóm 9: Xuất Anki `.apkg` & Sao lưu `.json` (`/api/anki`)

#### 9.1. `POST /api/anki/export`
- **Auth:** Session.
- **Request Payload:** `{ "subject_id": "subj_csdl", "item_types": ["mcq", "essay", "sql"], "only_weak": false }`
- **Response `200 OK`:** Trả về mảng thẻ đã định dạng chuẩn Front/Back/Tags/MathJax để trình duyệt đóng gói tệp `.apkg` qua `anki-apkg-export`.

#### 9.2. `GET /api/anki/backup`
- **Auth:** Session.
- **Response `200 OK` (`Content-Disposition: attachment; filename="kpractice-backup-2026-12-01.json"`):** Tệp JSON chứa toàn bộ `subjects`, `documents` (chỉ `raw_markdown`), `study_items`, `fsrs_cards`, `review_logs` và `exam_attempts`.

#### 9.3. `POST /api/anki/restore`
- **Auth:** Session.
- **Request Payload:** Tệp JSON xuất ra từ `/api/anki/backup`.
- **Response `200 OK`:** `{ "data": { "restored_subjects": 3, "restored_items": 48, "restored_cards": 48 } }`

---

### Nhóm 10: Cấu hình Khóa API Free & MCP Token (`/api/settings/keys`)

#### 10.1. `GET /api/settings/keys`
- **Auth:** Session.
- **Response `200 OK`:**
```json
{
  "data": {
    "daily_budget_mins": 240,
    "gemini_keys_masked": {
      "primary": "****9xA2",
      "sql": "****4mK8",
      "backup": null
    },
    "has_mcp_token": true
  }
}
```

#### 10.2. `PUT /api/settings/keys`
- **Auth:** Session.
- **Request Payload:** `{ "daily_budget_mins": 240, "gemini_keys": { "primary": "AIzaSy...", "sql": "AIzaSy..." }, "regenerate_mcp_token": true }`
- **Response `200 OK`:** Trả về trạng thái masked và chỉ hiển thị 1 lần duy nhất chuỗi `plain_mcp_token` mới tạo nếu `regenerate_mcp_token = true`.

---

### Nhóm 11: Cổng MCP Server 1 chiều (`/api/mcp` — Streamable HTTP)

- **Auth:** `Authorization: Bearer <MCP_TOKEN>`.
- **Giao thức:** Streamable HTTP (`POST /api/mcp`) theo chuẩn `mcp-handler` JSON-RPC 2.0.
- **4 Tools công bố cho Google Antigravity:**

| Tên Tool | Input Schema (Zod) | Output Payload mô tả |
| :--- | :--- | :--- |
| `search_study_chunks` | `{ "subject_id": "string", "query": "string", "limit": "number (1..10)" }` | Danh sách các đoạn giáo trình khớp Hybrid Search kèm `chunk_id`, `document_title`, `page_number`, `content`. |
| `get_weak_topics` | `{ "subject_id": "string (optional)" }` | Top chủ đề trắc nghiệm/tự luận và các nhóm SQL Taxonomy (`01..10`) có tỷ lệ `lapses` cao nhất kèm danh sách ID thẻ yếu. |
| `list_sql_problems` | `{ "taxonomy_tag": "string (optional)", "only_unsolved": "boolean" }` | Danh sách bài tập SQL (mã bài, tiêu đề, `taxonomy_tag`, `grading_mode`, `lapses`). |
| `get_daily_study_plan` | `{ "plan_date": "YYYY-MM-DD (optional)" }` | Toàn bộ kế hoạch hôm nay gồm `overload_ratio`, phân bổ phút theo môn và danh sách khối Pomodoro 25 phút. |
