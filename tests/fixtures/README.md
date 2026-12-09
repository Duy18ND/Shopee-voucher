# Shopee page fixtures

Scrubbed snapshots of real Shopee pages, used by adapter tests (SHOPPIII_SPEC.md §11).
`raw/` holds the original saved pages and is **git-ignored** – it contains personal data.

## Thu thập (bạn làm, khoảng 10 phút)

1. Đăng nhập Shopee trên Chrome. Mở từng trang dưới đây.
2. Đợi trang tải xong, **cuộn hết** để mã hiện đủ, rồi bấm **Ctrl+S**, chọn "Webpage, HTML only" (Trang web, chỉ HTML).
3. Lưu vào `tests/fixtures/raw/` với tên `<loại-trang>-<trạng-thái>.html`:

| Tên file | Trang / tình huống |
|---|---|
| `voucher-upcoming.html` | Trang mã có mã **sắp mở** (chưa tới giờ) |
| `voucher-savable.html` | Trang mã có nút **Lưu** bấm được |
| `voucher-saved.html` | Sau khi đã lưu (nút đổi thành "Dùng ngay"/"Đã lưu") |
| `voucher-out-of-stock.html` | Mã đã **hết lượt** |
| `voucher-rate-limited.html` | (nếu gặp) thông báo "Thao tác quá nhanh" / captcha |
| `shop-default.html` | Trang một shop có mục mã của shop |
| `product-default.html` | Trang một sản phẩm (có breadcrumb ngành hàng) |
| `cart-default.html` | Giỏ hàng có 2–3 shop |
| `checkout-default.html` | Trang thanh toán (**không bấm Đặt hàng**) |
| `wallet-default.html` | Ví voucher của bạn |

## Làm sạch

```bash
node scripts/scrub-fixture.mjs --redact "Tên hiển thị của bạn" --redact "tên đăng nhập" --redact "số nhà / tên đường"
```

- Kết quả nằm ở `tests/fixtures/shopee/`. Script **xóa** script/style/ảnh/sự kiện/comment và **thay** dữ liệu cá nhân bằng
  placeholder.
- Script in ra các chỗ **đáng ngờ** (≥9 chữ số, `@`, giống số điện thoại, từ bạn đưa vào `--redact`). Hãy mở và kiểm tra
  từng chỗ trước khi commit. Script báo chứ không tự đoán.

## Placeholder

| Placeholder | Thay cho |
|---|---|
| `REDACTED_n` | Chuỗi bạn truyền vào `--redact` (tên, tên đăng nhập, địa chỉ…) |
| `EMAIL_n` | Địa chỉ email |
| `PHONE_n` | Số điện thoại (kể cả dạng che `0912****78`) |
| `ID_n` | Dãy ≥ 9 chữ số (mã đơn, user id, shop/item id…). Cùng một số luôn ra cùng một placeholder trong một file |
| `TOKEN_n` | Chuỗi chữ+số dài ≥ 32 ký tự (token, mã phiên) |
| `data:image/gif;base64,R0lGODlhAQABAAAAACw=` | Mọi ảnh (`src`, `poster`) |

Đường link (`href`) chỉ giữ phần đường dẫn; tham số (`?…`) bị bỏ.
