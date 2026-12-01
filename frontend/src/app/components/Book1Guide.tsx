import { useEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Eye, Pointer, RotateCcw, ThumbsUp, X } from 'lucide-react';
import { guideChosenKey, guideKey, guideProgress, guideSkippedKey, needsGuideChoice, nextGuideStep, type GuideStep, type GuideStepId } from './book1GuideSteps';
import { Book1IdleHints, HintHand, HintRing, boxOf, inBookCheckpoint, shown } from './Book1IdleHints';
import { Book1WorkedExample, readBook1Example } from './Book1WorkedExample';
import type { Box } from './book1IdleSteps';
import { CharacterCompanion } from './CharacterCompanion';
import { GrownUpConfirm } from './GrownUpConfirm';
import { HearMiloButton, useMiloInstruction } from './MiloSays';
import { patchLearnerCurriculumState, readLearnerCurriculumState } from '../../hooks/learnerCurriculumState';
import { readResetEpoch } from './progressReset';
import { speakerBusy } from '../../hooks/speaker';
import './book1Guide.css';

// The lit-up area: the first stop only, every matching control otherwise, plus the drop boxes for a drag.
function targets(step: GuideStep): Element[] {
  const found = shown(step.ring ?? step.target);
  const lit = step.id === 'first-stop' ? found.slice(0, 1) : found;
  return step.dragTo ? [...lit, ...shown(step.dragTo)] : lit;
}

// Long enough to see the demo once before the learner's turn.
const TAP_DEMO_MS = 1600;
// Silence that means the book's own audio has really finished.
const QUIET_MS = 800;
const pageLabel = () => document.querySelector('.album-page-controls span')?.textContent;

function saved(learnerId: number, save: boolean, epoch: number) {
  return save ? guideProgress(readLearnerCurriculumState(learnerId).guidedActivities, epoch) : { done: new Set<GuideStepId>(), skipped: false };
}

function remember(learnerId: number, key: string) {
  patchLearnerCurriculumState(learnerId, { guidedActivities: { ...readLearnerCurriculumState(learnerId).guidedActivities, [key]: true } });
}

export function Book1Guide({ learnerId, save }: { learnerId: number; save: boolean }) {
  const [resetEpoch] = useState(() => readResetEpoch(learnerId, 3));
  const [progress, setProgress] = useState(() => saved(learnerId, save, resetEpoch));
  const [choosing, setChoosing] = useState(() => {
    const state = save ? readLearnerCurriculumState(learnerId) : { guidedActivities: {}, guidedStops: [] };
    return needsGuideChoice(state.guidedActivities, state.guidedStops, progress, resetEpoch);
  });
  const [quiet, setQuiet] = useState(false);
  const quietSince = useRef(Date.now());
  const [watched, setWatched] = useState<ReadonlySet<GuideStepId>>(new Set());
  const [replay, setReplay] = useState(false);
  const [step, setStep] = useState<GuideStep | null>(null);
  const [box, setBox] = useState<Box | null>(null);
  const [onCover, setOnCover] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const stable = useRef<{ id: GuideStepId; since: number; key: string } | null>(null);
  const keep = save && !replay;

  // Look for the next step's control and wait until it has stopped moving before showing it.
  useEffect(() => {
    const tick = () => {
      setOnCover(Boolean(document.querySelector('.story-read') && document.querySelector('[aria-label="Next page"]')));
      // The choice waits for the book page and for its audio to finish.
      if (speakerBusy() || !document.querySelector('.chronicle-volume')) quietSince.current = Date.now();
      else if (choosing && Date.now() - quietSince.current >= QUIET_MS) setQuiet(true);
      const next = choosing || inBookCheckpoint() ? null : nextGuideStep(progress.done, progress.skipped, selector => shown(selector).length > 0);
      const area = next && boxOf(targets(next));
      if (!next || !area) { stable.current = null; setStep(null); setBox(null); return; }
      const key = `${Math.round(area.left)},${Math.round(area.top)},${Math.round(area.right)},${Math.round(area.bottom)}`;
      if (stable.current?.id !== next.id || stable.current.key !== key) {
        // A new step brings its control on screen first, since page arrows can sit below the fold on phones.
        if (stable.current?.id !== next.id && (area.top < 16 || area.bottom > window.innerHeight - 16)) {
          const target = shown(next.target)[0];
          (target?.closest('.book-blend-board') ?? target)?.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
        }
        stable.current = { id: next.id, since: Date.now(), key }; if (step?.id !== next.id) setStep(null); return;
      }
      // A new demo waits until the activity has finished talking.
      if (step?.id !== next.id && speakerBusy()) { stable.current.since = Date.now(); return; }
      if (Date.now() - stable.current.since >= 600) { setStep(next); setBox(area); }
    };
    tick();
    const timer = window.setInterval(tick, 200);
    return () => window.clearInterval(timer);
  }, [progress, step, choosing]);

  function finish(id: GuideStepId) {
    setProgress(current => ({ ...current, done: new Set([...current.done, id]) }));
    setStep(null); setBox(null); stable.current = null;
    if (keep) remember(learnerId, guideKey(id, resetEpoch));
  }

  const focus = step && box ? readBook1Example(step.id) : null;
  const picture = focus?.kind === 'sequence' && focus.moves[0].piece.kind === 'picture' ? focus.moves[0].piece.text : '';
  const line = focus?.kind === 'tap' ? `Watch me tap ${focus.piece.text}.`
    : picture ? `Watch ${picture} go into the ${picture[0]} basket.` : step?.line;
  const trying = Boolean(step?.interactive && watched.has(step.id));
  const [heardLine, setHeardLine] = useState<string>();
  const say = useMiloInstruction(trying ? 'Now you try.' : line, setHeardLine);
  const heard = heardLine === line;
  const handOff = () => {
    if (step) setWatched(current => new Set([...current, step.id]));
  };

  // The real action finishes the step: using an enabled control by tap or key, swiping the page, or the expected result appearing.
  useEffect(() => {
    if (!step || !trying) return;
    const page = pageLabel();
    const filled = step.doneWhen ? document.querySelectorAll(step.doneWhen).length : 0;
    const onTap = (event: MouseEvent) => {
      const control = (event.target as Element).closest('button:not(:disabled),[role=button]');
      if (step.doneWhen || !control) return;
      const hit = targets(step).some(el => el === control || el.contains(control));
      if (hit) finish(step.id);
    };
    const watch = step.doneWhen ? window.setInterval(() => { if (document.querySelectorAll(step.doneWhen!).length > filled) finish(step.id); }, 150)
      : step.id === 'turn-page' ? window.setInterval(() => { const now = pageLabel(); if (now && now !== page) finish(step.id); }, 200) : 0;
    document.addEventListener('click', onTap, true);
    return () => { document.removeEventListener('click', onTap, true); if (watch) window.clearInterval(watch); };
  }, [step, trying]);

  // After the demo and Milo's line, control goes back to the learner.
  useEffect(() => {
    if (!step?.interactive || !heard || trying || focus) return;
    const timer = window.setTimeout(handOff, TAP_DEMO_MS);
    return () => window.clearTimeout(timer);
  }, [step, heard, trying, !!focus]);

  useEffect(() => {
    if (!step || trying) return;
    const block = (event: KeyboardEvent) => {
      if (['Enter', ' '].includes(event.key) && event.target instanceof Element && !event.target.closest('.book1-guide,[role=alertdialog]')) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    document.addEventListener('keydown', block, true);
    return () => document.removeEventListener('keydown', block, true);
  }, [step, trying]);

  function watchAgain(id: GuideStepId) {
    setHeardLine(undefined);
    setWatched(current => new Set([...current].filter(item => item !== id)));
  }

  function choose(show: boolean) {
    setChoosing(false);
    if (!show) setProgress(current => ({ ...current, skipped: true }));
    if (save) remember(learnerId, show ? guideChosenKey(resetEpoch) : guideSkippedKey(resetEpoch));
  }

  function showAgainNow() {
    setReplay(true); setHeardLine(undefined); setWatched(new Set());
    setProgress({ done: new Set(), skipped: false });
  }

  function skip() {
    setConfirm(false); setStep(null); setBox(null);
    setProgress(current => ({ ...current, skipped: true }));
    if (keep) remember(learnerId, guideSkippedKey(resetEpoch));
  }

  // On the cover the only tour step is turning the page, so once that is done the tour can be asked for again.
  const showAgain = (progress.skipped || progress.done.has('turn-page')) && onCover && !step;
  const hints = <Book1IdleHints hold={choosing || Boolean(step && box) || confirm || showAgain} />;

  if (!step || !box) {
    return <>{hints}
      {showAgain && <button type="button" className="book1-guide-again" onClick={showAgainNow}><RotateCcw aria-hidden="true" />Show me again</button>}
      <Dialog.Root open={choosing && quiet}><Dialog.Portal>
        <Dialog.Overlay className="book1-guide__shade book1-guide__shade--choose" />
        <Dialog.Content className="book1-guide-choose" aria-describedby={undefined}>
          <CharacterCompanion size={96} state="idle" />
          <Dialog.Title>Ready for Book 1?</Dialog.Title>
          <button type="button" onClick={() => choose(true)}><Eye aria-hidden="true" />Show me how</button>
          <button type="button" onClick={() => choose(false)}><ThumbsUp aria-hidden="true" />I know how</button>
        </Dialog.Content>
      </Dialog.Portal></Dialog.Root>
    </>;
  }

  const w = window.innerWidth, h = window.innerHeight;
  const hole = `polygon(evenodd,0 0,100% 0,100% 100%,0 100%,0 0,${box.left}px ${box.top}px,${box.right}px ${box.top}px,${box.right}px ${box.bottom}px,${box.left}px ${box.bottom}px,${box.left}px ${box.top}px)`;
  const above = Math.max(0, box.top), below = Math.max(0, h - box.bottom);
  const bubbleStyle = above >= below
    ? { bottom: Math.max(12, Math.min(h - 156, h - box.top + 14)) }
    : { top: Math.max(12, Math.min(h - 156, box.bottom + 14)) };
  const from = boxOf(shown(step.target).slice(0, 1));

  return <>{hints}
    <div className="book1-guide" role="dialog" aria-modal="false" aria-label="Book guide">
      {!trying && <div className="book1-guide__shade" style={{ clipPath: hole }} />}
      {!trying && <div className="book1-guide__shade book1-guide__shade--look" />}
      <HintRing box={box} />
      {!trying && (focus
        ? heard && <Book1WorkedExample key={step.id} example={focus} speakWord onDone={handOff} />
        : from && !step.dragTo && <HintHand key={step.id} from={from} />)}
      <div className="book1-guide__bubble" style={{ ...bubbleStyle, left: Math.max(16, Math.min(w - 336, (box.left + box.right) / 2 - 160)) }}>
        <CharacterCompanion size={56} state="idle" />
        <p role="status">{trying ? <><Pointer aria-hidden="true" />Now you try.</> : line}</p>
        {trying ? <button type="button" className="book1-guide__replay" aria-label="Show me again" onClick={() => watchAgain(step.id)}><RotateCcw aria-hidden="true" /></button> : <HearMiloButton onClick={say} />}
        {!step.interactive && <button type="button" className="book1-guide__ok" disabled={!heard} onClick={() => finish(step.id)}><ThumbsUp aria-hidden="true" />OK</button>}
        <button type="button" className="book1-guide__skip" onClick={() => setConfirm(true)} aria-label="Skip the guide"><X aria-hidden="true" /><span>Skip tour</span></button>
      </div>
      <GrownUpConfirm open={confirm} question="Skip the guide?" confirmLabel="Yes" onConfirm={skip} onCancel={() => setConfirm(false)} />
    </div>
  </>;
}
