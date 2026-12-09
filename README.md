# Shoppiii – Trợ lý săn mã giảm giá Shopee

Extension **Chrome / Edge (Manifest V3)** kèm **Web App cho iPhone (PWA)** giúp **canh giờ săn mã chính xác theo giờ server**, **tính cách chồng mã & chia đơn rẻ nhất**, **lên kế hoạch đêm sale** và **theo dõi giá phát hiện giảm giá ảo**.

> **Cam kết an toàn:** Shoppiii **không bao giờ tự bấm**, không tự đặt hàng, không tự tải lại trang Shopee, không gọi API riêng của Shopee, không đọc cookie hay mật khẩu. Toàn bộ dữ liệu chỉ lưu cục bộ trên thiết bị của bạn.

---

## 1. Chỗ tải & Cài đặt nhanh

![Chỗ tải và 3 bước cài đặt Shoppiii](docs/images/02-cho-tai-va-cai-dat.png)

### Khu vực gói tải & thư mục cài đặt

| Nền tảng | File đóng gói sẵn / Thư mục | Lệnh tạo lại từ mã nguồn |
|---|---|---|
| **Google Chrome** | `.output/shoppiii-0.1.0-chrome.zip` (hoặc thư mục `.output/chrome-mv3`) | `npm run build` · `npm run zip` |
| **Microsoft Edge** | `.output/shoppiii-0.1.0-edge.zip` (hoặc thư mục `.output/edge-mv3`) | `npm run build:edge` · `npx wxt zip -b edge` |
| **iPhone (Web App PWA)** | Thư mục `pwa/dist/` (đưa lên GitHub Pages miễn phí) | `npm run build:pwa` |

> Nếu bạn tải bản phát hành từ GitHub **Releases**, chỉ cần tải file `shoppiii-0.1.0-chrome.zip` (hoặc bản Edge) và giải nén ra một thư mục cố định trên máy (không cần cài Node.js). Nếu build từ mã nguồn, cần [Node.js](https://nodejs.org) 20+ và chạy:
>
> ```bash
> npm install
> npm run build          # Tạo Chrome Extension → .output/chrome-mv3
> npm run build:edge     # Tạo Edge Extension   → .output/edge-mv3
> npm run zip            # Đóng gói file .zip   → .output/shoppiii-0.1.0-chrome.zip
> ```

### 3 bước cài Extension vào Chrome / Edge

1. Mở địa chỉ `chrome://extensions` (Edge: `edge://extensions`) và bật công tắc **Chế độ nhà phát triển (Developer mode)** ở góc trên bên phải.
2. Bấm **Tải tiện ích đã giải nén (Load unpacked)** rồi chọn thư mục `.output/chrome-mv3` (hoặc thư mục bạn vừa giải nén từ file `.zip`).
3. Ghim biểu tượng **Shoppiii** lên thanh công cụ trình duyệt, bấm vào biểu tượng rồi chọn **Mở bảng điều khiển** (Side Panel).

![Trang cài đặt chrome://extensions với Shoppiii đã nạp](docs/images/01-cai-dat-chrome-extensions.png)

<p align="center">
  <img src="docs/images/03-popup.png" alt="Popup Shoppiii trên thanh công cụ Chrome" width="320" />
</p>

> Sau mỗi lần cập nhật code: chạy lại `npm run build`, sau đó bấm nút tải lại **↻** trên thẻ Shoppiii ở trang `chrome://extensions`.

---

## 2. Hướng dẫn sử dụng từng tính năng

> **Lưu ý nhập liệu:** Mọi số tiền nhập theo **nghìn đồng** — ví dụ gõ `320` nghĩa là `320.000đ`.

### ① Đồng hồ server & ⏱ Săn mã + Overlay đếm ngược trên Shopee

- Thanh trên cùng tự động đồng bộ giờ server (hiển thị chấm xanh `🟢` cùng độ lệch `±ms`). Nếu hiện `🔴`, bấm **Đồng bộ lại**.
- Trong tab **⏱ Săn mã**: nhập tên mã, dán link trang chứa mã trên `shopee.vn`, chọn khung giờ mở (`0:00`, `9:00`, `12:00`, `20:00`, `21:00`), ưu tiên và bấm **+ Thêm vào lịch săn**.
- Các mốc hỗ trợ tự động:
  - **T-5 phút:** gửi thông báo Windows nhắc chuẩn bị.
  - **T-60 giây:** tự mở sẵn trang mã **một lần duy nhất**.
  - **T-2 phút:** hiển thị **đồng hồ nổi (Overlay)** ngay trên trang Shopee để bạn canh chính xác từng mili-giây.
  - **T-3 giây:** phát tiếng bíp 3-2-1 (bấm vào trang hoặc nút **Bật âm** để trình duyệt cho phép phát tiếng).
- Đúng giờ mở, **bạn tự tay bấm nút "Lưu"** trên Shopee. Nếu nút chưa đổi sau T-0, đồng hồ sẽ nhắc bấm **F5**. Sau khi săn, bấm ✅ / ❌ để lưu lịch sử và thống kê độ khó, hoặc dùng mục **🎯 Tập phản xạ** để luyện tay trước giờ sale.

<table>
  <tr>
    <td valign="top" width="38%">
      <img src="docs/images/04-sidepanel-san-ma.png" alt="Tab Săn mã trên Side Panel" />
    </td>
    <td valign="top" width="62%">
      <img src="docs/images/08-overlay-dem-nguoc-shopee.png" alt="Đồng hồ đếm ngược nổi trên trang Shopee" />
    </td>
  </tr>
</table>

---

### ② 🧮 Tính mã — Tìm cách chia đơn & áp mã rẻ nhất

1. Nhập các shop, món trong giỏ hàng và các mã đang có trong ví (hoặc bấm **Nạp ví dụ** để thử ngay).
2. Shoppiii tự tính toàn bộ phương án gộp đơn / chia đơn để chọn ra **Phương án tốt nhất** (ví dụ: tổng `730.000đ`, tiết kiệm `145.000đ` nhờ chia 2 lần thanh toán).
3. Hỗ trợ **Shopee Xu**, **Ưu đãi thanh toán** (ShopeePay, thẻ ngân hàng), **Mã hoàn xu**, **Gợi ý thêm món** từ danh sách muốn mua khi giúp tổng chi phí giảm sâu hơn, và bảng **Giá trị thật của từng mã**.

<p align="center">
  <img src="docs/images/05-sidepanel-tinh-ma.png" alt="Tab Tính mã tối ưu phương án thanh toán" width="430" />
</p>

---

### ③ 📋 Kế hoạch đêm sale & 📱 Gửi sang iPhone bằng mã QR

1. Đặt giờ bắt đầu sale (ví dụ `00:00`), ngân sách và tích chọn các món định mua.
2. Shoppiii dựng **lịch trình từng mốc giờ** (kiểm tra lúc T-10 / T-5 → mã cần săn → thứ tự đặt đơn 1, đơn 2…), hỗ trợ **In**, **Chép dạng chữ** và kiểm soát ngân sách.
3. Mục **📱 Gửi sang điện thoại** tạo **mã QR** hoặc file `.json` / lịch `.ics` để chuyển kế hoạch một chiều từ máy tính sang iPhone mà **không đi qua bất kỳ máy chủ nào**.

<p align="center">
  <img src="docs/images/06-sidepanel-ke-hoach-qr.png" alt="Tab Kế hoạch đêm sale và QR gửi sang iPhone" width="430" />
</p>

---

### ④ 📈 Theo dõi giá & Phát hiện giảm giá ảo

- Thêm sản phẩm cần theo dõi; mỗi lần xem hàng trên Shopee, gõ giá đang thấy và bấm **Ghi giá**.
- Khi có lịch sử giá, Shoppiii vẽ biểu đồ biến động, phát hiện **giảm giá ảo** (nâng giá trước sale rồi hạ về gần giá cũ), cảnh báo khi chạm **giá mục tiêu** và đề xuất **🟢 Nên mua** hoặc **🟠 Nên chờ**.

<p align="center">
  <img src="docs/images/07-sidepanel-theo-doi-gia.png" alt="Tab Theo dõi giá và cảnh báo giảm giá ảo" width="430" />
</p>

---

### ⑤ ⚙ Cài đặt & Sao lưu dữ liệu

- Chỉnh âm thanh, nhấp nháy, ngưỡng xếp hạng mã và các luật áp mã Shopee (L4, L5, L7, L10, L11) cho khớp trang thanh toán thực tế.
- Xuất / nhập file sao lưu `.json` toàn bộ giỏ hàng, mã trong ví, lịch săn và lịch sử giá.

---

## 3. Web App trên iPhone (PWA)

Bản iPhone hoạt động độc lập dưới dạng **Web App (PWA)**: đồng hồ giờ chuẩn, màn hình đếm ngược cỡ lớn, xuất lịch báo thức iPhone (`.ics` nhắc trước 5 phút và 1 phút), và tính lại mã ngay trên điện thoại sau khi săn.

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/images/09-iphone-pwa-san-ma.png" alt="Web App iPhone màn hình Săn mã" width="320" /><br/>
      <sub>Màn hình Săn mã & lịch trình trên iPhone</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/images/10-iphone-pwa-tinh-ma.png" alt="Web App iPhone màn hình Tính mã" width="320" /><br/>
      <sub>Tính lại tổ hợp mã ngay trên iPhone</sub>
    </td>
  </tr>
</table>

### Đưa Web App lên GitHub Pages (miễn phí, làm 1 lần)

1. Chạy `npm run build:pwa` trên máy tính → kết quả nằm trong thư mục `pwa/dist/`.
2. Tạo một repository **Public** trên GitHub (ví dụ `shoppiii-app`), tải toàn bộ nội dung bên trong `pwa/dist/` lên nhánh `main` (gồm `index.html`, `sw.js`, `manifest.webmanifest`, thư mục `assets/`…).
3. Vào **Settings → Pages** → chọn **Deploy from a branch**, nhánh `main`, thư mục `/ (root)` → bấm **Save**.
4. Mở đường dẫn `https://<ten-tai-khoan>.github.io/shoppiii-app/` bằng **Safari** trên iPhone → bấm **Chia sẻ** → **Thêm vào MH chính**.

### Dùng trong đêm sale trên iPhone

1. Trên máy tính: vào tab **📋 Kế hoạch** → **📱 Gửi sang điện thoại** → bấm **Tạo mã QR** (giữ tích *Kèm món và mã* nếu muốn tính lại trên điện thoại).
2. Trên iPhone: vào tab **📥 Nhận** → **📷 Quét mã QR** (hoặc nhập file `.json` gửi qua AirDrop / Zalo).
3. Bấm **📅 Thêm vào Lịch** để iPhone đặt báo thức trước 5 phút và 1 phút (do iOS không cho web app tự kêu khi khóa màn hình).
4. Khi chuông Lịch reo, mở Shoppiii, bật **🔔 Bật âm báo** và **🔅 Giữ sáng màn hình** để canh giây tự bấm **Lưu** trên app Shopee.

---

## 4. Cấu trúc thư mục & Lệnh phát triển

```text
Shoppiii/
├── core/          # Thuật toán tối ưu mã, đồng hồ, kế hoạch, theo dõi giá, bundle QR & .ics
├── entrypoints/   # Background service worker, content script overlay, popup, sidepanel, trainer
├── overlay/       # Giao diện & âm thanh đồng hồ nổi Shadow DOM trên Shopee
├── pwa/           # Web App (PWA) cho iPhone (build ra pwa/dist/)
├── shared/        # Đồng bộ giờ server, lưu trữ chrome.storage, React hooks
├── scripts/       # Tạo icon, làm sạch fixture, kiểm thử smoke E2E bằng Playwright
├── tests/         # 89 unit test & guard test kiểm tra bundle không có hành vi bị cấm
├── docs/images/   # Ảnh hướng dẫn cài đặt & sử dụng nhúng trong README này
└── README.md      # Tài liệu hướng dẫn duy nhất của dự án
```

| Lệnh | Công dụng |
|---|---|
| `npm run dev` | Chạy Extension ở chế độ dev, tự tải lại khi sửa code |
| `npm run build` | Build Extension cho Chrome → `.output/chrome-mv3` |
| `npm run build:edge` | Build Extension cho Edge → `.output/edge-mv3` |
| `npm run zip` | Đóng gói bản tải `.zip` cho Chrome → `.output/shoppiii-0.1.0-chrome.zip` |
| `npm run dev:pwa` | Chạy thử Web App iPhone ở chế độ dev |
| `npm run build:pwa` | Build Web App iPhone → `pwa/dist` |
| `npm run verify` | Chạy đầy đủ `lint` + `typecheck` + `build` + `build:pwa` + `vitest` (89 test) |
| `npm run smoke` | Chạy kiểm thử E2E bằng Playwright trên trang Shopee giả lập & Web App iPhone |
| `npm run icons` | Tạo lại bộ icon trong `public/icon/` và `pwa/public/` |
