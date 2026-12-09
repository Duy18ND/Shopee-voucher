// iCalendar export (RFC 5545) for hunts and plan steps. On iPhone the Calendar app is the only reliable way
// to be woken up at T-5 min: a home-screen web app cannot run timers or schedule notifications in the
// background (docs/design-sync.md §2).

import type { PhoneBundle } from './bundle';

export interface IcsEvent {
  uid: string;
  start: number;
  durationMin: number;
  title: string;
  description?: string;
  url?: string;
  /** Alarms, in minutes before the start (0 = at the start). */
  alarmsMin: number[];
}

const pad = (n: number) => String(n).padStart(2, '0');

/** 20261211T170000Z */
export function icsDate(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
}

/** TEXT escaping (RFC 5545 §3.3.11). */
export function icsText(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** Fold lines longer than 75 octets (UTF-8) without splitting a character (§3.1). */
export function foldLine(line: string): string {
  const enc = new TextEncoder();
  const out: string[] = [];
  let current = '';
  let bytes = 0;
  for (const ch of line) {
    const size = enc.encode(ch).length;
    const limit = out.length === 0 ? 75 : 74; // continuation lines start with a space
    if (bytes + size > limit) {
      out.push(current);
      current = '';
      bytes = 0;
    }
    current += ch;
    bytes += size;
  }
  out.push(current);
  return out.join('\r\n ');
}

export function buildIcs(events: IcsEvent[], now: number): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Shoppiii//Tro ly san ma//VI', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
  for (const e of events) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${e.uid}@shoppiii`,
      `DTSTAMP:${icsDate(now)}`,
      `DTSTART:${icsDate(e.start)}`,
      `DURATION:PT${Math.max(1, Math.round(e.durationMin))}M`,
      `SUMMARY:${icsText(e.title)}`,
    );
    if (e.description) lines.push(`DESCRIPTION:${icsText(e.description)}`);
    if (e.url) lines.push(`URL:${e.url}`);
    for (const m of [...new Set(e.alarmsMin)].sort((a, b) => b - a)) {
      lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(e.title)}`, `TRIGGER:${m > 0 ? `-PT${m}M` : 'PT0S'}`, 'END:VALARM');
    }
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join('\r\n') + '\r\n';
}

/** Hunts with alarms at T-5 and T-1 min; plan checks and orders with an alarm at their time. */
export function bundleEvents(bundle: PhoneBundle, now: number): IcsEvent[] {
  const events: IcsEvent[] = bundle.hunts
    .filter((h) => h.at > now)
    .map((h) => ({
      uid: `hunt-${h.id}-${h.at}`,
      start: h.at,
      durationMin: 5,
      title: `🎯 Săn ${h.name}${h.appOnly ? ' (app)' : ''}`,
      description: [
        h.appOnly ? 'Mở app Shopee, vào trang mã, tự bấm Lưu đúng giờ.' : 'Săn trên máy tính (Shoppiii mở trang lúc T-60 giây).',
        'Shoppiii không tự bấm – bạn bấm.',
      ].join('\n'),
      url: h.url,
      alarmsMin: [5, 1],
    }));
  for (const e of bundle.timeline) {
    if (e.kind === 'HUNT' || e.at <= now) continue;
    events.push({
      uid: `plan-${e.kind.toLowerCase()}-${e.at}`,
      start: e.at,
      durationMin: e.kind === 'CHECKOUT' ? 2 : 5,
      title: `${e.kind === 'CHECKOUT' ? '🛒' : '✅'} ${e.text}`,
      alarmsMin: [0],
    });
  }
  return events.sort((a, b) => a.start - b.start);
}
