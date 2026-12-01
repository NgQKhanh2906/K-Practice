---
name: ui-exam-verify
description: Quy trình dùng trình duyệt kiểm thử giao diện KaTeX, màn hình Hậu kiểm, và phòng thi Interleaved CBT ở hai kích thước 390px và 1280px.
---

# Quy trình Kiểm thử Giao diện Ôn thi & KaTeX (`ui-exam-verify`)

Sử dụng skill này sau khi xây dựng hoặc chỉnh sửa giao diện tại `/verify`, `/quiz`, `/cbt`, `/essay`, hoặc `KatexRenderer`.

## 1. Kiểm tra Responsive (390px và 1280px)
- Mở ứng dụng trên kích thước Mobile (`390x844`) và Desktop (`1280x800`).
- Xác nhận không có thanh cuộn ngang ở cấp độ `document.documentElement` (`scrollWidth <= clientWidth`).
- Kiểm tra mọi khối `.katex-display` có cuộn ngang nội bộ, không làm vỡ layout thẻ câu hỏi.

## 2. Kiểm tra KaTeX ErrorBoundary & Hậu kiểm
- Kiểm thử chuỗi LaTeX lỗi ngoặc (ví dụ `$\frac{1}{2$`) trên `KatexRenderer` và `/verify`: trang không bị crash trắng màn hình, hiển thị cảnh báo lỗi cú pháp rõ ràng bằng tiếng Việt.
- Kiểm tra câu mẫu `confidence_score: 0.81` (`is_verified: false`) hiển thị trong hàng chờ `/verify`, bấm duyệt cập nhật trạng thái và tạo thẻ `fsrs_cards`.

## 3. Kiểm tra Interleaved CBT Mode
- Bắt đầu một phiên thi tại `/cbt/session/[id]`: xác nhận Sidebar bị ẩn hoàn toàn.
- Chọn đáp án bằng chuột hoặc phím tắt `1-4`, điều hướng bằng `Left`/`Right`, tải lại trang và xác nhận nháp `localStorage` vẫn được khôi phục.
- Nộp bài và kiểm tra Console không có lỗi JS và không có request trả HTTP 5xx.
