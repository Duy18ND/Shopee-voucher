# Shopee Voucher — Trợ lý săn mã giảm giá Shopee

Công cụ hỗ trợ săn mã giảm giá Shopee trên **Máy tính (Chrome / Edge)** và **Điện thoại (iPhone / Android)**: canh giờ mở mã chuẩn theo giờ server, tính cách chia đơn & áp mã rẻ nhất, lên kế hoạch đêm sale và phát hiện giảm giá ảo.

> **An toàn cho tài khoản:** **Shopee Voucher** **không bao giờ tự bấm**, không tự đặt hàng, không tự F5 trang Shopee và không đọc cookie hay mật khẩu. Toàn bộ dữ liệu chỉ lưu trên máy của bạn.

---

## 1. Tải về (Chỉ cần tải đúng 1 file)

Bấm tải file đóng gói sẵn ngay tại đây — **không cần cài Node.js, không cần biết lập trình**:

- 👉 **[⬇ Tải Shopee-Voucher-Bo-Cai-Dat.zip (297 KB)](Shopee-Voucher-Bo-Cai-Dat.zip)** *(bấm vào link rồi chọn nút **Download raw file** trên GitHub, hoặc mở trực tiếp file trong thư mục dự án)*

Giải nén file vừa tải ra một thư mục cố định trên máy (đừng xóa sau khi cài), bạn sẽ thấy đúng 2 thư mục:
- `1-May-Tinh-Chrome-Edge/` → Dùng để cài vào **Google Chrome** hoặc **Microsoft Edge** trên máy tính.
- `2-Dien-Thoai-WebApp/` → Dùng để mở thành ứng dụng trên **iPhone / Android**.

![Chỗ tải và hướng dẫn cài nhanh Shopee Voucher](docs/images/02-cho-tai-va-cai-dat.png)

---

## 2. Cách cài trên Máy tính (Chrome / Edge — 3 bước)

1. Mở trình duyệt, gõ vào thanh địa chỉ: **`chrome://extensions`** *(nếu dùng Edge thì gõ `edge://extensions`)*.
2. Bật công tắc **Chế độ nhà phát triển (Developer mode)** ở góc trên bên phải.
3. Bấm **Tải tiện ích đã giải nén (Load unpacked)** → chọn thư mục **`1-May-Tinh-Chrome-Edge`** vừa giải nén.

![Màn hình cài đặt chrome://extensions](docs/images/01-cai-dat-chrome-extensions.png)

4. Bấm biểu tượng mảnh ghép trên thanh công cụ trình duyệt để **Ghim Shopee Voucher**, sau đó bấm vào icon → chọn **Mở bảng điều khiển**.

<p align="center">
  <img src="docs/images/03-popup.png" alt="Popup mở bảng điều khiển Shopee Voucher" width="320" />
</p>

---

## 3. Cách cài trên Điện thoại (iPhone / Android — 3 bước)

Bản điện thoại chạy như một ứng dụng web (không cần tải qua App Store / CH Play):

1. **Tạo link web miễn phí (chỉ làm 1 lần):** Trên máy tính, mở **[https://app.netlify.com/drop](https://app.netlify.com/drop)** → kéo thả nguyên thư mục **`2-Dien-Thoai-WebApp`** vào ô trên web để nhận ngay 1 đường link dạng `https://....netlify.app` *(hoặc đưa nội dung thư mục này lên GitHub Pages)*.
2. **Thêm ra Màn hình chính điện thoại:** Mở đường link vừa tạo trên điện thoại:
   - **iPhone (dùng Safari):** Bấm nút **Chia sẻ (⎋)** → chọn **Thêm vào MH chính** → **Thêm**.
   - **Android (dùng Chrome):** Bấm dấu **⋮** góc trên phải → chọn **Thêm vào Màn hình chính**.
3. **Đồng bộ lịch săn từ máy tính sang điện thoại:**
   - Trên máy tính: vào tab **📋 Kế hoạch** → mục **📱 Gửi sang điện thoại** → bấm **Tạo mã QR**.
   - Trên điện thoại: vào tab **📥 Nhận** → bấm **📷 Quét mã QR** (hoặc gửi file `.json` qua Zalo/AirDrop) → bấm **📅 Thêm vào Lịch** để điện thoại báo thức trước 5 phút và 1 phút.

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/images/09-iphone-pwa-san-ma.png" alt="Shopee Voucher trên điện thoại - Màn hình Săn mã" width="310" /><br/>
      <sub>Màn hình đếm ngược săn mã & lịch trình trên điện thoại</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/images/10-iphone-pwa-tinh-ma.png" alt="Shopee Voucher trên điện thoại - Tính lại mã" width="310" /><br/>
      <sub>Tính lại tổ hợp áp mã rẻ nhất ngay sau khi săn</sub>
    </td>
  </tr>
</table>

---

## 4. Hướng dẫn dùng nhanh các tính năng chính

> Mọi số tiền nhập theo **nghìn đồng** — ví dụ gõ `320` = `320.000đ`.

- **⏱ Săn mã & Đồng hồ nổi trên Shopee:** Thêm tên mã, dán link trang mã Shopee và chọn giờ mở (`0:00`, `9:00`, `12:00`, `20:00`, `21:00`). Hệ thống tự báo trước 5 phút, tự mở trang mã trước 60 giây, hiện đồng hồ đếm ngược từng mili-giây trên trang Shopee và phát tiếng bíp 3-2-1 để **bạn tự bấm "Lưu"** đúng giờ.

<table>
  <tr>
    <td valign="top" width="38%">
      <img src="docs/images/04-sidepanel-san-ma.png" alt="Tab Săn mã" />
    </td>
    <td valign="top" width="62%">
      <img src="docs/images/08-overlay-dem-nguoc-shopee.png" alt="Đồng hồ đếm ngược nổi trên trang Shopee" />
    </td>
  </tr>
</table>

- **🧮 Tính mã rẻ nhất:** Nhập giỏ hàng & mã đang có (hoặc bấm **Nạp ví dụ** để xem mẫu). Công cụ tự tính cách **chia đơn + chồng mã shop / mã Shopee / freeship / Xu / ưu đãi thanh toán** sao cho tổng tiền thấp nhất.

<p align="center">
  <img src="docs/images/05-sidepanel-tinh-ma.png" alt="Tab Tính mã tối ưu" width="420" />
</p>

- **📋 Kế hoạch đêm sale & QR sang điện thoại:** Lên lịch trình từng phút cho đêm sale, kiểm soát ngân sách và tạo mã QR chuyển thẳng sang điện thoại (không qua máy chủ).

<p align="center">
  <img src="docs/images/06-sidepanel-ke-hoach-qr.png" alt="Tab Kế hoạch đêm sale và QR" width="420" />
</p>

- **📈 Theo dõi giá:** Ghi giá mỗi lần xem sản phẩm để vẽ biểu đồ lịch sử và cảnh báo **giảm giá ảo** (tăng giá trước sale rồi giả vờ giảm).

<p align="center">
  <img src="docs/images/07-sidepanel-theo-doi-gia.png" alt="Tab Theo dõi giá" width="420" />
</p>

---

<details>
<summary><b>🛠 Dành cho lập trình viên (nếu muốn sửa code & tự đóng gói lại)</b></summary>

Cần [Node.js](https://nodejs.org) 20 trở lên:

| Lệnh | Công dụng |
|---|---|
| `npm install` | Cài thư viện dự án |
| `npm run build` | Build Extension Chrome → `.output/chrome-mv3` |
| `npm run build:edge` | Build Extension Edge → `.output/edge-mv3` |
| `npm run build:pwa` | Build Web App điện thoại → `pwa/dist` |
| `npm run verify` | Chạy `lint` + `typecheck` + `build` + `build:pwa` + 89 unit/guard tests |
| `npm run smoke` | Chạy kiểm thử E2E bằng Playwright trên trang Shopee giả lập |

</details>
