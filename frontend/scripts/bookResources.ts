import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';
import { READING_CHAPTERS, makeReadingRound } from '../src/app/components/aralCurriculum.ts';
import { CHRONICLES } from '../src/app/components/chronicleContent.ts';
import { chronicleBlendWords, chronicleSounds } from '../src/app/components/chronicleLessons.ts';
import { BOOK1_GUIDE_STEPS } from '../src/app/components/book1GuideSteps.ts';
import { normalizeLine } from '../src/hooks/recordedLines.ts';
import { RECORDED_LINES } from '../src/hooks/recordedLineData.ts';
import { BOOK_RESOURCE_MANIFEST, isPublicBookResource, parseBookResourceManifest, type BookResource } from '../src/hooks/bookResourceManifest.ts';

const sha = (value: Uint8Array | string) => createHash('sha256').update(value).digest('hex');
const instruction = (title: string) => `${title}. Tap Read with Milo to hear the story. Then turn the page to find your trail.`;
const sharedLines = [
  'Take your time. There is no timer to beat.', 'Getting your microphone ready.', 'Milo is listening.',
  'Listen to the word first.', 'Build the word train.', 'Read your word to move the train.',
  'Find a home for each picture.', 'Now you try.', 'Welcome to Learning Camp! Pick a place. Let us discover what sounds can do.',
  'The sounds are sliding together.', 'Drag every colored tile into its dotted space.',
];
const cueRecording = (audio: string) => audio.replace(/\.(wav|mp3|ogg)$/i, '.lip.json');

function bookAudio(index: number) {
  const chapter = READING_CHAPTERS[index];
  const theme = CHRONICLES[index];
  const cards = chronicleSounds(index);
  const tasks = [...makeReadingRound(chapter, false, () => 0.5), ...makeReadingRound(chapter, true, () => 0.5)];
  const words = new Set([...chapter.words, ...chronicleBlendWords(index), ...cards.map(card => card.word),
    ...tasks.flatMap(task => [task.word, task.fromWord ?? '', ...task.options])].filter(Boolean));
  const lines = [
    ...sharedLines, ...theme.story, theme.story.join(' '), instruction(chapter.title),
    ...tasks.flatMap(task => task.clue ? [task.clue.replace('___', 'blank')] : []),
    ...cards.flatMap(card => [
      card.cue, `Can you find ${card.letter} in ${card.word}? Tap the letter.`,
      `You found it! Now say ${card.word}.`, `Look for ${card.letter} in ${card.word}.`,
      `Next stop: ${card.letter} for ${card.word}. Tap it on the trail to play.`,
    ]),
    ...(index === 0 ? [...BOOK1_GUIDE_STEPS.map(step => step.line), 'Watch me tap a.', 'Watch me tap m.', 'Watch me tap t.',
      'Watch mango go into the m basket.', 'Watch apple go into the a basket.', 'Watch top go into the t basket.',
      'Milo follows a whisper through the orchard. Each little sound brings the gate closer.',
      'The sounds have found each other. Help Milo weave them into words and wake the woodland gate.'] : []),
  ];
  const keys = new Set(lines.map(normalizeLine));
  // Recorded sound-card introductions are authored as a picture sentence followed by the card's cue.
  const endings = cards.map(card => ` ${normalizeLine(card.cue)}`);
  const linesOnDisk = Object.entries(RECORDED_LINES)
    .filter(([text]) => keys.has(text) || endings.some(cue => text.endsWith(cue)))
    .map(([, audio]) => audio);

  const paths = new Set<string>();
  for (const audio of linesOnDisk) paths.add(audio);
  for (const word of words) {
    paths.add(`/audio/stage3/classic-milo/Pronounce${word.toUpperCase()}.wav`);
    paths.add(`/audio/stage3/classic-milo/VowelSound-${word.toUpperCase()}.wav`);
    for (const letter of word.toUpperCase()) {
      if ('AEIOU'.includes(letter)) paths.add(`/audio/stage1/classic-milo/${letter}.wav`);
      else paths.add(`/audio/stage2/classic-milo/SoundShelf-${letter}.wav`);
    }
  }
  return [...paths, ...[...paths].map(cueRecording)];
}

export function bookResources(publicDir: string): Plugin {
  const file = BOOK_RESOURCE_MANIFEST.slice(1);
  const publicAssets = new Set<string>();
  // Index exact filenames on every platform so missing or mis-cased audio isn't advertised.
  for (const directory of ['audio/stage1/classic-milo', 'audio/stage2/classic-milo', 'audio/stage3/classic-milo',
    'audio/milo-voice', 'audio/common', 'audio/music', 'fonts', '']) {
    for (const entry of readdirSync(resolve(publicDir, directory), { withFileTypes: true })) {
      const path = `/${directory ? directory + '/' : ''}${entry.name}`;
      if (entry.isFile() && isPublicBookResource(path)) publicAssets.add(path);
    }
  }
  function manifest(bundled: BookResource[]) {
    const selected = new Map(bundled.map(asset => [asset.path, asset]));
    const shared = [...bundled.map(asset => asset.path), ...[...publicAssets]
      .filter(path => /^\/(?:fonts\/|audio\/common\/|audio\/milo-voice\/correct\.wav$|readlr_main_logo\.svg$)/.test(path))];
    const music = [...publicAssets].filter(path => path.startsWith('/audio/music/'));
    const books = READING_CHAPTERS.map(({ id, title }, index) => ({
      id, title, paths: [...new Set([...shared, ...bookAudio(index), ...(index === 1 ? music : [])])]
        .filter(path => publicAssets.has(path) || selected.has(path)).sort(),
    }));
    for (const { paths } of books) for (const path of paths) {
      if (selected.has(path)) continue;
      const data = readFileSync(resolve(publicDir, '.' + path));
      selected.set(path, { path, bytes: data.length, hash: sha(data) });
    }
    const assets = [...selected.values()].sort((a, b) => a.path.localeCompare(b.path, 'en'));
    return parseBookResourceManifest({ schemaVersion: 1, version: sha(JSON.stringify({ assets, books })), books, assets });
  }
  return {
    name: 'readlr-book-resources',
    enforce: 'post',
    configureServer(server) {
      let data: string;
      server.middlewares.use(BOOK_RESOURCE_MANIFEST, (_req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-store');
        res.end(data ??= JSON.stringify(manifest([])));
      });
    },
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        const bundled: BookResource[] = [];
        const entry = Object.values(bundle).find(chunk => chunk.type === 'chunk' && chunk.isEntry && chunk.name === 'main');
        const seen = new Set<string>();
        const visit = (name: string) => {
          if (seen.has(name)) return;
          seen.add(name);
          const chunk = bundle[name], path = '/' + name;
          if (!chunk || !isPublicBookResource(path)) return;
          const body = chunk.type === 'chunk' ? chunk.code : chunk.source;
          bundled.push({ path, bytes: typeof body === 'string' ? Buffer.byteLength(body) : body.length, hash: sha(body) });
          if (chunk.type === 'chunk') {
            for (const child of [...chunk.imports, ...(chunk.viteMetadata?.importedCss ?? []), ...(chunk.viteMetadata?.importedAssets ?? [])]) visit(child);
          }
        };
        if (entry) visit(entry.fileName);
        if (!bundled.some(asset => asset.path.endsWith('.css'))) this.error('Missing Readlr book artwork and styles from the resource pack build.');
        this.emitFile({ type: 'asset', fileName: file, source: JSON.stringify(manifest(bundled)) });
      },
    },
  };
}
