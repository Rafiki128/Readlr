export type IdleStepId = 'mic-free' | 'mic-help' | 'auto-next' | 'continue' | 'hear' | 'find-letter' | 'mic' | 'drag-letter' | 'sort-picture' | 'train' | 'choices' | 'close-book' | 'open-stop' | 'page-back' | 'page-next';

export interface IdleStep {
  id: IdleStepId;
  when: string;
  ring: string;
  dragTo?: string;
  // Several answers share this area, so the hand stays off all of them.
  area?: true;
  // Lit at once, and in practice pressed for the learner after a quiet wait.
  autoNext?: true;
  action: string;
  label: string;
}

const tap = (id: IdleStepId, target: string, label: string): IdleStep => ({ id, when: target, ring: target, action: target, label });
const READY = ':not(:disabled)';
const HEAR_ICON = ':has(.lucide-volume-2)';
const ROUND_MIC = `.reading-play--read .reading-actions>.reading-primary${READY}`;
const CHOICES = ['.reading-tiles', '.reading-choices', '.reading-meaning-pictures'];

// In order of priority; answers are lit as a whole area so a hint never points at the right one.
export const BOOK1_IDLE_STEPS: readonly IdleStep[] = [
  tap('mic-free', '.camp-lesson .book-practice-help[open] .camp-text-button:not(:disabled)', 'Practice without recording.'),
  tap('mic-help', '.camp-lesson:has(.camp-record:not(:disabled)) .book-practice-help:not([open])>summary,.reading-round:has(.reading-play--read) .reading-help .reading-help-button:not(:disabled):last-child', 'Tap here for help.'),
  { ...tap('auto-next', `.reading-round-footer>.reading-primary${READY}`, 'Tap the glowing one.'), autoNext: true },
  tap('continue', `.reading-finish-actions .reading-primary${READY},.gate-orchard>.reading-primary,.book-sequential-action .world-primary${READY}:not(.camp-record):not(${HEAR_ICON})`, 'Tap the glowing one.'),
  tap('hear', `.book-sequential-action .world-primary${READY}${HEAR_ICON},.book-sequential-action>.reading-primary${READY}${HEAR_ICON}`, 'Tap here to hear the word.'),
  { id: 'find-letter', when: '.camp-word button', ring: '.camp-word button', action: '.camp-word button', label: 'Tap the letter in the word.', area: true },
  tap('mic', `.camp-record${READY},${ROUND_MIC}`, 'Tap the mic, then say the word.'),
  { id: 'drag-letter', when: '.book-sound-join [role=button][tabindex="0"]', ring: '.book-sound-join [role=button]', dragTo: '.blend-word-dock', action: '.book-sound-join [role=button]', label: 'Drag the letter into the box.' },
  { id: 'sort-picture', when: '.gate-pictures .gate-piece', ring: '.gate-pictures .gate-piece', dragTo: '.gate-baskets .gate-basket', action: '.gate-piece,.gate-basket', label: 'Drag the picture to its letter.' },
  { id: 'train', when: '.gate-letter-bank .gate-piece:not(:disabled)', ring: '.gate-letter-bank .gate-piece', dragTo: '.gate-carriages .gate-carriage', action: '.gate-piece,.gate-carriage,.gate-letter-bank .reading-icon', label: 'Drag the letter into the box.' },
  { id: 'choices', when: CHOICES.map(area => `${area} button${READY}`).join(), ring: CHOICES.map(area => `${area} button`).join(), action: CHOICES.map(area => `${area} button`).join(), label: 'Choose your answer.', area: true },
  tap('close-book', `.chronicle-close-book${READY}`, 'Tap the glowing one.'),
  tap('open-stop', `.book-map-stop.is-here${READY}`, 'Tap the glowing stop to start.'),
  // The current stop is on an earlier page when this page still has unfinished stops but none is the current one.
  tap('page-back', `.chronicle-volume:has(.book-map-stop:not(.is-done)) [aria-label="Previous page"]${READY}`, 'Tap the arrow to turn the page.'),
  tap('page-next', `.chronicle-volume [aria-label="Next page"]${READY}`, 'Tap the arrow to turn the page.'),
];

// Asking for help or a replay is not being stuck, so these also start the wait again.
export const IDLE_ASSIST = '.reading-help-button,.reading-secondary,.camp-text-button,.camp-replay button,.reading-voice-replay button,.book-practice-help summary,.book-practice-help button,.milo-says-replay,.camp-lesson-narration button';

// Moments when the learner cannot act yet.
export const IDLE_BUSY = '[role=dialog][data-state=open],[role=alertdialog][data-state=open],.is-turning,.is-celebrating,.is-completing,.world-is-leaving,.is-closing-book,[data-recording=true],[aria-busy=true]';

/** What the learner can do next; the microphone-free route leads only when recording is unavailable. */
export function nextIdleStep(isPresent: (selector: string) => boolean, micUnavailable: boolean): IdleStep | null {
  return BOOK1_IDLE_STEPS.find(step => (micUnavailable || (step.id !== 'mic-free' && step.id !== 'mic-help')) && isPresent(step.when)) ?? null;
}

/** Only practice moves on by itself; in the final gate the learner sets the pace. */
export function movesOn(step: IdleStep | null, checkpoint: boolean) {
  return Boolean(step?.autoNext) && !checkpoint;
}

export type Box = { left: number; top: number; right: number; bottom: number };

/** Where the fingertip presses and ends; for answers it uses a blank sample beside them, so no single answer is pointed at. */
export function handPath(from: Box, to: Box | null | undefined, area: boolean, view: { width: number; height: number }) {
  // The sample tile reaches from 18 px left to 26 px right of the fingertip.
  const onScreen = (x: number, y: number, edge = 26) => ({ x: Math.min(x, view.width - edge), y: Math.min(y, view.height - 44) });
  const centreY = (box: Box) => (box.top + box.bottom) / 2;
  const beside = Math.max(from.right, to?.right ?? 0) + 30;
  const fits = beside + 26 <= view.width;
  if (to) {
    // On a narrow screen the tile keeps to the edge and the lower part of each row, clear of the pieces.
    return fits ? { start: onScreen(beside, centreY(from)), end: onScreen(beside, centreY(to)), sample: true }
      : { start: onScreen(beside, from.bottom - 24, 12), end: onScreen(beside, to.bottom - 10, 12), sample: true };
  }
  if (!area) return { start: onScreen((from.left + from.right) / 2, from.bottom - 14, 36), end: null, sample: false };
  if (fits) return { start: onScreen(beside, centreY(from)), end: null, sample: true };
  const below = from.bottom + 20;
  return { start: { x: view.width / 2, y: below + 44 <= view.height ? below : from.top - 40 }, end: null, sample: true };
}

export function maxHintLevel({ checkpoint, knowHow }: { checkpoint: boolean; knowHow: boolean }) {
  return checkpoint || knowHow ? 2 : 3;
}
