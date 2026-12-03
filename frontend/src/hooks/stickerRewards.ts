import { BOOK_IDS } from "./rewardCounts.ts";

type QueueStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export const stickerQueueKey = (learnerId: number) => `readlr_sticker_rewards_v1_${learnerId}`;
export const STICKER_REWARDS_EVENT = "readlr:sticker-rewards";

/** Reading sticker ids earned from saved stops and completed books, using the Sticker Book's rules. */
export function earnedStickerIds(guidedStops: readonly string[], completedBooks: readonly string[]): string[] {
  const stops = new Set(guidedStops);
  const done = new Set(completedBooks);
  return [
    ...["mango", "apple", "top"].map(word => `gate:${word}`).filter(id => stops.has(id)),
    ...BOOK_IDS.flatMap(book => [
      ...(stops.has(`${book}:blend`) || done.has(book) ? [`${book}:blend`] : []),
      ...(done.has(book) ? [`${book}:complete`] : []),
    ]),
  ];
}

/** Stickers a saved result newly earned; previews and unconfirmed results earn none, and replays find nothing new. */
export function stickersToCelebrate(before: readonly string[], after: readonly string[], result: { preview: boolean; confirmed: boolean }): string[] {
  if (result.preview || !result.confirmed) return [];
  const had = new Set(before);
  return after.filter(id => !had.has(id));
}

function readQueue(storage: QueueStorage, learnerId: number): string[] {
  try {
    const value: unknown = JSON.parse(storage.getItem(stickerQueueKey(learnerId)) ?? "[]");
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

/** Adds stickers to this learner's reveal queue; returns true when any were added. */
export function queueStickers(storage: QueueStorage, learnerId: number, ids: readonly string[]): boolean {
  const queued = readQueue(storage, learnerId);
  const added = ids.filter((id, index) => !queued.includes(id) && ids.indexOf(id) === index);
  if (added.length) storage.setItem(stickerQueueKey(learnerId), JSON.stringify([...queued, ...added]));
  return added.length > 0;
}

/** The sticker to reveal next; it stays queued until the learner closes it. */
export function nextSticker(storage: QueueStorage, learnerId: number): string | null {
  return readQueue(storage, learnerId)[0] ?? null;
}

export function dismissSticker(storage: QueueStorage, learnerId: number, id: string) {
  const rest = readQueue(storage, learnerId).filter(item => item !== id);
  if (rest.length) storage.setItem(stickerQueueKey(learnerId), JSON.stringify(rest));
  else storage.removeItem(stickerQueueKey(learnerId));
}

/** Reduced motion skips the wrapped wiggle and the confetti and simply fades the sticker in. */
export const revealPlan = (reducedMotion: boolean) => ({ wrapped: !reducedMotion, confetti: !reducedMotion });
