export interface EarnedFrame { id: number; name: string; asset_key: string }
type QueueStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export const newFramesStorageKey = (userId: number) => `readlr_new_frames_user_${userId}`;
export const NEW_FRAMES_EVENT = 'readlr:new-frames';

function readQueue(storage: QueueStorage, userId: number): EarnedFrame[] {
  try {
    const value: unknown = JSON.parse(storage.getItem(newFramesStorageKey(userId)) ?? '[]');
    return Array.isArray(value) ? value.filter((frame): frame is EarnedFrame =>
      typeof frame?.id === 'number' && typeof frame?.name === 'string' && typeof frame?.asset_key === 'string') : [];
  } catch {
    return [];
  }
}

// Adds borders the server just unlocked to this account's celebration queue; returns true when any were added.
export function queueNewFrames(storage: QueueStorage, userId: number, frames: Array<EarnedFrame & { just_unlocked?: boolean }>): boolean {
  const queued = readQueue(storage, userId);
  const added = frames.filter(frame => frame.just_unlocked && !queued.some(item => item.id === frame.id))
    .map(({ id, name, asset_key }) => ({ id, name, asset_key }));
  if (added.length) storage.setItem(newFramesStorageKey(userId), JSON.stringify([...queued, ...added]));
  return added.length > 0;
}

// Returns the queued borders and empties the queue so each one is celebrated once.
export function takeNewFrames(storage: QueueStorage, userId: number): EarnedFrame[] {
  const queued = readQueue(storage, userId);
  storage.removeItem(newFramesStorageKey(userId));
  return queued;
}
