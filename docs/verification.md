# Verification log

Record results of the experiments in SHOPPIII_SPEC.md §14 here. One row per attempt; add date and page type.
Never paste personal data (name, address, phone, order ids) or screenshots containing it.

| Date | Exp. | Page / situation | Observation | Conclusion / config change |
|---|---|---|---|---|
| | V1 | Voucher page, daily 12:00 drop, no reload | Button changed to "Lưu" at T-0? yes / no / after ~N s | |
| | V2 | Cart just above platform min after shop voucher | Accepted? | L4 = after / before |
| | V3 | Platform % voucher + shop voucher | Discount shown by Shopee: … | L5 = after / before |
| | V4 | Checkout with Xu toggled (also with a "hoàn xu" voucher selected) | Max Xu usable: … % of …; absolute cap: …; works with hoàn xu: yes/no | L7 |
| | V5 | Race-B voucher before validity | Selectable before 0h? | F9 design |
| | V6 | Saved / out of stock / rate limited | Text shown on page: … | Result detection strings |
| | V7 | DevTools on voucher, shop, cart, checkout | Terms readable as DOM text? | Go / no-go for adapters |
| | V8 | Last 3–5 real orders in "Tính mã" | Extra saving vs what was paid: … | Feature priority |
| | V9 | Where hot vouchers live (web / app) for a week | … | PWA priority |
| | V10 | Checkout with a bank/ShopeePay promo whose min spend sits between the totals before and after the Shopee voucher | Promo applied: yes/no; % computed on: … | L11 |
| 2026-12-09 | V11 | PC: `fetch('https://time.akamai.com/?ms')` from an HTTPS page | Response carries `Access-Control-Allow-Origin` echoing the page origin; body readable | PWA uses Akamai; fallback = own host's Date header. **Still to confirm from the installed PWA on the iPhone** (header bar shows "± … ms", not "giờ máy chủ web") |
| | V12 | Installed PWA on the iPhone, tab 📥 Nhận → Quét mã QR, PC showing the rotating QR codes | Camera opens: yes/no; all parts received: yes/no, time taken: … s | If no: use the .json file route |
| | V13 | 📅 Thêm vào Lịch with a test hunt 6 min ahead; try silent switch on and a Focus mode | Alarm at T-5 and T-1 fired: yes/no; heard with silent switch: yes/no | If unreliable: note the setting to change in README §3 |
