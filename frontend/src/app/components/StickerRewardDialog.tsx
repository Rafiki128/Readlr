import { useCallback, useEffect, useMemo, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import confetti from "canvas-confetti";
import { BookOpen, Gift } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";
import type { AlbumSticker } from "./StickerAlbum";
import { readingStickers } from "./StickerBook";
import { useMiloInstruction } from "./MiloSays";
import { useFrames } from "../hooks/useFrames";
import { BOOK_IDS } from "../../hooks/rewardCounts";
import { dismissSticker, nextSticker, revealPlan, STICKER_REWARDS_EVENT } from "../../hooks/stickerRewards";
import "./stickerReward.css";

// Short enough to feel like a surprise; tapping the present opens it sooner.
const WRAPPED_MS = 900;

/** The first queued sticker for this learner and a way to close it, so pop-ups appear one at a time. */
export function useStickerRewardQueue(learnerId: number | null) {
  const [id, setId] = useState<string | null>(null);
  useEffect(() => {
    if (learnerId === null) { setId(null); return; }
    const read = () => { try { setId(nextSticker(localStorage, learnerId)); } catch { setId(null); } };
    read();
    window.addEventListener(STICKER_REWARDS_EVENT, read);
    return () => window.removeEventListener(STICKER_REWARDS_EVENT, read);
  }, [learnerId]);
  const [closed, setClosed] = useState<string | null>(null);
  const current = useMemo(() => (id && id !== closed ? readingStickers().find(sticker => sticker.id === id) ?? null : null), [id, closed]);
  const dismiss = useCallback(() => {
    if (learnerId === null || !id) return;
    // Closing never depends on storage, so a failed write cannot trap the learner.
    setClosed(id);
    try { dismissSticker(localStorage, learnerId, id); } catch { /* The reveal simply shows again next visit. */ }
    window.dispatchEvent(new Event(STICKER_REWARDS_EVENT));
  }, [learnerId, id]);
  // An id with no sticker is dropped so it can never block the queue.
  useEffect(() => { if (id && id !== closed && !current) dismiss(); }, [id, closed, current, dismiss]);
  return { current, dismiss };
}

/** A wrapped present that opens with confetti to reveal one newly earned sticker. */
export function StickerRewardDialog({ sticker, onClose }: { sticker: AlbumSticker; onClose: () => void }) {
  const plan = revealPlan(Boolean(useReducedMotion()));
  const [revealed, setRevealed] = useState(!plan.wrapped);
  const book = sticker.id.endsWith(":complete") ? BOOK_IDS.indexOf(sticker.id.split(":")[0] as typeof BOOK_IDS[number]) : -1;
  const { avatars, refetchFrames } = useFrames();
  // The server's avatar hint names the book that unlocks it, so only a saved unlock is shown.
  const friend = book >= 0 ? avatars.find(avatar => avatar.unlocked && avatar.hint === `Complete Book ${book + 1}`) : undefined;
  useMiloInstruction(revealed ? (book >= 0 ? `You earned the ${sticker.title} sticker!` : "You earned a new sticker!") : undefined);

  useEffect(() => { if (book >= 0) void refetchFrames(true); }, [book, refetchFrames]);
  useEffect(() => {
    if (revealed) return;
    const timer = window.setTimeout(() => setRevealed(true), WRAPPED_MS);
    return () => window.clearTimeout(timer);
  }, [revealed]);
  useEffect(() => {
    if (revealed && plan.confetti) confetti({ particleCount: 140, spread: 90, origin: { y: 0.4 }, disableForReducedMotion: true });
  }, [revealed, plan.confetti]);

  // Escape or a tap outside opens a wrapped present first, so a sticker is never closed unseen.
  return (
    <Dialog open onOpenChange={open => { if (!open) { if (revealed) onClose(); else setRevealed(true); } }}>
      {/* The small default X is hidden; the large Yay! button closes the pop-up. */}
      <DialogContent data-reward-popup className="sticker-reward bg-[var(--paper)] justify-items-center text-center gap-4 [&>button:last-child]:hidden">
        <DialogTitle className="text-2xl font-extrabold text-[var(--ink)]">{revealed ? "You earned a sticker!" : "A surprise for you!"}</DialogTitle>
        <DialogDescription className="sr-only">{revealed ? `${sticker.title}. Added to your Sticker Book.` : "Tap the present to open it."}</DialogDescription>
        {revealed ? (
          <>
            <motion.div
              className="sticker-reward__art"
              initial={plan.wrapped ? { scale: 0.4, rotate: -12, opacity: 0 } : { opacity: 0 }}
              animate={{ scale: 1, rotate: 0, opacity: 1 }}
              transition={plan.wrapped ? { type: "spring", stiffness: 220, damping: 14 } : { duration: 0.4 }}
              aria-hidden="true"
            >{sticker.art}</motion.div>
            <div role="status">
              <p className="text-xl font-bold text-[var(--ink)]">{sticker.title}</p>
              <p className="mt-1 inline-flex items-center gap-1.5 text-sm text-[var(--ink-muted)]"><BookOpen className="w-4 h-4" aria-hidden="true" />Added to your Sticker Book</p>
              {friend && <p className="sticker-reward__friend"><span aria-hidden="true">{friend.avatar}</span>New friend: {friend.name}</p>}
            </div>
            <button onClick={onClose} className="sticker-reward__yay">Yay!</button>
          </>
        ) : (
          <button className="sticker-reward__present" onClick={() => setRevealed(true)} aria-label="Open your present">
            <Gift className="w-16 h-16 text-[#F59E0B]" aria-hidden="true" />
          </button>
        )}
      </DialogContent>
    </Dialog>
  );
}
