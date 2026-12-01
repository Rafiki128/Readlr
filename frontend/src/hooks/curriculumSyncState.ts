import { mergeLearnerCurriculumState, type LearnerCurriculumState } from './learnerCurriculumState.ts';

export function isCurriculumSnapshot(value: unknown): value is LearnerCurriculumState {
  const s = value as Partial<LearnerCurriculumState> | null;
  return !!s && s.schemaVersion === 1 && Array.isArray(s.guidedStops) && Array.isArray(s.soundRecordings)
    && !!s.guidedActivities && !!s.guidedRounds
    && typeof s.campOrientationStep === 'number' && typeof s.carouselFocus === 'number'
    && typeof s.stickerBookOpened === 'boolean' && typeof s.updatedAt === 'string'
    && (s.resetRevision === undefined || (Number.isInteger(s.resetRevision) && s.resetRevision >= 0));
}

const content = ({ updatedAt, pendingSync, resetRevision, ...state }: LearnerCurriculumState) => JSON.stringify(state);

export function reconcileCurriculum(local: LearnerCurriculumState, remote: LearnerCurriculumState) {
  const reset = remote.resetRevision !== undefined && remote.resetRevision !== (local.resetRevision ?? 0);
  if (reset) return { state: { ...remote, pendingSync: false }, reset };
  const combined = mergeLearnerCurriculumState(local, remote);
  if (local.pendingSync) combined.carouselFocus = local.carouselFocus;
  return { state: { ...combined, pendingSync: content(combined) !== content(remote) }, reset };
}

export function acceptCurriculumReceipt(
  local: LearnerCurriculumState, remote: LearnerCurriculumState, changedWhileSaving: boolean,
) {
  if (!changedWhileSaving) return { state: { ...remote, pendingSync: false }, reset: false };
  return reconcileCurriculum(local, remote);
}
