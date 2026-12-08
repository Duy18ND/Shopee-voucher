# Shoppiii – Trợ lý săn mã Shopee (MVP-0)

Extension Chrome/Edge (Manifest V3) giúp **canh giờ săn mã chính xác** và **tính cách dùng mã rẻ nhất**.
Shoppiii **không bao giờ tự bấm**, không tự đặt hàng, không tự tải lại trang Shopee, không đọc cookie hay mật khẩu.
Đặc tả đầy đủ: [SHOPPIII_SPEC.md](SHOPPIII_SPEC.md).

## Cài đặt (dùng cá nhân)

```bash
npm install
npm run build          # Chrome → .output/chrome-mv3
npm run build:edge     # Edge   → .output/edge-mv3
```

1. Mở `chrome://extensions` (Edge: `edge://extensions`), bật **Developer mode / Chế độ nhà phát triển**.
2. **Load unpacked / Tải tiện ích đã giải nén** → chọn thư mục `.output/chrome-mv3` (hoặc `edge-mv3`).
3. Ghim biểu tượng Shoppiii lên thanh công cụ → bấm → **Mở bảng điều khiển** (Side Panel).

Sau mỗi lần sửa code: `npm run build` rồi bấm ↻ ở thẻ extension.

## Dùng thử nhanh

- **Tính mã:** tab 🧮 → **Nạp ví dụ** → kết quả phải là **730.000đ** (tiết kiệm 145.000đ), gợi ý thêm "Tất" chỉ tốn 22.600đ.
- **Săn mã:** tab ⏱ → thêm lượt săn với link một trang shopee.vn, giờ = vài phút nữa.
  - T-5 phút: thông báo Windows · T-60 giây: tự mở trang (1 lần) · T-2 phút: đồng hồ hiện trên trang Shopee.
  - Âm thanh: trình duyệt chỉ cho phát sau khi bạn bấm vào trang một lần (hoặc bấm "🔇 Bật âm" trên đồng hồ).
- **Luyện trên mã hằng ngày** (0h, 9h, 12h, 20h) trước các đợt sale lớn, và ghi kết quả thử nghiệm vào [docs/verification.md](docs/verification.md).

## Lệnh cho nhà phát triển

| Lệnh | Việc |
|---|---|
| `npm run dev` | Chạy dev, tự nạp lại |
| `npm run verify` | lint + typecheck + build + test (gồm kiểm tra bundle không có hành vi bị cấm) |
| `npm run smoke` | Build + chạy E2E trong Chromium với trang Shopee **giả lập** |
| `npm run icons` | Tạo lại icon |
