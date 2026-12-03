import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { recordedLine } from '../src/hooks/recordedLines.ts';
import { dismissSticker, earnedStickerIds, nextSticker, queueStickers, revealPlan, stickerQueueKey, stickersToCelebrate } from '../src/hooks/stickerRewards.ts';
import { clearLearnerDeviceData } from '../src/hooks/learnerDeviceData.ts';

class MemoryStorage {
  values = new Map<string, string>();
  get length() { return this.values.size; }
  key(index: number) { return [...this.values.keys()][index] ?? null; }
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) { this.values.set(key, value); }
  removeItem(key: string) { this.values.delete(key); }
}

const live = { preview: false, confirmed: true };
const source = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('earned stickers follow the Sticker Book rules', () => {
  assert.deepEqual(earnedStickerIds([], []), []);
  assert.deepEqual(earnedStickerIds(['gate:mango', 'gate:games', 'market:blend'], []), ['gate:mango', 'market:blend']);
  assert.deepEqual(earnedStickerIds([], ['lanterns']), ['lanterns:blend', 'lanterns:complete']);
});

test('finishing a stop celebrates its sticker', () => {
  assert.deepEqual(stickersToCelebrate(earnedStickerIds([], []), earnedStickerIds(['gate:mango'], []), live), ['gate:mango']);
  assert.deepEqual(stickersToCelebrate(earnedStickerIds([], []), earnedStickerIds(['garden:blend'], []), live), ['garden:blend']);
});

test('finishing a book celebrates its sticker, plus the helper sticker when that stop was skipped', () => {
  const stops = ['gate:mango', 'gate:apple', 'gate:top', 'gate:blend', 'gate:games'];
  assert.deepEqual(stickersToCelebrate(earnedStickerIds(stops, []), earnedStickerIds(stops, ['gate']), live), ['gate:complete']);
  assert.deepEqual(stickersToCelebrate(earnedStickerIds([], []), earnedStickerIds([], ['hall']), live), ['hall:blend', 'hall:complete']);
});

test('replays, previews and unconfirmed book results celebrate nothing', () => {
  const done = earnedStickerIds(['gate:blend'], ['gate']);
  assert.deepEqual(stickersToCelebrate(done, done, live), []);
  assert.deepEqual(stickersToCelebrate([], done, { preview: true, confirmed: true }), []);
  assert.deepEqual(stickersToCelebrate([], done, { preview: false, confirmed: false }), []);
});

test('the queue shows one sticker at a time, in order, once each, per account', () => {
  const storage = new MemoryStorage();
  assert.equal(nextSticker(storage, 3), null);
  assert.equal(queueStickers(storage, 3, ['gate:blend', 'gate:complete']), true);
  assert.equal(queueStickers(storage, 3, ['gate:blend']), false);
  assert.equal(queueStickers(storage, 4, ['market:blend']), true);
  assert.equal(nextSticker(storage, 3), 'gate:blend');
  assert.equal(nextSticker(storage, 3), 'gate:blend', 'a refresh before closing shows the same sticker again');
  dismissSticker(storage, 3, 'gate:blend');
  assert.equal(nextSticker(storage, 3), 'gate:complete');
  dismissSticker(storage, 3, 'gate:complete');
  assert.equal(nextSticker(storage, 3), null);
  assert.equal(storage.getItem(stickerQueueKey(3)), null);
  assert.equal(nextSticker(storage, 4), 'market:blend');
});

test('a damaged queue is ignored', () => {
  const storage = new MemoryStorage();
  storage.setItem(stickerQueueKey(3), '{oops');
  assert.equal(nextSticker(storage, 3), null);
  storage.setItem(stickerQueueKey(3), JSON.stringify([7, 'gate:top']));
  assert.equal(nextSticker(storage, 3), 'gate:top');
});

test('logout clears the learner sticker queue', () => {
  const storage = new MemoryStorage();
  queueStickers(storage, 7, ['gate:top']);
  queueStickers(storage, 70, ['gate:top']);
  clearLearnerDeviceData(storage, 7, 3, false);
  assert.deepEqual([...storage.values.keys()], [stickerQueueKey(70)]);
});

test('reduced motion skips the wrapped wiggle and the confetti', () => {
  assert.deepEqual(revealPlan(false), { wrapped: true, confetti: true });
  assert.deepEqual(revealPlan(true), { wrapped: false, confetti: false });
});

test('Milo has a recording and mouth cues for every sticker line', () => {
  const lines = ['You earned a new sticker!', 'You earned the Sound Weaver sticker!', 'You earned the Crown Reader sticker!'];
  for (const line of lines) {
    const file = recordedLine(line);
    assert.ok(file, `${line} has a recording`);
    assert.ok(existsSync(new URL(`../public${file}`, import.meta.url)));
    assert.ok(existsSync(new URL(`../public${file!.replace(/\.wav$/, '.lip.json')}`, import.meta.url)));
  }
  assert.match(source('../src/app/components/StickerRewardDialog.tsx'), /"You earned a new sticker!"/);
});

test('the guided tour never saves a stop, so it never earns a sticker', () => {
  for (const file of ['Book1Guide.tsx', 'Book1IdleHints.tsx', 'Book1WorkedExample.tsx', 'ReadingWorldTour.tsx']) {
    assert.doesNotMatch(source(`../src/app/components/${file}`), /saveGuidedReadingStop|completeLocalReadingChapter|queueStickers/);
  }
});

test('the tour pauses while a reward pop-up is open', () => {
  assert.match(source('../src/app/components/Book1IdleHints.tsx'), /inBookCheckpoint = \(\) => document\.querySelector\('\[data-book-checkpoint\],\[data-reward-popup\]'\)/);
  assert.match(source('../src/app/components/StickerRewardDialog.tsx'), /data-reward-popup/);
});

test('pop-ups never overlap: stickers wait for the book map, and borders wait for stickers', () => {
  const journey = source('../src/app/components/ReadingJourney.tsx');
  assert.match(journey, /\(stickerHold\|\|stickerReward\.current\)&&<span data-reward-popup hidden\/>/, 'the tour also pauses while a sticker waits for the map');
  assert.match(journey, /stickerReward\.current&&!stickerHold&&!mapCelebration&&!featureReward&&/);
  const app = source('../src/app/App.tsx');
  assert.match(app, /curriculumSticker\.current && currentScreen === "stage-selection" && !stageComplete && !stickerReward && !journeyActivityOpen && !downloadsOpen && !worldTourOpen/);
  assert.match(app, /earnedFrames && currentScreen === "stage-selection"[^\n]*!worldTourOpen && !curriculumSticker\.current/);
});
