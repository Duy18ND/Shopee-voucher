// End-to-end smoke test: loads the built extension in Playwright's Chromium, against MOCK Shopee pages
// (requests to shopee.vn are intercepted; nothing reaches the real site from pages).
// Usage: npm run build && node scripts/smoke-e2e.mjs [screenshotDir]

import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const EXT = path.resolve('.output/chrome-mv3');
const OUT = path.resolve(process.argv[2] ?? 'smoke-shots');
mkdirSync(OUT, { recursive: true });
const shot = (page, name) => page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` – ${detail}` : ''}`);
};

const MOCK_PAGE = `<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>Mock voucher page</title></head>
<body style="font-family:sans-serif;padding:40px;background:#f5f5f5">
<h1>Trang mã giả lập (không phải Shopee)</h1>
<div style="background:#fff;padding:16px;width:360px;border-radius:8px">
  <b>Giảm 100k – Đơn từ 500k</b><br><br>
  <button id="save" style="padding:8px 24px">Sắp mở</button>
</div></body></html>`;

const ctx = await chromium.launchPersistentContext('', {
  channel: 'chromium',
  headless: true,
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
  viewport: { width: 1280, height: 800 },
});
const pageErrors = [];
ctx.on('page', (p) => {
  p.on('pageerror', (e) => pageErrors.push(`${p.url()}: ${e.message}`));
  p.on('console', (m) => m.type() === 'error' && pageErrors.push(`${p.url()}: ${m.text()}`));
});
await ctx.route('https://shopee.vn/**', (route) =>
  route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: MOCK_PAGE, headers: { date: new Date().toUTCString() } }),
);

let [sw] = ctx.serviceWorkers();
sw ??= await ctx.waitForEvent('serviceworker');
const id = new URL(sw.url()).host;
check('extension loaded', Boolean(id), id);

// ---------- side panel ----------
const panel = await ctx.newPage();
await panel.setViewportSize({ width: 400, height: 900 });
await panel.goto(`chrome-extension://${id}/sidepanel.html`);
await panel.waitForFunction(() => document.body.innerText.includes('±') || document.body.innerText.includes('Chưa đồng bộ'), null, { timeout: 20_000 });
const clock = await panel.evaluate(() => chrome.storage.local.get('clock').then((r) => r.clock));
check('clock synced', clock && clock.source !== 'local', clock ? `${clock.source} offset ${clock.offsetMs}ms ±${clock.uncertaintyMs}ms, shopee ${clock.shopeeCheck}` : 'none');

// add a hunt through the form (default time = next 0:00)
await panel.fill('input[placeholder="Shopee giảm 100k đơn 500k"]', 'Hunt từ form');
await panel.click('text=+ Thêm vào lịch săn');
await panel.waitForSelector('text=Hunt từ form');
check('add hunt via form', true);
await shot(panel, '1-sidepanel-hunts');

// optimizer with Appendix A
await panel.click('text=🧮 Tính mã');
await panel.click('text=Nạp ví dụ');
await panel.waitForSelector('text=PHƯƠNG ÁN TỐT NHẤT');
const bestText = await panel.locator('.big-number').first().innerText();
check('optimizer shows 730.000đ for Appendix A', bestText.replace(/\s/g, '') === '730.000đ', bestText);
const pageText = await panel.innerText('body');
check('suggests socks at 22.600đ', pageText.includes('22.600đ'));
await shot(panel, '2-sidepanel-optimizer');
await panel.click('text=⚙ Cài đặt');
await shot(panel, '3-sidepanel-settings');

// ---------- hunt mode overlay on a mock Shopee page ----------
const offset = clock?.offsetMs ?? 0;
const T0 = Date.now() + offset + 30_000;
const stageAt = Date.now() + offset + 95_000; // T-60 alarm fires ~35 s from now
await panel.evaluate(
  async ({ T0, stageAt }) => {
    const { hunts = [] } = await chrome.storage.local.get('hunts');
    hunts.push(
      { id: 'live', name: 'Mã test 100k', url: 'https://shopee.vn/mock-voucher', at: T0, priority: 1, raceType: 'A', appOnly: false, createdAt: Date.now() },
      { id: 'stage', name: 'Mã test mở trang', url: 'https://shopee.vn/mock-stage', at: stageAt, priority: 2, raceType: 'A', appOnly: false, createdAt: Date.now() },
    );
    await chrome.storage.local.set({ hunts });
  },
  { T0, stageAt },
);

const shop = await ctx.newPage();
await shop.goto('https://shopee.vn/mock-voucher');
await shop.waitForSelector('#shoppiii-overlay-host', { state: 'attached', timeout: 10_000 });
const overlayText = () => shop.locator('#shoppiii-overlay-host .box').innerText();
const untilT = async (msBefore) => {
  const wait = T0 - msBefore - (Date.now() + offset);
  if (wait > 0) await sleep(wait);
};

await untilT(15_000);
let text = await overlayText();
check('overlay visible in AIMING with target page detected', text.includes('Ngắm mục tiêu') && text.includes('đúng trang'), text.split('\n')[0]);
await shot(shop, '4-overlay-aiming');

await untilT(2_000);
text = await overlayText();
check('overlay FINAL phase', text.includes('Nước rút'));
await shot(shop, '5-overlay-final');

await untilT(-300);
const clickedAt = Date.now() + offset - T0; // harness-side offset just before the click
await shop.click('#save'); // the USER's click on the page (simulated by the test harness, not by the extension)
const clickedDone = Date.now() + offset - T0;
await untilT(-2_000);
text = await overlayText();
check('overlay LIVE with F5 hint and result buttons', text.includes('F5') && text.includes('Lấy được'));
await shot(shop, '6-overlay-live');

await shop.locator('#shoppiii-overlay-host button.won').click();
await sleep(500);
const live = await panel.evaluate(() => chrome.storage.local.get('hunts').then((r) => r.hunts.find((h) => h.id === 'live')));
check('result recorded', live?.result === 'WON');
check(
  'user click offset observed',
  typeof live?.clickOffsetMs === 'number' && live.clickOffsetMs >= clickedAt - 50 && live.clickOffsetMs <= clickedDone + 50,
  `${live?.clickOffsetMs} ms (click issued between ${clickedAt} and ${clickedDone} ms)`,
);

// ---------- T-60 s stage alarm opens the page once ----------
const opened = await ctx
  .waitForEvent('page', { predicate: (p) => p.url().includes('mock-stage'), timeout: 70_000 })
  .then(() => true)
  .catch(() => false);
check('background opens hunt page at T-60s', opened);

// ---------- popup ----------
const popup = await ctx.newPage();
await popup.setViewportSize({ width: 320, height: 420 });
await popup.goto(`chrome-extension://${id}/popup.html`);
await popup.waitForSelector('text=Mở bảng điều khiển');
await shot(popup, '7-popup');
check('popup renders', true);

check('no page errors', pageErrors.length === 0, pageErrors.slice(0, 5).join(' | '));
await ctx.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} checks passed. Screenshots: ${OUT}`);
process.exit(failed ? 1 : 0);
