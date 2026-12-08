// All persisted state. chrome.storage.local only; nothing leaves the machine (spec §2 C6).

import { storage } from 'wxt/utils/storage';
import type { Hunt } from '@/core/hunt';
import { DEFAULT_THRESHOLDS, type RatingThresholds } from '@/core/rating';
import { DEFAULT_RULES, type CartItem, type OptimizerRules, type Shop, type Voucher } from '@/core/types';

export const SCHEMA_VERSION = 1;

export type ClockSource = 'akamai' | 'shopee-date' | 'local';

export interface ClockState {
  offsetMs: number;
  uncertaintyMs: number;
  rttMs: number;
  source: ClockSource;
  syncedAt: number;
  /** Cross-check against Shopee's HTTP Date header (1 s resolution). */
  shopeeCheck: 'agree' | 'disagree' | 'unavailable';
  shopeeOffsetMs?: number;
  error?: string;
}

export interface Settings {
  sound: boolean;
  flash: boolean;
  thresholds: RatingThresholds;
  /** Suggest a wishlist item when its effective cost ≤ this ratio of its price. */
  addItemMaxRatio: number;
  rules: OptimizerRules;
}

export const DEFAULT_SETTINGS: Settings = {
  sound: true,
  flash: true,
  thresholds: DEFAULT_THRESHOLDS,
  addItemMaxRatio: 0.7,
  rules: DEFAULT_RULES,
};

export interface OptimizerDraft {
  shops: Shop[];
  items: CartItem[];
  vouchers: Voucher[];
  wishlist: CartItem[];
}

export const EMPTY_DRAFT: OptimizerDraft = { shops: [], items: [], vouchers: [], wishlist: [] };

export const huntsItem = storage.defineItem<Hunt[]>('local:hunts', { fallback: [], version: SCHEMA_VERSION });
export const clockItem = storage.defineItem<ClockState | null>('local:clock', { fallback: null });
export const settingsItem = storage.defineItem<Settings>('local:settings', {
  fallback: DEFAULT_SETTINGS,
  version: SCHEMA_VERSION,
});
export const draftItem = storage.defineItem<OptimizerDraft>('local:optimizerDraft', {
  fallback: EMPTY_DRAFT,
  version: SCHEMA_VERSION,
});
export const overlayPosItem = storage.defineItem<{ x: number; y: number } | null>('local:overlayPos', {
  fallback: null,
});

/** Settings merged with defaults so older saved objects gain new fields. */
export function withDefaults(s: Partial<Settings> | null | undefined): Settings {
  return {
    ...DEFAULT_SETTINGS,
    ...s,
    thresholds: { ...DEFAULT_THRESHOLDS, ...s?.thresholds },
    rules: { ...DEFAULT_RULES, ...s?.rules },
  };
}

export async function updateHunt(id: string, patch: Partial<Hunt>): Promise<void> {
  const hunts = await huntsItem.getValue();
  await huntsItem.setValue(hunts.map((h) => (h.id === id ? { ...h, ...patch } : h)));
}

export interface Backup {
  app: 'shoppiii';
  schemaVersion: number;
  exportedAt: number;
  hunts: Hunt[];
  settings: Settings;
  draft: OptimizerDraft;
}

export async function exportBackup(): Promise<Backup> {
  return {
    app: 'shoppiii',
    schemaVersion: SCHEMA_VERSION,
    exportedAt: Date.now(),
    hunts: await huntsItem.getValue(),
    settings: withDefaults(await settingsItem.getValue()),
    draft: await draftItem.getValue(),
  };
}

export async function importBackup(raw: unknown): Promise<void> {
  const b = raw as Partial<Backup>;
  if (!b || b.app !== 'shoppiii' || typeof b.schemaVersion !== 'number') throw new Error('File không phải bản sao lưu Shoppiii.');
  if (b.schemaVersion > SCHEMA_VERSION) throw new Error('Bản sao lưu từ phiên bản mới hơn – hãy cập nhật Shoppiii.');
  if (Array.isArray(b.hunts)) await huntsItem.setValue(b.hunts);
  if (b.settings) await settingsItem.setValue(withDefaults(b.settings));
  if (b.draft) await draftItem.setValue({ ...EMPTY_DRAFT, ...b.draft });
}
