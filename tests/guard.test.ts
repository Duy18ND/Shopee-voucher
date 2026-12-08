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

  it('manifest requests only the allowed permissions', () => {
    const manifest = JSON.parse(readFileSync(join(OUT, 'manifest.json'), 'utf8')) as {
      permissions?: string[];
      host_permissions?: string[];
    };
    expect([...(manifest.permissions ?? [])].sort()).toEqual(['alarms', 'notifications', 'sidePanel', 'storage']);
    expect([...(manifest.host_permissions ?? [])].sort()).toEqual(['*://*.shopee.vn/*', 'https://time.akamai.com/*']);
  });
});
