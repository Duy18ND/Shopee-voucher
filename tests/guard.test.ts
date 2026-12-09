// Build-output guard for SHOPPIII_SPEC.md §2. Scans what actually ships, not just the source.
// Run after `npm run build` (npm run verify does both).

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const OUT = '.output/chrome-mv3';

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? files(p) : [p];
  });
}

/** Patterns that would mean the extension acts on Shopee for the user. */
const FORBIDDEN: [RegExp, string][] = [
  [/\.click\(\)/, 'programmatic click (C1)'],
  [/\b(requestSubmit)\(/, 'form submit (C1)'],
  [/\.submit\(\)/, 'form submit (C1)'],
  [/new (MouseEvent|PointerEvent|KeyboardEvent|InputEvent|TouchEvent)\(/, 'simulated input (C2)'],
  [/location\.reload\(/, 'page reload (C4)'],
  [/\.reload\(/, 'reload (C4)'],
  [/document\.cookie/, 'cookie access (C5)'],
  [/chrome\.cookies|browser\.cookies/, 'cookie API (C5)'],
  [/\beval\(/, 'eval (C7)'],
];

const built = existsSync(OUT);

describe.skipIf(!built)('build output guard (spec §2)', () => {
  const contentScripts = built ? files(join(OUT, 'content-scripts')).filter((f) => f.endsWith('.js')) : [];
  const background = join(OUT, 'background.js');

  it('content scripts exist', () => expect(contentScripts.length).toBeGreaterThan(0));

  for (const target of [...contentScripts, background]) {
    it(`${target} contains no forbidden behaviour`, () => {
      const code = readFileSync(target, 'utf8');
      for (const [pattern, why] of FORBIDDEN) expect(code, why).not.toMatch(pattern);
    });
  }

  // Extension pages (side panel, workers, trainer, popup) cannot touch Shopee pages without the scripting API,
  // so for them it is enough to ban that API, cookies and eval everywhere in the build.
  const everyBundle = built ? files(OUT).filter((f) => f.endsWith('.js')) : [];
  it('no bundle uses the scripting / cookies API or eval', () => {
    expect(everyBundle.length).toBeGreaterThan(3);
    for (const target of everyBundle) {
      const code = readFileSync(target, 'utf8');
      expect(code, `${target}: scripting API`).not.toMatch(/(chrome|browser)\.scripting|executeScript\(/);
      expect(code, `${target}: cookies`).not.toMatch(/document\.cookie|(chrome|browser)\.cookies/);
      expect(code, `${target}: eval`).not.toMatch(/\beval\(|new Function\(/);
    }
  });

  it('manifest requests only the allowed permissions', () => {
    const manifest = JSON.parse(readFileSync(join(OUT, 'manifest.json'), 'utf8')) as {
      permissions?: string[];
      host_permissions?: string[];
    };
    expect([...(manifest.permissions ?? [])].sort()).toEqual(['alarms', 'notifications', 'sidePanel', 'storage']);
    expect([...(manifest.host_permissions ?? [])].sort()).toEqual(['*://*.shopee.vn/*', 'https://time.akamai.com/*']);
  });
});

// The iPhone web app (T31) runs on its own origin and never loads Shopee pages, so the risks are
// cookies, eval, simulated input and talking to hosts other than the time source. Run after `npm run build:pwa`.
const PWA = 'pwa/dist';
const pwaBuilt = existsSync(PWA);

describe.skipIf(!pwaBuilt)('PWA build guard (spec §2)', () => {
  const scripts = pwaBuilt ? files(PWA).filter((f) => f.endsWith('.js')) : [];

  it('ships the app, its worker and the service worker', () => {
    expect(scripts.some((f) => f.endsWith('sw.js'))).toBe(true);
    expect(scripts.length).toBeGreaterThanOrEqual(3);
  });

  it('no script touches cookies, uses eval or simulates input', () => {
    for (const target of scripts) {
      const code = readFileSync(target, 'utf8');
      expect(code, `${target}: cookies`).not.toMatch(/document\.cookie|(chrome|browser)\.cookies/);
      expect(code, `${target}: eval`).not.toMatch(/\beval\(|new Function\(/);
      expect(code, `${target}: click`).not.toMatch(/\.click\(\)/);
      expect(code, `${target}: simulated input`).not.toMatch(/new (MouseEvent|PointerEvent|KeyboardEvent|InputEvent|TouchEvent)\(/);
      expect(code, `${target}: reload`).not.toMatch(/\.reload\(/);
    }
  });

  it('the only remote host it contacts is the time source', () => {
    const hosts = new Set<string>();
    for (const target of scripts) {
      for (const m of readFileSync(target, 'utf8').matchAll(/https?:\/\/([a-z0-9.-]+)/gi)) hosts.add(m[1]!.toLowerCase());
    }
    // w3.org: SVG/XML namespaces; react.dev: links in React error messages. Neither is fetched.
    expect([...hosts].filter((h) => !['www.w3.org', 'react.dev'].includes(h)).sort()).toEqual(['time.akamai.com']);
  });

  it('index.html loads only bundled, relative scripts', () => {
    const html = readFileSync(join(PWA, 'index.html'), 'utf8');
    const srcs = [...html.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)].map((m) => m[1]!);
    expect(srcs.length).toBeGreaterThan(0);
    for (const src of srcs) expect(src).toMatch(/^\.\/assets\//);
  });
});
