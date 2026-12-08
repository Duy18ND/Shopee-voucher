// Hunt-mode overlay (spec §6 F3). Display only: it never touches Shopee's own elements.
// All dynamic text is written with textContent (spec §11 rule 5).

import { formatClock, formatCountdown } from '@/core/clock';
import { LEAD, PHASE_LABEL, isShopeeUrl, phaseOf, type ActiveHunt, type HuntResult } from '@/core/hunt';
import { clockHealth } from '@/shared/clockSync';
import type { ClockState, Settings } from '@/shared/storage';
import { audioReady, beep, unlockAudio } from './audio';
import { OVERLAY_CSS } from './styles';

export interface OverlayDeps {
  serverNow(): number;
  clock(): ClockState | null;
  settings(): Settings;
  onResult(huntId: string, result: HuntResult): void;
  onMove(pos: { x: number; y: number }): void;
  initialPos: { x: number; y: number } | null;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

const BEEP_MARKS = [3000, 2000, 1000, 0];
const HEALTH_ICON = { ok: '🟢', warn: '🟡', bad: '🔴' } as const;

export class HuntOverlay {
  private readonly host = el('div');
  private readonly root: ShadowRoot;
  private readonly box = el('div', 'box hidden');
  private readonly phaseText = el('span', 'phase');
  private readonly soundBtn = el('button', 'icon-btn');
  private readonly minBtn = el('button', 'icon-btn', '–');
  private readonly closeBtn = el('button', 'icon-btn', '✕');
  private readonly body = el('div', 'body');
  private readonly name = el('div', 'name');
  private readonly badges = el('div', 'badges');
  private readonly target = el('div', 'target');
  private readonly clock = el('div', 'clock');
  private readonly count = el('div', 'count');
  private readonly sync = el('div', 'sync');
  private readonly tip = el('div', 'tip');
  private readonly result = el('div', 'result');
  private readonly clickInfo = el('div', 'click');

  private active?: ActiveHunt;
  private dismissedId?: string;
  private minimized = false;
  private raf = 0;
  private prevMs: number | undefined;
  private lastText = new WeakMap<HTMLElement, string>();

  constructor(private readonly deps: OverlayDeps) {
    this.host.id = 'shoppiii-overlay-host';
    this.host.style.cssText = 'all: initial; position: fixed; top: 0; left: 0; width: 0; height: 0; z-index: 2147483647;';
    this.root = this.host.attachShadow({ mode: 'open' });
    const style = el('style');
    style.textContent = OVERLAY_CSS;

    const head = el('div', 'head');
    head.append(el('span', 'brand', 'Shoppiii'), this.phaseText, this.soundBtn, this.minBtn, this.closeBtn);
    const wonBtn = el('button', 'won', '✅ Lấy được');
    const lostBtn = el('button', 'lost', '❌ Trượt');
    this.result.append(wonBtn, lostBtn);
    this.body.append(this.name, this.badges, this.target, this.sync, this.tip, this.result, this.clickInfo);
    this.box.append(head, this.clock, this.count, this.body);
    this.clock.style.padding = '0 12px';
    this.count.style.padding = '0 12px 6px';
    this.root.append(style, this.box);

    this.soundBtn.addEventListener('click', () => void unlockAudio().then(() => this.paint()));
    this.minBtn.addEventListener('click', () => {
      this.minimized = !this.minimized;
      this.paint();
    });
    this.closeBtn.addEventListener('click', () => {
      this.dismissedId = this.active?.hunt.id;
      this.setActive(undefined);
    });
    wonBtn.addEventListener('click', () => this.report('WON'));
    lostBtn.addEventListener('click', () => this.report('LOST'));
    this.enableDrag(head);
  }

  mount(): void {
    document.documentElement.append(this.host);
    const pos = this.deps.initialPos ?? { x: window.innerWidth - 320, y: 90 };
    this.place(pos.x, pos.y);
  }

  destroy(): void {
    cancelAnimationFrame(this.raf);
    this.host.remove();
  }

  /** Was this event inside the overlay (so it is not the user's click on Shopee)? */
  contains(event: Event): boolean {
    return event.composedPath().includes(this.host);
  }

  get current(): ActiveHunt | undefined {
    return this.active;
  }

  setActive(next: ActiveHunt | undefined): void {
    if (next && next.hunt.id === this.dismissedId) next = undefined;
    const changed = next?.hunt.id !== this.active?.hunt.id;
    this.active = next;
    if (changed) this.prevMs = undefined;
    if (!next) {
      this.box.classList.add('hidden');
      cancelAnimationFrame(this.raf);
      this.raf = 0;
      return;
    }
    this.box.classList.remove('hidden');
    if (!this.raf) this.loop();
  }

  private report(result: HuntResult): void {
    if (!this.active) return;
    this.deps.onResult(this.active.hunt.id, result);
    this.setActive(undefined);
  }

  private loop = () => {
    this.paint();
    this.raf = requestAnimationFrame(this.loop);
  };

  private setText(node: HTMLElement, text: string): void {
    if (this.lastText.get(node) === text) return;
    this.lastText.set(node, text);
    node.textContent = text;
  }

  private paint(): void {
    const a = this.active;
    if (!a) return;
    const settings = this.deps.settings();
    const now = this.deps.serverNow();
    const ms = a.hunt.at - now;
    const phase = phaseOf(ms);
    const h = a.hunt;

    // beeps on crossing 3-2-1-0
    if (settings.sound && this.prevMs !== undefined) {
      for (const mark of BEEP_MARKS) {
        if (this.prevMs > mark && ms <= mark) beep(mark === 0 ? 1320 : 880, mark === 0 ? 450 : 120);
      }
    }
    this.prevMs = ms;

    const tone = ms > 10_000 ? 't-white' : ms > 3_000 ? 't-amber' : ms > 0 ? 't-red' : 't-green';
    const flashing = settings.flash && ms <= 0 && ms > -LEAD.live;
    const cls = `box ${tone}${flashing ? ' flash' : ''}${this.minimized ? ' min' : ''}`;
    if (this.box.className !== cls) this.box.className = cls;
    this.body.classList.toggle('hidden', this.minimized);

    this.setText(this.phaseText, PHASE_LABEL[phase]);
    this.setText(this.soundBtn, !settings.sound ? '🔕' : audioReady() ? '🔊' : '🔇 Bật âm');
    this.soundBtn.title = audioReady() ? 'Âm thanh đang bật' : 'Bấm để cho phép âm thanh';
    this.setText(this.clock, formatClock(now));
    this.setText(this.count, ms > 0 ? `còn ${formatCountdown(ms).slice(1)}` : `đã mở ${formatCountdown(ms).slice(1)}`);
    if (this.minimized) return;

    this.setText(this.name, h.name);
    const badgeText = [
      h.raceType === 'A' ? '🅰️ Đua lưu mã' : '🅱️ Đua dùng mã',
      h.appOnly ? '📱 Mã trên app' : '',
      `Ưu tiên ${h.priority}`,
    ]
      .filter(Boolean)
      .join(' · ');
    this.setText(this.badges, badgeText);
    this.paintTarget(a);

    const clock = this.deps.clock();
    const health = clockHealth(clock);
    const syncText = clock
      ? clock.source === 'local'
        ? `${HEALTH_ICON.bad} Chưa đồng bộ giờ – đang dùng giờ máy`
        : `${HEALTH_ICON[health]} Đồng hồ ±${clock.uncertaintyMs}ms · ping ${clock.rttMs}ms${clock.shopeeCheck === 'disagree' ? ' · lệch với Shopee!' : ''}`
      : `${HEALTH_ICON.bad} Chưa đồng bộ giờ`;
    this.setText(this.sync, syncText);

    const [tipText, big] = this.tipFor(phase, ms);
    this.setText(this.tip, tipText);
    this.tip.classList.toggle('big', big);
    this.result.classList.toggle('hidden', ms > 0);
    this.setText(
      this.clickInfo,
      typeof h.clickOffsetMs === 'number'
        ? `Cú bấm đầu tiên của bạn: ${h.clickOffsetMs >= 0 ? '+' : ''}${(h.clickOffsetMs / 1000).toFixed(3)} giây so với giờ mở`
        : '',
    );
  }

  private paintTarget(a: ActiveHunt): void {
    const h = a.hunt;
    const key = `${h.id}|${a.onTargetPage}`;
    if (this.target.dataset.key === key) return;
    this.target.dataset.key = key;
    this.target.replaceChildren();
    if (h.appOnly) {
      this.target.className = 'target warn';
      this.target.textContent = '📱 Mã chỉ có trên app – bấm trên điện thoại, nhìn đồng hồ này.';
    } else if (a.onTargetPage) {
      this.target.className = 'target ok';
      this.target.textContent = '✓ Đang ở đúng trang của mã';
    } else if (isShopeeUrl(h.url)) {
      this.target.className = 'target warn';
      const link = el('a', '', 'Mở trang mã');
      link.href = h.url!;
      this.target.append('⚠️ Không phải trang của mã này · ', link);
    } else {
      this.target.className = 'target warn';
      this.target.textContent = 'Chưa có link trang mã – tự mở trang chứa mã.';
    }
  }

  private tipFor(phase: ReturnType<typeof phaseOf>, ms: number): [string, boolean] {
    const h = this.active!.hunt;
    const button = h.raceType === 'B' ? '"Đặt hàng"' : '"Lưu"';
    switch (phase) {
      case 'SCHEDULED':
      case 'ARMED':
      case 'PRECHECK':
        return ['Kiểm tra: đã đăng nhập Shopee · mạng ổn định · tắt tải xuống · cắm sạc.', false];
      case 'STAGING':
        return [h.appOnly ? 'Mở app Shopee tới đúng trang mã.' : 'Cuộn tới mã cần săn trên trang này.', false];
      case 'AIMING':
        return [
          h.raceType === 'B'
            ? 'Mở sẵn trang thanh toán, kiểm tra mã đã chọn. Đặt chuột lên nút "Đặt hàng".'
            : `Đặt chuột lên nút ${button}. Bấm theo đồng hồ, đừng chờ thấy nút đổi.`,
          false,
        ];
      case 'FINAL':
        return [`Chuẩn bị… bấm ${button} đúng 0.000`, true];
      case 'LIVE':
        if (ms > -1000) return [`BẤM ${button} NGAY!`, true];
        return [
          h.raceType === 'A' && !h.appOnly
            ? 'Nút vẫn ghi "Sắp mở"? → Bấm F5, rồi bấm "Lưu". Bấm đều tay 2–3 lần/giây, đừng spam.'
            : 'Bấm đều tay 2–3 lần/giây, đừng spam.',
          false,
        ];
      default:
        return ['Ghi lại kết quả để Shoppiii thống kê độ khó.', false];
    }
  }

  private place(x: number, y: number): void {
    const maxX = Math.max(0, window.innerWidth - 120);
    const maxY = Math.max(0, window.innerHeight - 60);
    this.box.style.left = `${Math.min(Math.max(0, x), maxX)}px`;
    this.box.style.top = `${Math.min(Math.max(0, y), maxY)}px`;
  }

  private enableDrag(handle: HTMLElement): void {
    let start: { px: number; py: number; x: number; y: number } | undefined;
    handle.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement).closest('button')) return;
      start = { px: e.clientX, py: e.clientY, x: this.box.offsetLeft, y: this.box.offsetTop };
      handle.setPointerCapture(e.pointerId);
    });
    handle.addEventListener('pointermove', (e) => {
      if (start) this.place(start.x + e.clientX - start.px, start.y + e.clientY - start.py);
    });
    handle.addEventListener('pointerup', () => {
      if (!start) return;
      start = undefined;
      this.deps.onMove({ x: this.box.offsetLeft, y: this.box.offsetTop });
    });
  }
}
