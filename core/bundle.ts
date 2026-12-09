// PC → iPhone hand-off bundle (docs/design-sync.md, option (a)).
// One-way, device to device: QR codes shown on the PC and scanned inside the PWA, or a file.
// The bundle carries tool data only: never cookies, tokens, passwords or Shopee page content (spec §2 C5).

import { isShopeeUrl, type Hunt } from './hunt';
import type { TimelineKind } from './plan';
import { DEFAULT_RULES, type CartItem, type Discount, type OptimizerRules, type Shop, type Voucher, type VoucherType } from './types';

export const BUNDLE_VERSION = 1;
export const QR_PREFIX = 'SHP1';
/** Characters of encoded data per QR code; keeps codes scannable from a monitor. */
export const QR_CHUNK = 700;

export type PhoneHunt = Pick<Hunt, 'id' | 'name' | 'at' | 'priority' | 'raceType' | 'appOnly' | 'url' | 'kind' | 'valueK'>;

export interface PhoneTimelineEntry {
  at: number;
  kind: TimelineKind;
  text: string;
  optional?: boolean;
}

export interface PhoneDraft {
  shops: Shop[];
  items: CartItem[];
  vouchers: Voucher[];
  paymentMethods?: string[];
  coins?: number;
  rules?: Partial<OptimizerRules>;
}

export interface PhoneBundle {
  v: typeof BUNDLE_VERSION;
  createdAt: number;
  name: string;
  saleAt?: number;
  hunts: PhoneHunt[];
  timeline: PhoneTimelineEntry[];
  draft?: PhoneDraft;
}

export function toPhoneHunt(h: Hunt): PhoneHunt {
  return {
    id: h.id,
    name: h.name,
    at: h.at,
    priority: h.priority,
    raceType: h.raceType,
    appOnly: h.appOnly,
    url: isShopeeUrl(h.url) ? h.url : undefined,
    kind: h.kind,
    valueK: h.valueK,
  };
}

// ---------- encoding: JSON → deflate-raw → base64url ----------

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(stream));
  return new Uint8Array(await out.arrayBuffer());
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text: string): Uint8Array {
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

export async function encodeBundle(bundle: PhoneBundle): Promise<string> {
  return toBase64Url(await pipe(new TextEncoder().encode(JSON.stringify(bundle)), new CompressionStream('deflate-raw')));
}

export class BundleError extends Error {}

export async function decodeBundle(encoded: string): Promise<PhoneBundle> {
  let raw: unknown;
  try {
    const bytes = await pipe(fromBase64Url(encoded.trim()), new DecompressionStream('deflate-raw'));
    raw = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new BundleError('Dữ liệu không đọc được – hãy quét lại hoặc tạo mã mới trên máy tính.');
  }
  return validateBundle(raw);
}

const str = (x: unknown, max = 200) => (typeof x === 'string' ? x.slice(0, max) : '');
const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : undefined);

/** Defensive parse: unknown fields are dropped, URLs must be shopee.vn. */
export function validateBundle(raw: unknown): PhoneBundle {
  const b = raw as Partial<PhoneBundle> | null;
  if (!b || typeof b !== 'object' || b.v !== BUNDLE_VERSION || !Array.isArray(b.hunts) || !Array.isArray(b.timeline)) {
    throw new BundleError('Không phải dữ liệu Shoppiii (hoặc khác phiên bản) – hãy cập nhật cả hai bên.');
  }
  const hunts: PhoneHunt[] = b.hunts
    .filter((h) => h && typeof h === 'object' && num(h.at) !== undefined)
    .map((h) => ({
      id: str(h.id, 40) || `h${h.at}`,
      name: str(h.name) || 'Mã',
      at: h.at,
      priority: h.priority === 1 || h.priority === 3 ? h.priority : 2,
      raceType: h.raceType === 'B' ? 'B' : 'A',
      appOnly: h.appOnly === true,
      url: isShopeeUrl(h.url) ? h.url : undefined,
      kind: h.kind,
      valueK: num(h.valueK),
    }));
  const kinds: TimelineKind[] = ['PRECHECK', 'HUNT', 'CHECKOUT'];
  const timeline: PhoneTimelineEntry[] = b.timeline
    .filter((e) => e && num(e.at) !== undefined && kinds.includes(e.kind))
    .map((e) => ({ at: e.at, kind: e.kind, text: str(e.text, 400), optional: e.optional === true || undefined }));
  const d = b.draft;
  const draft = d && Array.isArray(d.shops) && Array.isArray(d.items) && Array.isArray(d.vouchers) ? validateDraft(d) : undefined;
  return {
    v: BUNDLE_VERSION,
    createdAt: num(b.createdAt) ?? 0,
    name: str(b.name) || 'Kế hoạch',
    saleAt: num(b.saleAt),
    hunts,
    timeline,
    draft,
  };
}

const nonNeg = (x: unknown) => Math.max(0, Math.round(num(x) ?? 0));
const VOUCHER_TYPES: VoucherType[] = ['SHOP', 'SHOPEE', 'FREESHIP', 'PAYMENT'];
const strList = (x: unknown) => (Array.isArray(x) ? x.filter((s): s is string => typeof s === 'string').map((s) => s.slice(0, 60)) : undefined);

function validateDiscount(x: unknown): Discount | undefined {
  const d = x as Partial<{ kind: string; value: unknown; pct: unknown; cap: unknown }> | null;
  if (!d || typeof d !== 'object') return undefined;
  if (d.kind === 'AMOUNT') return { kind: 'AMOUNT', value: nonNeg(d.value) };
  const pct = num(d.pct);
  if (d.kind === 'PERCENT' && pct !== undefined && pct > 0 && pct <= 100) {
    const cap = num(d.cap);
    return { kind: 'PERCENT', pct, cap: cap !== undefined && cap > 0 ? Math.round(cap) : undefined };
  }
  return undefined;
}

/** Keeps only well-formed shops, items and vouchers, so a damaged file cannot break the optimizer. */
function validateDraft(d: PhoneDraft): PhoneDraft {
  const shops: Shop[] = d.shops
    .filter((s) => s && typeof s.id === 'string')
    .map((s) => ({ id: str(s.id, 60), name: str(s.name) || s.id, shippingFee: nonNeg(s.shippingFee) }));
  const shopIds = new Set(shops.map((s) => s.id));
  const items: CartItem[] = d.items
    .filter((i) => i && typeof i.id === 'string' && shopIds.has(i.shopId))
    .map((i) => ({
      id: str(i.id, 60),
      name: str(i.name) || 'Món',
      shopId: i.shopId,
      price: nonNeg(i.price),
      qty: Math.max(1, nonNeg(i.qty)),
      category: str(i.category, 60) || undefined,
    }));
  const vouchers: Voucher[] = [];
  for (const v of d.vouchers) {
    const discount = v && validateDiscount(v.discount);
    if (!discount || typeof v.id !== 'string' || !VOUCHER_TYPES.includes(v.type)) continue;
    if (v.type === 'SHOP' && !shopIds.has(v.shopId ?? '')) continue;
    vouchers.push({
      id: str(v.id, 60),
      name: str(v.name) || v.id,
      type: v.type,
      shopId: v.type === 'SHOP' ? v.shopId : undefined,
      discount,
      minSpend: nonNeg(v.minSpend),
      categories: strList(v.categories),
      cashback: v.cashback === true || undefined,
      paymentMethod: v.type === 'PAYMENT' ? str(v.paymentMethod, 60) || undefined : undefined,
    });
  }
  const rules: Partial<OptimizerRules> = {};
  if (d.rules && typeof d.rules === 'object') {
    for (const key of Object.keys(DEFAULT_RULES) as (keyof OptimizerRules)[]) {
      const value = d.rules[key];
      if (typeof value === typeof DEFAULT_RULES[key] && (typeof value !== 'number' || Number.isFinite(value))) {
        (rules as Record<string, unknown>)[key] = value;
      }
    }
  }
  return { shops, items, vouchers, paymentMethods: strList(d.paymentMethods), coins: num(d.coins), rules };
}

// ---------- QR parts: "SHP1:<id>:<i>/<n>:<data>" ----------

/** Short id tying the parts of one bundle together (FNV-1a, base36). */
export function bundleId(encoded: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < encoded.length; i++) h = Math.imul(h ^ encoded.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(36).padStart(4, '0').slice(-4);
}

export function splitForQr(encoded: string, chunk = QR_CHUNK): string[] {
  const id = bundleId(encoded);
  const n = Math.max(1, Math.ceil(encoded.length / chunk));
  return Array.from({ length: n }, (_, i) => `${QR_PREFIX}:${id}:${i + 1}/${n}:${encoded.slice(i * chunk, (i + 1) * chunk)}`);
}

export interface QrPart {
  id: string;
  index: number;
  total: number;
  data: string;
}

export function parseQrPart(text: string): QrPart | undefined {
  const m = /^SHP1:([0-9a-z]{4}):(\d+)\/(\d+):([A-Za-z0-9_-]*)$/.exec(text.trim());
  if (!m) return undefined;
  const index = Number(m[2]);
  const total = Number(m[3]);
  if (index < 1 || index > total || total > 50) return undefined;
  return { id: m[1]!, index, total, data: m[4]! };
}

/** Collects scanned parts; returns the full encoded bundle once every part of one bundle is in. */
export class QrCollector {
  private id?: string;
  private parts = new Map<number, string>();
  private total = 0;

  add(text: string): { complete?: string; have: number; total: number; newBundle: boolean } {
    const part = parseQrPart(text);
    if (!part) throw new BundleError('Mã QR này không phải của Shoppiii.');
    const newBundle = part.id !== this.id;
    if (newBundle) {
      this.id = part.id;
      this.parts.clear();
      this.total = part.total;
    }
    this.parts.set(part.index, part.data);
    const have = this.parts.size;
    if (have < this.total) return { have, total: this.total, newBundle };
    const encoded = Array.from({ length: this.total }, (_, i) => this.parts.get(i + 1)!).join('');
    if (bundleId(encoded) !== this.id) throw new BundleError('Các mã QR không khớp nhau – hãy quét lại từ đầu.');
    return { complete: encoded, have, total: this.total, newBundle };
  }

  get progress() {
    return { have: this.parts.size, total: this.total };
  }
}
