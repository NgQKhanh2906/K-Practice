# Thiết Kế Cơ Sở Dữ Liệu (Database Schema) — K-Practice

## 1. Quy chuẩn MySQL 8.0 & Tương thích TiDB Cloud Starter Free

Toàn bộ lược đồ cơ sở dữ liệu của **K-Practice** được thiết kế chuẩn **MySQL 8.0** bằng Drizzle ORM (`drizzle-orm/mysql2`), đảm bảo chạy đồng nhất 100% giữa môi trường phát triển cục bộ (**MySQL Workbench 8.0**) và môi trường Production (**TiDB Cloud Starter Free**):

- **Bảng mã & Collation:** Mọi bảng dùng `ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci` để lưu trữ trọn vẹn Tiếng Việt có dấu, công thức LaTeX và mã nguồn SQL.
- **Khóa chính (Primary Key):** Sử dụng `VARCHAR(36)` lưu UUID v4 sinh từ tầng ứng dụng (`crypto.randomUUID()`), giúp tránh xung đột ID khi sao lưu/khôi phục dữ liệu JSON hoặc đồng bộ nhiều môi trường.
- **Tương thích TiDB Cloud Serverless:** Không sử dụng các tính năng đặc thù riêng của InnoDB không có trên TiDB (như Stored Procedures phức tạp hoặc Trigger trong App DB). Hai pool kết nối tách biệt hoàn toàn:
  1. **`appDb` (`DATABASE_URL`):** Kết nối tới `kpractice_app` (Local) hoặc TiDB Cluster #1 (Production).
  2. **`sandboxPool` (`SANDBOX_DATABASE_URL`):** Kết nối tới tài khoản sandbox chỉ có quyền `sbx_%` (Local) hoặc TiDB Cluster #2 (Production).

---

## 2. Sơ đồ Thực thể Liên kết (Entity-Relationship Diagram)

```mermaid
erDiagram
    users ||--o{ sessions : has
    users ||--o{ accounts : links
    users ||--o{ subjects : owns
    users ||--o{ documents : uploads
    users ||--o{ study_items : owns
    users ||--o{ fsrs_cards : tracks
    users ||--o{ review_logs : records
    users ||--o{ exam_attempts : takes
    users ||--o{ study_plans_daily : schedules

    subjects ||--o{ documents : contains
    subjects ||--o{ document_chunks : indexes
    subjects ||--o{ study_items : groups
    subjects ||--o{ exam_attempts : scopes

    documents ||--o{ document_chunks : splits_into
    documents ||--o{ study_items : generates

    study_items ||--o{ fsrs_cards : scheduled_by
    fsrs_cards ||--o{ review_logs : logs

    users {
        varchar id PK
        varchar name
        varchar email UK
        int daily_budget_mins
        text encrypted_gemini_keys
        varchar mcp_token_hash
    }

    subjects {
        varchar id PK
        varchar user_id FK
        varchar name
        date exam_date
        tinyint buffer_days
        decimal severity_weight
        decimal mastery_score
    }

    documents {
        varchar id PK
        varchar user_id FK
        varchar subject_id FK
        enum source_type
        char content_hash
        enum parse_status
    }

    document_chunks {
        varchar id PK
        varchar document_id FK
        varchar subject_id FK
        int page_number
        text content
        json embedding
    }

    study_items {
        varchar id PK
        varchar user_id FK
        varchar subject_id FK
        varchar document_id FK
        enum item_type
        varchar taxonomy_tag
        json content_json
        boolean is_verified
    }

    fsrs_cards {
        varchar id PK
        varchar user_id FK
        varchar study_item_id FK
        enum state
        datetime due
        double stability
        double difficulty
        int lapses
    }

    review_logs {
        varchar id PK
        varchar card_id FK
        varchar user_id FK
        tinyint rating
        text feynman_explanation
        json ai_feedback_json
        datetime reviewed_at
    }

    exam_attempts {
        varchar id PK
        varchar user_id FK
        varchar subject_id FK
        enum mode
        json item_ids
        decimal score
    }

    study_plans_daily {
        varchar id PK
        varchar user_id FK
        date plan_date
        decimal overload_ratio
        enum recovery_mode
        json allocations_json
    }
```

---

## 3. Đặc tả Chi tiết 100% Bảng Dữ liệu

### 3.1. Nhóm bảng Xác thực & Người dùng (Better Auth + Mở rộng K-Practice)

#### Bảng `users`
| Tên cột | Kiểu dữ liệu MySQL 8.0 | Ràng buộc | Mặc định | Mô tả |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `VARCHAR(36)` | `PRIMARY KEY` | — | UUID người dùng |
| `name` | `VARCHAR(120)` | `NOT NULL` | — | Tên hiển thị |
| `email` | `VARCHAR(255)` | `NOT NULL, UNIQUE` | — | Địa chỉ email đăng nhập |
| `email_verified` | `BOOLEAN` | `NOT NULL` | `FALSE` | Trạng thái xác thực email |
| `image` | `VARCHAR(500)` | `NULL` | `NULL` | URL ảnh đại diện Google |
| `daily_budget_mins` | `INT UNSIGNED` | `NOT NULL` | `240` | Quỹ phút học mỗi ngày cho thuật toán chia lịch động |
| `encrypted_gemini_keys` | `TEXT` | `NULL` | `NULL` | Chuỗi JSON đã mã hóa AES-256-GCM chứa tối đa 3 khóa Gemini Free BYOK |
| `mcp_token_hash` | `VARCHAR(128)` | `NULL` | `NULL` | Mã băm SHA-256 của Bearer Token dùng cho `/api/mcp` |
| `created_at` | `DATETIME(3)` | `NOT NULL` | `CURRENT_TIMESTAMP(3)` | Thời điểm tạo tài khoản |
| `updated_at` | `DATETIME(3)` | `NOT NULL` | `CURRENT_TIMESTAMP(3)` | Thời điểm cập nhật gần nhất |

#### Bảng `sessions`
| Tên cột | Kiểu dữ liệu MySQL 8.0 | Ràng buộc | Mặc định | Mô tả |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `VARCHAR(36)` | `PRIMARY KEY` | — | UUID phiên đăng nhập |
| `user_id` | `VARCHAR(36)` | `NOT NULL, FK -> users(id) ON DELETE CASCADE` | — | Người dùng sở hữu phiên |
| `token` | `VARCHAR(255)` | `NOT NULL, UNIQUE` | — | Token phiên Better Auth |
| `expires_at` | `DATETIME(3)` | `NOT NULL` | — | Thời điểm hết hạn phiên |
| `ip_address` | `VARCHAR(64)` | `NULL` | `NULL` | Địa chỉ IP khởi tạo phiên |
| `user_agent` | `VARCHAR(500)` | `NULL` | `NULL` | Thông tin trình duyệt |
| `created_at` | `DATETIME(3)` | `NOT NULL` | `CURRENT_TIMESTAMP(3)` | Thời điểm tạo |
| `updated_at` | `DATETIME(3)` | `NOT NULL` | `CURRENT_TIMESTAMP(3)` | Thời điểm cập nhật |

#### Bảng `accounts`
| Tên cột | Kiểu dữ liệu MySQL 8.0 | Ràng buộc | Mặc định | Mô tả |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `VARCHAR(36)` | `PRIMARY KEY` | — | UUID liên kết tài khoản |
| `user_id` | `VARCHAR(36)` | `NOT NULL, FK -> users(id) ON DELETE CASCADE` | — | Người dùng sở hữu |
| `account_id` | `VARCHAR(255)` | `NOT NULL` | — | ID tài khoản từ nhà cung cấp OAuth |
| `provider_id` | `VARCHAR(50)` | `NOT NULL` | — | Nhà cung cấp (`credential` hoặc `google`) |
| `access_token` | `TEXT` | `NULL` | `NULL` | OAuth Access Token (dùng cho Google Picker `drive.file`) |
| `refresh_token` | `TEXT` | `NULL` | `NULL` | OAuth Refresh Token |
| `access_token_expires_at` | `DATETIME(3)` | `NULL` | `NULL` | Hạn token truy cập |
| `scope` | `VARCHAR(500)` | `NULL` | `NULL` | Phạm vi quyền đã cấp (`openid email profile .../drive.file`) |
| `password` | `VARCHAR(255)` | `NULL` | `NULL` | Mật khẩu đã băm (nếu đăng nhập bằng Email) |
| `created_at` | `DATETIME(3)` | `NOT NULL` | `CURRENT_TIMESTAMP(3)` | Thời điểm tạo |
| `updated_at` | `DATETIME(3)` | `NOT NULL` | `CURRENT_TIMESTAMP(3)` | Thời điểm cập nhật |

#### Bảng `verifications`
| Tên cột | Kiểu dữ liệu MySQL 8.0 | Ràng buộc | Mặc định | Mô tả |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `VARCHAR(36)` | `PRIMARY KEY` | — | UUID mã xác minh |
| `identifier` | `VARCHAR(255)` | `NOT NULL` | — | Email hoặc định danh OAuth state |
| `value` | `TEXT` | `NOT NULL` | — | Giá trị token xác minh |
| `expires_at` | `DATETIME(3)` | `NOT NULL` | — | Hạn hiệu lực |
| `created_at` | `DATETIME(3)` | `NOT NULL` | `CURRENT_TIMESTAMP(3)` | Thời điểm tạo |
| `updated_at` | `DATETIME(3)` | `NOT NULL` | `CURRENT_TIMESTAMP(3)` | Thời điểm cập nhật |

---

### 3.2. Nhóm 8 Bảng Nghiệp vụ Cốt lõi

#### Bảng 1: `subjects` (Quản lý môn học & tham số đếm ngược)
| Tên cột | Kiểu dữ liệu MySQL 8.0 | Ràng buộc | Mặc định | Mô tả |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `VARCHAR(36)` | `PRIMARY KEY` | — | UUID môn học |
| `user_id` | `VARCHAR(36)` | `NOT NULL, FK -> users(id) ON DELETE CASCADE` | — | Chủ sở hữu (`user_system_catalog` nếu là môn dùng chung) |
| `is_system` | `BOOLEAN` | `NOT NULL` | `FALSE` | `TRUE` nếu là môn học dùng chung toàn hệ thống (chỉ đọc nội dung) |
| `name` | `VARCHAR(160)` | `NOT NULL` | — | Tên môn học (VD: Cơ sở dữ liệu PTIT) |
| `code` | `VARCHAR(32)` | `NULL` | `NULL` | Mã học phần (VD: `INT1313`) |
| `exam_date` | `DATE` | `NOT NULL` | — | Ngày thi dự kiến |
| `buffer_days` | `TINYINT UNSIGNED` | `NOT NULL` | `2` | Số ngày đệm làm đề tổng hợp trước thi (`0..7`) |
| `severity_weight` | `DECIMAL(3,2)` | `NOT NULL` | `1.00` | Trọng số mức độ nghiêm trọng (`0.80..1.50`) |
| `daily_unit_minutes` | `TINYINT UNSIGNED` | `NOT NULL` | `3` | Thời lượng trung bình 1 đơn vị câu/bài (phút) |
| `target_retention` | `DECIMAL(3,2)` | `NOT NULL` | `0.90` | Ngưỡng ghi nhớ FSRS mặc định (`0.90`; tự nâng lên `0.95` trong 14 ngày cuối) |
| `mastery_score` | `DECIMAL(4,3)` | `NOT NULL` | `0.000` | Độ thành thạo tổng hợp (`0.000..1.000`) |
| `color` | `VARCHAR(7)` | `NOT NULL` | `'#2563EB'` | Mã màu Hex hiển thị trên Dashboard |
| `created_at` | `DATETIME(3)` | `NOT NULL` | `CURRENT_TIMESTAMP(3)` | Ngày tạo |
| `updated_at` | `DATETIME(3)` | `NOT NULL` | `CURRENT_TIMESTAMP(3)` | Ngày cập nhật |

#### Bảng 1B: `user_subject_settings` (Tùy chỉnh lịch thi & tiến độ cá nhân trên môn dùng chung)
| Tên cột | Kiểu dữ liệu MySQL 8.0 | Ràng buộc | Mặc định | Mô tả |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `VARCHAR(36)` | `PRIMARY KEY` | — | UUID cấu hình cá nhân |
| `user_id` | `VARCHAR(36)` | `NOT NULL, FK -> users(id) ON DELETE CASCADE` | — | Người dùng sở hữu cấu hình |
| `subject_id` | `VARCHAR(36)` | `NOT NULL, FK -> subjects(id) ON DELETE CASCADE` | — | Môn học được tùy chỉnh (`UNIQUE(user_id, subject_id)`) |
| `exam_date` | `DATE` | `NOT NULL` | — | Ngày thi riêng của người dùng |
| `buffer_days` | `TINYINT UNSIGNED` | `NOT NULL` | `2` | Số ngày đệm riêng (`0..7`) |
| `severity_weight` | `DECIMAL(3,2)` | `NOT NULL` | `1.00` | Trọng số ưu tiên riêng (`0.80..1.50`) |
| `daily_unit_minutes` | `TINYINT UNSIGNED` | `NOT NULL` | `3` | Phút trung bình mỗi đơn vị |
| `target_retention` | `DECIMAL(3,2)` | `NOT NULL` | `0.90` | Ngưỡng FSRS hiệu lực cho người dùng |
| `mastery_score` | `DECIMAL(4,3)` | `NOT NULL` | `0.000` | Độ thành thạo riêng của người dùng trên môn này |
| `color` | `VARCHAR(7)` | `NOT NULL` | `'#2563EB'` | Màu thẻ hiển thị |

#### Bảng 2: `documents` (Tài liệu đầu vào đa nguồn)
| Tên cột | Kiểu dữ liệu MySQL 8.0 | Ràng buộc | Mặc định | Mô tả |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `VARCHAR(36)` | `PRIMARY KEY` | — | UUID tài liệu |
| `user_id` | `VARCHAR(36)` | `NOT NULL, FK -> users(id) ON DELETE CASCADE` | — | Chủ sở hữu |
| `subject_id` | `VARCHAR(36)` | `NOT NULL, FK -> subjects(id) ON DELETE CASCADE` | — | Thuộc môn học nào |
| `title` | `VARCHAR(255)` | `NOT NULL` | — | Tên tài liệu / tên file gốc |
| `source_type` | `ENUM('pdf','image','docx','gdrive','html_dblab')` | `NOT NULL` | — | Nguồn nạp vào hệ thống |
| `storage_key` | `VARCHAR(500)` | `NULL` | `NULL` | Khóa tệp trên UploadThing/Supabase Storage Free (nếu lưu ảnh gốc để hậu kiểm) |
| `external_id` | `VARCHAR(255)` | `NULL` | `NULL` | File ID của Google Drive (nếu nạp qua Google Picker) |
| `content_hash` | `CHAR(64)` | `NOT NULL` | — | Mã băm SHA-256 nội dung để chống xử lý trùng lặp |
| `parse_status` | `ENUM('pending','processing','paused_rate_limit','completed','failed')` | `NOT NULL` | `'pending'` | Trạng thái hàng đợi xử lý lô AI |
| `total_pages` | `INT UNSIGNED` | `NOT NULL` | `1` | Tổng số trang hoặc số lô |
| `processed_pages` | `INT UNSIGNED` | `NOT NULL` | `0` | Số trang đã bóc tách thành công (phục vụ resume khi gặp 429) |
| `raw_markdown` | `LONGTEXT` | `NULL` | `NULL` | Nội dung Markdown/LaTeX sạch đã tiền xử lý |
| `error_message` | `TEXT` | `NULL` | `NULL` | Chi tiết lỗi nếu thất bại hoặc tạm dừng rate limit |
| `created_at` | `DATETIME(3)` | `NOT NULL` | `CURRENT_TIMESTAMP(3)` | Ngày tạo |
| `updated_at` | `DATETIME(3)` | `NOT NULL` | `CURRENT_TIMESTAMP(3)` | Ngày cập nhật |

#### Bảng 3: `document_chunks` (Kho RAG Tiếng Việt trên MySQL 8.0)
| Tên cột | Kiểu dữ liệu MySQL 8.0 | Ràng buộc | Mặc định | Mô tả |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `VARCHAR(36)` | `PRIMARY KEY` | — | UUID đoạn văn bản |
| `document_id` | `VARCHAR(36)` | `NOT NULL, FK -> documents(id) ON DELETE CASCADE` | — | Tài liệu gốc |
| `subject_id` | `VARCHAR(36)` | `NOT NULL, FK -> subjects(id) ON DELETE CASCADE` | — | Phi chuẩn hóa giúp lọc nhanh Hybrid Search theo môn |
| `user_id` | `VARCHAR(36)` | `NOT NULL, FK -> users(id) ON DELETE CASCADE` | — | Cô lập theo người dùng |
| `chunk_index` | `INT UNSIGNED` | `NOT NULL` | — | Thứ tự đoạn trong tài liệu |
| `page_number` | `INT UNSIGNED` | `NOT NULL` | `1` | Số trang nguồn dùng để trích dẫn |
| `heading_path` | `VARCHAR(500)` | `NULL` | `NULL` | Đường dẫn tiêu đề chương/mục (VD: `Chương 4 > ACID`) |
| `content` | `TEXT` | `NOT NULL` | — | Nội dung đoạn văn bản (`500–800` ký tự, gắn `FULLTEXT INDEX`) |
| `embedding` | `JSON` | `NULL` | `NULL` | Mảng 768 số thực float32 từ Gemini Embedding Free Tier |
| `token_count` | `INT UNSIGNED` | `NOT NULL` | `0` | Ước lượng số token của đoạn |
| `created_at` | `DATETIME(3)` | `NOT NULL` | `CURRENT_TIMESTAMP(3)` | Ngày tạo |

#### Bảng 4: `study_items` (Kho thống nhất Trắc nghiệm, Tự luận & Bài tập SQL)
| Tên cột | Kiểu dữ liệu MySQL 8.0 | Ràng buộc | Mặc định | Mô tả |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `VARCHAR(36)` | `PRIMARY KEY` | — | UUID mục học tập |
| `user_id` | `VARCHAR(36)` | `NOT NULL, FK -> users(id) ON DELETE CASCADE` | — | Chủ sở hữu |
| `subject_id` | `VARCHAR(36)` | `NOT NULL, FK -> subjects(id) ON DELETE CASCADE` | — | Môn học |
| `document_id` | `VARCHAR(36)` | `NULL, FK -> documents(id) ON DELETE SET NULL` | — | Tài liệu sinh ra mục này (`NULL` nếu tạo thủ công) |
| `item_type` | `ENUM('mcq','essay','sql')` | `NOT NULL` | — | Phân loại dạng bài |
| `topic_tag` | `VARCHAR(120)` | `NOT NULL` | `'Chung'` | Thẻ chương/chủ đề (dùng cho Interleaved CBT và lọc bài) |
| `taxonomy_tag` | `ENUM('01_modification','02_aggregation','03_grouping_having','04_pivoting','05_set_operations','06_relational_division','07_complex_join','08_filtering','09_retrieval','10_complex')` | `NULL` | `NULL` | Bắt buộc với `item_type = 'sql'`, chuẩn 10 nhóm kỹ thuật `db-pshit` |
| `difficulty_level` | `TINYINT UNSIGNED` | `NOT NULL` | `2` | Độ khó (`1: Cơ bản`, `2: Trung bình`, `3: Nâng cao`) |
| `confidence_score` | `DECIMAL(3,2)` | `NOT NULL` | `1.00` | Độ tin cậy khi AI trích xuất (`0.00..1.00`) |
| `content_json` | `JSON` | `NOT NULL` | — | Payload chi tiết theo từng `item_type` (xem Mục 4) |
| `source_chunk_ids` | `JSON` | `NULL` | `NULL` | Mảng các `document_chunks.id` liên quan kèm số trang |
| `is_verified` | `BOOLEAN` | `NOT NULL` | `FALSE` | `TRUE` nếu đã qua Hậu kiểm hoặc nhập thủ công/SQL tự kiểm chứng |
| `created_at` | `DATETIME(3)` | `NOT NULL` | `CURRENT_TIMESTAMP(3)` | Ngày tạo |
| `updated_at` | `DATETIME(3)` | `NOT NULL` | `CURRENT_TIMESTAMP(3)` | Ngày cập nhật |

#### Bảng 5: `fsrs_cards` (Trạng thái lịch trí nhớ `ts-fsrs`)
| Tên cột | Kiểu dữ liệu MySQL 8.0 | Ràng buộc | Mặc định | Mô tả |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `VARCHAR(36)` | `PRIMARY KEY` | — | UUID thẻ FSRS |
| `user_id` | `VARCHAR(36)` | `NOT NULL, FK -> users(id) ON DELETE CASCADE` | — | Người học |
| `study_item_id` | `VARCHAR(36)` | `NOT NULL, FK -> study_items(id) ON DELETE CASCADE` | — | Mục học tập được lập lịch |
| `state` | `ENUM('new','learning','review','relearning')` | `NOT NULL` | `'new'` | Tách bạch hàng đợi học mới và ôn tập |
| `due` | `DATETIME(3)` | `NOT NULL` | `CURRENT_TIMESTAMP(3)` | Mốc thời gian đến hạn ôn (đã đẩy tránh `22:00–07:59`) |
| `stability` | `DOUBLE` | `NOT NULL` | `0` | Độ ổn định trí nhớ $S$ (ngày) |
| `difficulty` | `DOUBLE` | `NOT NULL` | `0` | Độ khó nội tại $D$ của thẻ theo FSRS |
| `elapsed_days` | `INT UNSIGNED` | `NOT NULL` | `0` | Số ngày đã trôi qua từ lần ôn trước |
| `scheduled_days` | `INT UNSIGNED` | `NOT NULL` | `0` | Khoảng cách ngày được lập lịch hiện tại |
| `reps` | `INT UNSIGNED` | `NOT NULL` | `0` | Tổng số lượt đã ôn |
| `lapses` | `INT UNSIGNED` | `NOT NULL` | `0` | Tổng số lần quên (`Again`), dùng phát hiện thẻ leech (`>= 2`) |
| `consecutive_again` | `TINYINT UNSIGNED` | `NOT NULL` | `0` | Số lần trả lời sai liên tiếp gần nhất (kích hoạt Cổng Feynman khi `>= 2`) |
| `last_review` | `DATETIME(3)` | `NULL` | `NULL` | Lần ôn gần nhất |
| `created_at` | `DATETIME(3)` | `NOT NULL` | `CURRENT_TIMESTAMP(3)` | Ngày tạo |
| `updated_at` | `DATETIME(3)` | `NOT NULL` | `CURRENT_TIMESTAMP(3)` | Ngày cập nhật |

#### Bảng 6: `review_logs` (Nhật ký ôn tập bất biến — Append-only)
| Tên cột | Kiểu dữ liệu MySQL 8.0 | Ràng buộc | Mặc định | Mô tả |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `VARCHAR(36)` | `PRIMARY KEY` | — | UUID bản ghi nhật ký |
| `card_id` | `VARCHAR(36)` | `NOT NULL, FK -> fsrs_cards(id) ON DELETE CASCADE` | — | Thẻ FSRS được ôn |
| `user_id` | `VARCHAR(36)` | `NOT NULL, FK -> users(id) ON DELETE CASCADE` | — | Người học |
| `rating` | `TINYINT UNSIGNED` | `NOT NULL` | — | Đánh giá FSRS (`1: Again`, `2: Hard`, `3: Good`, `4: Easy`) |
| `state_before` | `ENUM('new','learning','review','relearning')` | `NOT NULL` | — | Trạng thái thẻ ngay trước lượt ôn này |
| `elapsed_days` | `INT UNSIGNED` | `NOT NULL` | `0` | Số ngày thực tế đã trôi qua |
| `scheduled_days` | `INT UNSIGNED` | `NOT NULL` | `0` | Khoảng cách ngày mới được tính |
| `duration_ms` | `INT UNSIGNED` | `NOT NULL` | `0` | Thời gian làm bài của lượt này (mili-giây) |
| `feynman_explanation` | `TEXT` | `NULL` | `NULL` | Lời tự giải thích của người dùng khi đi qua Cổng Feynman |
| `ai_feedback_json` | `JSON` | `NULL` | `NULL` | Kết quả chấm Checklist tự luận, Diff SQL hoặc phản hồi Feynman |
| `reviewed_at` | `DATETIME(3)` | `NOT NULL` | `CURRENT_TIMESTAMP(3)` | Mốc thời gian thực hiện lượt ôn |

#### Bảng 7: `exam_attempts` (Lịch sử thi thử & Interleaved CBT Mode)
| Tên cột | Kiểu dữ liệu MySQL 8.0 | Ràng buộc | Mặc định | Mô tả |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `VARCHAR(36)` | `PRIMARY KEY` | — | UUID phiên thi |
| `user_id` | `VARCHAR(36)` | `NOT NULL, FK -> users(id) ON DELETE CASCADE` | — | Thí sinh |
| `subject_id` | `VARCHAR(36)` | `NOT NULL, FK -> subjects(id) ON DELETE CASCADE` | — | Môn thi |
| `mode` | `ENUM('chapter','mock','weakness','interleaved')` | `NOT NULL` | — | Chế độ đề thi (bao gồm `interleaved` CBT trộn đa chương) |
| `config_json` | `JSON` | `NOT NULL` | — | Cấu hình lọc chương, thời gian giới hạn, số lượng câu |
| `item_ids` | `JSON` | `NOT NULL` | — | Mảng thứ tự các `study_items.id` trong đề thi này |
| `answers_json` | `JSON` | `NULL` | `NULL` | Chi tiết lựa chọn của thí sinh, câu gắn cờ và kết quả từng câu |
| `score` | `DECIMAL(5,2)` | `NULL` | `NULL` | Điểm số thang 10 (`0.00..10.00`) |
| `correct_count` | `INT UNSIGNED` | `NOT NULL` | `0` | Số câu trả lời đúng |
| `total_count` | `INT UNSIGNED` | `NOT NULL` | `0` | Tổng số câu của đề |
| `time_spent_sec` | `INT UNSIGNED` | `NOT NULL` | `0` | Tổng thời gian làm bài (giây) |
| `started_at` | `DATETIME(3)` | `NOT NULL` | `CURRENT_TIMESTAMP(3)` | Thời điểm bắt đầu làm bài |
| `completed_at` | `DATETIME(3)` | `NULL` | `NULL` | Thời điểm nộp bài (`NULL` nếu đang làm dở) |

#### Bảng 8: `study_plans_daily` (Ảnh chụp kế hoạch học động mỗi ngày)
| Tên cột | Kiểu dữ liệu MySQL 8.0 | Ràng buộc | Mặc định | Mô tả |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `VARCHAR(36)` | `PRIMARY KEY` | — | UUID kế hoạch ngày |
| `user_id` | `VARCHAR(36)` | `NOT NULL, FK -> users(id) ON DELETE CASCADE` | — | Người học |
| `plan_date` | `DATE` | `NOT NULL` | — | Ngày áp dụng (`YYYY-MM-DD`) |
| `daily_budget_mins` | `INT UNSIGNED` | `NOT NULL` | `240` | Quỹ thời gian học mục tiêu trong ngày |
| `overload_ratio` | `DECIMAL(5,3)` | `NOT NULL` | `0.000` | Tỷ lệ áp lực $\sum P_j / \text{Budget}$ (`> 1.000` kích hoạt Backlog Recovery) |
| `recovery_mode` | `ENUM('none','increase_budget','compress_buffer','core_80_20')` | `NOT NULL` | `'none'` | Phương án cứu nguy đã chọn nếu bị quá tải |
| `allocations_json` | `JSON` | `NOT NULL` | — | Mảng phân bổ phút từng môn + danh sách khối Pomodoro 25 phút |
| `completed_mins` | `INT UNSIGNED` | `NOT NULL` | `0` | Tổng số phút thực tế đã hoàn thành trong ngày |
| `created_at` | `DATETIME(3)` | `NOT NULL` | `CURRENT_TIMESTAMP(3)` | Thời điểm lập kế hoạch |
| `updated_at` | `DATETIME(3)` | `NOT NULL` | `CURRENT_TIMESTAMP(3)` | Thời điểm cập nhật tiến độ |

---

## 4. Cấu trúc JSON Schema chi tiết cho các cột `JSON`

### 4.1. `study_items.content_json` cho `item_type = 'mcq'`
```json
{
  "question_markdown": "Cho đồ thị vô hướng liên thông $G = (V, E)$...",
  "options": [
    "Mọi đỉnh của $G$ đều có bậc chẵn",
    "Có đúng 2 đỉnh bậc lẻ",
    "Tổng bậc bằng $2|E|$",
    "Mỗi đỉnh có bậc $\\ge |V|/2$"
  ],
  "correct_answer": 0,
  "explanation": "Theo định lý Euler...",
  "source_page": 14
}
```

### 4.2. `study_items.content_json` cho `item_type = 'essay'`
```json
{
  "prompt_markdown": "Phân tích vai trò của 4 tính chất ACID trong giao dịch CSDL...",
  "model_answer_markdown": "Giao dịch đảm bảo 4 tính chất Atomicity, Consistency, Isolation, Durability...",
  "rubric_checklist": [
    {
      "id": "chk_1",
      "key_concept": "Atomicity: thực hiện trọn vẹn hoặc Rollback toàn bộ khi lỗi.",
      "point_weight": 0.25,
      "source_chunk_id": "chunk_csdl_01",
      "source_page": 42
    }
  ]
}
```

### 4.3. `study_items.content_json` cho `item_type = 'sql'` (đủ DQL / DML / DDL)
```json
{
  "title": "SQL-DEMO-003: Tính tổng doanh thu theo từng khách hàng",
  "prompt_markdown": "Cho hai bảng `customers` và `orders`. Liệt kê `customer_id`, `full_name`, `total_revenue`...",
  "grading_mode": "dql",
  "check_order": true,
  "strict_column_names": true,
  "target_tables": ["customers", "orders"],
  "setup_ddl_sql": "CREATE TABLE customers (...); CREATE TABLE orders (...);",
  "seed_dml_sql": "INSERT INTO customers VALUES ...;",
  "ddl_assertions": null,
  "reference_sql": "SELECT c.customer_id, c.full_name, ... ORDER BY total_revenue DESC;",
  "faded_template": "SELECT c.customer_id, c.full_name, ___ AS total_revenue FROM customers c ___ JOIN orders o ON ___ GROUP BY c.customer_id, c.full_name ORDER BY ___;",
  "parsons_blocks": [
    { "id": "b1", "code": "SELECT c.customer_id, c.full_name, ...", "order_index": 1, "is_distractor": false },
    { "id": "b2", "code": "INNER JOIN orders o ON c.customer_id = o.customer_id", "order_index": null, "is_distractor": true }
  ],
  "explanation": "Cần dùng LEFT JOIN kết hợp COALESCE để khách hàng chưa có đơn hoàn tất vẫn hiển thị total_revenue = 0."
}
```
*(Ghi chú: Với `grading_mode = 'ddl'`, trường `ddl_assertions` chứa JSON `{ "expected_tables": [...], "valid_inserts": [...], "invalid_inserts_must_fail": [...] }` để Sandbox kiểm thử `INFORMATION_SCHEMA` và ràng buộc dữ liệu.)*

### 4.4. `study_plans_daily.allocations_json`
```json
[
  {
    "subject_id": "subj_csdl",
    "subject_name": "Cơ sở dữ liệu (PTIT)",
    "days_left": 10,
    "effective_days": 8,
    "target_retention": 0.95,
    "allocated_mins": 120,
    "completed_mins": 50,
    "pomodoro_blocks": [
      { "label": "Phiên Pomodoro 1", "minutes": 25, "focus_task": "Ôn 8 thẻ FSRS đến hạn", "done": true },
      { "label": "Phiên Pomodoro 2", "minutes": 25, "focus_task": "Luyện 2 bài SQL 06_relational_division", "done": true },
      { "label": "Phiên Pomodoro 3", "minutes": 25, "focus_task": "Làm đề trộn Interleaved CBT 15 câu", "done": false },
      { "label": "Phiên Pomodoro 4", "minutes": 25, "focus_task": "Ôn 2 câu tự luận ACID & Chuẩn hóa", "done": false },
      { "label": "Phiên nhanh", "minutes": 20, "focus_task": "Rà soát câu mới hậu kiểm", "done": false }
    ]
  }
]
```

### 4.5. `review_logs.ai_feedback_json`
```json
{
  "feedback_type": "essay_checklist",
  "total_score_pct": 62.5,
  "items": [
    {
      "checklist_id": "chk_1",
      "status": "full",
      "student_quote": "nếu bước cộng tiền lỗi thì giao dịch phải rollback lại trạng thái ban đầu",
      "comment": "Nêu đúng bản chất Atomicity và ví dụ chuyển khoản."
    },
    {
      "checklist_id": "chk_4",
      "status": "missing",
      "student_quote": "",
      "comment": "Chưa đề cập cơ chế lưu bền sau khi Commit."
    }
  ]
}
```

---

## 5. Chiến lược Đánh chỉ mục (Indexes) & Ràng buộc Duy nhất

```sql
-- 1. Chỉ mục toàn văn bắt buộc cho Hybrid Search RAG tiếng Việt trên MySQL 8.0
ALTER TABLE document_chunks
  ADD FULLTEXT INDEX idx_chunks_content_ft (content);

-- 2. Chỉ mục lọc nhanh chunk theo user và môn học
CREATE INDEX idx_chunks_user_subject ON document_chunks (user_id, subject_id, document_id);

-- 3. Chỉ mục chống nạp trùng tài liệu theo SHA-256 trên cùng user & môn
CREATE UNIQUE INDEX uq_docs_user_subject_hash ON documents (user_id, subject_id, content_hash);

-- 4. Chỉ mục cho màn hình Hậu kiểm và lọc Ngân hàng câu hỏi / SQL Taxonomy
CREATE INDEX idx_items_user_subject_type ON study_items (user_id, subject_id, item_type, is_verified);
CREATE INDEX idx_items_sql_taxonomy ON study_items (user_id, item_type, taxonomy_tag);

-- 5. Chỉ mục cho truy vấn hàng đợi thẻ đến hạn FSRS và phát hiện leech
CREATE UNIQUE INDEX uq_fsrs_user_item ON fsrs_cards (user_id, study_item_id);
CREATE INDEX idx_fsrs_user_due ON fsrs_cards (user_id, state, due);

-- 6. Chỉ mục nhật ký ôn tập phục vụ MCP get_weak_topics và biểu đồ lịch sử
CREATE INDEX idx_logs_user_card_time ON review_logs (user_id, card_id, reviewed_at);

-- 7. Chỉ mục lịch sử thi thử và kế hoạch ngày duy nhất theo user + ngày
CREATE INDEX idx_attempts_user_subject_mode ON exam_attempts (user_id, subject_id, mode, completed_at);
CREATE UNIQUE INDEX uq_plan_user_date ON study_plans_daily (user_id, plan_date);
```
