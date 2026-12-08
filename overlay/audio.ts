// Beeps via Web Audio. Browsers keep audio suspended until the user interacts with the page,
// so the overlay offers a "bật âm thanh" button and resumes on the user's own pointerdown.

let ctx: AudioContext | undefined;

function context(): AudioContext {
  ctx ??= new AudioContext();
  return ctx;
}

export function audioReady(): boolean {
  return ctx?.state === 'running';
}

export async function unlockAudio(): Promise<void> {
  try {
    await context().resume();
  } catch {
    /* ignored: audio is optional */
  }
}

export function beep(frequency: number, durationMs: number, volume = 0.15): void {
  if (!ctx || ctx.state !== 'running') return;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.value = frequency;
  const t = ctx.currentTime;
  gain.gain.setValueAtTime(volume, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + durationMs / 1000);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + durationMs / 1000 + 0.02);
}
