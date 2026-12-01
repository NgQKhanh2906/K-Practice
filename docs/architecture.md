# Kiến Trúc Hệ Thống (System Architecture) — K-Practice

## 1. Tổng quan Kiến trúc Hệ thống (System Overview)

**K-Practice** được thiết kế theo mô hình **Monolith Full-Stack TypeScript** trên nền tảng **Next.js (App Router)**, triển khai trọn gói lên **Render Free Web Service** (0 USD/tháng, 512 MB RAM, 0.5 CPU). Kiến trúc tập trung giải quyết ba mục tiêu kỹ thuật cốt lõi:

1. **Hợp nhất dữ liệu qua một lớp trung tâm:** Mọi nguồn tài liệu (Ảnh, PDF, Word `.docx`, Google Drive, file `.html` DBLab PTIT) đi qua một pipeline chuẩn hóa chung để đổ vào 3 không gian luyện tập (Trắc nghiệm/CBT, Tự luận RAG, SQL Lab) và cùng báo cáo kết quả về một bộ lập lịch `ts-fsrs` duy nhất.
2. **Tách biệt tuyệt đối hai vùng kết nối MySQL 8.0:**
   - **`appDb` (`DATABASE_URL`):** Kết nối tới **Local MySQL 8.0** (quản trị qua MySQL Workbench 8.0) hoặc **TiDB Cloud Starter Cluster #1** (Production), lưu trữ người dùng, tài liệu, chunk RAG, câu hỏi, lịch FSRS và kế hoạch học tập.
   - **`sandboxPool` (`SANDBOX_DATABASE_URL`):** Kết nối tới **tài khoản hạn chế quyền trên Local MySQL 8.0** (chỉ được phép thao tác schema tiền tố `sbx_%`) hoặc **TiDB Cloud Starter Cluster #2** hoàn toàn độc lập, dùng riêng cho **SQL Judge Sandbox**.
3. **Tối ưu tài nguyên cho hạ tầng 0 đồng:** Tiền xử lý `.docx` và PDF văn bản ngay tại Node.js không tốn token AI; xoay vòng nhiều `GEMINI_API_KEY` miễn phí kèm cơ chế hàng đợi cooldown tránh lỗi `HTTP 429`; nạp lười trình soạn thảo code (`Monaco` / `CodeMirror 6`) và đóng gói `.apkg` trên trình duyệt để giữ mức RAM máy chủ Render Free dưới `350 MB`.

---

## 2. Sơ đồ Kiến trúc Tổng thể (System Context & Container Diagram)

```mermaid
flowchart TD
    User["Sinh viên (Desktop >= 1280px / Mobile 390px)"]
    Antigravity["Google Antigravity (MCP Client)"]

    subgraph Browser["Trình duyệt Người dùng (Client Layer)"]
        UI["Next.js React 19 UI + KaTeX"]
        Editor["Adaptive SQL Editor (Monaco / CodeMirror 6)"]
        AnkiClient["Anki .apkg Builder (anki-apkg-export)"]
        DraftStore["LocalStorage Drafts (Chống mất bài khi Cold Start)"]
    end

    subgraph RenderApp["Render Free Web Service (Next.js App Router Monolith)"]
        AuthMod["Better Auth + Google OAuth (drive.file)"]
        IngestMod["Pre-Parser (office-to-markdown / pdfjs-dist / cheerio)"]
        AIMod["Gemini Key Rotator + Cooldown Queue"]
        RAGMod["MySQL Hybrid Search Engine (FTS + Cosine RRF)"]
        JudgeMod["SQL Judge Engine (Guard + Runner + Comparator)"]
        PlannerMod["Dynamic Daily Scheduler + ts-fsrs Engine"]
        MCPMod["MCP Server Route (/api/mcp - mcp-handler)"]
    end

    subgraph DataLayer["Tầng Dữ liệu & Lưu trữ 0 Đồng"]
        AppDB["MySQL 8.0 App DB (Local Workbench / TiDB Cluster 1)"]
        SandboxDB["MySQL 8.0 Sandbox DB (Local sbx_% / TiDB Cluster 2)"]
        StorageFree["UploadThing Free (2 GB) / Supabase Storage Free (1 GB)"]
    end

    subgraph ExternalServices["Dịch vụ Ngoài & Tự động hóa (0 Đồng)"]
        GeminiAPI["Gemini API Free Tier (Google AI Studio)"]
        GoogleDrive["Google Drive Cá nhân (Google Picker API)"]
        GitHubCron["GitHub Actions (CI/CD + Daily Cron 00:05 UTC+7)"]
    end

    User --> Browser
    UI --> AuthMod
    UI --> IngestMod
    Editor --> JudgeMod
    AnkiClient --> PlannerMod
    UI --> DraftStore

    AuthMod --> AppDB
    AuthMod --> GoogleDrive
    IngestMod --> StorageFree
    IngestMod --> GoogleDrive
    IngestMod --> AIMod
    AIMod --> GeminiAPI
    RAGMod --> AppDB
    RAGMod --> AIMod
    JudgeMod --> SandboxDB
    JudgeMod --> AppDB
    PlannerMod --> AppDB

    Antigravity -->|"Streamable HTTP + Bearer Token"| MCPMod
    MCPMod --> RAGMod
    MCPMod --> PlannerMod
    MCPMod --> AppDB

    GitHubCron -->|"GET /api/health + Cron Recompute"| RenderApp
```

---

## 3. Sơ đồ Luồng Dữ liệu Chuyên sâu (Data Flow Sequence Diagrams)

### 3.1. Luồng 1: Số hóa Tài liệu Đa nguồn, RAG Tiếng Việt & Hậu kiểm

```mermaid
sequenceDiagram
    actor User as Người dùng
    participant UI as Next.js Client
    participant API as /api/documents/[id]/process
    participant Parser as Pre-Parser (DOCX/PDF)
    participant AI as Gemini Free Rotator
    participant DB as MySQL 8.0 App DB

    User->>UI: Chọn tệp PDF/DOCX/Ảnh hoặc Google Picker
    UI->>API: Gửi tệp (hoặc fileId Drive) + subject_id
    API->>DB: Lưu bản ghi documents (parse_status = processing)
    API->>Parser: Tiền xử lý không tốn token (office-to-markdown / pdfjs-dist)
    Parser-->>API: Trả về Markdown/LaTeX sạch theo số trang

    loop Từng lô 12 trang (cooldown 5000ms giữa các lô)
        API->>AI: Gửi lô văn bản / ảnh scan + Zod Schema
        alt Thành công
            AI-->>API: JSON câu hỏi (confidence_score, source_page)
            API->>AI: Tạo vector embedding 768 chiều (embedMany)
            AI-->>API: Mảng embedding float[]
            API->>DB: Lưu document_chunks (kèm FULLTEXT + embedding JSON)
            API->>DB: Lưu study_items (is_verified = confidence >= 0.85)
        else Lỗi HTTP 429 (Vượt RPM/RPD)
            API->>AI: Thử Backoff + Xoay sang Key Free dự phòng
            alt Tất cả Key hết hạn mức ngày
                API->>DB: Cập nhật parse_status = paused_rate_limit
                API-->>UI: Thông báo tạm dừng an toàn (giữ nguyên trang đã xong)
            end
        end
    end

    API->>DB: Cập nhật parse_status = completed
    UI->>User: Chuyển câu is_verified = false sang màn hình Hậu kiểm Split-View
```

### 3.2. Luồng 2: Chấm Bài SQL Judge Sandbox 3 Chế độ (DQL / DML / DDL)

```mermaid
sequenceDiagram
    actor User as Người dùng
    participant UI as SQL Lab IDE
    participant API as /api/sql-lab/judge
    participant Guard as SQL Pre-Execution Guard
    participant Sbx as MySQL 8.0 Sandbox Pool
    participant Comp as Result Comparator
    participant AppDB as MySQL 8.0 App DB

    User->>UI: Viết SQL (hoặc ghép Parsons) và bấm Nộp bài
    UI->>API: POST { study_item_id, user_sql, duration_ms }
    API->>AppDB: Lấy setup_ddl_sql, seed_dml_sql, reference_sql, grading_mode
    API->>Guard: Kiểm tra AST/Regex (chặn DROP DATABASE, SLEEP, OUTFILE...)
    alt Vi phạm lệnh cấm
        Guard-->>API: Ném lỗi SQL_FORBIDDEN_STATEMENT
        API-->>UI: HTTP 400 kèm lý do vi phạm bảo mật
    else Hợp lệ
        API->>Sbx: CREATE DATABASE sbx_user_<uuid> + thực thi setup & seed
        API->>Sbx: Chạy user_sql với MAX_EXECUTION_TIME(3000)
        API->>Sbx: Thu thập Output (Result Set / Snapshot bảng / INFORMATION_SCHEMA)
        API->>Sbx: CREATE DATABASE sbx_ref_<uuid> + thực thi setup, seed & reference_sql
        API->>Sbx: Thu thập Expected Output
        API->>Sbx: Khối finally luôn chạy DROP DATABASE sbx_user & sbx_ref
        API->>Comp: Đối chiếu Actual vs Expected (xử lý check_order, sai số thập phân)
        Comp-->>API: Trả kết quả (Accepted / Wrong Answer + Diff từng dòng/cột)
        API->>AppDB: Cập nhật fsrs_cards và thêm bản ghi review_logs
        API-->>UI: Hiển thị trạng thái chấm + Result Diff Table
    end
```

### 3.3. Luồng 3: Lập lịch Động, FSRS & Cổng MCP Server cho Google Antigravity

```mermaid
sequenceDiagram
    participant Cron as GitHub Actions (00:05 UTC+7)
    participant Antigravity as Google Antigravity IDE
    participant MCP as /api/mcp (mcp-handler)
    participant Planner as Scheduler & ts-fsrs
    participant AppDB as MySQL 8.0 App DB

    Cron->>Planner: GET /api/health & kích hoạt tính lịch ngày mới
    Planner->>AppDB: Đọc subjects, fsrs_cards (kiểm tra D_left <= 14 -> R_target = 0.95)
    Planner->>AppDB: Ghi study_plans_daily (Largest Remainder Method + Overload Ratio)

    Antigravity->>MCP: POST /api/mcp (Authorization: Bearer <token>, tool: get_weak_topics)
    MCP->>AppDB: Xác thực SHA-256 token & truy vấn review_logs + fsrs_cards yếu
    MCP-->>Antigravity: JSON danh sách chủ đề & nhóm SQL Taxonomy yếu nhất
    Antigravity->>MCP: POST /api/mcp (tool: search_study_chunks, query: "ACID")
    MCP->>AppDB: Chạy Hybrid Search (MySQL FULLTEXT + Cosine RRF)
    MCP-->>Antigravity: Trả về các đoạn giáo trình gốc kèm số trang
```

---

## 4. Kiến trúc Hybrid Search Tiếng Việt trên MySQL 8.0

Do lựa chọn **MySQL 8.0** (đồng bộ giữa MySQL Workbench 8.0 Local và TiDB Cloud Starter Free) thay cho các cơ sở dữ liệu có tiện ích vector chuyên dụng, **K-Practice** triển khai bộ tìm kiếm lai **MySQL Hybrid Search** chạy hoàn toàn trong tiến trình Node.js mà không cần thuê thêm máy chủ Vector DB bên ngoài:

1. **Tầng lưu trữ tại MySQL 8.0 (`document_chunks`):**
   - Cột `content TEXT` được gắn chỉ mục `FULLTEXT INDEX idx_chunks_content_ft (content)`.
   - Cột `embedding JSON` lưu mảng `768` số thực từ model embedding miễn phí của Gemini (kích thước khoảng `~6 KB/chunk`; với `2.000` chunk một môn học chỉ chiếm khoảng `12 MB` dung lượng lưu trữ).
2. **Quy trình truy hồi 4 bước cho một truy vấn `q` thuộc `subject_id`:**
   - **Bước 1 (Tìm kiếm từ khóa FTS):** Thực thi câu lệnh SQL `SELECT id, MATCH(content) AGAINST(? IN NATURAL LANGUAGE MODE) AS fts_score FROM document_chunks WHERE subject_id = ? AND user_id = ? HAVING fts_score > 0 ORDER BY fts_score DESC LIMIT 40` để lấy chính xác các đoạn chứa thuật ngữ chuyên ngành, tên giao thức hoặc mã lệnh.
   - **Bước 2 (Tìm kiếm ngữ nghĩa In-Memory):** Gọi Gemini Embedding tạo vector $v_q$ cho câu hỏi `q`, tải cột `(id, embedding)` của các chunk thuộc `subject_id` đang xét (được cache nhẹ trên bộ nhớ tạm hoặc đọc nhanh theo lô) và tính độ tương đồng Cosine Similarity $\cos(v_q, v_c)$ bằng vòng lặp số thực chuẩn trong Node.js, chọn Top 40 chunk có điểm cao nhất.
   - **Bước 3 (Hợp nhất xếp hạng RRF):** Với mỗi chunk xuất hiện trong danh sách FTS (hạng $r_{\text{fts}}$) hoặc danh sách Vector (hạng $r_{\text{vec}}$), tính điểm tổng hợp Reciprocal Rank Fusion với hằng số làm mượt $k = 60$:
     $$\text{Score}_{\text{RRF}}(c) = \frac{1}{60 + r_{\text{fts}}(c)} + \frac{1}{60 + r_{\text{vec}}(c)}$$
   - **Bước 4 (Trả về ngữ cảnh kèm trích dẫn):** Lấy Top 6 chunk có điểm $\text{Score}_{\text{RRF}}$ cao nhất, trả về nội dung đầy đủ kèm `document_title` và `page_number` để làm ngữ cảnh sinh câu hỏi hoặc đối chiếu chấm bài tự luận.
3. **Đánh giá hiệu năng trên Render Free (512 MB RAM):** Với quy mô học tập cá nhân (`500–3.000` chunk mỗi môn học), phép nhân vô hướng 768 chiều trên 2.000 vector chỉ mất **dưới 5 mili-giây** CPU và tiêu tốn dưới `15 MB` RAM tạm thời, hoàn toàn vừa vặn trong ngân sách phần cứng 0 đồng.

---

## 5. Kiến trúc Bảo mật & Cô lập 5 Lớp

| Lớp bảo vệ | Cơ chế thực thi chi tiết | Mục tiêu ngăn chặn |
| :--- | :--- | :--- |
| **Lớp 1: Xác thực & Cô lập dữ liệu người dùng** | Sử dụng Better Auth với session cookie `HttpOnly`, `SameSite=Lax`. Mọi API route (trừ `/api/health`, `/api/auth`, `/api/mcp`) bắt buộc kiểm tra phiên và chèn điều kiện `WHERE user_id = currentUser.id` vào mọi câu lệnh Drizzle ORM. | Ngăn truy cập trái phép hoặc rò rỉ dữ liệu giữa chủ web và bạn học dùng chung. |
| **Lớp 2: Quyền tối thiểu Google OAuth** | Chỉ yêu cầu phạm vi `openid email profile` và `https://www.googleapis.com/auth/drive.file` kết hợp Google Picker API. | Tránh bị Google từ chối kiểm duyệt OAuth do xin quyền `drive.readonly` nhạy cảm; ứng dụng chỉ đọc đúng tệp được chọn. |
| **Lớp 3: Bảo vệ Khóa API BYOK** | Các `GEMINI_API_KEY` do người dùng nhập trong Cài đặt được mã hóa đối xứng bằng **AES-256-GCM** (với IV ngẫu nhiên mỗi lần ghi và khóa bí mật `ENCRYPTION_SECRET` 32 bytes trên server) trước khi lưu vào MySQL. | Không lộ khóa API ngay cả khi lộ bản sao lưu dữ liệu; tuyệt đối không gửi khóa về Frontend. |
| **Lớp 4: Cô lập SQL Judge Sandbox** | (1) Pre-execution Guard từ chối mọi từ khóa phá hoại/hệ thống (`DROP DATABASE`, `GRANT`, `CREATE USER`, `LOAD DATA`, `INTO OUTFILE`, `SLEEP`, `BENCHMARK`, `mysql.*`); (2) Kết nối `sandboxPool` tách rời hoàn toàn khỏi `appDb` và tài khoản sandbox chỉ có quyền trên `sbx_%`; (3) Ép `MAX_EXECUTION_TIME(3000)` (3 giây) và giới hạn 500 dòng; (4) Luôn dọn sạch bằng `DROP DATABASE IF EXISTS sbx_<uuid>` trong khối `finally`. | Chống SQL Injection, DoS làm treo DB ứng dụng và ngăn đọc trộm dữ liệu bảng `users` / `fsrs_cards`. |
| **Lớp 5: Bảo mật Cổng MCP & Cron** | `/api/mcp` xác thực bằng `Authorization: Bearer <token>` so sánh hằng số thời gian (`timingSafeEqual`) với mã băm SHA-256 lưu trong DB. Cron GitHub Actions bắt buộc kèm header `x-cron-secret`. | Ngăn bên ngoài quét trộm tri thức cá nhân qua MCP hoặc kích hoạt tái lập lịch hàng loạt. |

---

## 6. Lý do lựa chọn Tech Stack & Quản trị Giới hạn Hạ tầng 0 Đồng

- **Tại sao chọn Next.js App Router Monolith trên Render Free thay vì tách nhiều microservice?**
  Một dự án TypeScript duy nhất giúp Google Antigravity sinh code đồng bộ kiểu dữ liệu từ schema MySQL (`Drizzle`) tới API và React Component mà không gặp lỗi lệch hợp đồng giữa hai kho mã nguồn. Đồng thời, Render Free Web Service cho phép tiến trình Node.js chạy các tác vụ xử lý `.docx`, `pdfjs-dist` và SQL Judge dài hơn 10 giây mà không bị giới hạn thời gian CPU `10 ms` như môi trường Edge Worker miễn phí.
- **Tại sao chọn TiDB Cloud Starter Free thay cho các dịch vụ MySQL miễn phí khác?**
  Các dịch vụ MySQL miễn phí truyền thống như Aiven MySQL Free đã ngừng cung cấp vào cuối năm 2026. TiDB Cloud Starter cấp miễn phí không cần thẻ tín dụng tới 5 cluster tương thích chuẩn giao thức MySQL 8.0 (5 GiB lưu trữ/cluster), cho phép kết nối trực tiếp bằng **MySQL Workbench 8.0** và tách biệt hoàn toàn 2 cluster cho App DB và SQL Judge Sandbox.
- **Kiểm soát giới hạn Render Free (512 MB RAM & Ngủ sau 15 phút):**
  - Thiết lập biến môi trường `NODE_OPTIONS="--max-old-space-size=384"` để giữ bộ nhớ heap Node.js an toàn dưới ngưỡng 512 MB.
  - Không cài đặt thư viện nặng phía server như Puppeteer hay Chromium trên Render; việc kiểm thử `/browser` chỉ chạy ở môi trường phát triển Local cùng Antigravity.
  - Tự động lưu nháp câu trả lời tự luận và truy vấn SQL vào `localStorage` ở trình duyệt để dù máy chủ Render ngủ khi nghỉ giải lao, người dùng gửi bài vẫn không bị mất nội dung đang soạn.
