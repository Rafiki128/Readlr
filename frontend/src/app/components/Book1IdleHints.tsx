import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { ArrowUp, Pointer, Star } from 'lucide-react';
import { BOOK1_IDLE_STEPS, IDLE_ASSIST, IDLE_BUSY, handPath, maxHintLevel, movesOn, nextIdleStep, type Box } from './book1IdleSteps';
import { IDLE_HINT_TIMINGS, IdleHintTimer, isProgress } from './idleHintTimer';
import { microphoneOpen } from '../../hooks/backgroundMusic';
import { speakerBusy } from '../../hooks/speaker';
import { useMicrophonePermission } from '../../hooks/useMicrophonePermission';
import './book1IdleHints.css';

const PAD = 8;

export function boxOf(elements: Element[]): Box | null {
  const rects = elements.map(el => el.getBoundingClientRect()).filter(r => r.width > 0 && r.height > 0);
  if (!rects.length) return null;
  return { left: Math.min(...rects.map(r => r.left)) - PAD, top: Math.min(...rects.map(r => r.top)) - PAD, right: Math.max(...rects.map(r => r.right)) + PAD, bottom: Math.max(...rects.map(r => r.bottom)) + PAD };
}

// Only controls the child can see count, so nothing inside a closed panel is ever lit up.
export const shown = (selector: string) => [...document.querySelectorAll(selector)].filter(el => el.checkVisibility?.() ?? true);

const within = (target: EventTarget | null, selector: string) => target instanceof Element && target.closest(selector) !== null;
const canRecord = () => 'mediaDevices' in navigator && 'MediaRecorder' in window;
const atCheckpoint = () => shown('.reading-round .reading-eyebrow').some(el => el.textContent === 'Word checkpoint');
// The page or task number, so moving on starts a new wait even when the same kind of control comes next.
const place = () => shown('.album-page-controls span,.reading-heading>span,.book-blend-toolbar span,.camp-lesson-header>span').map(el => el.textContent).join();

/** A bright, bouncing frame with twinkling stars at its corners. */
export function HintRing({ box }: { box: Box }) {
  return <div className="book1-hint__ring" aria-hidden="true" style={{ left: box.left, top: box.top, width: box.right - box.left, height: box.bottom - box.top }}>
    {[0, 1, 2, 3].map(corner => <Star key={corner} className={`book1-hint__star is-${corner}`} />)}
  </div>;
}

/** A hand that presses, or drags a blank tile across, so no real piece or answer is shown. */
export function HintHand({ from, to, area = false }: { from: Box; to?: Box | null; area?: boolean }) {
  const { start, end, sample } = handPath(from, to, area, { width: window.innerWidth, height: window.innerHeight });
  const dx = end ? end.x - start.x : 0, dy = end ? end.y - start.y : 0;
  const place = (point: { x: number; y: number }) => ({ left: point.x - 44 * 0.4, top: point.y - 44 * 0.12 });
  return <>
    {end && <i className="book1-hint__sample is-slot" aria-hidden="true" style={place(end)} />}
    {end && <ArrowUp className="book1-hint__arrow" aria-hidden="true" style={{ left: (start.x + end.x) / 2 - 24, top: (start.y + end.y) / 2 - 24, transform: `rotate(${Math.atan2(dy, dx) + Math.PI / 2}rad)` }} />}
    <div className={`book1-hint__hand ${end ? 'is-drag' : ''}`} aria-hidden="true" style={{ ...place(start), '--dx': `${dx}px`, '--dy': `${dy}px` } as CSSProperties}>
      {sample && <i className="book1-hint__sample" />}
      <i className="book1-hint__ripple" />
      <span className="book1-hint__finger"><Pointer /></span>
    </div>
  </>;
}

/** Shows where and how to act after a while without progress; the only thing it presses is Continue after an answered practice task. */
export function Book1IdleHints({ hold, knowHow }: { hold: boolean; knowHow: boolean }) {
  const [timer] = useState(() => new IdleHintTimer());
  const [hint, setHint] = useState<{ level: number; label: string; area: boolean; box: Box; to: Box | null; filled: number | null; hand: boolean } | null>(null);
  const micDenied = useMicrophonePermission() === 'denied';
  const micFailed = useRef(false);
  const micTried = useRef(0);
  const lastPlace = useRef('');

  useEffect(() => {
    let scrolledFor = '';
    const tick = () => {
      // The learner's turn starts fresh after the choice or a demo.
      if (hold) timer.reset();
      const here = place();
      if (here !== lastPlace.current) { lastPlace.current = here; micFailed.current = false; micTried.current = 0; }
      const busy = hold || document.hidden || speakerBusy() || microphoneOpen() || document.querySelector(IDLE_BUSY) !== null;
      const micReady = shown(BOOK1_IDLE_STEPS.find(item => item.id === 'mic')!.when).length > 0;
      // Back to a ready mic with no recording to play means the attempt did not work.
      if (micTried.current && !busy && micReady && Date.now() - micTried.current > 1000) {
        micFailed.current = !document.querySelector('.camp-replay,.reading-voice-replay');
        micTried.current = 0;
      }
      const step = nextIdleStep(selector => shown(selector).length > 0, micDenied || micFailed.current || !canRecord());
      const key = step && `${step.id}|${here}`;
      const checkpoint = atCheckpoint();
      const counting = movesOn(step, checkpoint);
      const waitedLevel =timer.tick(Date.now(), { step: key, busy, maxLevel: maxHintLevel({ checkpoint, knowHow }) });
      if (step && counting && !busy && timer.waited >= IDLE_HINT_TIMINGS.autoNextMs) { (shown(step.action)[0] as HTMLElement).click(); return; }
      // Continue is lit at once so it can be tapped sooner than it moves on.
      const level = step?.autoNext ? Math.max(1, waitedLevel) : waitedLevel;
      let box = step && level && !busy ? boxOf(shown(step.ring)) : null;
      if (!step || !box) { if (!level) scrolledFor = ''; setHint(null); return; }
      // Brings a control below the fold on screen once, when its first hint appears.
      if (scrolledFor !== key) {
        scrolledFor = key!;
        if (box.top < 0 || box.bottom > window.innerHeight) {
          shown(step.ring)[0].scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
          box = boxOf(shown(step.ring)) ?? box;
        }
      }
      const next = { level, label: step.label, area: Boolean(step.area), box, to: step.dragTo ? boxOf(shown(step.dragTo)) : null, filled: counting ? timer.waited / IDLE_HINT_TIMINGS.autoNextMs : null, hand: !counting && waitedLevel > 0 };
      setHint(current => JSON.stringify(current) === JSON.stringify(next) ? current : next);
    };
    let press: { x: number; y: number } | null = null;
    const onEvent = (event: Event) => {
      const { type, target } = event;
      const pointer = event as PointerEvent;
      if (type === 'pointerup' || type === 'pointercancel') { press = null; return; }
      const step = nextIdleStep(selector => shown(selector).length > 0, micDenied || micFailed.current || !canRecord());
      if (type === 'pointerdown') { press = step?.dragTo && within(target, step.action) ? { x: pointer.clientX, y: pointer.clientY } : null; return; }
      const moved = press && type === 'pointermove' ? Math.hypot(pointer.clientX - press.x, pointer.clientY - press.y) : 0;
      // While Continue is counting down, any tap or key means the learner is still busy here.
      const onAction = Boolean(step && (step.autoNext || within(target, step.action))) || within(target, IDLE_ASSIST);
      if (!isProgress({ type, key: (event as KeyboardEvent).key, onAction, onDrag: press !== null, moved })) return;
      if (type === 'click' && within(target, BOOK1_IDLE_STEPS.find(item => item.id === 'mic')!.when)) micTried.current = Date.now();
      timer.reset();
      setHint(null);
    };
    tick();
    const interval = window.setInterval(tick, 200);
    const types = ['click', 'keydown', 'pointerdown', 'pointermove', 'pointerup', 'pointercancel'];
    types.forEach(type => document.addEventListener(type, onEvent, true));
    window.addEventListener('resize', tick);
    document.addEventListener('scroll', tick, true);
    return () => {
      window.clearInterval(interval);
      types.forEach(type => document.removeEventListener(type, onEvent, true));
      window.removeEventListener('resize', tick);
      document.removeEventListener('scroll', tick, true);
    };
  }, [hold, knowHow, micDenied, timer]);

  return <>
    <p className="book1-hint__spoken" role="status">{hint?.level === 3 ? hint.label : ''}</p>
    {hint && <div className="book1-hint" data-hint-level={hint.level} aria-hidden="true">
      {[hint.box, hint.to].map((box, i) => box && <HintRing key={i} box={box} />)}
      {hint.filled !== null && <div className="book1-hint__count" style={{ left: hint.box.left + 8, top: hint.box.bottom - 15, width: hint.box.right - hint.box.left - 16 }}><i style={{ transform: `scaleX(${hint.filled})` }} /></div>}
      {hint.hand && <HintHand from={hint.box} to={hint.to} area={hint.area} />}
    </div>}
  </>;
}
