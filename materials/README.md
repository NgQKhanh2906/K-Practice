# Thư mục Học liệu Môn học (Local Materials)

Thư mục này là nơi bạn đặt toàn bộ tài liệu gốc theo từng môn học ngay trên máy tính để phân tách, OCR và cập nhật thẳng vào cơ sở dữ liệu tổng của **K-Practice**.

## 1. Quy ước cấu trúc thư mục

Mỗi thư mục con trực tiếp trong `materials/` đại diện cho **một môn học**, và tên thư mục chính là **tên môn học** hiển thị trên ứng dụng:

```text
materials/
├── Cơ sở dữ liệu (PTIT)/
│   ├── _subject.json              # Tùy chọn: mã học phần, ngày thi mặc định, màu thẻ
│   ├── Giao_trinh_CSDL.pdf        # PDF văn bản hoặc PDF scan (tự động OCR khi cần)
│   ├── De_cuong_on_tap.docx       # Word DOCX (giữ bảng & công thức OMML -> LaTeX)
│   ├── De_thi_2025_mat1.png       # Ảnh chụp đề thi (OCR qua Gemini Vision)
│   ├── SQL-001.html               # Đề bài HTML DBLab PTIT (tự kiểm chứng Sandbox)
│   └── Bo_cau_hoi.items.json      # Tệp câu hỏi MCQ/Essay/SQL đã biên soạn sẵn (tùy chọn)
└── Mạng máy tính/
    ├── Bai_giang_TCP_IP.pdf
    └── Ly_thuyet_bo_sung.md
```

## 2. Cấu hình tùy chọn `_subject.json`

Nếu muốn chỉ định thêm mã học phần hoặc ngày thi mặc định cho môn học, tạo tệp `_subject.json` trong thư mục môn đó:

```json
{
  "code": "INT1313",
  "exam_date": "2026-12-30",
  "buffer_days": 2,
  "severity_weight": 1.2,
  "daily_unit_minutes": 4,
  "color": "#2563EB"
}
```

Nếu không có `_subject.json`, hệ thống tự đặt ngày thi mặc định là **+30 ngày kể từ ngày nạp** (người dùng sau khi đăng nhập vẫn có thể tự chỉnh ngày giờ thi riêng của mình trên trang `/subjects`).

## 3. Lệnh chạy đồng bộ

- Chỉ phân tách & OCR ra bản trung gian kiểm tra (`materials/.compiled/`):
  `npm run materials:compile`
- Chỉ nạp từ bản đã biên soạn (`materials/.compiled/`) lên DB tổng:
  `npm run materials:upsert`
- Chạy trọn quy trình từ thư mục gốc lên DB tổng:
  `npm run materials:sync`
- Đẩy lên DB Production (ví dụ TiDB Cloud):
  `npx tsx scripts/materials-sync.ts --env .env.production.local`
