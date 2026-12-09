# PC ↔ iPhone sync — design options (T30)

Status: **proposal, waiting for the owner's decision.** No product code depends on this document yet.
Context: SHOPPIII_SPEC.md §2 (C6: no user data to any server), §3 (PC = command centre, iPhone = second hand
for app-only vouchers), §12 Phase 4 (iPhone PWA companion).

## 1. What the phone needs

| Data | Size (typical) | Direction | Needed for |
|---|---|---|---|
| Hunts of the sale night (name, time, priority, app-only, URL, kind, value) | 20 hunts ≈ 1.5 KB JSON | PC → phone | Countdown and reminders for app-only vouchers |
| Plan timeline (T20) | ≈ 1 KB | PC → phone | "What do I do at 0:02" |
| Clock offset | a few bytes | **none** | The phone measures its own offset (each device has its own clock error) |
| Optimizer draft (shops, items, vouchers) | 2–6 KB | PC → phone (optional) | Re-running the optimizer on the phone |
| Hunt results (won/lost, click offset) | ≈ 50 B per hunt | phone → PC | Stats (F11) for app-only hunts |

Never moved, in any option: Shopee cookies, tokens, passwords, page HTML, order history (C5). The tool does
not have them, and the sync format has no field for them.

Most of this moves **once per sale event and in one direction**, a few hours before the sale. Results can
flow back the next day. This is a hand-off, not live collaboration. That shapes the recommendation.

## 2. iOS PWA constraints (apply to every option)

| Constraint | Consequence |
|---|---|
| No background execution. JS stops when the PWA is not in the foreground; no Background Sync, no periodic sync | The phone cannot "wake up" at T-5 min by itself. A countdown only runs while the app is open |
| Web Push works for home-screen PWAs (iOS 16.4+), but **only from a push server**. There are no local scheduled notifications (Notification Triggers are not supported) | Reliable reminders on iPhone = **Calendar events with alarms (.ics)**, not the PWA |
| Home-screen PWA storage is separate from Safari's storage. WebKit may evict script-writable storage of rarely used sites | A link opened from the Camera app lands in **Safari**, not in the installed PWA. Keep an export as backup; re-import is cheap |
| A cross-origin `fetch` needs CORS headers. The extension bypasses CORS through host permissions; a PWA cannot | Clock sync in the PWA needs a time source that sends `Access-Control-Allow-Origin` (to verify: **V11**) or the `Date` header of the PWA's own host (1 s resolution, plus RTT) |
| A PWA must be served over HTTPS to be installable | It needs a static host (GitHub Pages / Cloudflare Pages). The host serves code only; it never receives user data in options (a) and (c) |
| Camera access (`getUserMedia`) works in home-screen PWAs, but `BarcodeDetector` is not available in Safari | In-app QR scanning needs a bundled decoder (e.g. jsQR, ~45 KB, no remote code). To verify on the owner's iPhone: **V12** |

## 3. Options

### (a) No sync — one-way hand-off by QR code or file (+ calendar file)

**How**
1. On the PC, tab 📋 Kế hoạch gets a "Gửi sang điện thoại" button. It builds a bundle `{v:1, hunts, timeline, draft?}`, compresses it with `CompressionStream('deflate-raw')` and encodes it as base64url.
2. The bundle is shown as a QR code (one code up to ≈ 2.3 KB compressed; split into 2–3 codes past that) **and** saved as a `.shoppiii.json` file.
3. The PWA's "Nhận từ máy tính" screen scans the QR **inside the PWA**, or opens the file (Files app / iCloud Drive). Data never appears in a URL that reaches a server. If a URL is used at all, the data sits in the `#fragment`, which browsers never send.
4. The PC also exports a `.ics` file: one event per hunt, with alarms at T-5 min and T-1 min. iOS Calendar gives the dependable wake-up that the PWA cannot.
5. Back-flow (results from app-only hunts): the PWA shows a small QR; the PC side panel reads it with the webcam, or the user types won/lost in the PC side panel. This stays manual in v1.

| | |
|---|---|
| Data that moves | Only the bundle above, device to device |
| Privacy | Nothing leaves the user's devices except the static PWA download (normal HTTP logs at the host: IP address, no tool data) |
| Cost | 0đ (free static hosting) |
| Effort | **S–M**: bundle + QR render in the extension (bundled QR encoder), PWA import screen + bundled decoder, `.ics` export. About 1–2 days |
| Failure modes | QR too dense to scan from a monitor → split codes / use the file. Old bundle on the phone → show its age prominently ("Dữ liệu từ 21:30"). Forgot to send → the calendar alarms still exist if the `.ics` was imported |
| C6 | **No change.** Add one clarifying sentence: static hosting of the PWA's own code is not "sending user data" |

### (b) End-to-end-encrypted sync through a minimal backend (e.g. Supabase)

**How**: the devices are paired once by a QR code that carries a random 256-bit key and a random store id. Each device encrypts its state with AES-GCM (WebCrypto) and upserts the ciphertext into one row `{store_id, device, updated_at, blob}`. The other device pulls when it is opened. The server sees only ciphertext, sizes and timestamps. Conflicts: per-record last-writer-wins with record-level timestamps, since hunts and results are mostly append-only.

| | |
|---|---|
| Data that moves | Encrypted state of both devices, through a third-party server |
| Privacy | Contents unreadable by the server operator; metadata (when, how often, from which IP) visible. The key lives only on the devices: losing both = losing the synced copy |
| Cost | Free tier is enough by volume. But a **free Supabase project is paused after about a week without traffic**, which is a real risk before an infrequent sale night. Paid plan ≈ $25/month, unreasonable for one user |
| Effort | **L**: pairing, crypto, pull/push, conflict handling, key backup, row-level security policies, a new `host_permissions` entry in the extension. About 4–6 days, plus ongoing maintenance |
| Failure modes | Paused project / expired keys, clock-skew conflicts, partial sync mid-sale, the extension must call a non-Shopee server (new permission; reviewable but still new attack surface), lost key |
| C6 | **Must be amended**: "Except tool data (hunts, plans, drafts, prices, results), end-to-end encrypted on the device, stored at a service the owner controls; never Shopee credentials, cookies or page content." The owner has to decide this explicitly |

### (c) Browser-native sync storage (`chrome.storage.sync`)

**How**: the extension mirrors small state into `chrome.storage.sync`; the browser vendor syncs it between signed-in desktop browsers.

| | |
|---|---|
| Data that moves | Tool state to Google's (Chrome) or Microsoft's (Edge) sync servers, encrypted in transit and at rest by the vendor (Chrome: optionally with a sync passphrase) |
| Reaches the iPhone? | **No.** iOS browsers cannot run extensions, and a Safari PWA cannot read Chrome sync storage. Only PC ↔ PC |
| Cost / effort | 0đ / **S**. Quotas: 100 KB total, 8 KB per item, write-rate limits; hunts fit, drafts barely |
| Failure modes | Quota errors, sync delays of minutes, Chrome ↔ Edge do not sync with each other |
| C6 | Arguably needs a note: the data goes to the browser vendor's servers, which the user already trusts for bookmarks and passwords |

## 4. Comparison

| | (a) QR / file + .ics | (b) E2E backend | (c) storage.sync |
|---|---|---|---|
| Reaches iPhone | ✅ | ✅ | ❌ |
| Server stores user data | ❌ | ✅ (ciphertext) | ✅ (vendor) |
| C6 change | clarification only | amendment | note |
| Cost | 0 | 0, but pauses / ≈ $25/month | 0 |
| Effort | S–M | L | S |
| Works if a service is down at 23:55 | ✅ | ❌ | partly |
| Effort for the user per sale | 1 scan | none | none |
| Reliable phone reminders | ✅ via .ics | needs push server (more backend) | — |

## 5. Recommendation

**Option (a): one-way QR/file hand-off plus a `.ics` calendar export.**
- It matches how the data really moves (once, PC → phone, before the sale).
- It needs no change to C6, costs nothing, and has no server that can be paused or down at 23:55.
- The `.ics` alarms solve the one thing a PWA cannot do on iOS: wake the phone at the right moment.

Revisit (b) only if, after one or two real sale nights, the manual scan turns out to be the main annoyance.
That would be a separate decision to amend C6. (c) does not help the iPhone and is not recommended.

Phase-4 work items under (a), for T31 after approval:
1. Bundle format `v1` + `exportBundle()` / `importBundle()` in `core/` (pure, unit-tested; size check + split).
2. Extension: "Gửi sang điện thoại" (QR + file) and "Tải lịch (.ics)" in tab 📋 Kế hoạch.
3. PWA (`pwa/`): import screen (scanner + file), countdown, hunt list, manual optimizer; clock sync per V11.
4. Back-flow of results: manual in v1.

## 6. Verifications to add (docs/verification.md)

| # | Question | Experiment |
|---|---|---|
| V11 | Does `https://time.akamai.com/?ms` allow CORS from a web page? | `fetch` from any HTTPS page's DevTools console on the PC and on the iPhone (Safari Web Inspector) |
| V12 | Can the installed PWA open the camera and decode a QR shown on the PC monitor? | Prototype page with a bundled decoder, installed to the Home Screen |
| V13 | Do `.ics` alarms fire reliably on the owner's iPhone (Focus modes, silent switch)? | Import a test event 5 min ahead |

## 7. Decision

**Approved by the owner on 2026-12-09: option (a), PWA hosted on GitHub Pages.** Built in T31 (SHOPPIII_SPEC.md §17). V11 resolved for the PC (Akamai sends CORS headers); V12–V13 need the owner's iPhone.

Original questions:

1. Approve option **(a)** (recommended), or choose (b) and approve the C6 amendment quoted in §3(b).
2. Where to host the PWA's static files: GitHub Pages under the owner's account (recommended) or Cloudflare Pages.
