# Shoppiii – Trợ lý săn mã Shopee

Extension Chrome/Edge (Manifest V3) giúp **canh giờ săn mã chính xác**, **tính cách dùng mã rẻ nhất**, **lên kế hoạch đêm sale** và **theo dõi giá**.
Shoppiii **không bao giờ tự bấm**, không tự đặt hàng, không tự tải lại trang Shopee, không gọi API riêng của Shopee, không đọc cookie hay mật khẩu.
Đặc tả đầy đủ: [SHOPPIII_SPEC.md](SHOPPIII_SPEC.md) · tình trạng triển khai: §17.

## 1. Cài đặt (dùng cá nhân)

Cần [Node.js](https://nodejs.org) 20 trở lên.

```bash
npm install
npm run build          # Chrome → .output/chrome-mv3
npm run build:edge     # Edge   → .output/edge-mv3
```

1. Mở `chrome://extensions` (Edge: `edge://extensions`) và bật **Developer mode / Chế độ nhà phát triển**.
2. Bấm **Load unpacked / Tải tiện ích đã giải nén**, chọn thư mục `.output/chrome-mv3` (hoặc `edge-mv3`).
3. Ghim biểu tượng Shoppiii lên thanh công cụ, bấm vào, rồi chọn **Mở bảng điều khiển** (Side Panel).

Sau mỗi lần sửa code: chạy `npm run build`, rồi bấm ↻ ở thẻ extension.

## 2. Chạy thử từng phần (khoảng 15 phút)

Mọi giá nhập theo **nghìn đồng**: gõ `320` nghĩa là 320.000đ.

**① Đồng hồ** (thanh trên cùng): tự đồng bộ khi mở. Phải thấy 🟢 cùng dòng "Máy bạn chậm/nhanh … ms ±… ms". 🔴 nghĩa là chưa đồng bộ được; bấm **Đồng bộ lại**.

**② 🧮 Tính mã**
1. Bấm **Nạp ví dụ**. Kết quả phải là **730.000đ** (tiết kiệm 145.000đ), chia 2 lần thanh toán. Có gợi ý thêm "Tất", thực tế chỉ tốn 22.600đ.
2. Thử **Xu**: ở mục *Ví & thanh toán*, nhập `50000` Xu. Tổng tiền giảm, và phương án hiện thêm dòng "Shopee Xu".
3. Thử **ưu đãi thanh toán**:
   - **+ Mã** → Loại **Ưu đãi thanh toán**, giảm 20, đơn tối thiểu 100, "Chỉ khi thanh toán bằng" = `ShopeePay`.
   - Phương án sẽ ghi "trả bằng ShopeePay".
   - Ghi `VPBank` vào ô *Phương thức bạn có* thì mã này thành ⛔ (không dùng được).
4. Thử **hoàn xu**: tích ô *Hoàn xu* ở một mã Shopee. Số tiền phải trả không giảm. Phương án hiện "Hoàn sau … Xu", và khi so sánh, mỗi Xu được tính 0,9đ (chỉnh trong ⚙ Cài đặt).

**③ ⏱ Săn mã** (nên thử với một mã hằng ngày lúc 0h, 9h, 12h, 20h)
1. Thêm một lượt săn: dán link trang mã trên shopee.vn, đặt giờ vài phút nữa, chọn loại và giá trị (để thống kê độ khó).
2. Các mốc tự động:
   - T-5 phút: thông báo Windows.
   - T-60 giây: tự mở trang mã **một lần**.
   - T-2 phút: đồng hồ đếm ngược hiện trên trang Shopee.
   - T-3 giây: tiếng bíp 3-2-1.
3. **Bạn tự bấm "Lưu"** trên Shopee. Nếu sau T-0 nút chưa đổi, đồng hồ nhắc **F5**.
4. Bấm ✅/❌ để ghi kết quả. Thống kê độ khó cần ít nhất 3 lượt cùng loại.
5. Âm thanh chỉ phát sau khi bạn bấm vào trang một lần, hoặc bấm "🔇 Bật âm".
6. **🎯 Tập phản xạ**: trang luyện bấm giờ, không liên quan Shopee.

**④ 📋 Kế hoạch**
1. Đặt giờ bắt đầu sale (ví dụ 12/12 0:00) và ngân sách, rồi chọn món sẽ mua (lấy từ giỏ hàng và danh sách muốn mua ở tab Tính mã).
2. Shoppiii dựng **lịch trình**: kiểm tra lúc T-10/T-5 → các mã đáng săn (tối đa 2 mã cùng giờ) → từng lần đặt đơn và tiền dự kiến.
3. Có thể **🖨 In** hoặc **📋 Chép dạng chữ**.
4. Mục *Giữ ngân sách* so giỏ hàng hiện tại với kế hoạch: vượt ngân sách, món ngoài kế hoạch, và món "mua thêm cho đủ ngưỡng" mà thực tế vẫn tốn thêm tiền.

**⑤ 📈 Giá**
1. Thêm sản phẩm. Mỗi lần xem trang sản phẩm, gõ giá đang thấy rồi bấm **Ghi giá**.
2. Có đủ lịch sử (trên 14 ngày) thì Shoppiii báo **giảm giá ảo** (nâng giá trước sale rồi "giảm"), báo khi chạm **giá mục tiêu**, và gợi ý 🟢 Nên mua / 🟠 Nên chờ.

**⑥ ⚙ Cài đặt**
- Các luật áp mã của Shopee chưa xác minh (L4, L5, L7, L10, L11). Thử trên trang thanh toán thật theo [docs/verification.md](docs/verification.md), rồi chỉnh cho khớp.
- **Sao lưu / khôi phục** toàn bộ dữ liệu bằng file JSON.

## 3. Web app trên iPhone

Bản iPhone là một **web app** (PWA): đồng hồ giờ chuẩn, đếm ngược thật to tới mã kế tiếp, danh sách mã và lịch trình, **📅 Thêm vào Lịch** (báo thức trước 5 phút và 1 phút), và **🧮 Tính mã** lại ngay trên điện thoại sau khi săn.
Dữ liệu đi **một chiều từ máy tính sang điện thoại** bằng mã QR hoặc file, không qua máy chủ nào ([docs/design-sync.md](docs/design-sync.md)). Web app cũng không đăng nhập Shopee và không tự bấm.

**Đưa web app lên mạng (làm một lần, miễn phí, qua GitHub Pages)**
1. Trên máy tính, chạy `npm run build:pwa`. Kết quả nằm trong thư mục `pwa/dist`.
2. Trên GitHub, tạo một repository mới, ví dụ `shoppiii-app`, để **Public**. Repo này chỉ chứa phần mềm, không chứa dữ liệu của bạn; GitHub Pages với repo Private cần gói trả phí.
3. Bấm **Add file → Upload files**, kéo **toàn bộ nội dung bên trong** `pwa/dist` vào (gồm `index.html`, `sw.js`, thư mục `assets`…), rồi bấm **Commit**.
4. Vào **Settings → Pages**. Ở *Source* chọn **Deploy from a branch**, nhánh `main`, thư mục `/ (root)`, rồi bấm **Save**.
5. Khoảng 1–2 phút sau, web app có địa chỉ `https://<tên-tài-khoản>.github.io/shoppiii-app/`.

Mỗi lần cập nhật code: chạy lại `npm run build:pwa` và tải lại các file lên repo. Điện thoại nhận bản mới vào lần mở kế tiếp khi có mạng.

**Cài lên iPhone**
1. Mở địa chỉ trên bằng **Safari** (không dùng trình duyệt khác).
2. Bấm **Chia sẻ** → **Thêm vào MH chính** → **Thêm**.
3. Từ nay mở Shoppiii bằng biểu tượng trên màn hình chính.

**Dùng trong đêm sale**
1. Trên máy tính, vào tab 📋 Kế hoạch → mục **📱 Gửi sang điện thoại** → bấm **Tạo mã QR**. Nếu muốn tính lại trên điện thoại, giữ tích ô *Kèm món và mã*.
2. Trên iPhone, vào tab **📥 Nhận** → **📷 Quét mã QR** (cho phép camera) và hướng camera vào màn hình. Máy tính tự chuyển qua từng mã, điện thoại tự ghép lại.
   - Cách khác: tải **File cho điện thoại (.json)**, gửi qua Zalo / AirDrop / email, rồi chọn **Mở tệp .json** trên iPhone.
3. Bấm **📅 Thêm vào Lịch**, rồi chọn **Thêm tất cả**. Lịch iPhone sẽ báo trước mỗi mã 5 phút và 1 phút.
4. Khi Lịch báo, mở Shoppiii, bấm **🔔 Bật âm báo** và **🔅 Giữ sáng màn hình**. Đúng giờ, **bạn tự bấm "Lưu"** trong app Shopee.
5. Săn xong, bấm ✅/❌. Sang tab **🧮 Tính mã**: bỏ tích mã bị trượt, bấm **＋ Mã vừa săn được** để thêm mã mới, và xem ngay cách thanh toán rẻ nhất.

**Giới hạn của iPhone**
- Web app không tự kêu được khi đã đóng hoặc khoá màn hình. Vì vậy hãy luôn dùng 📅 Lịch để được báo giờ.
- Kết quả ✅/❌ trên điện thoại chưa tự chuyển về máy tính; hãy ghi lại trên máy tính nếu muốn có thống kê.
- Muốn thử trên máy tính: chạy `npm run dev:pwa` rồi mở địa chỉ mà lệnh in ra. Camera trên iPhone chỉ hoạt động với địa chỉ `https://`, tức là bản đã đưa lên GitHub Pages.

## 4. Giới hạn hiện tại

- Chưa đọc trang Shopee: chưa tô sáng nút, chưa tự nhận biết lấy được mã hay chưa, chưa tự ghi giá, chưa có cảnh báo ngay trên trang giỏ hàng. Phần này chờ các trang mẫu bạn lưu (task T02) và kết quả thử nghiệm V1–V10.
- Bản iPhone chỉ nhận dữ liệu từ máy tính (một chiều). Chưa có nhắc giờ khi web app đã đóng, ngoài 📅 Lịch.

## 5. Lệnh cho nhà phát triển

| Lệnh | Việc |
|---|---|
| `npm run dev` | Chạy dev, tự nạp lại |
| `npm run dev:pwa` | Chạy web app iPhone ở chế độ dev |
| `npm run build:pwa` | Build web app iPhone → `pwa/dist` (tải thư mục này lên GitHub Pages) |
| `npm run verify` | lint + typecheck + build (extension và web app) + test (gồm quét bundle không có hành vi bị cấm) |
| `npm run smoke` | Build + chạy E2E trong Chromium với trang Shopee **giả lập**, kể cả QR máy tính → web app iPhone (23 bước, ảnh chụp trong `smoke-shots/`) |
| `npm run icons` | Tạo lại icon |
