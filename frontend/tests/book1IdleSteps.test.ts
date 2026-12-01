import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BOOK1_IDLE_STEPS, IDLE_ASSIST, IDLE_BUSY, handPath, maxHintLevel, movesOn, nextIdleStep, type IdleStepId } from '../src/app/components/book1IdleSteps.ts';
import * as speaker from '../src/hooks/speaker.ts';

const step = (id: IdleStepId) => BOOK1_IDLE_STEPS.find(item => item.id === id)!;
const on = (...ids: IdleStepId[]) => (selector: string) => ids.some(id => step(id).when === selector);

test('every activity type has a hint', () => {
  assert.deepEqual(BOOK1_IDLE_STEPS.map(item => item.id), ['mic-free', 'mic-help', 'auto-next', 'continue', 'hear', 'find-letter', 'mic', 'drag-letter', 'sort-picture', 'train', 'choices', 'close-book', 'open-stop', 'page-back', 'page-next']);
});

test('answer areas light every answer together, never one of them', () => {
  for (const id of ['find-letter', 'drag-letter', 'sort-picture', 'train', 'choices'] as const) {
    assert.doesNotMatch(step(id).ring, /:(first|last|nth|not)|is-hint|is-faded|aria-label|gate-drop|mango/, id);
  }
  for (const id of ['drag-letter', 'sort-picture', 'train'] as const) assert.ok(step(id).dragTo, id);
});

test('the box fits the answers instead of the whole row', () => {
  for (const id of ['find-letter', 'drag-letter', 'sort-picture', 'train', 'choices'] as const) assert.match(step(id).ring, /button|gate-piece/, id);
  assert.equal(step('train').dragTo, '.gate-carriages .gate-carriage');
  assert.equal(step('sort-picture').dragTo, '.gate-baskets .gate-basket');
});

test('only the Continue button of an answered task moves on by itself', () => {
  assert.deepEqual(BOOK1_IDLE_STEPS.filter(item => item.autoNext).map(item => item.id), ['auto-next']);
  assert.equal(step('auto-next').when, '.reading-round-footer>.reading-primary:not(:disabled)');
});

test('the final gate never moves on by itself', () => {
  assert.equal(movesOn(step('auto-next'), false), true);
  assert.equal(movesOn(step('auto-next'), true), false);
  assert.equal(movesOn(step('continue'), false), false);
  assert.equal(movesOn(null, false), false);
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

test('the final gate and learners who know how stop at level 2', () => {
  assert.equal(maxHintLevel({ checkpoint: false, knowHow: false }), 3);
  assert.equal(maxHintLevel({ checkpoint: true, knowHow: false }), 2);
  assert.equal(maxHintLevel({ checkpoint: false, knowHow: true }), 2);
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

test('hints only draw: the one thing they may press is Continue after its wait', () => {
  const source = readFileSync(new URL('../src/app/components/Book1IdleHints.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /dispatchEvent|localStorage|patchLearner|pathwayEvent|fetch\(|narrateText|useMiloInstruction|useBridgeAudio/);
  assert.equal(source.match(/\.click\(/g)?.length, 1);
  assert.match(source, /const counting = movesOn\(step, checkpoint\);[\s\S]*if \(step && counting && !busy && timer\.waited >= IDLE_HINT_TIMINGS\.autoNextMs/);
});

// The sample tile reaches from 18 px left to 26 px right of the fingertip.
const VIEW = { width: 1280, height: 800 };
test('a click demo presses a sample tile beside the answers', () => {
  const area = { left: 200, top: 100, right: 500, bottom: 200 };
  for (const id of ['find-letter', 'choices'] as const) assert.equal(step(id).area, true, id);
  const { start, end, sample } = handPath(area, null, true, VIEW);
  assert.equal(end, null);
  assert.equal(sample, true);
  assert.ok(start.x - 18 >= area.right && start.y > area.top && start.y < area.bottom);
});

test('a drag demo moves beside the pieces, from the tray to the boxes', () => {
  const tray = { left: 200, top: 220, right: 500, bottom: 320 }, drop = { left: 220, top: 100, right: 480, bottom: 200 };
  const { start, end } = handPath(tray, drop, false, VIEW);
  assert.ok(start.x - 18 >= tray.right && end!.x - 18 >= drop.right);
  assert.equal(start.y, 270);
  assert.equal(end!.y, 150);
});

test('on a phone the sample goes below the answers, or along the screen edge for a drag', () => {
  const phone = { width: 375, height: 740 };
  const wide = { left: 8, top: 100, right: 355, bottom: 300 };
  const tap = handPath(wide, null, true, phone).start;
  assert.ok(tap.y - 10 >= wide.bottom && tap.x + 26 <= 375);
  const low = { ...wide, bottom: 735 };
  assert.ok(handPath(low, null, true, phone).start.y + 34 <= low.top);
  const drag = handPath(wide, low, false, phone).start;
  assert.ok(drag.x <= 375 - 12 && drag.x - 18 >= wide.right - 10);
});

test('a single control is pointed at directly', () => {
  assert.deepEqual(handPath({ left: 100, top: 100, right: 200, bottom: 160 }, null, false, { width: 1280, height: 800 }).start, { x: 150, y: 146 });
});
