// Reflex trainer page (spec F13). Extension-internal page; never touches Shopee.
// The user clicks a fake button; we measure the click time vs T-0 on the synced clock.

import '@/assets/ui.css';
import './trainer.css';
import { formatClock, formatCountdown } from '@/core/clock';
import {
  VERDICT_TEXT,
  addAttempt,
  nextRoundT0,
  summarizeAttempts,
  verdict,
  type TrainerAttempt,
  type TrainerMode,
} from '@/core/trainer';
import { beep, unlockAudio } from '@/overlay/audio';
import { clockHealth } from '@/shared/clockSync';
import { clockItem, trainerItem, type ClockState } from '@/shared/storage';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const clockEl = $('clock');
const syncEl = $('sync');
const countEl = $('count');
const fake = $<HTMLButtonElement>('fake');
const resultEl = $('result');
const startBtn = $<HTMLButtonElement>('start');
const summaryEl = $('summary');
const historyEl = $('history');
const soundBox = $<HTMLInputElement>('sound');

let clock: ClockState | null = await clockItem.getValue();
clockItem.watch((v) => (clock = v));
const serverNow = () => Date.now() + (clock?.offsetMs ?? 0);

interface Round {
  t0: number;
  mode: TrainerMode;
  open: boolean;
  /** NEEDS_F5 mode: the user pressed F5 after T-0. */
  refreshed: boolean;
  done: boolean;
  prevMs?: number;
}
let round: Round | undefined;

const mode = (): TrainerMode =>
  (document.querySelector<HTMLInputElement>('input[name="mode"]:checked')?.value as TrainerMode) ?? 'AUTO';

function setFake(open: boolean) {
  fake.disabled = !round || round.done;
  fake.textContent = open ? 'Lưu' : 'Sắp mở';
  fake.classList.toggle('open', open);
}

startBtn.addEventListener('click', async () => {
  await unlockAudio();
  round = { t0: nextRoundT0(serverNow()), mode: mode(), open: false, refreshed: false, done: false };
  resultEl.textContent = '';
  resultEl.className = 'result';
  startBtn.disabled = true;
  setFake(false);
});

fake.addEventListener('pointerdown', () => void record());

document.addEventListener('keydown', (e) => {
  // In "needs F5" mode the F5 key is the user's simulated reload. This is our own page.
  if (e.key !== 'F5' || !round || round.done) return;
  e.preventDefault();
  if (round.mode === 'NEEDS_F5' && serverNow() >= round.t0) {
    round.refreshed = true;
    round.open = true;
    setFake(true);
  }
});

async function record() {
  if (!round || round.done) return;
  const offsetMs = serverNow() - round.t0;
  // In "needs F5" mode, clicking the still-closed button after T-0 does nothing (like Shopee).
  if (round.mode === 'NEEDS_F5' && offsetMs >= 0 && !round.refreshed) {
    resultEl.textContent = 'Nút vẫn "Sắp mở" – bấm F5 trước!';
    resultEl.className = 'result warn';
    return;
  }
  round.done = true;
  const attempt: TrainerAttempt = { at: Date.now(), mode: round.mode, offsetMs };
  const v = verdict(offsetMs);
  resultEl.textContent = `${VERDICT_TEXT[v]} · ${offsetMs >= 0 ? '+' : ''}${(offsetMs / 1000).toFixed(3)} giây`;
  resultEl.className = `result ${v.toLowerCase()}`;
  startBtn.disabled = false;
  setFake(round.open);
  await trainerItem.setValue(addAttempt(await trainerItem.getValue(), attempt));
}

function renderHistory(list: TrainerAttempt[]) {
  const s = summarizeAttempts(list);
  summaryEl.textContent = s.count
    ? `Trung bình ${s.avgMs !== undefined ? `+${(s.avgMs / 1000).toFixed(3)} giây` : '—'} · tốt nhất ${
        s.bestMs !== undefined ? `+${(s.bestMs / 1000).toFixed(3)} giây` : '—'
      } · bấm sớm ${Math.round(s.earlyRate * 100)}%`
    : 'Chưa có lần luyện tập nào.';
  historyEl.replaceChildren(
    ...list.slice(0, 10).map((a) => {
      const tr = document.createElement('tr');
      const cells = [
        new Date(a.at).toLocaleTimeString('vi-VN'),
        a.mode === 'AUTO' ? 'Tự đổi' : 'Cần F5',
        `${a.offsetMs >= 0 ? '+' : ''}${(a.offsetMs / 1000).toFixed(3)}s`,
        VERDICT_TEXT[verdict(a.offsetMs)].split(' – ')[0]!,
      ];
      for (const text of cells) {
        const td = document.createElement('td');
        td.textContent = text;
        tr.append(td);
      }
      return tr;
    }),
  );
}
renderHistory(await trainerItem.getValue());
trainerItem.watch((v) => renderHistory(v ?? []));
$('clear').addEventListener('click', () => {
  if (confirm('Xóa lịch sử luyện tập?')) void trainerItem.setValue([]);
});

const MARKS = [3000, 2000, 1000, 0];
function frame() {
  const now = serverNow();
  clockEl.textContent = formatClock(now);
  const health = clockHealth(clock);
  syncEl.textContent =
    clock && clock.source !== 'local'
      ? `${health === 'ok' ? '🟢' : health === 'warn' ? '🟡' : '🔴'} ±${clock.uncertaintyMs}ms`
      : '🔴 Chưa đồng bộ giờ – mở bảng điều khiển Shoppiii để đồng bộ';

  if (round && !round.done) {
    const ms = round.t0 - now;
    countEl.textContent = ms > 0 ? formatCountdown(ms).slice(1) : `+${formatCountdown(ms).slice(1)}`;
    countEl.className = `countdown-big ${ms > 3000 ? '' : ms > 0 ? 'red' : 'green'}`;
    if (soundBox.checked && round.prevMs !== undefined) {
      for (const m of MARKS) if (round.prevMs > m && ms <= m) beep(m === 0 ? 1320 : 880, m === 0 ? 450 : 120);
    }
    round.prevMs = ms;
    if (ms <= 0 && round.mode === 'AUTO' && !round.open) {
      round.open = true;
      setFake(true);
    }
    if (ms < -10_000) {
      round.done = true;
      resultEl.textContent = '⏭ Hết 10 giây mà chưa bấm – thử lại.';
      resultEl.className = 'result slow';
      startBtn.disabled = false;
      setFake(false);
    }
  } else if (!round) {
    countEl.textContent = '–';
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
