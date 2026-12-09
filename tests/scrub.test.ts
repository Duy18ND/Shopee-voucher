import { describe, expect, it } from 'vitest';
import { findSuspicious, scrubHtml } from '../scripts/scrub-fixture.mjs';

const SAMPLE = `<!DOCTYPE html><html><head>
<meta charset="utf-8"><meta name="csrf-token" content="abc"><script>window.__STATE__={"userid":123456789012}</script>
<style>.x{color:red}</style><link rel="stylesheet" href="/a.css"></head>
<body onload="track()">
<!-- build 2026-12-08 -->
<header><a href="https://shopee.vn/user/account?uid=987654321098&token=xyz" aria-label="Tài khoản">nguyen.van.a</a>
<img src="https://cf.shopee.vn/avatar.jpg" srcset="a 1x, b 2x" alt="avatar"></header>
<div class="voucher-card _a1B2c" role="listitem" data-id="1234567890123">
  <div class="title">Giảm 12% Giảm tối đa ₫70k</div><div>Đơn Tối Thiểu ₫500k</div>
  <div class="price">₫1.250.000</div>
  <button class="btn" onclick="save()" aria-label="Lưu">Lưu</button>
</div>
<p>Giao đến: Nguyễn Văn A, 0912 345 678, nva@gmail.com, 12 Đường ABC</p>
<p>Mã đơn hàng 250101ABCD1234567890EF</p>
<svg viewBox="0 0 10 10"><path d="M0 0L10 10"/></svg>
</body></html>`;

describe('scrubHtml', () => {
  const { html, placeholders } = scrubHtml(SAMPLE, { redact: ['nguyen.van.a', 'Nguyễn Văn A', '12 Đường ABC'] });

  it('removes scripts, styles, links, comments, handlers and non-essential meta', () => {
    expect(html).not.toMatch(/<script|<style|<link|<!--|onclick|onload|csrf-token|__STATE__/i);
    expect(html).toContain('<meta charset="utf-8">');
  });

  it('keeps structure, classes, ARIA and voucher/price text', () => {
    expect(html).toContain('class="voucher-card _a1B2c"');
    expect(html).toContain('role="listitem"');
    expect(html).toContain('aria-label="Lưu"');
    expect(html).toContain('Giảm 12% Giảm tối đa ₫70k');
    expect(html).toContain('Đơn Tối Thiểu ₫500k');
    expect(html).toContain('₫1.250.000');
  });

  it('replaces personal data with placeholders', () => {
    expect(html).not.toMatch(/nguyen\.van\.a|Nguyễn Văn A|12 Đường ABC|0912|nva@gmail|987654321098|1234567890123/);
    expect(html).toMatch(/REDACTED_\d/);
    expect(html).toMatch(/EMAIL_\d/);
    expect(html).toMatch(/PHONE_\d/);
    expect(html).toMatch(/ID_\d/);
    expect(Object.values(placeholders)).toEqual(expect.arrayContaining(['REDACTED', 'EMAIL', 'PHONE', 'ID']));
  });

  it('drops query strings, image sources and svg internals', () => {
    expect(html).toContain('href="https://shopee.vn/user/account"');
    expect(html).not.toContain('cf.shopee.vn/avatar.jpg');
    expect(html).not.toContain('srcset');
    expect(html).not.toContain('<path');
  });

  it('leaves nothing suspicious in the sample', () => {
    expect(findSuspicious(html, ['nguyen.van.a'])).toEqual([]);
  });

  it('flags leftovers instead of guessing', () => {
    expect(findSuspicious('<p>contact me at a@b</p>\n<p>id 1234567890</p>').map((h) => h.why)).toEqual(['"@" character', '≥9 digits']);
  });
});
