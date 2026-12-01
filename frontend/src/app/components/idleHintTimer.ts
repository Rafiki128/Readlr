// Quiet time before each hint level, and before Continue moves on by itself.
export const IDLE_HINT_TIMINGS = { levels: [8000, 16000, 26000], autoNextMs: 6000 };

// A longer gap between ticks means the device slept, so it must not count as waiting.
const MAX_TICK_MS = 1000;

/** Counts the time without a progress action; the caller supplies the clock. */
export class IdleHintTimer {
  private elapsed = 0;
  private last: number | null = null;
  private step: string | null = null;

  get waited() { return this.elapsed; }

  reset() { this.elapsed = 0; }

  tick(now: number, { step, busy, maxLevel }: { step: string | null; busy: boolean; maxLevel: number }) {
    const passed = this.last === null ? 0 : Math.min(MAX_TICK_MS, now - this.last);
    this.last = now;
    if (step === null) return 0;
    if (step !== this.step) { this.step = step; this.elapsed = 0; }
    else if (!busy) this.elapsed += passed;
    return Math.min(maxLevel, IDLE_HINT_TIMINGS.levels.filter(ms => this.elapsed >= ms).length);
  }
}

/** Only using a step control or really dragging a piece counts; moving the mouse or scrolling never does. */
export function isProgress({ type, key, onAction, onDrag, moved }: { type: string; key?: string; onAction: boolean; onDrag: boolean; moved: number }) {
  if (type === 'click') return onAction;
  if (type === 'keydown') return onAction && (key === 'Enter' || key === ' ');
  return type === 'pointermove' && onDrag && moved > 8;
}
