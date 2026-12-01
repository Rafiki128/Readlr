export const BOOK1_IDLE_HINT_MS = 5000;

// A longer gap between ticks means the device slept, so it must not count as waiting.
const MAX_TICK_MS = 1000;

/** Counts the time without a progress action; the caller supplies the clock. */
export class IdleHintTimer {
  private since: number | null = null;
  private last: number | null = null;
  private step: string | null = null;

  reset() { this.since = null; }

  tick(now: number, { step, busy }: { step: string | null; busy: boolean }) {
    if (step !== this.step || (this.last !== null && now - this.last > MAX_TICK_MS)) this.reset();
    this.step = step;
    this.last = now;
    if (busy || step === null) { this.reset(); return false; }
    this.since ??= now;
    return now - this.since >= BOOK1_IDLE_HINT_MS;
  }
}

/** Only using a step control or really dragging a piece counts; moving the mouse or scrolling never does. */
export function isProgress({ type, key, onAction, onDrag, moved }: { type: string; key?: string; onAction: boolean; onDrag: boolean; moved: number }) {
  if (type === 'click') return onAction;
  if (type === 'keydown') return onAction && (key === 'Enter' || key === ' ');
  return type === 'pointermove' && onDrag && moved > 8;
}
