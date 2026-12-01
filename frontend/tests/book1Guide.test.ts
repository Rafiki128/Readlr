import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BOOK1_GUIDE_SKIPPED, BOOK1_GUIDE_STEPS, guideKey, guideProgress, guideSkippedKey, guideChosenKey, needsGuideChoice, nextGuideStep, type GuideStepId } from '../src/app/components/book1GuideSteps.ts';

const step = (id: GuideStepId) => BOOK1_GUIDE_STEPS.find(item => item.id === id)!;
const onScreen = (...ids: GuideStepId[]) => (selector: string) => ids.some(id => step(id).target === selector);
const ALL: GuideStepId[] = ['turn-page', 'first-stop', 'hear', 'find-letter', 'mic', 'blend-hear', 'drag-letter', 'sort-picture', 'train', 'help'];

test('steps run in the agreed order', () => {
  assert.deepEqual(BOOK1_GUIDE_STEPS.map(item => item.id), ALL);
});

test('each line is one short sentence', () => {
  for (const item of BOOK1_GUIDE_STEPS) {
    assert.ok(item.line.split(' ').length <= 8, item.line);
    assert.ok(item.line.endsWith('.'), item.line);
  }
});

test('only the help step is look-only and the drag step drags into a box', () => {
  assert.deepEqual(BOOK1_GUIDE_STEPS.filter(item => !item.interactive).map(item => item.id), ['help']);
  assert.equal(step('drag-letter').gesture, 'drag');
  assert.equal(step('drag-letter').dragTo, '.blend-word-dock');
  assert.equal(step('drag-letter').doneWhen, '[data-blend-slot].has-letter');
});

test('the orchard tour leaves progress to the real action', () => {
  const sort = step('sort-picture');
  assert.equal(sort.line, 'Drag the picture to its letter.');
  assert.equal(sort.gesture, 'drag');
  assert.equal(sort.target, '.gate-orchard .gate-pictures:has(.gate-piece)');
  assert.equal(sort.ring, '.gate-orchard .gate-piece');
  assert.equal(sort.dragTo, '.gate-orchard .gate-basket');
  assert.equal(sort.doneWhen, '.gate-orchard .gate-basket.is-filled');
  assert.equal(sort.interactive, true);
});

test('the help step only targets the word round Help button, not the sound lesson Mouth tip', () => {
  assert.equal(step('help').target, '.reading-round-footer .reading-help-button:has(.lucide-lightbulb)');
});

test('saved flags become progress', () => {
  const progress = guideProgress({ 'book1-guide:hear': true, [BOOK1_GUIDE_SKIPPED]: true, other: true });
  assert.deepEqual([...progress.done], ['hear']);
  assert.equal(progress.skipped, true);
  assert.equal(guideKey('mic'), 'book1-guide:mic');
  assert.equal(BOOK1_GUIDE_SKIPPED, 'book1-guide:skipped');
});

test('a progress reset starts a fresh Book 1 tour without forgetting the prior tour', () => {
  const activities = { 'book1-guide:hear': true, [BOOK1_GUIDE_SKIPPED]: true };
  assert.equal(guideProgress(activities, 1).done.size, 0);
  assert.equal(guideProgress(activities, 1).skipped, false);
  assert.equal(guideKey('hear', 1), 'book1-guide:1:hear');
  assert.equal(guideSkippedKey(1), 'book1-guide:1:skipped');
});

test('the next step is the first unfinished one on screen', () => {
  assert.equal(nextGuideStep(new Set(['turn-page']), false, onScreen('mic', 'find-letter'))?.id, 'find-letter');
});

test('steps do not wait for earlier ones', () => {
  assert.equal(nextGuideStep(new Set(), false, onScreen('drag-letter'))?.id, 'drag-letter');
});

test('skipped, finished or nothing on screen means no step', () => {
  assert.equal(nextGuideStep(new Set(), true, onScreen(...ALL)), null);
  assert.equal(nextGuideStep(new Set(ALL), false, onScreen(...ALL)), null);
  assert.equal(nextGuideStep(new Set(), false, () => false), null);
});

test('find-letter points to the marked answer in guided practice', () => {
  assert.equal(step('find-letter').target, '.camp-word button[data-book1-answer]');
});

test('the hear step ignores Find the sound and Return to my trail', () => {
  assert.equal(step('hear').target, '.camp-lesson .world-primary:not(:disabled):has(.lucide-volume-2)');
  assert.match(step('blend-hear').target, /^\.book-blending-lesson.+:not\(:disabled\):has\(\.lucide-volume-2\)$/);
  assert.equal(nextGuideStep(new Set<GuideStepId>(['hear']), false, onScreen('blend-hear'))?.id, 'blend-hear');
});

const fresh = { done: new Set<GuideStepId>(), skipped: false };
test('a first-time learner is asked to choose', () => {
  assert.equal(needsGuideChoice({}, [], fresh), true);
  assert.equal(needsGuideChoice({ other: true }, ['lanterns:sun'], fresh), true);
});

test('a saved choice is not asked again', () => {
  assert.equal(needsGuideChoice({ [guideChosenKey()]: true }, [], fresh), false);
  assert.equal(needsGuideChoice({}, [], { ...fresh, skipped: true }), false);
});

test('learners who already started Book 1 or its tour are not asked', () => {
  assert.equal(needsGuideChoice({}, ['gate:mango'], fresh), false);
  assert.equal(needsGuideChoice({}, [], { ...fresh, done: new Set<GuideStepId>(['hear']) }), false);
});

test('a progress reset asks again', () => {
  assert.equal(guideChosenKey(1), 'book1-guide:1:chosen');
  assert.equal(needsGuideChoice({ [guideChosenKey()]: true }, [], fresh, 1), true);
});

test('the box fits the letters, not the whole row', () => {
  assert.equal(step('find-letter').ring ?? step('find-letter').target, '.camp-word button[data-book1-answer]');
  assert.equal(step('drag-letter').ring, '.book-sound-join [role=button]');
});

test('the choice and every demo wait for the audio to finish', () => {
  const source = readFileSync(new URL('../src/app/components/Book1Guide.tsx', import.meta.url), 'utf8');
  assert.match(source, /open=\{choosing && quiet\}/);
  assert.match(source, /step\?\.id !== next\.id && speakerBusy\(\)/);
});
