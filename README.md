# Project 1 — Mô phỏng Xử lý Bế tắc

Website mô phỏng các thuật toán xử lý bế tắc bằng HTML, CSS, JavaScript và SVG thuần — không cần thư viện ngoài hay bước build.

## Chạy ứng dụng

Mở trực tiếp `index.html` bằng trình duyệt (Chrome, Edge, Firefox), hoặc chạy qua máy chủ tĩnh cục bộ:

```powershell
python -m http.server 5500 --bind 127.0.0.1
```

Sau đó truy cập `http://127.0.0.1:5500`.

## Tính năng hiện có (Tuần 1)

Giao diện chia 2 cột (*Bên trái: chọn chế độ, nhập lệnh CLI, thao tác nhanh, ví dụ mẫu; Bên phải: đồ thị SVG, phân tích an toàn/bế tắc, 4 điều kiện Coffman, bảng ma trận và nhật ký lệnh*):

- **Phát hiện bế tắc (`mode detection`):** phát hiện bế tắc nhiều đơn vị tài nguyên (`Work`/`Finish`) và chuyển đổi sang **Đồ thị chờ đợi (Wait-for Graph)** cho trường hợp mỗi tài nguyên có 1 đơn vị.
- **Phòng tránh bế tắc (`mode avoidance`):** thuật toán **Banker** kiểm tra trạng thái an toàn và tìm chuỗi an toàn.
- **Phòng ngừa bế tắc:**
  - `mode prevention`: cấp trọn gói `Max` ngay từ đầu (phá điều kiện *Giữ và chờ*).
  - `mode prevention-order`: gán thứ tự tài nguyên `A < B < C` (phá điều kiện *Chờ đợi vòng tròn*).
- **Đồ thị tương tác:** đồ thị cấp phát tài nguyên (RAG) tô màu riêng từng loại tài nguyên kèm chấm đơn vị; hỗ trợ rê chuột hoặc click vào nút tài nguyên/tiến trình để lọc cạnh liên kết.

## Cấu trúc thư mục

```text
index.html                  Giao diện 2 cột cho phân hệ Xử lý bế tắc
css/style.css               Phong cách giao diện và bố cục responsive
css/graphs.css              Kiểu hiển thị đồ thị SVG (RAG, Wait-for Graph, biểu đồ thanh)
js/simulation.js            Logic xử lý bế tắc (độc lập với DOM)
js/graphs.js                Vẽ đồ thị SVG và biểu đồ sử dụng tài nguyên
js/app.js                   Điều phối giao diện, xử lý dòng lệnh, hộp thoại và nhật ký
tests/simulation.test.cjs   Bộ 11 ca kiểm thử tự động bằng Node.js
```

## Kiểm thử tự động

```powershell
node --test tests/simulation.test.cjs
```
