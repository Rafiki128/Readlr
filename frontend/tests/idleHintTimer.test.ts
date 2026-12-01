import test from 'node:test';
import assert from 'node:assert/strict';
import { IDLE_HINT_TIMINGS, IdleHintTimer, isProgress } from '../src/app/components/idleHintTimer.ts';

type State = { step: string | null; busy: boolean; maxLevel: number };
const ready: State = { step: 'hear', busy: false, maxLevel: 3 };
// Advances in 200 ms ticks, like the component.
function runner() {
  const timer = new IdleHintTimer();
  let now = 0;
  timer.tick(now, ready);
  return {
    timer,
    run(ms: number, state: State = ready) {
      let level = 0;
      for (const end = now + ms; now < end;) { now += 200; level = timer.tick(now, state); }
      return { level };
    },
    jump(ms: number) { now += ms; return { level: timer.tick(now, ready) }; },
  };
}

test('the approved timings are the defaults', () => {
  assert.deepEqual(IDLE_HINT_TIMINGS, { levels: [8000, 16000, 26000], autoNextMs: 6000 });
});

test('hints grow at 8, 16 and 26 seconds', () => {
  const { run } = runner();
  assert.equal(run(7800).level, 0);
  assert.equal(run(200).level, 1);
  assert.equal(run(7800).level, 1);
  assert.equal(run(200).level, 2);
  assert.equal(run(9800).level, 2);
  assert.deepEqual(run(200), { level: 3 });
});

test('the wait so far is readable, so Continue can move on by itself', () => {
  const { timer, run } = runner();
  run(6000);
  assert.equal(timer.waited, 6000);
  timer.reset();
  assert.equal(timer.waited, 0);
});

test('a progress action starts again from zero', () => {
  const { timer, run } = runner();
  run(20000);
  timer.reset();
  assert.equal(run(7800).level, 0);
  assert.equal(run(200).level, 1);
});

test('a new step clears the hint', () => {
  const { run } = runner();
  run(20000);
  assert.equal(run(200, { ...ready, step: 'mic' }).level, 0);
});

test('busy time is not counted and the elapsed time is kept', () => {
  const { run } = runner();
  run(7000);
  assert.equal(run(60000, { ...ready, busy: true }).level, 0);
  assert.equal(run(800).level, 0);
  assert.equal(run(200).level, 1);
});

test('a control that is briefly unavailable pauses instead of resetting', () => {
  const { run } = runner();
  run(7000);
  assert.deepEqual(run(5000, { ...ready, step: null }), { level: 0 });
  assert.equal(run(1000).level, 1);
});

test('a capped step never goes past level 2', () => {
  const { run } = runner();
  assert.deepEqual(run(120000, { ...ready, maxLevel: 2 }), { level: 2 });
});

test('a sleeping device does not jump ahead', () => {
  assert.equal(runner().jump(600000).level, 0);
});

test('a fresh timer, as after leaving Book 1, starts at zero', () => {
  runner().run(30000);
  assert.equal(new IdleHintTimer().tick(999999, ready), 0);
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
