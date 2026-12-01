import { useEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Eye, Pointer, RotateCcw, ThumbsUp, X } from 'lucide-react';
import { guideChosenKey, guideKey, guideProgress, guideSkippedKey, needsGuideChoice, nextGuideStep, type GuideStep, type GuideStepId } from './book1GuideSteps';
import { Book1IdleHints, HintHand, HintRing, boxOf, shown } from './Book1IdleHints';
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
const DEMO_MS = 2400;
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
      const next = choosing ? null : nextGuideStep(progress.done, progress.skipped, selector => shown(selector).length > 0);
      const area = next && boxOf(targets(next));
      if (!next || !area) { stable.current = null; setStep(null); setBox(null); return; }
      const key = `${Math.round(area.left)},${Math.round(area.top)},${Math.round(area.right)},${Math.round(area.bottom)}`;
      if (stable.current?.id !== next.id || stable.current.key !== key) {
        // A new step brings its control on screen first, since page arrows can sit below the fold on phones.
        if (stable.current?.id !== next.id) document.querySelector(next.target)?.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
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

  // The real action finishes the step: using an enabled control by tap or key, swiping the page, or the expected result appearing.
  useEffect(() => {
    if (!step || !step.interactive) return;
    const page = pageLabel();
    const onTap = (event: MouseEvent) => {
      const control = (event.target as Element).closest('button,[role=button]');
      if (step.doneWhen || !control) return;
      const hit = targets(step).some(el => el.contains(control));
      if (hit) window.setTimeout(() => finish(step.id), 0);
    };
    const watch = step.doneWhen ? window.setInterval(() => { if (document.querySelector(step.doneWhen!)) finish(step.id); }, 200)
      : step.id === 'turn-page' ? window.setInterval(() => { const now = pageLabel(); if (now && now !== page) finish(step.id); }, 200) : 0;
    document.addEventListener('click', onTap, true);
    return () => { document.removeEventListener('click', onTap, true); if (watch) window.clearInterval(watch); };
  }, [step]);

  const [heardLine, setHeardLine] = useState<string>();
  const say = useMiloInstruction(step?.line, setHeardLine);
  const heard = heardLine === step?.line;
  const trying = Boolean(step?.interactive && watched.has(step.id));

  // After the demo and Milo's line, control goes back to the learner.
  useEffect(() => {
    if (!step?.interactive || !heard || trying) return;
    const timer = window.setTimeout(() => setWatched(current => new Set([...current, step.id])), DEMO_MS);
    return () => window.clearTimeout(timer);
  }, [step, heard, trying]);

  function watchAgain(id: GuideStepId) {
    setHeardLine(undefined);
    setWatched(current => new Set([...current].filter(item => item !== id)));
    say();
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
  const hints = <Book1IdleHints hold={choosing || Boolean(step && box && !trying)} knowHow={progress.skipped} />;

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
  const bubbleAbove = box.top > h - box.bottom;
  const bubbleStyle = bubbleAbove ? { bottom: Math.max(12, h - box.top + 16) } : { top: Math.min(h - 12, box.bottom + 16) };
  const from = boxOf(step.ring ? shown(step.ring) : shown(step.target).slice(0, 1));
  const to = step.dragTo ? boxOf(shown(step.dragTo)) : null;

  return <>{hints}
    <div className="book1-guide" role="dialog" aria-modal="false" aria-label="Book guide">
      {!trying && <div className="book1-guide__shade" style={{ clipPath: hole }} />}
      {(!step.interactive || !heard) && <div className="book1-guide__shade book1-guide__shade--look" />}
      <HintRing box={box} />
      {from && !trying && <HintHand key={step.id} from={from} to={to} area={step.id === 'find-letter'} />}
      <div className="book1-guide__bubble" style={{ ...bubbleStyle, left: Math.max(16, Math.min(w - 336, (box.left + box.right) / 2 - 160)) }}>
        <CharacterCompanion size={56} state="idle" />
        <p role="status">{trying ? <><Pointer aria-hidden="true" />Now you try.</> : step.line}</p>
        {trying ? <button type="button" className="book1-guide__replay" aria-label="Show me again" onClick={() => watchAgain(step.id)}><RotateCcw aria-hidden="true" /></button> : <HearMiloButton onClick={say} />}
        {!step.interactive && <button type="button" className="book1-guide__ok" disabled={!heard} onClick={() => finish(step.id)}><ThumbsUp aria-hidden="true" />OK</button>}
        <button type="button" className="book1-guide__skip" onClick={() => setConfirm(true)} aria-label="Skip the guide"><X aria-hidden="true" /><span>Skip tour</span></button>
      </div>
      <GrownUpConfirm open={confirm} question="Skip the guide?" confirmLabel="Yes" onConfirm={skip} onCancel={() => setConfirm(false)} />
    </div>
  </>;
}
