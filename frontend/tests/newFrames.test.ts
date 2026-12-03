import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { newFramesStorageKey, queueNewFrames, takeNewFrames } from '../src/hooks/newFrames.ts';
import { clearLearnerDeviceData } from '../src/hooks/learnerDeviceData.ts';

class MemoryStorage {
  values = new Map<string, string>();
  get length() { return this.values.size; }
  key(index: number) { return [...this.values.keys()][index] ?? null; }
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) { this.values.set(key, value); }
  removeItem(key: string) { this.values.delete(key); }
}

const frame = (id: number, just_unlocked?: boolean) => ({ id, name: `Frame ${id}`, asset_key: `frame-${id}`, just_unlocked });

test('only just-unlocked borders are queued, once each, per account', () => {
  const storage = new MemoryStorage();
  assert.equal(queueNewFrames(storage, 3, [frame(1), frame(2, false)]), false);
  assert.equal(queueNewFrames(storage, 3, [frame(1, true), frame(2)]), true);
  assert.equal(queueNewFrames(storage, 3, [frame(1, true)]), false);
  assert.equal(queueNewFrames(storage, 4, [frame(5, true)]), true);
  assert.deepEqual(takeNewFrames(storage, 3), [{ id: 1, name: 'Frame 1', asset_key: 'frame-1' }]);
  assert.deepEqual(takeNewFrames(storage, 3), []);
  assert.equal(takeNewFrames(storage, 4).length, 1);
});

test('a damaged queue is ignored instead of breaking the home screen', () => {
  const storage = new MemoryStorage();
  storage.setItem(newFramesStorageKey(3), '{oops');
  assert.deepEqual(takeNewFrames(storage, 3), []);
  storage.setItem(newFramesStorageKey(3), JSON.stringify([{ id: 'x' }, { id: 2, name: 'Ok', asset_key: 'ok' }]));
  assert.deepEqual(takeNewFrames(storage, 3), [{ id: 2, name: 'Ok', asset_key: 'ok' }]);
});

test('the border celebration waits for the downloads dialog and the world tour', () => {
  const app = readFileSync(new URL('../src/app/App.tsx', import.meta.url), 'utf8');
  const downloads = readFileSync(new URL('../src/app/components/BookResourceDownloads.tsx', import.meta.url), 'utf8');
  assert.match(app, /earnedFrames && currentScreen === "stage-selection"[^\n]*!downloadsOpen && !worldTourOpen/);
  assert.match(app, /<BookResourceDownloads[^\n]*onOpenChange=\{setDownloadsOpen\}/);
  assert.match(downloads, /onOpenChange\?\.\(true\);\s*return \(\) => onOpenChange\?\.\(false\);/);
  assert.match(downloads, /<Dialog\.Root open=\{isOpen\}/);
});

test('logout clears the account border queue', () => {
  const storage = new MemoryStorage();
  queueNewFrames(storage, 3, [frame(1, true)]);
  queueNewFrames(storage, 30, [frame(1, true)]);
  clearLearnerDeviceData(storage, 7, 3, false);
  assert.deepEqual([...storage.values.keys()], [newFramesStorageKey(30)]);
});
