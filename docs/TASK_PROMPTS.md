# Shoppiii – Task prompts by model

Mỗi task: **model + mức effort** + **prompt để dán** vào một phiên Claude Code **mới** mở trong `d:\BAITAP\Shoppiii`.
Đặt model và effort trước khi dán (lệnh `/model` trong Claude Code). Làm theo thứ tự; task có "Cần trước" phải chờ task đó xong.

Quy ước effort: `low` việc vặt · `medium` tính năng thường · `high` việc khó/rủi ro · `xhigh` thuật toán khó.
Nếu một task thất bại 2 lần ở model đề xuất → nâng một bậc (Haiku → Sonnet → Opus → Fable 5.2 high).

## Tổng quan

| ID | Task | Model · effort | Cần trước |
|---|---|---|---|
| T00 | Commit bản MVP-0 | Haiku 5.5 · low | — |
| T01 | Ghi kết quả thử nghiệm V1–V9, chỉnh luật mặc định | Haiku 5.5 · medium | Bạn thử trên Shopee |
| T02 | Làm sạch HTML Shopee thành fixture test | Sonnet 5.5 · high | Bạn lưu trang (Ctrl+S) |
| T10 | Adapter đọc trang Shopee (nền móng) | **Opus 5.5 · high** | T02, V7 = đọc được |
| T11 | Làm nổi bật nút + tự nhận kết quả săn | Sonnet 5.5 · high | T10 |
| T12 | Kho mã, Đi tới mã, Lưu lần lượt | Sonnet 5.5 · high | T10 |
| T13 | Danh sách muốn mua, bản đồ mã, tìm có hướng dẫn | Sonnet 5.5 · high | T12 |
| T14 | Tự đọc giỏ hàng + đối chiếu tổng tiền thật | **Opus 5.5 · high** | T10 |
| T15 | Icon xếp hạng trên trang + bộ lọc Kho mã | Sonnet 5.5 · medium | T12, T14 |
| T16 | Trang Chẩn đoán đầy đủ | Haiku 5.5 · medium | T10 |
| T19 | Rà soát giai đoạn 2 | **Opus 5.5 · high** | T11–T16 |
| T20 ✅ | Kế hoạch đêm sale + giữ ngân sách (thẻ trên trang giỏ: chờ T14) | Sonnet 5.5 · high | T13 |
| T21 ✅ | Thống kê, độ khó, tổng kết sau sale | Sonnet 5.5 · medium | — |
| T22 ✅ | Theo dõi giá + cảnh báo giá ảo (nhập tay; tự ghi: chờ T10) | Sonnet 5.5 · high | T10 |
| T23 ✅ | Trang tập phản xạ | Haiku 5.5 · medium | — |
| T24 | Chuẩn bị thanh toán cho mã 🅱️ | **Opus 5.5 · high** | T14 |
| T25 ✅ | Mở rộng thuật toán: Xu, ưu đãi thanh toán (tách món: hoãn) | **Opus 5.5 · xhigh** (→ Fable 5.2 · high) | V2–V4 |
| T29 | Rà soát giai đoạn 3 | **Opus 5.5 · high** | T20–T25 |
| T30 ✅ | Thiết kế đồng bộ PC ↔ iPhone (đã duyệt: phương án (a), GitHub Pages) | **Opus 5.5 · high** | — |
| T31 ✅ | Web app iPhone (PWA) – chờ bạn đưa lên GitHub Pages và thử V11–V13 trên iPhone | Sonnet 5.5 · high | T30 được duyệt |
| R1 | Sửa lỗi (mẫu) | Sonnet 5.5 · medium | — |
| R2 | Shopee đổi giao diện → sửa adapter | Sonnet 5.5 · high (→ Opus) | — |
| R3 | Rà soát lớn trước đợt sale | Fable 5.2 · high (hoặc Opus 5.5 · high) | — |
| R4 | Cập nhật tài liệu | Haiku 5.5 · low | — |

Câu kết chung đã có sẵn trong mỗi prompt:
"Done when `npm run verify` and `npm run smoke` pass, SHOPPIII_SPEC.md §17 is updated, and you reply to me in Vietnamese with what changed, how you verified it, and what is left."

---

## T00 — Commit MVP-0 · Haiku 5.5 · low
```
Commit the current working tree of this repo as the MVP-0 baseline. First run `npm run verify` and stop if it fails.
Check `git status` and make sure no secrets, .output/, .wxt/ or node_modules/ are staged (see .gitignore).
Use one commit, message: "MVP-0: clock sync, hunt schedule and overlay, voucher optimizer". Do not push.
Reply in Vietnamese with the commit hash and the list of committed top-level paths.
```

## T01 — Record verification results · Haiku 5.5 · medium
```
Read CLAUDE.md and SHOPPIII_SPEC.md §7.2 and §14. Below are my results for experiments V1–V9 from real Shopee pages:
<DÁN KẾT QUẢ CỦA BẠN Ở ĐÂY>
1. Record each result as a row in docs/verification.md (no personal data).
2. For each verified rule (L4, L5, L7, L10), update its default in core/types.ts DEFAULT_RULES and its "Status" in spec §7.2.
   If a rule changes, add a unit test in tests/optimizer.test.ts that pins the new behavior with a small cart.
3. If V7 says voucher terms are NOT readable DOM text, add a short "Phase 2 decision" note to spec §12 saying adapters are on hold.
Done when `npm run verify` and `npm run smoke` pass, SHOPPIII_SPEC.md §17 is updated, and you reply to me in Vietnamese with what changed, how you verified it, and what is left.
```

## T02 — Scrub Shopee HTML into test fixtures · Sonnet 5.5 · high
```
Read CLAUDE.md and SHOPPIII_SPEC.md §11. I saved real Shopee pages into tests/fixtures/raw/ (voucher page, shop page, product page, cart, checkout, wallet; plus states: upcoming, savable, saved, out of stock, rate limited).
For each file, produce a scrubbed copy in tests/fixtures/shopee/<page-type>-<state>.html:
- remove all <script>, <style>, <link>, inline event handlers, tracking pixels and base64 images;
- replace personal data (names, usernames, avatars, phone, email, addresses, order ids, user ids, tokens) with obvious placeholders;
- keep the DOM structure, classes, ARIA attributes and visible texts of products, shops and vouchers.
Write the scrubber as scripts/scrub-fixture.mjs so it can be re-run, then list every placeholder you introduced in tests/fixtures/README.md.
Finally grep the scrubbed files for digits sequences ≥ 9, "@", and my account name if visible, and report anything suspicious instead of guessing.
Delete nothing in tests/fixtures/raw/ and add that folder to .gitignore.
Done when `npm run verify` and `npm run smoke` pass, SHOPPIII_SPEC.md §17 is updated, and you reply to me in Vietnamese with what changed, how you verified it, and what is left.
```

## T10 — Shopee page adapter foundation · Opus 5.5 · high
```
Read CLAUDE.md and SHOPPIII_SPEC.md §2, §6 (F3, F5), §10 and §11 in full. Fixtures are in tests/fixtures/shopee/.
Build the read-only DOM adapter layer in adapters/shopee/:
- one selector config module per page type, using ordered fallback chains (role/ARIA → visible text in Vietnamese and English → relative structure); never hashed class names;
- readers that return { data, found, expected } for: voucher cards (type, discount, cap, min spend, scope text, validity, drop time, button state: UPCOMING/SAVABLE/SAVED/OUT_OF_STOCK), and the page type itself;
- a parser from Vietnamese voucher text to the core Voucher type (e.g. "Giảm 12% Giảm tối đa ₫70k", "Đơn Tối Thiểu ₫500k", "Có hiệu lực từ 00:00 12.12") with unit tests over many text variants;
- health reporting 🟢/🟡/🔴 per page type, exposed for diagnostics;
- a throttled MutationObserver helper (≥250 ms) that disconnects when idle.
Read text with textContent only. The adapter must never click, focus, scroll Shopee's own elements, dispatch events or reload (lint + bundle guard must stay green).
Tests: fixture-based tests for every page type and state; parser tests; keep all existing tests.
Do not build UI features yet (that is T11–T15); only export the adapter API and wire health into the content script.
Done when `npm run verify` and `npm run smoke` pass, SHOPPIII_SPEC.md §17 is updated, and you reply to me in Vietnamese with what changed, how you verified it, and what is left.
```

## T11 — Highlight + result detection · Sonnet 5.5 · high
```
Read CLAUDE.md and SHOPPIII_SPEC.md §2 and §6 F3–F4. Use the adapter from adapters/shopee/ (T10).
In Hunt mode (overlay/ and entrypoints/shopee.content.ts):
- from AIMING, find the hunted voucher's card on the page and draw a glowing outline + arrow in our Shadow DOM layer positioned over it (pointer-events: none). We may scroll the WINDOW so the card is visible (window.scrollTo), but never touch Shopee's elements;
- place the clock beside the button without covering it; reposition on scroll/resize;
- in LIVE, watch the button state: on change to "Lưu"/SAVABLE flash green + beep; if still UPCOMING 1 s after T-0, show "Bấm F5"; remember per page type whether F5 was needed (store it on the Hunt as pageBehavior) and next time prompt F5 at T-0;
- detect result from the page (SAVED → WON, OUT_OF_STOCK → LOST, rate-limit/captcha text → RATE_LIMITED advice) and record it; fall back to the manual ✅/❌ when unknown;
- PRECHECK: add "logged in" and "voucher present" checks using the adapter.
Extend the E2E smoke (scripts/smoke-e2e.mjs) with a mock page whose button changes state at T-0, and assert highlight + auto result.
Done when `npm run verify` and `npm run smoke` pass, SHOPPIII_SPEC.md §17 is updated, and you reply to me in Vietnamese with what changed, how you verified it, and what is left.
```

## T12 — Vault, Go-to-voucher, Save-in-sequence · Sonnet 5.5 · high
```
Read CLAUDE.md and SHOPPIII_SPEC.md §5.2 and §6 F5. Use adapters/shopee/ (T10).
- Content script collects visible vouchers (also those appearing while scrolling) into a new storage item `vault` with dedup key and lastSeenAt; toast "+N mã mới vào Kho" in our overlay layer.
- Side panel: new tab "🎫 Kho mã" grouped 🟢 SAVABLE / 🟡 UPCOMING / ✅ SAVED, showing "Cập nhật lúc …" for stale data; [Đi tới mã →] opens or focuses the source tab (one load) and the content script scrolls the window to the card and highlights it; [+ Săn mã này] creates a Hunt prefilled from the voucher.
- [Lưu lần lượt]: for selected vouchers, guide one at a time; advance only after the adapter sees the current one SAVED or the user clicks [Bỏ qua]. Progress bar. The user always clicks Shopee's button.
- Add "+ Săn mã này" buttons next to voucher cards on Shopee pages (in our Shadow DOM, not inside Shopee's DOM).
Storage: bump schemaVersion with a migration. Tests for dedup and grouping; E2E on mock pages.
Done when `npm run verify` and `npm run smoke` pass, SHOPPIII_SPEC.md §17 is updated, and you reply to me in Vietnamese with what changed, how you verified it, and what is left.
```

## T13 — Wishlist, voucher map, guided search · Sonnet 5.5 · high
```
Read CLAUDE.md and SHOPPIII_SPEC.md §5.1 and §6 F6. Requires the Vault (T12).
- "+ Muốn mua" on product pages (our Shadow DOM button) saves name, shop, category (from breadcrumb), price, target price, priority to `wishlist`.
- Voucher map: for each wishlist item derive candidate sources (its shop page, category voucher page, platform voucher page) → deduplicated checklist of pages.
- Guided search: [Bắt đầu tìm] opens page 1; the user clicks [Tiếp] to move on (never auto-advance); progress bar.
- Match view per wishlist item: ✅ in wallet · 🟢 savable [Đi tới mã] · 🟡 upcoming [+ Săn], each with its tier icon from core/rating.ts.
- The "Tính mã" tab can import wishlist and wallet vouchers instead of manual typing.
Tests for map derivation and matching (pure functions in core/); E2E on mock pages.
Done when `npm run verify` and `npm run smoke` pass, SHOPPIII_SPEC.md §17 is updated, and you reply to me in Vietnamese with what changed, how you verified it, and what is left.
```

## T14 — Auto-read cart + reconciliation · Opus 5.5 · high
```
Read CLAUDE.md and SHOPPIII_SPEC.md §7 in full (especially §7.2 and §7.8). Use adapters/shopee/ (T10) and the cart/checkout fixtures.
- Adapter readers for cart (items, shop, price AFTER product promotions, qty, category if available, shipping if shown) and checkout (per-checkout totals, applied vouchers, shipping, final total).
- Side panel "Tính mã": [Đọc giỏ hàng] imports the cart into the optimizer draft; show results inline on the Shopee cart page as a compact card in our Shadow DOM.
- Reconciliation: on the checkout page, compare Shopee's total with the optimizer's prediction for the same selection. On mismatch, compute which unverified rule (L4, L5, L7, L10) would explain the difference by re-running the optimizer with that rule flipped, and propose it; apply only after the user confirms. Keep a confidence counter per rule.
- Never select vouchers or change anything on Shopee's page; read only.
Tests: fixture tests for both readers; unit tests for the rule-inference function with constructed mismatches.
Done when `npm run verify` and `npm run smoke` pass, SHOPPIII_SPEC.md §17 is updated, and you reply to me in Vietnamese with what changed, how you verified it, and what is left.
```

## T15 — On-page rating icons + Vault filters · Sonnet 5.5 · medium
```
Read CLAUDE.md and SHOPPIII_SPEC.md §8. Use core/rating.ts, the Vault (T12) and cart import (T14).
- Next to each voucher on Shopee pages, show its tier icon (solid when a true value exists for the current cart/wishlist, outlined generic score otherwise) in our Shadow DOM; toggle in Settings (default on).
- Vault filter chips: 💎 🔥 👌, hide 💤⛔ (default on), 🎯 wishlist only, 🕛 upcoming, ⏰ expiring <24h; default view "good only"; sort by true value.
- Badges from §8.3 and the hunt advice from huntAdvice() (difficulty defaults to MEDIUM until T21 provides stats).
Tests for filtering/sorting; E2E screenshot check of icons on a mock page.
Done when `npm run verify` and `npm run smoke` pass, SHOPPIII_SPEC.md §17 is updated, and you reply to me in Vietnamese with what changed, how you verified it, and what is left.
```

## T16 — Diagnostics page · Haiku 5.5 · medium
```
Read CLAUDE.md and SHOPPIII_SPEC.md §6 F14. Extend the "Chẩn đoán" section in entrypoints/sidepanel/SettingsTab.tsx (or move it to its own component):
adapter health per page type (from the content script's latest report in storage), last 20 errors (add a small ring buffer in shared/), storage usage (chrome.storage.local.getBytesInUse), and a "pre-sale checklist" button that runs: clock sync, adapter health, notification permission test, backup reminder.
No new permissions. Keep UI copy in Vietnamese.
Done when `npm run verify` and `npm run smoke` pass, SHOPPIII_SPEC.md §17 is updated, and you reply to me in Vietnamese with what changed, how you verified it, and what is left.
```

## T19 / T29 — Phase review · Opus 5.5 · high
```
Review everything changed since the last review tag/commit (use git log/diff). Read CLAUDE.md and SHOPPIII_SPEC.md §2, §9, §11, §13 first.
Check, in this order: (1) any path where the extension could act on Shopee for the user (clicks, events, focus, form changes, reloads, request forging) — including indirect ones like scrolling Shopee's own scroll containers or programmatic navigation loops; (2) permissions and network calls vs §9.4; (3) text from Shopee pages inserted unsafely (innerHTML, href without isShopeeUrl); (4) storage migrations and data loss; (5) timing correctness of Hunt mode; (6) optimizer correctness and test coverage; (7) Definition of Done in §13 for each feature.
Report findings ranked by severity with file:line and a concrete fix. Fix only items rated critical/high, re-run checks, and list the rest for me.
Done when `npm run verify` and `npm run smoke` pass, SHOPPIII_SPEC.md §17 is updated, and you reply to me in Vietnamese with what changed, how you verified it, and what is left.
```

## T20 — Sale plan + budget guard · Sonnet 5.5 · high
```
Read CLAUDE.md and SHOPPIII_SPEC.md §6 F10 and §8.5. Requires wishlist (T13).
- New "Kế hoạch" view: event name, budget, pick wishlist items; generate a timeline (pre-checks, hunts per slot with max 2 per slot, expected checkouts from the optimizer, expected total and savings); printable.
- Budget guard on the Shopee cart page (our Shadow DOM card): warn when cart > budget or contains items not in the plan; when an add-to-threshold item costs more than it saves, say so explicitly.
Pure planning logic in core/plan.ts with unit tests; UI in the side panel.
Done when `npm run verify` and `npm run smoke` pass, SHOPPIII_SPEC.md §17 is updated, and you reply to me in Vietnamese with what changed, how you verified it, and what is left.
```

## T21 — Stats, difficulty, post-sale summary · Sonnet 5.5 · medium
```
Read CLAUDE.md and SHOPPIII_SPEC.md §6 F11 and §8.5. Hunts already store result, clickOffsetMs and (after T11) pageBehavior.
- Add voucher class to hunts (type, value bucket, time slot, race type) at creation.
- core/stats.ts: success rate per class, typical click offset, difficulty ★1–5 → EASY/MEDIUM/HARD for huntAdvice(); tips ("bạn bấm chậm trung bình 0,6 giây…").
- Post-sale summary view for a date range: hunts won/lost, saved money (from optimizer runs the user confirmed), classes to skip next time.
Unit tests with synthetic histories.
Done when `npm run verify` and `npm run smoke` pass, SHOPPIII_SPEC.md §17 is updated, and you reply to me in Vietnamese with what changed, how you verified it, and what is left.
```

## T22 — Price tracking · Sonnet 5.5 · high
```
Read CLAUDE.md and SHOPPIII_SPEC.md §6 F12 and §9.1. Use the adapter (T10) for product pages.
- Passive only: when the user opens a tracked product page, record price to IndexedDB (Dexie) — no background fetching of Shopee.
- Chart per product in the side panel (lightweight SVG, no heavy chart lib), target-price alert, "fake discount" detector (price raised within N days before a sale then "discounted"), and "Nên mua / Nên chờ" combining price history with expected voucher value.
Detector logic in core/price.ts with unit tests.
Done when `npm run verify` and `npm run smoke` pass, SHOPPIII_SPEC.md §17 is updated, and you reply to me in Vietnamese with what changed, how you verified it, and what is left.
```

## T23 — Reflex trainer · Haiku 5.5 · medium
```
Read CLAUDE.md and SHOPPIII_SPEC.md §6 F13. Add an extension page entrypoints/trainer/ (no Shopee involvement):
a fake "Sắp mở" button that turns into "Lưu" at T-0 using the same synced clock, the same overlay look and the same beeps; measures the user's click offset; option to simulate the "needs F5" case; shows the last 10 attempts and the average. Link it from the side panel.
Reuse overlay/audio.ts and core/clock.ts. Keep it small.
Done when `npm run verify` and `npm run smoke` pass, SHOPPIII_SPEC.md §17 is updated, and you reply to me in Vietnamese with what changed, how you verified it, and what is left.
```

## T24 — Checkout prep for race-B vouchers · Opus 5.5 · high
```
Read CLAUDE.md and SHOPPIII_SPEC.md §2 and §6 F9 (and V5 in docs/verification.md). Requires T14 checkout reader.
Implement hunts with target 'CHECKOUT':
T-10 min checklist (voucher in wallet, cart matches the plan, address and payment method present — read only);
T-2 min open the checkout page once and highlight the voucher selector and "Đặt hàng" in our Shadow DOM;
T-0 the USER clicks "Đặt hàng"; afterwards read the result (success / "mã đã hết lượt sử dụng") and show the backup plan from the optimizer.
This is the feature closest to placing orders: double-check that nothing selects, fills, focuses or submits anything on Shopee's page; add bundle-guard patterns if useful.
Done when `npm run verify` and `npm run smoke` pass, SHOPPIII_SPEC.md §17 is updated, and you reply to me in Vietnamese with what changed, how you verified it, and what is left.
```

## T25 — Optimizer extension · Opus 5.5 · xhigh (nếu vướng: Fable 5.2 · high)
```
Read CLAUDE.md, SHOPPIII_SPEC.md §7 in full, docs/verification.md (V2–V4), core/optimizer.ts and tests/optimizer.test.ts.
Extend the optimizer, keeping it exact (not heuristic) for carts up to 8 shops:
1. Shopee Xu: usable up to a configurable % of each checkout (rule L7), value 1đ; coin cashback vouchers valued with xuFactor.
2. Payment-method promos as a per-checkout variable (bank/ShopeePay vouchers with their own min spend and cap); user lists which methods they have.
3. Optional item-level splitting inside a shop when it unlocks a threshold, respecting "keep together" groups (combos) and charging shipping per parcel.
Extend the naive brute-force reference in tests to cover 1–3 and keep the property test at ≥400 runs; add hand-computed scenarios. Report search counts and timing for 8 shops / 12 vouchers; if > 200 ms, move the search to a Web Worker.
Done when `npm run verify` and `npm run smoke` pass, SHOPPIII_SPEC.md §17 is updated, and you reply to me in Vietnamese with what changed, how you verified it, and what is left.
```

## T30 — PC ↔ iPhone sync design · Opus 5.5 · high
```
Read CLAUDE.md and SHOPPIII_SPEC.md §2 (C6), §3 and §12 Phase 4. Do not write product code.
Write docs/design-sync.md comparing at least: (a) no sync, manual JSON export/import via QR/file; (b) end-to-end-encrypted sync through a minimal backend (e.g. Supabase) storing only tool data; (c) browser-native sync storage. For each: what data moves, privacy (never Shopee credentials/cookies), cost, effort, failure modes, and iOS PWA limits (notifications, background timers).
Recommend one, list the changes C6 would need, and stop for my approval.
Reply to me in Vietnamese with the recommendation and the decision you need from me.
```

## T31 — iPhone PWA · Sonnet 5.5 · high
```
Read CLAUDE.md, SHOPPIII_SPEC.md §3 and docs/design-sync.md (approved option). Build the PWA companion in a separate folder pwa/ reusing core/ (clock math, hunt phases, optimizer, rating):
installable on iPhone (manifest + service worker), big synced countdown, hunt list, manual optimizer, "Thêm vào lịch điện thoại" (.ics with alarm) as the reliable reminder; sync per the approved design.
Test on Safari iOS constraints; add a short install guide to README.md.
Done when `npm run verify` and `npm run smoke` pass, SHOPPIII_SPEC.md §17 is updated, and you reply to me in Vietnamese with what changed, how you verified it, and what is left.
```

---

## R1 — Bug fix (mẫu) · Sonnet 5.5 · medium
```
Read CLAUDE.md. Bug: <MÔ TẢ: làm gì, mong đợi gì, thực tế ra gì, ảnh/console log nếu có>.
Reproduce it first (unit test, fixture or E2E step), then fix the root cause, keep the new test, and check nothing in SHOPPIII_SPEC.md §2 is affected.
Done when `npm run verify` and `npm run smoke` pass, and you reply to me in Vietnamese with the cause, the fix and the test that now covers it.
```

## R2 — Shopee changed its pages · Sonnet 5.5 · high (→ Opus 5.5 · high)
```
Read CLAUDE.md and SHOPPIII_SPEC.md §11. Diagnostics shows 🔴/🟡 for <PAGE TYPE>. New raw pages are in tests/fixtures/raw/.
Scrub them with scripts/scrub-fixture.mjs, add them as new fixtures (keep the old ones), make the failing fixture tests reproduce the problem, then update only the selector config / parser so both old and new fixtures pass.
Done when `npm run verify` and `npm run smoke` pass, SHOPPIII_SPEC.md §17 is updated, and you reply to me in Vietnamese with what changed, how you verified it, and what is left.
```

## R3 — Pre-sale deep review · Fable 5.2 · high (hoặc Opus 5.5 · high)
```
A big sale is on <NGÀY>. Read CLAUDE.md and SHOPPIII_SPEC.md fully, then review the whole codebase as it will be used that night:
hunt timing end to end (alarms → staging → overlay → result), clock sync failure modes, adapter health on the latest fixtures, optimizer correctness on realistic carts, data safety (backup/restore, migrations), and every §2 constraint.
Run `npm run verify` and `npm run smoke`. Produce a ranked list of risks for that night with concrete fixes; fix only critical ones; give me a pre-sale checklist in Vietnamese.
```

## R4 — Docs update · Haiku 5.5 · low
```
Read CLAUDE.md, README.md and SHOPPIII_SPEC.md §12 and §17. Update README.md (Vietnamese) and spec §17 to match the current code: features, how to install, how to test, known gaps. Do not change code. Reply in Vietnamese with a summary of the edits.
```
