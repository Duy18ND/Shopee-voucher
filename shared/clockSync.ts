// Clock sync (spec §6 F1). At most 6 requests to the time source + 1 HEAD to shopee.vn per sync.
// Requests carry no user data and no credentials.

import { estimatesAgree } from '@/core/clock';
import { clockItem, type ClockState } from './storage';
import { akamaiEstimate, dateHeaderEstimate } from './timeSource';

const SHOPEE_ORIGIN = 'https://shopee.vn/';

export async function syncClock(): Promise<ClockState> {
  const precise = await akamaiEstimate();
  const shopee = await dateHeaderEstimate(SHOPEE_ORIGIN);
  const syncedAt = Date.now();

  let state: ClockState;
  if (precise) {
    state = {
      offsetMs: precise.offsetMs,
      uncertaintyMs: precise.uncertaintyMs,
      rttMs: precise.rttMs,
      source: 'akamai',
      syncedAt,
      shopeeCheck: shopee ? (estimatesAgree(precise, shopee) ? 'agree' : 'disagree') : 'unavailable',
      shopeeOffsetMs: shopee?.offsetMs,
    };
  } else if (shopee) {
    state = {
      offsetMs: shopee.offsetMs,
      uncertaintyMs: shopee.uncertaintyMs,
      rttMs: shopee.rttMs,
      source: 'shopee-date',
      syncedAt,
      shopeeCheck: 'agree',
      shopeeOffsetMs: shopee.offsetMs,
      error: 'Không lấy được giờ chuẩn – dùng header Date của Shopee (sai số khoảng ±0,5 giây).',
    };
  } else {
    state = {
      offsetMs: 0,
      uncertaintyMs: 99_999, // storage is JSON: no Infinity
      rttMs: 0,
      source: 'local',
      syncedAt,
      shopeeCheck: 'unavailable',
      error: 'Không đồng bộ được – đang dùng đồng hồ máy. Kiểm tra mạng rồi bấm Đồng bộ lại.',
    };
  }
  await clockItem.setValue(state);
  return state;
}

/** 🟢 / 🟡 / 🔴 health of a clock state (spec F4). */
export function clockHealth(c: ClockState | null, now = Date.now()): 'ok' | 'warn' | 'bad' {
  if (!c || c.source === 'local') return 'bad';
  if (c.shopeeCheck === 'disagree') return 'bad';
  if (c.uncertaintyMs > 100 || now - c.syncedAt > 6 * 3_600_000) return 'warn';
  return 'ok';
}
