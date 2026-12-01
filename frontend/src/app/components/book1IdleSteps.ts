export type IdleStepId = 'mic-free' | 'mic-help' | 'next' | 'continue' | 'hear' | 'find-letter' | 'mic' | 'drag-letter' | 'sort-picture' | 'train' | 'choices' | 'close-book' | 'open-stop' | 'page-back' | 'page-next';

export interface IdleStep {
  id: IdleStepId;
  when: string;
  ring: string;
  dragTo?: string;
  // Generic choices without a worked example use only a ring.
  area?: true;
  action: string;
  label: string;
}

const tap = (id: IdleStepId, target: string, label: string): IdleStep => ({ id, when: target, ring: target, action: target, label });
const READY = ':not(:disabled)';
const HEAR_ICON = ':has(.lucide-volume-2)';
const ROUND_MIC = `.reading-play--read .reading-actions>.reading-primary${READY}`;
const CHOICES = ['.reading-tiles', '.reading-choices', '.reading-meaning-pictures'];

// In order of priority. The worked example can narrow the ring to the relevant piece.
export const BOOK1_IDLE_STEPS: readonly IdleStep[] = [
  tap('mic-free', '.camp-lesson .book-practice-help[open] .camp-text-button:not(:disabled)', 'Practice without recording.'),
  tap('mic-help', '.camp-lesson:has(.camp-record:not(:disabled)) .book-practice-help:not([open])>summary,.reading-round:has(.reading-play--read) .reading-help .reading-help-button:not(:disabled):last-child', 'Tap here for help.'),
  tap('next', `.reading-round-footer>.reading-primary${READY}`, 'Tap to keep going.'),
  tap('continue', `.reading-finish-actions .reading-primary${READY},.gate-orchard>.reading-primary,.book-sequential-action .world-primary${READY}:not(.camp-record):not(${HEAR_ICON})`, 'Tap the glowing one.'),
  tap('hear', `.book-sequential-action .world-primary${READY}${HEAR_ICON},.book-sequential-action>.reading-primary${READY}${HEAR_ICON}`, 'Tap here to hear the word.'),
  { id: 'find-letter', when: '.camp-word button[data-book1-answer]', ring: '.camp-word button[data-book1-answer]', action: '.camp-word button', label: 'Tap the glowing letter.' },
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
export const IDLE_ASSIST = '.reading-help-button,.reading-secondary,.camp-text-button,.camp-replay button,.reading-voice-replay button,.book-practice-help summary,.book-practice-help button,.milo-says-replay,.camp-lesson-narration button,.reading-icon,.activity-back-button';

// Moments when the learner cannot act yet.
export const IDLE_BUSY = '[role=dialog][data-state=open],[role=alertdialog][data-state=open],.is-turning,.is-celebrating,.is-completing,.world-is-leaving,.is-closing-book,[data-recording=true],[aria-busy=true]';

/** What the learner can do next; the microphone-free route leads only when recording is unavailable. */
export function nextIdleStep(isPresent: (selector: string) => boolean, micUnavailable: boolean): IdleStep | null {
  return BOOK1_IDLE_STEPS.find(step => (micUnavailable || (step.id !== 'mic-free' && step.id !== 'mic-help')) && isPresent(step.when)) ?? null;
}

export type Box = { left: number; top: number; right: number; bottom: number };
