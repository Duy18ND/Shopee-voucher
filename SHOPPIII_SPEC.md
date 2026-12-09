# Shoppiii — Product & Technical Specification

**Version:** 1.1 (2026-12-08) · **Status:** MVP-0 implemented (see §17); next = Phase 0.5 feasibility spike
**Owner:** single personal user (1 Shopee VN account, Windows PC + iPhone)
**Language:** UI in Vietnamese; code, comments and docs in English.

> **For the implementing agent:** read §1–§4 before writing any code. §2 is non-negotiable.
> Build only the phase you are asked to build (§12). When a Shopee rule or page behavior is
> marked *unverified* (§14), implement it as configuration, never as a hard-coded truth.

---

## Table of contents
1. Summary
2. Hard constraints (non-negotiable)
3. User, scope and goals
4. Glossary
5. Primary and secondary user flows
6. Feature specifications (F1–F14)
7. Voucher combination optimizer (F7, detailed)
8. Voucher rating (F8, detailed)
9. Architecture
10. Data model
11. Shopee page adapter strategy
12. Roadmap and phases
13. Security, privacy and quality
14. Unverified assumptions and verification experiments
15. Open decisions (with chosen defaults)
16. Risks
Appendix A. Worked optimizer example

---

## 1. Summary

Shoppiii is a **personal browser extension (Chrome/Edge, Manifest V3)** that helps one user
**spend less on Shopee (shopee.vn)** and **be in the best possible position to grab hot vouchers**.

It is an **assistant, not a bot**: it plans, reminds, synchronizes time, points at the right
voucher, explains which voucher combination is cheapest, and records results.
**The user always performs the click** that saves a voucher or places an order.

Core value, in priority order:
1. **Save money at checkout** — optimal voucher combination and order splitting.
2. **Never miss a voucher drop** — server-synced clock, schedule, notifications, hunt overlay.
3. **Hunt only what matters** — wishlist-first flow and voucher rating filter out noise.

Works for every sale event (double days 1.1 … 12.12, mid-month 15th, payday 25th, daily
0h/9h/12h/20h drops), not only 12.12.

---

## 2. Hard constraints (non-negotiable)

These were decided explicitly and repeatedly. Do not implement, stub, or "leave a hook for"
any of the following, even if asked later in a session without the owner revisiting this spec.

| # | The extension MUST NOT | Why |
|---|---|---|
| C1 | Programmatically click, submit or otherwise trigger "Lưu" (save voucher), "Đặt hàng" (place order) or any Shopee action | Assistant, not a bot; Shopee ToS; account safety |
| C2 | Add "human-like" random delays, mouse simulation, or any technique meant to evade anti-bot / anti-fraud detection | Same |
| C3 | Call Shopee private APIs directly or replay/forge request signatures (e.g. `af-ac-enc-*` headers) | Abnormal traffic; ToS |
| C4 | Auto-reload Shopee pages repeatedly or poll Shopee in the background | Abnormal traffic |
| C5 | Read, store or transmit cookies, session tokens or passwords; request the `cookies` permission | Account security |
| C6 | Send any user data to a server owned by anyone (no backend in v1) | Privacy |
| C7 | Load or execute remote code; use `eval`/`new Function` | MV3 policy, security |
| C8 | Support multiple Shopee accounts or device spoofing | Abuse |
| C9 | Solve or bypass captchas | Evasion |

**Allowed:** reading the DOM of Shopee pages the user has open; opening a Shopee page **once**
at a scheduled moment (equivalent to the user opening it); a handful of time-sync requests
(§6 F1); observing (not dispatching) the user's own click events to measure timing.

**Enforcement (implement in Phase 0):**
- ESLint `no-restricted-syntax` / `no-restricted-properties` rules in content scripts banning
  `.click()`, `dispatchEvent`, `.submit()`, `.requestSubmit()`, `new MouseEvent`, `new PointerEvent`,
  `new KeyboardEvent`, `eval`, `new Function`.
- A unit test that scans the built content-script bundle for those identifiers and fails the build.
- Overlay elements use `pointer-events: none` except their own controls.

---

## 3. User, scope and goals

- **User:** one person, one Shopee account, Vietnamese UI. Uses a Windows PC and an iPhone.
- **Platforms:** PC extension first (Chrome + Edge). iPhone companion PWA is a later phase.
  Chrome on iOS cannot run extensions and the Shopee iOS app cannot be read, so the phone side
  is limited to schedule, countdown and manual-input optimizer.
- **Distribution:** "Load unpacked" only. Not published to the Chrome Web Store.
- **Device roles on sale night:** PC = command center (synced clock, web vouchers, overlay);
  iPhone = second hand for **app-only** vouchers while watching the PC clock.

**Success metrics (tracked by F11):** money saved per sale event; hunt success rate per voucher
class; user click offset vs T-0; zero account warnings.

---

## 4. Glossary

| Term (code name) | Vietnamese UI | Meaning |
|---|---|---|
| Voucher | Mã | A Shopee discount code/voucher: `SHOP`, `SHOPEE` (platform), `FREESHIP`, `COIN_CASHBACK` |
| Vault | Kho mã | All vouchers the extension has seen, deduplicated |
| Wallet | Ví mã | Vouchers the user has already saved in their Shopee account |
| Wishlist | Danh sách muốn mua | Products the user intends to buy, with target price and priority |
| Voucher map | Bản đồ mã | Per wishlist item: which voucher kinds could apply and which pages to open to find them |
| Hunt | Lượt săn | One scheduled attempt to grab one voucher at a time T-0 |
| Hunt mode | Chế độ săn | The state machine + overlay that runs a hunt |
| Race type A | 🅰️ Đua lưu mã | Competition is at **save** time (limited quantity at drop) |
| Race type B | 🅱️ Đua dùng mã | Voucher can be saved early but **usage** is limited; competition is at **checkout** |
| Checkout | Lần thanh toán | One Shopee checkout; may contain several shops |
| Plan | Kế hoạch | A sale-event plan: budget, wishlist items, hunts, expected checkouts |
| True value | Giá trị thật | Marginal saving a voucher brings to the user's optimal plan (§8) |
| Server clock | Đồng hồ giờ server | Local clock corrected by measured offset (§6 F1) |

---

## 5. User flows

### 5.1 Primary flow — wishlist-first (Bắt đầu từ món muốn mua)

```
① Wishlist      User clicks "+ Muốn mua" on a Shopee product page.
                Saved: name, shop, category, current price, target price, priority.
② Voucher map   For each item, derive candidate voucher sources:
                own shop vouchers, category vouchers, platform vouchers, freeship.
                → checklist of pages to open (deduplicated).
③ Guided search User clicks [Bắt đầu tìm] → extension opens page 1 → user looks a few
                seconds → user clicks [Tiếp] → page 2 … (progress bar).
                Each page is read by the adapter; vouchers go to the Vault.
                The extension never advances pages by itself.
④ Match         Each wishlist item lists applicable vouchers grouped:
                ✅ in wallet · 🟢 savable now [Đi tới mã] · 🟡 opens later [+ Săn mã này]
                each with its rating icon (§8).
⑤ Plan          Hunt schedule (only 🎯 "should hunt" vouchers by default)
                + expected checkouts from the optimizer + expected total and savings.
⑥ Sale night    Pre-hunt checks → Hunt mode → user clicks → results recorded.
⑦ Checkout      Optimizer reads the cart → suggests best plan → user places orders
                → reconciliation against Shopee's real total (§7.8).
⑧ After         Post-sale summary; stats feed difficulty scores.
```

### 5.2 Secondary flow — browse-first

While the user browses Shopee normally, the adapter silently collects visible vouchers into
the Vault (new vouchers appear as the user scrolls; no reload needed). If a voucher matches a
wishlist item, show a small toast: "Mã này dùng được cho <item>!".

---

## 6. Feature specifications

Each feature lists behavior and **acceptance criteria (AC)**. Phase numbers refer to §12.

### F1 — Server clock sync (Đồng hồ giờ server) · Phase 1
- Measure local clock offset against an accurate HTTPS time source with millisecond precision:
  5–8 samples, compute RTT per sample, keep the sample with the lowest RTT
  (offset = serverTime + RTT/2 − localReceiveTime).
- Sanity-check against Shopee's HTTP `Date` header (1–2 requests; 1 s resolution): if the two
  disagree by more than 1 s, warn 🔴 and show both.
- Re-sync at T-5 min before each hunt. Display offset ("Máy bạn chậm 1,4 giây"), uncertainty
  ("±35ms") and RTT ("Ping 42ms").
- Time source choice is open (§15 D9): must be HTTPS, return ms precision, need no API key,
  and receive no user data.
- **AC:** displayed uncertainty ≤ 100 ms on a normal connection; failure falls back to local
  clock with a visible 🔴 warning; total sync requests per hunt ≤ 10.

### F2 — Hunt schedule (Lịch săn mã) · Phase 1
- Add a hunt by: "+ Săn mã này" next to a voucher on a Shopee page (Phase 2), from the Vault,
  or manually (paste link + time + name + priority + race type A/B + "web" or "app-only").
- Suggest common drop times (0h, 9h, 12h, 20h, 21h).
- Warn when a time slot has more than 2 hunts ("Nên bỏ bớt").
- App-only hunts get no overlay; they get notifications and a big countdown in the side panel
  (user grabs them on the iPhone).
- **AC:** hunts survive browser restarts; past hunts move to history; editing time reschedules alarms.

### F3 — Hunt mode (Chế độ săn) · Phase 1
State machine (one active target at a time):

```
SCHEDULED ─T-5m─▶ ARMED ─T-2m─▶ PRECHECK ─T-60s─▶ STAGING ─T-30s─▶ AIMING
                                                                      │ T-3s
DONE ◀── RESULT ◀── T+30s or detected ── LIVE ◀── T-0 ── FINAL ◀──────┘
(CANCELLED / MISSED reachable from any state)
```

| State | Time | Extension does | User does |
|---|---|---|---|
| SCHEDULED | from creation | `chrome.alarms` wake-up | — |
| ARMED | T-5 min | Re-sync clock; Windows notification with sound | Sit down |
| PRECHECK | T-2 min | Run F4 checks; show 🟢/🟡/🔴 | Fix 🔴 items |
| STAGING | T-60 s | Open the voucher page **once**, or focus the existing tab | — |
| AIMING | T-30 s | Scroll to voucher, glowing outline + arrow at the button, big clock next to it | Hover the button |
| FINAL | T-3 s | Clock turns red; soft beeps 3-2-1 | Get ready |
| LIVE | T-0 … T+30 s | Watch the button; on change to "Lưu" → flash green + beep. If unchanged at T+1 s → big "⚠️ Bấm F5". After a user F5, re-find and re-highlight | **Click** |
| RESULT | on detection or T+30 s | Read page: ✅ saved / ❌ out of stock / ⚠️ rate-limited or captcha / ❓ ask user | Confirm if asked |
| DONE | — | Write stats; update Vault; move to next hunt in the same slot | — |

Overlay rules: never cover Shopee's button (auto-place beside it, draggable); `pointer-events: none`
on highlight layers; clock colors white > 10 s, yellow ≤ 10 s, red ≤ 3 s, green when open;
honor `prefers-reduced-motion`; sound and flashing configurable.

Edge cases:
- **Page auto-updates vs needs F5:** record per page type; next time prompt F5 at T-0 directly.
- **Several hunts in one slot:** aim only the top-priority one; others queue ("Tiếp theo"); `Alt+N`
  or [Chuyển sang] jumps to the next pre-opened tab (max 2 tabs staged).
- **Tab closed before T-0:** notify with [Mở lại]. After T-0: record MISSED, do not reopen.
- **Machine slept / browser closed:** on resume past T-0 → MISSED + notification.
- **Voucher gone before T-0:** PRECHECK 🔴, suggest an alternative from the Vault.
- **"Thao tác quá nhanh" / captcha detected:** advise "Dừng 2 giây rồi bấm lại", record it,
  never interact with the captcha.
- **Race type B:** the target becomes the checkout "Đặt hàng" button (see F9).
- **User click timing:** passively listen to the user's `pointerdown` on the target to record
  offset vs T-0 (observe only, C1).

**AC:** all timing from T-2 min runs in the content script using the synced clock with
`requestAnimationFrame` display; displayed clock drift vs synced time < 16 ms; at most one
page load per hunt initiated by the extension; zero programmatic interaction with the page.

### F4 — Pre-hunt checks (Kiểm tra trước giờ săn) · Phase 1
| Check | Method | On failure |
|---|---|---|
| Clock synced | uncertainty < 100 ms | 🟡 re-sync; else local clock + 🔴 |
| Logged in | avatar/username present | 🔴 "Bạn đang bị đăng xuất" |
| Network | small RTT samples, jitter | 🟡 "Mạng chập chờn" |
| Voucher present | adapter finds the card | 🔴 + suggest alternative |
| Not already in wallet | button not "Đã lưu" | 🟢 skip hunt |
| No recent sleep | gap detection in timers | 🟡 remind to disable sleep |
| Adapter health | button found | 🟡 "clock only, no highlight" |

### F5 — Vault (Kho mã) and voucher collection · Phase 2
- Content-script adapter reads vouchers on voucher pages, shop pages, product pages, cart and
  wallet; a throttled `MutationObserver` catches lazily rendered vouchers. Deduplicate by a
  stable key (shop + value + min spend + validity, or Shopee's id if visible in the DOM).
- Status: `UPCOMING` · `SAVABLE` · `SAVED` (in wallet) · `OUT_OF_STOCK` · `EXPIRED`; keep `lastSeenAt`.
- [Đi tới mã →]: open/focus the source page, scroll to the card, highlight. The user clicks "Lưu".
- [Lưu lần lượt] (save in sequence): for selected 🟢 vouchers, show one at a time; after the
  adapter sees the current one saved, the extension moves to the next. Progress bar.
- Stale data shows "Cập nhật lúc …".
- **AC:** no page reloads initiated except by the user or by [Đi tới mã]; collection works while scrolling.

### F6 — Wishlist, voucher map, guided search · Phase 2
As in §5.1 ①–④. The category is read from the product page breadcrumb.
**AC:** the voucher map lists each page once even if needed by several items; guided search
advances only on user click.

### F7 — Voucher combination optimizer · Phase 1 (manual input) / Phase 2 (auto-read cart)
See §7.

### F8 — Voucher rating with icons · Phase 2 (generic score usable in Phase 1)
See §8.

### F9 — Checkout prep for race type B (Chuẩn bị thanh toán) · Phase 3
```
T-10 min  Verify voucher in wallet, cart content, address, payment method, ShopeePay balance
T-2 min   Open the checkout page; highlight voucher selector and "Đặt hàng"
T-0       User clicks "Đặt hàng"
After     Read result: success / "mã đã hết lượt sử dụng"; fall back to the backup plan from F7
```
Integrated into Hunt mode as a hunt whose target is the checkout button (§15 D3).

### F10 — Sale plan and budget guard · Phase 3
- Plan: event name, budget, wishlist items, hunts, expected checkouts → printable timeline
  ("23:55 kiểm tra đăng nhập · 0:00 săn S1 · 0:05 đặt đơn 1 …") with expected total and savings.
- Budget guard: warn when the cart exceeds the budget, or when an item is not in the plan.
  Explicitly show when "buying more to hit a threshold" costs more than it saves.

### F11 — Stats, difficulty score, post-sale summary · Phase 3
- Per hunt: voucher class (type, value bucket, time slot, race type), result, click offset vs T-0,
  RTT, page behavior (auto-update / needs F5).
- Difficulty ★1–5 per voucher class from success rate and typical sell-out time.
- Tips: "Bạn bấm chậm trung bình 0,6 giây → thử Tập phản xạ"; "Loại mã này thường trượt → chọn mã 12h".
- Post-sale summary: hunts won/lost, total saved, classes to skip next time.

### F12 — Price tracking · Phase 3
- Passive: record the price whenever the user opens a tracked product page (IndexedDB).
- Chart; "fake discount" warning (price raised shortly before a sale, then "discounted");
  target-price alert; "Nên mua / Nên chờ" combining price history and expected voucher value.

### F13 — Reflex trainer (Tập phản xạ) · Phase 3
An extension-internal page (no Shopee involvement): a fake "Sắp mở" button that becomes "Lưu"
at T-0 with the same clock and sounds. Measures user offset; can simulate the "needs F5" case.

### F14 — Diagnostics (Chẩn đoán) · Phase 2
Side-panel page: clock offset/uncertainty, adapter health per page type (🟢 12/12 read …),
recent errors, storage usage, export/import JSON backup, "pre-sale checklist" runner.

---

## 7. Voucher combination optimizer (F7)

### 7.1 Problem
Given cart items (multiple shops), available vouchers, shipping fees, coins (Xu) and payment
promos: partition the cart into **checkouts** and assign vouchers to minimize the total paid.
Splitting helps because each checkout can use **one platform voucher and one freeship voucher**.

### 7.2 Rules as configuration
Rules live in a versioned config object, each with a verification status.

| ID | Rule | Default | Status |
|---|---|---|---|
| L1 | Max 1 shop voucher per shop per checkout | on | near-certain |
| L2 | Max 1 platform voucher and 1 freeship voucher per checkout | on | near-certain |
| L3 | Each voucher usable once per account (unless the voucher says otherwise) | on | per voucher |
| L4 | Platform voucher min spend is evaluated **after** shop vouchers | after | **unverified** |
| L5 | Platform percentage discount is computed on the amount **after** shop vouchers | after | **unverified** |
| L6 | Freeship discount ≤ shipping fee of that checkout | on | near-certain |
| L7 | Coins usable up to X% of each checkout's payable amount (after all vouchers, incl. shipping), optional absolute cap per checkout; 1 coin = 1đ; coins allowed together with coin-cashback vouchers | X = 50%, no absolute cap | **unverified** |
| L8 | Some vouchers exclude flash-sale / specific items | per voucher | per voucher |
| L9 | Min spend comparison is `>=` | on | near-certain |
| L10 | Freeship voucher min spend is evaluated after shop vouchers (and independent of the platform voucher) | after | **unverified** |
| L11 | Payment-method promo: min spend and % base = merchandise after shop **and** platform vouchers (shipping excluded); one promo per checkout, tied to its payment method | after platform | **unverified** |

### 7.3 Algorithm
1. **Filter** vouchers: expired, not yet valid (unless planning for that time), no eligible item,
   payment method unavailable.
2. **Dominance ordering:** voucher A is dominated by B (same type and scope, B's min spend ≤ A's,
   B's discount ≥ A's at every subtotal). Do not delete A; order it last (it may serve another checkout).
3. **Group by shop:** the default partition unit is a whole shop (splitting a shop doubles its
   shipping). Item-level splitting is considered only for small carts or when it unlocks a threshold.
4. **Exhaustive search with branch-and-bound:**
   ```
   for K in 1..K_max            # K_max = usable platform vouchers + 1, cap 4
     for each partition of shop groups into K checkouts
       per checkout: every shop-voucher choice incl. none (a smaller shop discount can keep a threshold)
       assign platform + freeship vouchers to checkouts (each voucher at most once; brute force, K small)
       total = Σ(subtotal − shopV − platformV + shipping − freeship − coins)
       prune when lower bound ≥ current 3rd-best
   keep top 3 plans
   ```
   Partitions grow with the Bell number (3 shops: 5, 5: 52, 7: 877, 10: 115,975). For > 7 shops,
   cap K ≤ 3 and run in a Web Worker; report "searched N plans".
5. **Objective / tie-breaks:** (1) lowest cash total, with coin cashback valued at factor `xuFactor`
   (default 0.9); (2) fewer checkouts; (3) keeps higher-value vouchers for later.
6. **Explain** each plan (§7.6).

### 7.4 Add-item suggestions (Thêm món để chạm ngưỡng)
- Only suggest items **already on the wishlist**. Never suggest unplanned purchases.
- Try adding each wishlist item (and each pair), re-run the search.
  `effectiveCost(item) = newBestTotal − currentBestTotal`.
- Suggest only if `effectiveCost ≤ 70% × item price` (configurable, §15 D5).

### 7.5 Special cases
**Product-level promotions** (combo "mua 2 giảm 10%", deal sốc mua kèm, flash-sale prices, quantity
discounts) are *not* vouchers: the input price of each item is the price **after** those promotions,
as shown in the Shopee cart. Because the partition unit is a whole shop (§7.3 step 3), splitting never
breaks a combo inside one shop; if item-level splitting is added later, items in a combo must be
marked "keep together".

Category/shop-scoped vouchers apply to the eligible subtotal only · payment-method vouchers
make the payment method a per-checkout variable (bank promos modeled as vouchers) · cashback
shown as "hoàn sau" · unknown shipping uses a default estimate flagged ⚠️ and is re-read on the
checkout page · possibly-depleted vouchers flagged with a backup plan · keep exact đồng
internally, round only for display.

### 7.6 Output
Top plan with per-checkout breakdown, a one-sentence "why", warnings (estimated shipping,
voucher may run out), always the "single checkout" baseline for comparison, then plans #2–#3
and add-item suggestions. Vietnamese number formatting (`1.250.000đ`).

### 7.7 Testing
- ~50 hand-computed scenarios with known answers (including Appendix A).
- Property tests (fast-check): result never worse than "single checkout + best vouchers";
  never violates L1–L9; no voucher used twice; totals never negative.

### 7.8 Reconciliation (self-calibration) · Phase 2
When the user is on Shopee's checkout page with the suggested vouchers selected, read Shopee's
total and compare. Match → increase confidence of active rules. Mismatch → propose which
unverified rule likely differs (e.g. "L5 may be 'before shop voucher'") and let the user confirm
a config change.

---

## 8. Voucher rating (F8)

### 8.1 True value
`trueValue(v) = bestTotal(without v) − bestTotal(with v)`, using the optimizer on the current
cart/wishlist. This captures substitution: a "12% up to 70k" voucher may be worth only 30k to
this user if another voucher can replace it (Appendix A).

### 8.2 Tiers (one main icon per voucher)
| Icon | Tier | Default rule (configurable) |
|---|---|---|
| 💎 | Excellent | true value ≥ 50k **or** ≥ 10% of the relevant order |
| 🔥 | Good | 20–50k **or** 5–10% |
| 👌 | Normal | < 20k and < 5% |
| 💤 | Not worth it | ≈ 0 (substituted or threshold unreachable) |
| ⛔ | Unusable | wrong scope, expired, unavailable payment method |
If the amount and % criteria disagree, take the higher tier.

### 8.3 Badges (any number)
🎯 matches wishlist · ⚡ hot/hard (from F11) · ⏰ expires < 24h · 🕛 upcoming with drop time ·
🅰️/🅱️ race type · 💳 needs ShopeePay/specific card · 🪙 coin cashback · 💡 would rise a tier
if a wishlist item is added · 🆕 newly seen.

### 8.4 Generic score (no cart/wishlist yet)
Fixed amount: `value / minSpend`; percentage: the percentage (note the spend at which the cap is
reached = cap / pct). ≥ 20% 💎 · 10–20% 🔥 · 5–10% 👌 · < 5% 💤. Rendered as **outlined** icons;
switch to **solid** icons once a true value is computable.

### 8.5 Hunt recommendation
|  | Easy | Medium | ⚡ Hard |
|---|---|---|---|
| 💎 | 🎯 Hunt | 🎯 Hunt | 🎯 Hunt (priority 1) |
| 🔥 | 🎯 Hunt | 🎯 Hunt | 🤔 Consider |
| 👌 | 🎯 Hunt | 🤔 Consider | ⏭️ Skip |
| 💤/⛔ | ⏭️ Skip | ⏭️ Skip | ⏭️ Skip |
Plans schedule only 🎯 by default.

### 8.6 UI
Vault filter chips: [💎] [🔥] [👌] [hide 💤⛔ ✓] [🎯 wishlist only] [🕛 upcoming] [⏰ expiring];
default filter "good only" (💎 + 🔥); sort by true value. Optional small icons injected next to
vouchers on Shopee pages (toggle, default on, §15 D7). Ratings recompute when the cart,
wishlist, wallet or stats change.

---

## 9. Architecture

### 9.1 Stack
| Concern | Choice |
|---|---|
| Extension framework | **WXT** (Vite-based, MV3, Chrome + Edge) |
| UI | React + TypeScript (`strict`) |
| Styling | Plain CSS (`assets/ui.css`); on-page overlay is vanilla TS + CSS inside **Shadow DOM** (no React in the content script, keeps it small and auditable). Tailwind optional later |
| Small state | `chrome.storage.local` |
| Large data | IndexedDB via Dexie (price history, stats) |
| Tests | Vitest (+ fast-check), Playwright with the extension loaded against **local mock pages** |
| Quality | ESLint (incl. §2 guard rules), Prettier, git |

### 9.2 Components
```
entrypoints/
  background.ts        service worker: alarms, notifications, clock sync, storage, message router
  shopee.content.ts    content script on *.shopee.vn: adapter + overlay (Shadow DOM)
  sidepanel/           main UI: Vault, Wishlist, Schedule, Plan, Optimizer, Stats, Diagnostics
  popup/               next hunt + countdown
  trainer/             reflex trainer page (Phase 3)
core/                  pure TS, no browser APIs, 100% unit-tested:
  optimizer/ rating/ clock/ schedule/ budget/ rules/
adapters/shopee/       DOM readers + selector config + health reporting
shared/                typed messages, schemas, i18n strings (vi)
```
Typed message passing between contexts (discriminated unions).

### 9.3 Timing strategy (MV3)
| Window | Mechanism | Reason |
|---|---|---|
| Until T-2 min | `chrome.alarms` | Service worker may be terminated; alarms survive but are coarse |
| T-2 min … T+30 s | Content-script timers + `requestAnimationFrame` | ms precision, no drift |
| Sounds | Web Audio in the content script/side panel | Service workers cannot play audio |

### 9.4 Permissions (complete list)
`storage`, `alarms`, `notifications`, `sidePanel`; host permissions `*://*.shopee.vn/*` and the
chosen time-sync origin only. Nothing else.

---

## 10. Data model

```ts
type VoucherType = 'SHOP' | 'SHOPEE' | 'FREESHIP' | 'COIN_CASHBACK';
interface Voucher {
  id: string; sourceUrl: string; type: VoucherType; shopId?: string;
  discount: { kind: 'AMOUNT'; value: number } | { kind: 'PERCENT'; pct: number; cap?: number };
  minSpend: number;
  scope?: { categories?: string[]; shops?: string[]; excludeFlags?: ('FLASH_SALE'|'LIVE')[] };
  paymentRequirement?: string;
  validFrom?: number; validTo?: number; dropAt?: number;
  raceType?: 'A' | 'B'; appOnly?: boolean;
  status: 'UPCOMING'|'SAVABLE'|'SAVED'|'OUT_OF_STOCK'|'EXPIRED';
  lastSeenAt: number;
}
interface WishlistItem { id; name; shopId; category; price; targetPrice?; priority: 1|2|3; flags? }
interface CartItem { id; name; shopId; price; qty; category; flags? }
interface Hunt {
  id; voucherId; at: number; priority: number; target: 'SAVE' | 'CHECKOUT';
  state: HuntState; result?: 'WON'|'LOST'|'RATE_LIMITED'|'MISSED'|'UNKNOWN';
  clickOffsetMs?: number; rttMs?: number; pageBehavior?: 'AUTO_UPDATE'|'NEEDS_F5';
}
interface Plan { id; event: string; budget: number; itemIds: string[]; huntIds: string[] }
interface PriceRecord { productId; price; at }          // IndexedDB
interface Settings { thresholds; xuFactor; addItemRatio; sound; flashing; notifyLeadMin; stageLeadSec; onPageIcons }
// root: { schemaVersion: number, ... } with forward migrations; JSON export/import
```

---

## 11. Shopee page adapter strategy

Shopee's DOM changes often and class names are obfuscated. Rules:
1. **Never rely on hashed class names.** Use roles, visible text (Vietnamese and English variants),
   ARIA attributes, and relative structure, in ordered fallback chains.
2. **All selectors live in one config module** per page type (voucher page, shop page, product
   page, cart, checkout, wallet).
3. **Health reporting:** each read returns `{data, found, expected}` → 🟢/🟡/🔴 per page type,
   shown in Diagnostics and used by PRECHECK. Failures degrade gracefully (clock and schedule
   keep working).
4. **Fixture tests:** saved, **scrubbed** HTML snapshots of Shopee pages (no name, address, phone,
   order ids) under `tests/fixtures/`. When Shopee changes, add a new snapshot and fix the config.
5. Read text with `textContent` only. **Never** insert Shopee-derived strings via `innerHTML`.
6. `MutationObserver` throttled (e.g. 250 ms) and disconnected when idle.

---

## 12. Roadmap

| Phase | Scope | Done when |
|---|---|---|
| **0. Foundation** ✅ | git init, WXT + React + TS strict, ESLint (with §2 guard rules), Vitest, folder layout §9.2, storage with `schemaVersion`, bundle-scan guard test | `npm run verify` passes; extension loads unpacked |
| **MVP-0** ✅ | F1 clock sync · F2 manual schedule · F3 hunt overlay **without** button highlighting (clock, phases, beeps, F5 hint, manual ✅/❌, passive click-offset) · T-5 notification · T-60 open page once · F7 optimizer with manual input + add-item suggestions · F8 true value + tiers + generic score · backup · diagnostics · popup | Unit + property tests and the E2E smoke (`npm run smoke`) pass |
| **3a. Shopee-independent** ✅ | F11 stats/difficulty/summary (T21) · F13 reflex trainer (T23) | Unit tests + E2E (15 checks) pass |
| **0.5 Feasibility spike** | Manual: V1, V6, V7, V8 (§14) on real Shopee pages; record in `docs/verification.md`. Decide whether DOM reading is viable before building adapters | Decision recorded |
| **1. MVP** | F1 clock sync · F2 schedule (manual add) · F3 hunt mode (open page, highlight via basic adapter, countdown, beep, F5 prompt, result via manual ✅/❌ when not detected) · F4 pre-hunt checks · F7 optimizer with **manual** cart/voucher input · F8 generic score · popup countdown | A full hunt can be rehearsed on a daily 0h/12h drop; optimizer passes the scenario suite |
| **2. Auto-read** | F5 Vault + collection + Go-to + Save-in-sequence · F6 wishlist + voucher map + guided search · F7 auto-read cart + reconciliation · F8 true value + badges + on-page icons · F14 diagnostics | Primary flow §5.1 ①–⑤ works end to end |
| **3. Smart** | F9 checkout prep · F10 plan + budget guard · F11 stats + difficulty + summary · F12 price tracking · F13 reflex trainer | Post-sale summary produced after a real event |
| **4. iPhone** | PWA companion: schedule, countdown, manual optimizer; optional sync (would require a backend storing only tool data, never Shopee credentials — revisit C6 first) | — |

Note: on 2026-12-08 only ~4 days remained before 12.12; Phase 1 may realistically target the
next events (daily drops, 1.1). Do not cut §2 guard rules to save time.

---

## 13. Security, privacy and quality

- Permissions exactly as §9.4. No `cookies`, no `<all_urls>`, no `scripting` on other hosts.
- No remote code, no `eval`; CSP default for MV3.
- Overlay isolated in Shadow DOM; never alters Shopee forms or buttons.
- Time-sync requests carry no user data.
- JSON export/import for backup; migrations on `schemaVersion` bump.
- **Definition of done per feature:** tests (core) or fixtures (adapter) · empty/loading/error/stale
  states · degrades independently when the adapter breaks · no new permissions · verified on
  Chrome and Edge · Vietnamese copy reviewed.

---

## 14. Unverified assumptions and verification experiments

Run these manually before relying on the related logic; record results in `docs/verification.md`.

| # | Question | Experiment | Affects |
|---|---|---|---|
| V1 | Does the voucher button switch to "Lưu" at T-0 without reload? | Open a voucher page 1 min before a daily drop; do not reload; observe | F3 F5-prompt behavior |
| V2 | L4: platform min spend before or after shop voucher? | Build a cart just above/below the threshold after a shop voucher; see if Shopee accepts | F7 rules |
| V3 | L5: platform % computed before or after shop voucher? | Compare Shopee's discount amount with both formulas | F7 rules |
| V4 | L7: coin cap and value; can coins be combined with a coin-cashback voucher? | Checkout page with coins toggled, with and without a cashback voucher | F7 rules |
| V10 | L11: payment promo base after platform voucher? Shipping included? | Checkout with a bank/ShopeePay promo whose min spend sits between the totals before/after the platform voucher | F7 rules |
| V5 | Can race-B vouchers be pre-selected at checkout before validity starts? | Try before 0h | F9 |
| V6 | Which DOM signals indicate saved / out of stock / rate limited? | Capture scrubbed fixtures of each state | F3 result, F5 status |
| V7 | Are voucher terms (value, min spend, button) present as readable DOM text (not images/canvas/iframes)? | DevTools on voucher page, shop page, cart, checkout | Whole Phase 2 adapter plan |
| V8 | Does the optimizer save real money for this user? | Re-compute the last 3–5 real orders in the Tính mã tab | Priority: optimizer vs hunting vs price tracking |
| V9 | Are most hot vouchers app-only? | Note where each hunted voucher lives for a week | Priority of the iPhone PWA (Phase 4) |

---

## 15. Open decisions (defaults chosen; owner may override)

| # | Decision | Default |
|---|---|---|
| D1 | Reflex trainer in MVP? | No — Phase 3 |
| D2 | Sound style | Beeps only (voice countdown later) |
| D3 | Race-B checkout prep | Integrated into Hunt mode (`target: 'CHECKOUT'`) |
| D4 | Coin cashback valuation | `xuFactor = 0.9` |
| D5 | Add-item suggestion threshold | effective cost ≤ 70% of item price |
| D6 | Tier thresholds | §8.2 values, configurable in Settings |
| D7 | On-page rating icons | On, toggleable |
| D8 | Bank / ShopeePay promos | Modeled in rules from Phase 1; UI in Phase 3 |
| D9 | Time-sync source | **Decided:** `https://time.akamai.com/?ms` (6 samples, lowest RTT), cross-checked with one HEAD to `shopee.vn` (`Date` header); fallback to the `Date` header, then local clock with 🔴 |
| D10 | PC ↔ iPhone sync | Not in v1 |

---

## 16. Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Shopee DOM changes | Highlight/collection breaks | Fallback chains, single selector config, health checks, fixtures; clock/schedule/optimizer unaffected |
| Shopee rules differ from assumptions | Wrong optimizer totals | Rules as config, verification experiments, reconciliation (§7.8), "estimate" labels |
| Time source wrong/unavailable | Bad countdown | Cross-check with Shopee `Date`, visible uncertainty, 🔴 fallback |
| `chrome.alarms` late wake-up | Late notification | Wake at T-5 min; precise timing only from T-2 min in content script |
| Overlay slows the page | Slower clicks | Active only during hunts; lightweight rendering |
| Scope creep toward automation | Account ban; violates §2 | Guard lint rules + bundle-scan test; §2 is non-negotiable |
| Hot vouchers still lost | User disappointment | Honest expectations in UI; difficulty scores steer toward winnable vouchers; savings come mainly from F7 |

---

## Appendix A — Worked optimizer example

Shipping estimate 25k per shop.

| Shop | Items | Subtotal |
|---|---|---|
| A | Headphones 320k + Case 80k | 400k |
| B | Jacket | 250k |
| C | Charger | 150k |
| | **Total** | 800k + 75k shipping = **875k** |

| Voucher | Type | Terms |
|---|---|---|
| SA | Shop A | −30k, min 350k |
| S1 | Platform | −12%, cap 70k, min 500k |
| S2 | Platform | −40k, min 300k |
| F1 | Freeship | −30k shipping, min 200k |
| F2 | Freeship | −15k shipping, no min |

Assuming L4/L5 = "after shop voucher":

- **Single checkout:** 400−30 = 370; +250+150 = 770; S1 12% = 92.4k → capped 70k → 700;
  shipping 75 − F1 30 = 45 → **745k** (saves 130k).
- **Best — [A+B] + [C]:** checkout 1: 370+250 = 620 → S1 −70 = 550; shipping 50 − F1 30 = 20 → 570.
  Checkout 2: 150 (< 300, S2 unusable); shipping 25 − F2 15 = 10 → 160. **730k** (saves 145k).
- **[A+C] + [B]:** 520 → S1 −62.4 → 457.6 + 20 = 477.6; B 250 + 25 − 15 = 260 → **737.6k**.
- **Add-item:** wishlist "Socks 55k" at shop B → [A+C] + [B+Socks]: 477.6 + (305 − S2 40 + 25 − 15 = 275)
  = 752.6k → effective cost of socks = 752.6 − 730 = **22.6k** (41% of price → suggest).

True values (§8.1) against best 730k:

| Voucher | Best total without it | True value | Tier |
|---|---|---|---|
| SA | 760k | 30k | 🔥 🎯 |
| S1 | 760k | 30k (advertised "up to 70k") | 🔥 🎯 ⚡ |
| S2 | 730k | 0 | 💤 💡 (→ 🔥 40k with socks) |
| F1 | 760k | 30k | 🔥 |
| F2 | 745k | 15k | 👌 |

Use this example as the first optimizer and rating test case.

---

## 17. Implementation status (MVP-0 + Phase 3 parts + iPhone PWA, 2026-12-09)

| Area | Files | Notes |
|---|---|---|
| Domain logic | `core/` (optimizer, rating, clock, hunt, money, examples) | Pure TS, no browser APIs |
| Background | `entrypoints/background.ts` | Alarms T-5 (notify + re-sync) and T-60 (open page once), notification click opens the page |
| Overlay | `entrypoints/shopee.content.ts`, `overlay/` | Shown T-2 min … T+5 min; never touches Shopee elements |
| UI | `entrypoints/sidepanel/` (Săn mã · Tính mã · Cài đặt), `entrypoints/popup/` | Money inputs in thousands of đồng |
| Storage | `shared/storage.ts` | `schemaVersion` 1, JSON backup/restore |
| Guards | `eslint.config.js`, `tests/guard.test.ts` | Lint bans + scan of built bundles + permission allow-list; PWA build: no cookies / eval / simulated input, only remote host is time.akamai.com, only bundled scripts |
| Tests | `tests/*.test.ts` (89), `scripts/smoke-e2e.mjs` (23 checks) | Optimizer cross-checked against an independent naive brute force on 500 random carts (random rules L4/L5/L10/L11/L7, coins, cashback, payment methods); E2E runs on mock pages |

| Fixture scrubber (T02 tooling) | `scripts/scrub-fixture.mjs`, `tests/scrub.test.ts`, `tests/fixtures/README.md` | linkedom-based; placeholders + suspicious-spot report. Waiting for raw pages in `tests/fixtures/raw/` (git-ignored) |

| Stats & difficulty (T21) | `core/stats.ts`, `entrypoints/sidepanel/StatsPanel.tsx`, hunt form fields `kind`/`valueK` | Class = kind × value bucket (<20k, 20–50k, ≥50k) × slot × race type; ★ from success rate after ≥3 won+lost; tips; summary by range (24h/7d/30d/all). Savings shown are face value only (true savings need T14) |
| Optimizer v2 (T25) | `core/optimizer.ts`, `entrypoints/sidepanel/compute.ts`, `compute.worker.ts` | Shop-voucher choice now includes "none" (fixes a real bug: the best shop voucher can push a checkout under a platform threshold); Xu (L7), coin cashback (`xuFactor`, floored per checkout), payment promos (L11, user's methods). Exact: per-checkout Pareto entries + best-first partition search with conflict-aware bounds; checkouts that use no shared voucher are merged (provably never worse unless an absolute coin cap is set). 8 shops / 12 vouchers: 2,795 partitions, ~0.4–1 s (noisy machine) → runs in a Web Worker, debounced, stale runs terminated |
| Sale plan + budget guard (T20) | `core/plan.ts`, `entrypoints/sidepanel/PlanTab.tsx`, `local:salePlan` | Tab 📋 Kế hoạch: sale time, budget, items picked from cart + wishlist; hunts in the window rated by face-value tier × difficulty (§8.5), max 2 per minute; timeline T-10/T-5 checks → hunts → one order per checkout 2 min after the opening hunts; print / copy as text. Budget guard runs in the side panel against the Tính mã cart (shows the real extra cost of "add to reach a threshold" items); the on-cart-page card waits for the cart reader (T14) |
| Price tracking (T22, manual part) | `core/price.ts`, `entrypoints/sidepanel/PriceTab.tsx`, `local:prices` | Tab 📈 Giá: manual price log, SVG chart, target alert, fake-discount detector (normal = median 14–74 days back; raised ≥ 10% within 14 days; "sale" price not ≥ 3% below normal), Nên mua / Nên chờ with expected voucher and next sale from the plan. Passive capture on product pages + IndexedDB wait for the adapter (T10) |
| Reflex trainer (T23) | `core/trainer.ts`, `entrypoints/trainer/` | Own extension page; AUTO and "needs F5" modes (F5 key captured on our page only); last 50 attempts in `local:trainer` |
| PC → iPhone hand-off (T30 option (a)) | `core/bundle.ts`, `core/ics.ts`, `entrypoints/sidepanel/PhoneHandoff.tsx` | Bundle v1 = sale name/time, hunts (HUNT/OPTIONAL), timeline, optional draft (items in the plan, shops, vouchers, wallet, rules); JSON → deflate-raw → base64url, split into ≤ 700-char QR parts `SHP1:<id>:<i>/<n>:<data>` shown in rotation; also a .json file and an .ics file (alarms T-5 / T-1 per hunt, at the time for checks and orders). Import re-validates everything: non-Shopee URLs, malformed items/vouchers and unknown rule keys are dropped |
| iPhone PWA (T31) | `pwa/` (Vite + React, `npm run build:pwa` → `pwa/dist`, host: GitHub Pages by the owner) | Installable (manifest, icons, network-first service worker for same-origin GETs only). Clock: 6 Akamai samples (CORS allowed, V11) → fallback Date header of its own host. Tabs ⏱ Săn (big countdown with phases, beeps T-60/T-3…T-0 after "Bật âm báo", Screen Wake Lock, ✅/❌ results in localStorage, hunt list, timeline, 📅 Thêm vào Lịch) · 🧮 Tính mã (plan items/vouchers toggles, add a won voucher, reuses the side panel's worker + `analyze`) · 📥 Nhận (camera scan with bundled jsQR, .json file, pasted text). No data leaves the phone; no Shopee requests |

Pending owner input: T01 (results of V1–V13 in `docs/verification.md`; V12/V13 need the owner's iPhone), T02 (saved Shopee pages), deploying `pwa/dist` to GitHub Pages (README §3).

Known gaps / deviations from earlier phases:
- No DOM adapter yet: no button highlighting, no auto result detection, no Vault/wishlist capture (Phase 2, pending V7).
- F4 pre-hunt checks are reduced to clock health + a checklist text (login/network checks need the adapter).
- A hunt whose T-0 passed while the browser was closed is listed under "Chưa ghi kết quả" (not auto-marked MISSED).
- Item-level splitting inside one shop is not searched (shop is the partition unit; T25 item 3 deferred: needs "keep together" groups from the cart reader and multiplies the search).
- Top-3 plans often tie on total when some shops can sit in any checkout; plans #2/#3 may then differ only by where such a shop goes.
- PWA: hunt results recorded on the phone do not flow back to the PC (manual in v1, design-sync §5 item 4); no reminder while the PWA is closed other than the calendar alarms (iOS limit). Camera scanning is covered by the smoke test only up to decoding the PC's QR pixels; the iPhone camera itself is V12.
