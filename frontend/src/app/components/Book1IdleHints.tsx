import { useEffect, useRef, useState } from 'react';
import { Pointer, RotateCcw, Star } from 'lucide-react';
import { BOOK1_IDLE_STEPS, IDLE_ASSIST, IDLE_BUSY, nextIdleStep, type Box, type IdleStep } from './book1IdleSteps';
import { IdleHintTimer, isProgress } from './idleHintTimer';
import { Book1WorkedExample, readBook1Example } from './Book1WorkedExample';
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
export const shown = (selector: string) => [...document.querySelectorAll(selector)].filter(el => {
  const bounds = el.getBoundingClientRect();
  return bounds.width > 0 && bounds.height > 0 && (el.checkVisibility?.({ visibilityProperty: true }) ?? true);
});

const within = (target: EventTarget | null, selector: string) => target instanceof Element && target.closest(selector) !== null;
const canRecord = () => 'mediaDevices' in navigator && 'MediaRecorder' in window;
// Guide steps and idle hints also pause while a reward pop-up is open.
export const inBookCheckpoint = () => document.querySelector('[data-book-checkpoint],[data-reward-popup]') !== null;
// The page or task number, so moving on starts a new wait even when the same kind of control comes next.
const place = () => shown('.album-page-controls span,.reading-heading>span,.book-blend-toolbar span,.camp-lesson-header>span').map(el => el.textContent).join();

/** A bright, bouncing frame with twinkling stars at its corners. */
export function HintRing({ box }: { box: Box }) {
  return <div className="book1-hint__ring" aria-hidden="true" style={{ left: box.left, top: box.top, width: box.right - box.left, height: box.bottom - box.top }}>
    {[0, 1, 2, 3].map(corner => <Star key={corner} className={`book1-hint__star is-${corner}`} />)}
  </div>;
}

/** A pressing hand over a single real control. Worked tiles use the same overlay. */
export function HintHand({ from }: { from: Box }) {
  const left = Math.max(2, Math.min(window.innerWidth - 50, (from.left + from.right) / 2 - 18));
  const top = Math.max(2, Math.min(window.innerHeight - 46, from.bottom - 17));
  return <div className="book1-hint__hand" aria-hidden="true" style={{ left, top }}>
    <i className="book1-hint__ripple" />
    <span className="book1-hint__finger"><Pointer /></span>
  </div>;
}

type Hint = { key: string; step: IdleStep; box: Box; to: Box | null; example: ReturnType<typeof readBook1Example>; mode: 'playing' | 'replay' };

/** One automatic demo, followed by optional replay after an actual attempt. */
export function Book1IdleHints({ hold }: { hold: boolean }) {
  const [timer] = useState(() => new IdleHintTimer());
  const [hint, setHint] = useState<Hint | null>(null);
  const seen = useRef(new Map<string, 'shown' | 'tried'>());
  const micDenied = useMicrophonePermission() === 'denied';
  const micFailed = useRef(false);
  const micTried = useRef(0);
  const lastPlace = useRef('');

  useEffect(() => {
    if (hold) { timer.reset(); setHint(null); return; }
    let press: { x: number; y: number } | null = null;
    const tick = () => {
      const here = place();
      if (here !== lastPlace.current) { lastPlace.current = here; micFailed.current = false; micTried.current = 0; }
      const busy = !!press || document.hidden || speakerBusy() || microphoneOpen() || inBookCheckpoint() || document.querySelector(IDLE_BUSY) !== null;
      const micReady = shown(BOOK1_IDLE_STEPS.find(item => item.id === 'mic')!.when).length > 0;
      // Back to a ready mic with no recording to play means the attempt did not work.
      if (micTried.current && !busy && micReady && Date.now() - micTried.current > 1000) {
        micFailed.current = !document.querySelector('.camp-replay,.reading-voice-replay');
        micTried.current = 0;
      }
      const step = nextIdleStep(selector => shown(selector).length > 0, micDenied || micFailed.current || !canRecord());
      const key = step && `${step.id}|${here}`;
      const ready = timer.tick(Date.now(), { step: key, busy });
      if (!step || !key || !ready) { setHint(null); return; }
      const history = seen.current.get(key);
      const first = history === undefined;
      const elements = shown(step.ring);
      let box = boxOf(elements);
      if (!box) return;
      if (first && (box.top < 0 || box.bottom > window.innerHeight)) {
        (elements[0].closest('.book-blend-board') ?? elements[0]).scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
        box = boxOf(elements) ?? box;
      }
      if (first) seen.current.set(key, 'shown');
      const measured = { key, step, box, to: step.dragTo ? boxOf(shown(step.dragTo)) : null, example: readBook1Example(step.id) };
      setHint(current => {
        const playing = first || (current?.key === key && current.mode === 'playing');
        if (!playing && history !== 'tried') return null;
        const next: Hint = { ...measured, mode: playing ? 'playing' : 'replay' };
        return JSON.stringify(current) === JSON.stringify(next) ? current : next;
      });
    };
    const onEvent = (event: Event) => {
      const { type, target } = event;
      const pointer = event as PointerEvent;
      if (type === 'pointerup' || type === 'pointercancel') { press = null; return; }
      const step = nextIdleStep(selector => shown(selector).length > 0, micDenied || micFailed.current || !canRecord());
      if (type === 'pointerdown') { press = step?.dragTo && within(target, step.action) ? { x: pointer.clientX, y: pointer.clientY } : null; return; }
      const moved = press && type === 'pointermove' ? Math.hypot(pointer.clientX - press.x, pointer.clientY - press.y) : 0;
      const onTask = Boolean(step && within(target, step.action));
      const action = { type, key: (event as KeyboardEvent).key, onDrag: press !== null, moved };
      if (!isProgress({ ...action, onAction: onTask || within(target, IDLE_ASSIST) })) return;
      if (step && isProgress({ ...action, onAction: onTask })) {
        const key = `${step.id}|${place()}`;
        if (seen.current.has(key)) seen.current.set(key, 'tried');
      }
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
  }, [hold, micDenied, timer]);

  const playing = hint?.mode === 'playing';
  const finish = () => setHint(current => {
    if (current?.mode !== 'playing') return current;
    return seen.current.get(current.key) === 'tried' ? { ...current, mode: 'replay' } : null;
  });
  useEffect(() => {
    if (!playing || hint?.example) return;
    const timeout = window.setTimeout(finish, 1800);
    return () => window.clearTimeout(timeout);
  }, [playing, hint?.key, !!hint?.example]);

  if (hold || !hint) return null;
  return <div className="book1-hint" data-book1-idle={hint.step.id}>
    {playing && <>
      {[hint.box, hint.to].map((box, i) => box && <HintRing key={i} box={box} />)}
      <p className="book1-hint__spoken" role="status">{hint.step.label}</p>
    </>}
    {playing && (hint.example
      ? <Book1WorkedExample key={hint.key} example={hint.example} onDone={finish} />
      : !hint.step.area && !hint.to && <HintHand from={hint.box} />)}
    {!playing && <button type="button" className="book1-guide-again book1-hint__again" onClick={() => {
      if (hint.box.top < 0 || hint.box.bottom > window.innerHeight) shown(hint.step.ring)[0]?.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
      setHint(current => current ? { ...current, mode: 'playing' } : current);
    }}><RotateCcw aria-hidden="true" />Show me again</button>}
  </div>;
}
