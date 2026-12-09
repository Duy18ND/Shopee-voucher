// Phone-side storage: localStorage only, on this device. Nothing is sent anywhere (spec §2 C6).

import { useCallback, useEffect, useState } from 'react';
import type { Voucher } from '@/core/types';

export type PhoneResult = 'WON' | 'LOST';

export interface PhoneClock {
  offsetMs: number;
  uncertaintyMs: number;
  source: 'akamai' | 'date-header' | 'local';
  syncedAt: number;
}

export interface Selection {
  /** Item and voucher ids switched off in the phone optimizer. */
  offItems: string[];
  offVouchers: string[];
}

const PREFIX = 'shoppiii.';

export const KEYS = {
  bundle: 'bundle',
  results: 'results',
  clock: 'clock',
  extraVouchers: 'extraVouchers',
  selection: 'selection',
} as const;

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  try {
    if (value === undefined || value === null) localStorage.removeItem(PREFIX + key);
    else localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    /* storage full or disabled: the app still works for this session */
  }
}

/** useState backed by localStorage; also follows changes made in another tab. */
export function useStored<T>(key: string, fallback: T): [T, (next: T | ((prev: T) => T)) => void] {
  const [value, setValue] = useState<T>(() => read(key, fallback));
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === PREFIX + key) setValue(read(key, fallback));
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fallback is a constant per call site
  }, [key]);
  const set = useCallback(
    (next: T | ((prev: T) => T)) =>
      setValue((prev) => {
        const resolved = typeof next === 'function' ? (next as (p: T) => T)(prev) : next;
        write(key, resolved);
        return resolved;
      }),
    [key],
  );
  return [value, set];
}

export const resultKey = (h: { id: string; at: number }) => `${h.id}@${h.at}`;

export type Results = Record<string, PhoneResult>;
export type ExtraVouchers = Voucher[];

export function clearAll(): void {
  for (const key of Object.values(KEYS)) write(key, null);
}
