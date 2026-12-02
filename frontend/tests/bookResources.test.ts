import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { READING_CHAPTERS } from '../src/app/components/aralCurriculum.ts';
import { BOOK_RESOURCE_CATALOG, bookResourceKey, parseBookResourceManifest, type BookResourceManifest } from '../src/hooks/bookResourceManifest.ts';
import { checkBookResources, downloadBookResources, type BookResourceProgress } from '../src/hooks/bookResourceDownload.ts';

const origin = 'https://readlr.example';
const digest = (content: string) => createHash('sha256').update(content).digest('hex');

function fixture(change = false) {
  const files = new Map<string, string>();
  const assets = READING_CHAPTERS.map((_, index) => {
    const path = `/audio/milo-voice/story-${index + 1}.wav`;
    const value = index === 1 && change ? 'new recording' : `original recording ${index + 1}`;
    const asset = { path, hash: digest(value), bytes: Buffer.byteLength(value) };
    files.set(bookResourceKey(asset), value);
    return asset;
  });
  const manifest: BookResourceManifest = { schemaVersion: 1, version: digest(change ? 'updated' : 'initial'),
    assets: [...assets].reverse(), books: READING_CHAPTERS.map(({ id, title }, i) => ({ id, title, paths: [assets[i].path] })) };
  return { manifest, files };
}

function scenario() {
  const saved = new Map<string, Response>();
  const key = (value: RequestInfo | URL) => typeof value === 'string' ? new URL(value, origin).href : value instanceof URL ? value.href : value.url;
  const cache = {
    put: async (input: RequestInfo | URL, body: Response) => { saved.set(key(input), body); },
    match: async (input: RequestInfo | URL) => saved.get(key(input)),
    keys: async () => [...saved.keys()].map(url => new Request(url)),
    delete: async (input: RequestInfo | URL) => saved.delete(key(input)),
  };
  const requests: string[] = [];
  const updates: BookResourceProgress[] = [];
  const run = (pack: ReturnType<typeof fixture>, fail?: (path: string) => Response | undefined) => downloadBookResources(pack.manifest, {
    onProgress: progress => updates.push(progress), gapMs: 0, laterBooksDelayMs: 0, cache,
    fetcher: async (input, init) => {
      const path = String(input);
      requests.push(path);
      assert.equal(init?.credentials, 'omit');
      assert.ok(!init?.headers);
      return fail?.(path) ?? new Response(pack.files.get(path), { headers: { 'Content-Type': 'audio/wav' } });
    },
  });
  return { cache, requests, updates, run };
}

test('the manifest only accepts the ten book groups and approved public file paths', () => {
  const { manifest } = fixture();
  assert.equal(parseBookResourceManifest(manifest), manifest);
  for (const path of ['https://example.com/voice.wav', '/api/account', '/audio/survey/question.wav', '/audio/milo-voice/../word.wav',
    '/audio/milo-voice/word.wav?token=bad', '/audio/recordings/response.wav', '/learner/12']) {
    assert.throws(() => parseBookResourceManifest({ ...manifest, assets: [{ ...manifest.assets[0], path }, ...manifest.assets.slice(1)] }), /verify/);
  }
  assert.throws(() => parseBookResourceManifest({ ...manifest, books: manifest.books.slice(1) }), /verify/);
});

test('Book 1 is kept through an interruption and does not download again on resume', async () => {
  const pack = fixture(), { cache, requests, updates, run } = scenario();
  const [first, second] = [...pack.files.keys()];
  await assert.rejects(run(pack, path => path === second ? new Response(null, { status: 503 }) : undefined));
  assert.deepEqual(requests, [first, second]);
  assert.deepEqual(updates.at(-1)?.books, ['gate']);
  assert.ok(await cache.match(BOOK_RESOURCE_CATALOG));
  assert.deepEqual((await checkBookResources(pack.manifest, cache)).books, ['gate']);
  requests.length = 0;
  await run(pack);
  assert.deepEqual(requests, [...pack.files.keys()].slice(1));
  assert.equal(updates.at(-1)?.books.length, 10);
});

test('an updated manifest downloads only the changed file, then removes its superseded copy', async () => {
  const initial = fixture(), update = fixture(true), { run, requests, cache } = scenario();
  await run(initial);
  requests.length = 0;
  await run(update);
  assert.deepEqual(requests, [[...update.files.keys()][1]]);
  assert.equal(await cache.match([...initial.files.keys()][1]), undefined);
  assert.equal((await checkBookResources(update.manifest, cache)).books.length, 10);
});

test('a changed or partial network response is not stored as an approved asset', async () => {
  const pack = fixture(), { cache, run } = scenario();
  await assert.rejects(run(pack, () => new Response('x'.repeat(20), { headers: { 'Content-Type': 'audio/wav' } })), /file changed/);
  assert.deepEqual((await checkBookResources(pack.manifest, cache)).books, []);
  await assert.rejects(run(pack, () => new Response('partial', { status: 206 })), /could not download/);
});
