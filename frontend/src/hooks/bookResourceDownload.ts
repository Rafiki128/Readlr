import { BOOK_RESOURCE_CACHE, BOOK_RESOURCE_CATALOG, BOOK_RESOURCE_MANIFEST, bookResourceKey, parseBookResourceManifest,
  type BookResource, type BookResourceManifest } from './bookResourceManifest.ts';

export interface BookResourceProgress { bytes: number; totalBytes: number; books: string[]; bookOneBytes: number }
type PackCache = Pick<Cache, 'match' | 'put' | 'keys' | 'delete'>;

export async function loadBookResourceManifest(signal?: AbortSignal) {
  const response = await fetch(BOOK_RESOURCE_MANIFEST, { signal, cache: 'no-store', credentials: 'omit' });
  if (!response.ok) throw new Error('The download list is unavailable. Try again when you are online.');
  return parseBookResourceManifest(await response.json());
}

function readProgress(manifest: BookResourceManifest, saved: ReadonlySet<string>): BookResourceProgress {
  const firstBook = new Set(manifest.books[0].paths);
  return {
    bytes: manifest.assets.reduce((total, asset) => total + (saved.has(asset.path) ? asset.bytes : 0), 0),
    totalBytes: manifest.assets.reduce((total, asset) => total + asset.bytes, 0),
    books: manifest.books.filter(book => book.paths.every(path => saved.has(path))).map(book => book.id),
    bookOneBytes: manifest.assets.reduce((total, asset) => total + (firstBook.has(asset.path) ? asset.bytes : 0), 0),
  };
}

async function cachedPaths(manifest: BookResourceManifest, cache: PackCache) {
  const keys = new Set((await cache.keys()).map(key => {
    const url = new URL(key.url);
    return url.pathname + url.search;
  }));
  return new Set(manifest.assets.filter(asset => keys.has(bookResourceKey(asset))).map(asset => asset.path));
}

export async function checkBookResources(manifest: BookResourceManifest, cache?: PackCache) {
  return readProgress(manifest, await cachedPaths(manifest, cache ?? await caches.open(BOOK_RESOURCE_CACHE)));
}

export async function publishBookResourceCatalog(manifest: BookResourceManifest, cache: PackCache) {
  await cache.put(BOOK_RESOURCE_CATALOG, new Response(JSON.stringify(manifest.assets), { headers: { 'Content-Type': 'application/json' } }));
  if (typeof navigator !== 'undefined') navigator.serviceWorker?.controller?.postMessage('readlr-book-resources-changed');
}

const ensureActive = (signal?: AbortSignal) => {
  if (signal?.aborted) throw new DOMException('Download paused', 'AbortError');
};

function wait(ms: number, signal?: AbortSignal) {
  ensureActive(signal);
  if (!ms) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const wake = () => { signal?.removeEventListener('abort', abort); resolve(); };
    const id = setTimeout(wake, ms);
    const abort = () => { clearTimeout(id); reject(new DOMException('Download paused', 'AbortError')); };
    signal?.addEventListener('abort', abort, { once: true });
  });
}

async function fetchResource(asset: BookResource, fetcher: typeof fetch, signal?: AbortSignal) {
  ensureActive(signal);
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener('abort', abort, { once: true });
  const deadline = setTimeout(abort, 30_000);
  try {
    const response = await fetcher(bookResourceKey(asset), { signal: controller.signal, credentials: 'omit', priority: 'low' });
    const type = response.headers.get('Content-Type') ?? '';
    if (!response.ok || response.status === 206 || /text\/html/i.test(type)) throw new Error('A book file could not download. Try again to resume.');
    const body = await response.arrayBuffer();
    if (body.byteLength !== asset.bytes) throw new Error('A book file changed. Refresh Readlr before trying again.');
    const digest = await crypto.subtle.digest('SHA-256', body);
    const hash = [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
    if (hash !== asset.hash) throw new Error('A book file changed. Refresh Readlr before trying again.');
    return new Response(body, { headers: { 'Content-Type': type, 'Content-Length': String(asset.bytes) } });
  } finally {
    clearTimeout(deadline);
    signal?.removeEventListener('abort', abort);
  }
}

export async function downloadBookResources(manifest: BookResourceManifest, options: {
  signal?: AbortSignal;
  cache?: PackCache;
  fetcher?: typeof fetch;
  onProgress: (progress: BookResourceProgress) => void;
  gapMs?: number;
  laterBooksDelayMs?: number;
}) {
  const { signal, onProgress, fetcher = fetch, gapMs = 120, laterBooksDelayMs = 600 + Math.random() * 1300 } = options;
  const cache = options.cache ?? await caches.open(BOOK_RESOURCE_CACHE);
  const run = async () => {
    ensureActive(signal);
    await publishBookResourceCatalog(manifest, cache);
    const byPath = new Map(manifest.assets.map(asset => [asset.path, asset]));
    const saved = await cachedPaths(manifest, cache);
    onProgress(readProgress(manifest, saved));
    let startingLaterBooks = true;
    for (const [index, book] of manifest.books.entries()) {
      for (const path of book.paths) {
        ensureActive(signal);
        if (saved.has(path)) continue;
        if (index > 0 && startingLaterBooks) { await wait(laterBooksDelayMs, signal); startingLaterBooks = false; }
        const asset = byPath.get(path)!;
        const contents = await fetchResource(asset, fetcher, signal);
        ensureActive(signal);
        await cache.put(bookResourceKey(asset), contents);
        saved.add(path);
        onProgress(readProgress(manifest, saved));
        await wait(gapMs, signal);
      }
    }
    // Only discard superseded files after the current pack is fully available.
    const keep = new Set(manifest.assets.map(bookResourceKey));
    for (const entry of await cache.keys()) {
      ensureActive(signal);
      const url = new URL(entry.url);
      if (url.searchParams.has('readlr-resource') && !keep.has(url.pathname + url.search)) await cache.delete(entry);
    }
  };
  if (!options.cache && navigator.locks?.request) await navigator.locks.request(BOOK_RESOURCE_CACHE, { signal }, run);
  else await run();
}
