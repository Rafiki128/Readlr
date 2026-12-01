import test from 'node:test';
import assert from 'node:assert/strict';
import { acceptCurriculumReceipt, isCurriculumSnapshot, reconcileCurriculum } from '../src/hooks/curriculumSyncState.ts';
import { emptyLearnerCurriculumState } from '../src/hooks/learnerCurriculumState.ts';

test('a reconnect combines pending work with progress from another device', () => {
  const local = { ...emptyLearnerCurriculumState(), pendingSync: true, resetRevision: 0, guidedStops: ['gate:mango'], carouselFocus: 1 };
  const remote = { ...emptyLearnerCurriculumState(), resetRevision: 0, guidedStops: ['gate:apple'], updatedAt: '2026-12-02T00:00:00Z' };
  const { state, reset } = reconcileCurriculum(local, remote);
  assert.equal(reset, false);
  assert.deepEqual(state.guidedStops.sort(), ['gate:apple', 'gate:mango']);
  assert.equal(state.carouselFocus, 1);
  assert.equal(state.pendingSync, true);
});

test('a delayed receipt does not erase a newer local save', () => {
  const saved = { ...emptyLearnerCurriculumState(), resetRevision: 0, guidedStops: ['gate:mango'] };
  const latest = { ...saved, pendingSync: true, guidedStops: [...saved.guidedStops, 'gate:apple'] };
  const result = acceptCurriculumReceipt(latest, saved, true);
  assert.deepEqual(result.state.guidedStops, latest.guidedStops);
  assert.equal(result.state.pendingSync, true);
  assert.equal(acceptCurriculumReceipt(saved, saved, false).state.pendingSync, false);
});

test('an authoritative teacher reset does not replay older pending stops', () => {
  const local = { ...emptyLearnerCurriculumState(), resetRevision: 3, pendingSync: true, guidedStops: ['gate:top'] };
  const remote = { ...emptyLearnerCurriculumState(), resetRevision: 4, guidedStops: ['lanterns:games'] };
  const result = reconcileCurriculum(local, remote);
  assert.equal(result.reset, true);
  assert.deepEqual(result.state.guidedStops, ['lanterns:games']);
  assert.equal(result.state.resetRevision, 4);
  assert.equal(result.state.pendingSync, false);
});

test('a recovered identical server copy does not need another write', () => {
  const saved = { ...emptyLearnerCurriculumState(), resetRevision: 0, guidedStops: ['gate:top'] };
  assert.equal(reconcileCurriculum({ ...saved, pendingSync: true }, saved).state.pendingSync, false);
  assert.equal(isCurriculumSnapshot(saved), true);
  assert.equal(isCurriculumSnapshot({ success: true }), false);
});
