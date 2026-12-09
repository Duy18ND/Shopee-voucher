// Scrubs saved Shopee pages into test fixtures (SHOPPIII_SPEC.md §11 rule 4, task T02).
//
// Usage:
//   node scripts/scrub-fixture.mjs [--redact "Tên của bạn"] [--redact "địa chỉ..."] [rawDir] [outDir]
//   defaults: rawDir = tests/fixtures/raw, outDir = tests/fixtures/shopee
//
// Name raw files <page-type>-<state>.html, e.g. voucher-upcoming.html, cart-default.html.
// Keeps DOM structure, classes, ARIA and visible product/shop/voucher text.
// Removes scripts, styles, event handlers, embedded images, comments; replaces personal data with placeholders.
// Always review the "suspicious" list it prints; it reports instead of guessing.

import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseHTML } from 'linkedom';

const REMOVE_TAGS = ['script', 'noscript', 'style', 'link', 'iframe', 'object', 'embed', 'template', 'canvas', 'video', 'audio', 'source'];
const KEEP_META = new Set(['charset', 'viewport']);
const PLACEHOLDER_IMG = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';

const EMAIL = /[\w.+-]+@[\w-]+(\.[\w-]+)+/g;
// VN phone numbers: 0xxxxxxxxx / +84 xxx … (allow spaces, dots); masked ones like 0912****78 too.
const PHONE = /(?:\+?84|\b0)(?:[\s.-]?[\d*]){8,10}\b/g;
const LONG_DIGITS = /\d{9,}/g;
const TOKEN = /\b[A-Za-z0-9_-]{32,}\b/g;

/**
 * @param {string} html
 * @param {{ redact?: string[] }} [options]
 * @returns {{ html: string, placeholders: Record<string, string>, stats: Record<string, number> }}
 */
export function scrubHtml(html, options = {}) {
  const { document } = parseHTML(html);
  const stats = { removedElements: 0, removedAttributes: 0, replacedValues: 0 };
  /** @type {Map<string, string>} */
  const mapping = new Map();
  const counters = { ID: 0, EMAIL: 0, PHONE: 0, TOKEN: 0, REDACTED: 0 };
  const placeholderFor = (kind, value) => {
    const key = `${kind}:${value}`;
    if (!mapping.has(key)) mapping.set(key, `${kind}_${++counters[kind]}`);
    stats.replacedValues++;
    return mapping.get(key);
  };

  const redactions = (options.redact ?? []).map((s) => s.trim()).filter((s) => s.length >= 2);
  const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  /** Scrub one string (text node or attribute value). */
  const scrubText = (text) => {
    let out = text;
    for (const r of redactions) out = out.replace(new RegExp(escapeRe(r), 'gi'), () => placeholderFor('REDACTED', r.toLowerCase()));
    out = out.replace(EMAIL, (m) => placeholderFor('EMAIL', m.toLowerCase()));
    out = out.replace(PHONE, (m) => (/\d{3,}/.test(m) && !/[.,]\d{3}\b/.test(m) ? placeholderFor('PHONE', m.replace(/\D/g, '')) : m));
    out = out.replace(TOKEN, (m) => (/\d/.test(m) && /[A-Za-z]/.test(m) ? placeholderFor('TOKEN', m) : m));
    out = out.replace(LONG_DIGITS, (m) => placeholderFor('ID', m));
    return out;
  };

  for (const tag of REMOVE_TAGS) {
    for (const el of [...document.querySelectorAll(tag)]) {
      el.remove();
      stats.removedElements++;
    }
  }
  for (const meta of [...document.querySelectorAll('meta')]) {
    const keep = [...meta.attributes].some((a) => KEEP_META.has(a.name) || (a.name === 'name' && KEEP_META.has(a.value)));
    if (!keep) {
      meta.remove();
      stats.removedElements++;
    }
  }
  // Inline SVG markup is large and irrelevant: keep the element (layout), drop its children.
  for (const svg of document.querySelectorAll('svg')) svg.replaceChildren();

  for (const el of document.querySelectorAll('*')) {
    for (const attr of [...el.attributes]) {
      const name = attr.name.toLowerCase();
      const value = attr.value;
      const drop =
        name.startsWith('on') ||
        name === 'nonce' ||
        name === 'integrity' ||
        name === 'srcset' ||
        (name === 'style' && /url\(/i.test(value)) ||
        /^\s*(javascript|data):/i.test(value) && name !== 'src';
      if (drop) {
        el.removeAttribute(attr.name);
        stats.removedAttributes++;
        continue;
      }
      if (name === 'src' || name === 'poster') {
        el.setAttribute(attr.name, PLACEHOLDER_IMG);
        continue;
      }
      if (name === 'href' || name === 'action') {
        // keep path (page type), drop query/hash (tracking, session ids)
        try {
          const u = new URL(value, 'https://shopee.vn/');
          el.setAttribute(attr.name, scrubText(`${u.origin}${u.pathname}`));
        } catch {
          el.setAttribute(attr.name, '#');
        }
        continue;
      }
      const scrubbed = scrubText(value);
      if (scrubbed !== value) el.setAttribute(attr.name, scrubbed);
    }
  }

  // Text nodes (and comments, removed).
  const walker = document.createTreeWalker(document, 0x80 | 0x4); // SHOW_COMMENT | SHOW_TEXT
  const comments = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.nodeType === 8) comments.push(node);
    else if (node.nodeValue) {
      const scrubbed = scrubText(node.nodeValue);
      if (scrubbed !== node.nodeValue) node.nodeValue = scrubbed;
    }
  }
  for (const c of comments) c.remove();

  const placeholders = {};
  for (const [key, ph] of mapping) placeholders[ph] = key.split(':')[0];
  const doctype = /^\s*<!doctype/i.test(html) ? '<!doctype html>\n' : '';
  return { html: doctype + document.documentElement.outerHTML + '\n', placeholders, stats };
}

/** Lines that still look personal after scrubbing (report, never auto-fix). */
export function findSuspicious(html, extraTerms = []) {
  const hits = [];
  const lines = html.split('\n');
  const patterns = [
    [/\d{9,}/, '≥9 digits'],
    [/@/, '"@" character'],
    [/\b(\+?84|0)\d{2}[\s.]?\d{3}[\s.]?\d{3,4}\b/, 'phone-like'],
    ...extraTerms.filter(Boolean).map((t) => [new RegExp(t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), `term "${t}"`]),
  ];
  lines.forEach((line, i) => {
    for (const [re, why] of patterns) {
      const m = line.match(re);
      if (m) hits.push({ line: i + 1, why, excerpt: line.slice(Math.max(0, m.index - 40), m.index + 40).trim() });
    }
  });
  return hits;
}

function main(argv) {
  const redact = [];
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--redact') redact.push(argv[++i] ?? '');
    else positional.push(argv[i]);
  }
  const rawDir = positional[0] ?? 'tests/fixtures/raw';
  const outDir = positional[1] ?? 'tests/fixtures/shopee';
  mkdirSync(outDir, { recursive: true });
  const files = readdirSync(rawDir).filter((f) => /\.html?$/i.test(f));
  if (files.length === 0) {
    console.log(`No .html files in ${rawDir}. Save Shopee pages there (Ctrl+S → "Webpage, HTML only").`);
    return 1;
  }
  let suspiciousTotal = 0;
  for (const file of files) {
    const raw = readFileSync(path.join(rawDir, file), 'utf8');
    const { html, placeholders, stats } = scrubHtml(raw, { redact });
    const outName = file.replace(/\.htm$/i, '.html').toLowerCase().replace(/\s+/g, '-');
    writeFileSync(path.join(outDir, outName), html);
    const suspicious = findSuspicious(html, redact);
    suspiciousTotal += suspicious.length;
    console.log(
      `${file} → ${outName}  (${(raw.length / 1024).toFixed(0)} KB → ${(html.length / 1024).toFixed(0)} KB, ` +
        `removed ${stats.removedElements} elements / ${stats.removedAttributes} attributes, ` +
        `${Object.keys(placeholders).length} placeholders)`,
    );
    for (const s of suspicious.slice(0, 20)) console.log(`   ⚠ line ${s.line} ${s.why}: …${s.excerpt}…`);
    if (suspicious.length > 20) console.log(`   … ${suspicious.length - 20} more`);
  }
  console.log(suspiciousTotal ? `\n${suspiciousTotal} suspicious spots – review them before committing.` : '\nNo suspicious spots found.');
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  process.exitCode = main(process.argv.slice(2));
}
