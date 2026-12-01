import { useEffect, useRef } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Mic, Pointer } from 'lucide-react';
import { useBridgeAudio } from '../../hooks/useBridgeAudio';
import { ReadingAnchorArt } from './ReadingAnchorArt';
import { ORCHARD_ANCHORS } from './firstGateLogic';
import type { Box } from './book1IdleSteps';

type Piece = { text: string; kind: 'letter' | 'picture'; face?: string; ink?: string };
type Move = { from: Box; to: Box; piece: Piece };
type Example =
  | { kind: 'tap'; box: Box; piece: Piece }
  | { kind: 'mic'; box: Box }
  | { kind: 'sequence'; moves: Move[]; word?: string; result?: Box; match?: string };

const rect = (el: Element): Box => {
  const { left, top, right, bottom } = el.getBoundingClientRect();
  return { left, top, right, bottom };
};
const width = (box: Box) => box.right - box.left;
const height = (box: Box) => box.bottom - box.top;
const letter = (el: Element, text = el.textContent?.trim() ?? ''): Piece => {
  const { backgroundColor: face, color: ink } = getComputedStyle(el);
  return { text, kind: 'letter', face, ink };
};

export function readBook1Example(id: string): Example | null {
  if (id === 'find-letter') {
    const button = document.querySelector('.camp-word [data-book1-answer]');
    return button ? { kind: 'tap', box: rect(button), piece: letter(button) } : null;
  }
  if (id === 'mic') {
    const button = document.querySelector('.camp-record:not(:disabled),.reading-play--read .reading-actions>.reading-primary:not(:disabled)');
    return button ? { kind: 'mic', box: rect(button) } : null;
  }
  if (id === 'drag-letter') {
    const tray = document.querySelector<HTMLElement>('.book-sound-join[data-book1-word]');
    const dock = document.querySelector('.blend-word-dock.is-ready:not(.is-filled)');
    if (!tray || !dock) return null;
    const moves = [...tray.querySelectorAll<HTMLElement>('[data-book1-tile][tabindex="0"]')].flatMap(tile => {
      const slot = dock.querySelector(`[data-blend-slot="${tile.dataset.book1Tile}"]:not(.has-letter)`);
      return slot ? [{ from: rect(tile), to: rect(slot), piece: letter(tile) }] : [];
    });
    return moves.length ? { kind: 'sequence', moves, word: tray.dataset.book1Word, result: rect(dock) } : null;
  }
  if (id === 'sort-picture') {
    for (const word of ORCHARD_ANCHORS) {
      const card = document.querySelector(`.gate-orchard .gate-piece[aria-label="${word}"]`);
      const basket = document.querySelector(`.gate-orchard .gate-basket[data-gate-drop="${word[0]}"]:not(.is-filled)`);
      if (card && basket) return { kind: 'sequence', moves: [{ from: rect(card), to: rect(basket), piece: { kind: 'picture', text: word } }], match: word[0] };
    }
  }
  if (id === 'train') {
    const train = document.querySelector<HTMLElement>('.gate-train-builder[data-book1-word]:not(.is-joined)');
    if (!train) return null;
    const tiles = [...train.querySelectorAll('.gate-letter-bank .gate-piece:not(:disabled) .gate-token')];
    const moves: Move[] = [];
    for (const [index, text] of [...(train.dataset.book1Word ?? '')].entries()) {
      const slot = train.querySelector(`[data-gate-drop="${index}"]`);
      if (!slot) return null;
      if (slot.classList.contains('is-filled')) {
        if (slot.textContent?.trim() !== text) return null; // Do not cover a learner's placed letter.
        continue;
      }
      const next = tiles.findIndex(tile => tile.textContent?.trim() === text);
      if (next < 0) return null;
      const [tile] = tiles.splice(next, 1);
      moves.push({ from: rect(tile), to: rect(slot), piece: letter(tile) });
    }
    return moves.length ? { kind: 'sequence', moves } : null;
  }
  return null;
}

function PieceFace({ piece }: { piece: Piece }) {
  return piece.kind === 'letter' ? <strong>{piece.text}</strong> : <><ReadingAnchorArt word={piece.text} /><span>{piece.text}</span></>;
}

const flatBox = (box: Box) => ({ left: box.left, top: box.top, width: width(box), height: height(box) });

/** The example paints copies only: nothing here calls the activity's handlers. */
export function Book1WorkedExample({ example, speakWord = false, onDone }: { example: Example; speakWord?: boolean; onDone: () => void }) {
  const reduced = useReducedMotion();
  const voice = useBridgeAudio('/audio/stage3', { instruction: true });
  const callback = useRef(onDone);
  callback.current = onDone;
  const word = example.kind === 'sequence' ? example.word : undefined;
  const settle = example.kind === 'sequence' ? 220 + example.moves.length * 780 : 1100;
  useEffect(() => {
    let active = true;
    const id = window.setTimeout(async () => {
      if (speakWord && word) {
        try { await voice.narrateText({ file: `Pronounce${word.toUpperCase()}.wav`, text: word }); }
        catch { /* The visible word still completes the demonstration. */ }
      }
      if (active) callback.current();
    }, settle + 950);
    return () => { active = false; window.clearTimeout(id); if (speakWord && word) voice.stop(); };
  }, [settle, speakWord, word]);

  return <div className="book1-demo" data-book1-demo={example.kind} aria-hidden="true">
    {example.kind === 'tap' && <motion.div className="book1-demo__tap" style={flatBox(example.box)}
      initial={{ opacity: 0 }} animate={{ opacity: [0, 1, 1, 0.85], scale: reduced ? 1 : [1, 1, 0.92, 1] }}
      transition={{ duration: 0.75 }}>
      <PieceFace piece={example.piece} /><Pointer />
    </motion.div>}
    {example.kind === 'mic' && <motion.div className="book1-demo__mic" style={flatBox(example.box)}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.3 }}>
      <Mic /> <span>Listening...</span>
    </motion.div>}
    {example.kind === 'sequence' && example.moves.map(({ from, to, piece }, i) => {
      const scale = Math.min(width(to) / width(from), height(to) / height(from), 1);
      const x = (to.left + to.right - from.left - from.right) / 2;
      const y = (to.top + to.bottom - from.top - from.bottom) / 2;
      return <motion.div key={i} className={`book1-demo__piece is-${piece.kind}`}
        style={{ ...flatBox(from), backgroundColor: piece.face, color: piece.ink }}
        initial={{ opacity: 0, x: reduced ? x : 0, y: reduced ? y : 0, scale: reduced ? scale : 1 }}
        animate={{ opacity: [0, 1, 1, 1], x: reduced ? x : [0, 0, x, x], y: reduced ? y : [0, 0, y, y], scale: reduced ? scale : [1, 1.06, scale * 1.07, scale] }}
        transition={{ delay: 0.22 + 0.78 * i, duration: 0.78, times: [0, 0.2, 0.84, 1], ease: 'easeInOut' }}>
        <PieceFace piece={piece} />
      </motion.div>;
    })}
    {example.kind === 'sequence' && word && example.result &&
      <motion.strong className="book1-demo__result" style={flatBox(example.result)}
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: settle / 1000, duration: 0.24 }}>{word}</motion.strong>}
    {example.kind === 'sequence' && example.match && <motion.strong className="book1-demo__match"
      style={{ left: example.moves[0].to.left + 4, top: example.moves[0].to.top - 8 }}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: settle / 1000 }}>{example.match}</motion.strong>}
  </div>;
}
