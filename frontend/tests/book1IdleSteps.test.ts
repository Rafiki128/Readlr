import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BOOK1_IDLE_STEPS, IDLE_ASSIST, IDLE_BUSY, nextIdleStep, type IdleStepId } from '../src/app/components/book1IdleSteps.ts';
import * as speaker from '../src/hooks/speaker.ts';

const step = (id: IdleStepId) => BOOK1_IDLE_STEPS.find(item => item.id === id)!;
const on = (...ids: IdleStepId[]) => (selector: string) => ids.some(id => step(id).when === selector);

test('every activity type has a hint', () => {
  assert.deepEqual(BOOK1_IDLE_STEPS.map(item => item.id), ['mic-free', 'mic-help', 'next', 'continue', 'hear', 'find-letter', 'mic', 'drag-letter', 'sort-picture', 'train', 'choices', 'close-book', 'open-stop', 'page-back', 'page-next']);
});

test('practice helps with the correct letter, but any real letter tap restarts the wait', () => {
  assert.equal(step('find-letter').ring, '.camp-word button[data-book1-answer]');
  assert.equal(step('find-letter').action, '.camp-word button');
  for (const id of ['drag-letter', 'sort-picture', 'train'] as const) assert.ok(step(id).dragTo, id);
});

test('the box fits the answers instead of the whole row', () => {
  for (const id of ['find-letter', 'drag-letter', 'sort-picture', 'train', 'choices'] as const) assert.match(step(id).ring, /button|gate-piece/, id);
  assert.equal(step('train').dragTo, '.gate-carriages .gate-carriage');
  assert.equal(step('sort-picture').dragTo, '.gate-baskets .gate-basket');
});

test('a ready next button can be highlighted without advancing the task', () => {
  assert.equal(step('next').when, '.reading-round-footer>.reading-primary:not(:disabled)');
});

test('every hint has a short line for screen readers', () => {
  for (const item of BOOK1_IDLE_STEPS) assert.ok(item.label.endsWith('.') && item.label.split(' ').length <= 8, item.label);
});

test('the microphone-free route is offered only when recording is unavailable', () => {
  assert.equal(nextIdleStep(on('mic', 'mic-help'), false)?.id, 'mic');
  assert.equal(nextIdleStep(on('mic', 'mic-help'), true)?.id, 'mic-help');
  assert.equal(nextIdleStep(on('mic', 'mic-free'), true)?.id, 'mic-free');
  assert.equal(nextIdleStep(on('mic'), true)?.id, 'mic');
});

test('a ready continue button comes before the finished activity', () => {
  assert.equal(nextIdleStep(on('choices', 'continue'), false)?.id, 'continue');
});

test('the current stop comes before the page arrows', () => {
  assert.equal(nextIdleStep(on('open-stop', 'page-next'), false)?.id, 'open-stop');
  assert.equal(nextIdleStep(on('page-back', 'page-next'), false)?.id, 'page-back');
});

test('nothing to act on means no hint', () => {
  assert.equal(nextIdleStep(() => false, true), null);
});

test('every class the hints look for still exists in the Book 1 screens', () => {
  const source = ['ChroniclePages', 'ChronicleBookWorld', 'SoundLearningCamp', 'ChronicleBlendLesson', 'FirstGateGames', 'ReadingJourney', 'MiloSays', 'useWorldExit']
    .map(name => readFileSync(new URL(`../src/app/components/${name}.${name === 'useWorldExit' ? 'ts' : 'tsx'}`, import.meta.url), 'utf8')).join('\n');
  // Icon classes come from lucide, and the task-kind class is built from a template.
  const generated = /^(lucide-|reading-play--read$)/;
  const selectors = [IDLE_ASSIST, IDLE_BUSY, ...BOOK1_IDLE_STEPS.flatMap(item => [item.when, item.ring, item.dragTo ?? '', item.action])].join(',');
  for (const match of selectors.match(/\.[a-z][\w-]*/g)!) {
    const name = match.slice(1);
    if (!generated.test(name)) assert.ok(source.includes(name), name);
  }
});

test('the speaker is busy while a sound plays, waits, or sits in the gap', async () => {
  speaker.stopSpeaker();
  assert.equal(speaker.speakerBusy(), false);
  const release = speaker.interruptNow({}, () => {});
  assert.equal(speaker.speakerBusy(), true);
  const waiting = speaker.waitTurn({}, () => {});
  release();
  assert.equal(speaker.speakerBusy(), true);
  (await waiting)();
  assert.equal(speaker.speakerBusy(), false);
});

test('hints do not act on the board or show worked examples in a checkpoint', () => {
  const source = readFileSync(new URL('../src/app/components/Book1IdleHints.tsx', import.meta.url), 'utf8');
  const worked = readFileSync(new URL('../src/app/components/Book1WorkedExample.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(source + worked, /\.click\(|dispatchEvent|localStorage|patchLearner|pathwayEvent|fetch\(|getUserMedia|new MediaRecorder/);
  assert.match(source, /const busy = .*inBookCheckpoint\(\)/);
  assert.match(source, /if \(!playing && history !== 'tried'\) return null/);
});
