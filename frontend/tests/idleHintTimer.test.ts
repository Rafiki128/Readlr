import test from 'node:test';
import assert from 'node:assert/strict';
import { BOOK1_IDLE_HINT_MS, IdleHintTimer, isProgress } from '../src/app/components/idleHintTimer.ts';

type State = { step: string | null; busy: boolean };
const ready: State = { step: 'hear', busy: false };
// Advances in 200 ms ticks, like the component.
function runner() {
  const timer = new IdleHintTimer();
  let now = 0;
  timer.tick(now, ready);
  return {
    timer,
    run(ms: number, state: State = ready) {
      let due = false;
      for (const end = now + ms; now < end;) { now += 200; due = timer.tick(now, state); }
      return due;
    },
    jump(ms: number) { now += ms; return timer.tick(now, ready); },
  };
}

test('the hint is ready after five seconds, not before', () => {
  assert.equal(BOOK1_IDLE_HINT_MS, 5000);
  const { run } = runner();
  assert.equal(run(4800), false);
  assert.equal(run(200), true);
});

test('a progress action starts again from zero', () => {
  const { timer, run } = runner();
  run(20000);
  timer.reset();
  assert.equal(run(5000), false);
  assert.equal(run(200), true);
});

test('a new step clears the hint', () => {
  const { run } = runner();
  run(20000);
  assert.equal(run(200, { ...ready, step: 'mic' }), false);
});

test('narration or recording requires a fresh five seconds when the board is ready', () => {
  const { run } = runner();
  run(4600);
  assert.equal(run(60000, { ...ready, busy: true }), false);
  assert.equal(run(5000), false);
  assert.equal(run(200), true);
});

test('a disabled control cannot demonstrate until it has been ready for five seconds', () => {
  const { run } = runner();
  run(4600);
  assert.equal(run(5000, { ...ready, step: null }), false);
  assert.equal(run(5000), false);
  assert.equal(run(200), true);
});

test('a sleeping device does not jump ahead', () => {
  assert.equal(runner().jump(600000), false);
});

test('a fresh timer, as after leaving Book 1, starts at zero', () => {
  runner().run(30000);
  assert.equal(new IdleHintTimer().tick(999999, ready), false);
});

const none = { onAction: false, onDrag: false, moved: 0 };
test('mouse movement, scrolling and background clicks are not progress', () => {
  for (const type of ['pointermove', 'mousemove', 'mouseover', 'scroll', 'wheel', 'click']) assert.equal(isProgress({ ...none, type }), false, type);
  assert.equal(isProgress({ ...none, type: 'pointermove', onAction: true, moved: 500 }), false);
});

test('using a step control is progress', () => {
  assert.equal(isProgress({ ...none, type: 'click', onAction: true }), true);
  assert.equal(isProgress({ ...none, type: 'keydown', key: 'Enter', onAction: true }), true);
  assert.equal(isProgress({ ...none, type: 'keydown', key: 'Tab', onAction: true }), false);
});

test('a drag counts only after it moves more than 8 px', () => {
  assert.equal(isProgress({ ...none, type: 'pointermove', onDrag: true, moved: 8 }), false);
  assert.equal(isProgress({ ...none, type: 'pointermove', onDrag: true, moved: 9 }), true);
});
