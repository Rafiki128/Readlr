export type GuideStepId = 'turn-page' | 'first-stop' | 'hear' | 'find-letter' | 'mic' | 'blend-hear' | 'drag-letter' | 'sort-picture' | 'train' | 'help';

export interface GuideStep {
  id: GuideStepId;
  target: string;
  // The pieces the box fits around, when the target is a wider row.
  ring?: string;
  line: string;
  gesture: 'tap' | 'drag';
  dragTo?: string;
  doneWhen?: string;
  interactive: boolean;
}

// Each step lights up the first Book 1 control of its kind; the child does the real action to move on.
export const BOOK1_GUIDE_STEPS: readonly GuideStep[] = [
  { id: 'turn-page', target: '[aria-label="Next page"]:not(:disabled)', line: 'Tap the arrow to turn the page.', gesture: 'tap', interactive: true },
  { id: 'first-stop', target: '.book-map-stop:not(.is-done):not(:disabled)', line: 'Tap the glowing stop to start.', gesture: 'tap', interactive: true },
  { id: 'hear', target: '.camp-lesson .world-primary:not(:disabled):has(.lucide-volume-2)', line: 'Tap here to hear the word.', gesture: 'tap', interactive: true },
  { id: 'find-letter', target: '.camp-word button[data-book1-answer]', line: 'Watch me tap the right letter.', gesture: 'tap', interactive: true },
  { id: 'mic', target: '.camp-record:not(:disabled)', line: 'Tap the mic. Then say the word.', gesture: 'tap', interactive: true },
  { id: 'blend-hear', target: '.book-blending-lesson .book-sequential-action .world-primary:not(:disabled):has(.lucide-volume-2)', line: 'Tap here to hear the sounds.', gesture: 'tap', interactive: true },
  { id: 'drag-letter', target: '.book-sound-join:has([role=button][tabindex="0"])', ring: '.book-sound-join [role=button]', line: 'Drag the letter into the box.', gesture: 'drag', dragTo: '.blend-word-dock', doneWhen: '[data-blend-slot].has-letter', interactive: true },
  { id: 'sort-picture', target: '.gate-orchard .gate-pictures:has(.gate-piece)', ring: '.gate-orchard .gate-piece', line: 'Drag the picture to its letter.', gesture: 'drag', dragTo: '.gate-orchard .gate-basket', doneWhen: '.gate-orchard .gate-basket.is-filled', interactive: true },
  { id: 'train', target: '.gate-letter-bank .gate-piece:not(:disabled)', ring: '.gate-letter-bank .gate-piece', line: 'Put the letters on the train.', gesture: 'drag', dragTo: '.gate-carriage', doneWhen: '.gate-carriage.is-filled', interactive: true },
  { id: 'help', target: '.reading-round-footer .reading-help-button:has(.lucide-lightbulb)', line: 'Stuck? Tap the light for help.', gesture: 'tap', interactive: false },
];

export const BOOK1_GUIDE_SKIPPED = 'book1-guide:skipped';

export function guideKey(id: GuideStepId, epoch = 0): string {
  return epoch > 0 ? `book1-guide:${epoch}:${id}` : `book1-guide:${id}`;
}

export function guideSkippedKey(epoch = 0): string {
  return epoch > 0 ? `book1-guide:${epoch}:skipped` : BOOK1_GUIDE_SKIPPED;
}

export function guideChosenKey(epoch = 0): string {
  return epoch > 0 ? `book1-guide:${epoch}:chosen` : 'book1-guide:chosen';
}

// Asked once, before the first use of Book 1 or its tour; "I know how" is saved as skipped.
export function needsGuideChoice(activities: Readonly<Record<string, boolean>>, guidedStops: readonly string[], progress: { done: ReadonlySet<GuideStepId>; skipped: boolean }, epoch = 0): boolean {
  return !progress.skipped && !progress.done.size && !activities[guideChosenKey(epoch)] && !guidedStops.some(stop => stop.startsWith('gate:'));
}

export function guideProgress(activities: Readonly<Record<string, boolean>>, epoch = 0): { done: Set<GuideStepId>; skipped: boolean } {
  return { done: new Set(BOOK1_GUIDE_STEPS.filter(item => activities[guideKey(item.id, epoch)]).map(item => item.id)), skipped: Boolean(activities[guideSkippedKey(epoch)]) };
}

// The first unfinished step whose control is on screen, so steps follow the child's own route.
export function nextGuideStep(done: ReadonlySet<GuideStepId>, skipped: boolean, isPresent: (selector: string) => boolean): GuideStep | null {
  if (skipped) return null;
  return BOOK1_GUIDE_STEPS.find(item => !done.has(item.id) && isPresent(item.target)) ?? null;
}
