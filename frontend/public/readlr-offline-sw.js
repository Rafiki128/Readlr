const SHELL_CACHE = 'readlr-shell-v1';
const PACK_PREFIX = 'readlr-pack-v1-';
const BOOK_CACHE = 'readlr-book-resources-v1';
const BOOK_CATALOG = '/book-resources-catalog.json';
const SHELL = ['/', '/index.html'];
let bookIndex;

self.addEventListener('message', (event) => {
  if (event.data === 'readlr-book-resources-changed') bookIndex = undefined;
});

async function bookIndexFromCache() {
  const catalog = await (await caches.open(BOOK_CACHE)).match(BOOK_CATALOG);
  const assets = catalog ? await catalog.json() : [];
  return new Map(assets.map(({ path, hash }) => [path, hash]));
}

async function savedBookResource(request, path) {
  if (!bookIndex) {
    const loading = bookIndexFromCache();
    bookIndex = loading;
    // No download has been installed. Allow a later publication without a worker restart.
    void loading.then((index) => { if (!index.size && bookIndex === loading) bookIndex = undefined; }, () => { if (bookIndex === loading) bookIndex = undefined; });
  }
  const hash = (await bookIndex).get(path);
  if (!hash) return;
  const response = await (await caches.open(BOOK_CACHE)).match(path + '?readlr-resource=' + hash);
  if (!response || !request.headers.has('Range')) return response;
  const match = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('Range'));
  if (!match || !(match[1] || match[2])) return;
  const body = await response.blob();
  const start = match[1] ? Number(match[1]) : Math.max(0, body.size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(body.size - 1, Number(match[2])) : body.size - 1;
  const headers = new Headers(response.headers);
  headers.set('Accept-Ranges', 'bytes');
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end) {
    headers.set('Content-Range', 'bytes */' + body.size);
    headers.delete('Content-Length');
    return new Response(null, { status: 416, headers });
  }
  headers.set('Content-Range', 'bytes ' + start + '-' + end + '/' + body.size);
  headers.set('Content-Length', String(end - start + 1));
  return new Response(body.slice(start, end + 1), { status: 206, headers });
}

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((names) => Promise.all(names
    .filter((name) => name.startsWith('readlr-shell-') && name !== SHELL_CACHE)
    .map((name) => caches.delete(name)))).then(() => self.clients.claim()));
});

async function packMatch(request) {
  const names = await caches.keys();
  for (const name of names) {
    if (!name.startsWith(PACK_PREFIX)) continue;
    const response = await (await caches.open(name)).match(request);
    if (response) return response;
  }
  return null;
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  if (url.searchParams.has('readlr-resource')) return;

  if (url.pathname.startsWith('/media/readlr2/')) {
    event.respondWith(packMatch(request).then((saved) => saved || fetch(request)));
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).then((response) => {
      if (response.ok) caches.open(SHELL_CACHE).then((cache) => cache.put('/index.html', response.clone()));
      return response;
    }).catch(() => caches.match('/index.html')));
    return;
  }

  if (!url.search && (/^\/(audio\/|assets\/|fonts\/)/.test(url.pathname) || url.pathname === '/readlr_main_logo.svg')) {
    event.respondWith((async () => {
      const book = await savedBookResource(request, url.pathname).catch(() => undefined);
      if (book) return book;
      if (!url.pathname.startsWith('/assets/')) return fetch(request);
      const cache = await caches.open(SHELL_CACHE);
      const saved = await cache.match(request);
      if (saved) return saved;
      const response = await fetch(request);
      if (response.ok) await cache.put(request, response.clone());
      return response;
    })());
  }
});
