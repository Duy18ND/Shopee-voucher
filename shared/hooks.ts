import { useEffect, useState } from 'react';
import type { WxtStorageItem } from 'wxt/utils/storage';
import { clockItem, type ClockState } from './storage';

/** Live value of a storage item (undefined until loaded). */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export function useStorageItem<T, M extends Record<string, unknown> = {}>(item: WxtStorageItem<T, M>): T | undefined {
  const [value, setValue] = useState<T>();
  useEffect(() => {
    let alive = true;
    void item.getValue().then((v) => alive && setValue(v));
    const unwatch = item.watch((v) => setValue(v));
    return () => {
      alive = false;
      unwatch();
    };
  }, [item]);
  return value;
}

/** Server time ticking every `intervalMs`. */
export function useServerNow(intervalMs = 1000): { now: number; clock: ClockState | null | undefined } {
  const clock = useStorageItem(clockItem);
  const [local, setLocal] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setLocal(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return { now: local + (clock?.offsetMs ?? 0), clock };
}

export function newId(prefix = ''): string {
  return `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}
