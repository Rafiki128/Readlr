export const BOOK_RESOURCE_MANIFEST = '/book-resources.json';
export const BOOK_RESOURCE_CACHE = 'readlr-book-resources-v1';
export const BOOK_RESOURCE_CATALOG = '/book-resources-catalog.json';
export const MAX_BOOK_RESOURCE_BYTES = 15 * 1024 * 1024;
export const MAX_BOOK_PACK_BYTES = 80 * 1024 * 1024;

export interface BookResource {
  path: string;
  hash: string;
  bytes: number;
}

export interface BookResourceManifest {
  schemaVersion: 1;
  version: string;
  assets: BookResource[];
  books: { id: string; title: string; paths: string[] }[];
}

const HASH = /^[a-f0-9]{64}$/;
const PUBLIC_ASSET = /^\/(?:audio\/(?:milo-voice|stage[123]\/classic-milo|common|music)\/[\w.-]+\.(?:wav|mp3|ogg|lip\.json)|assets\/[\w.-]+\.(?:js|css|svg|png|webp|avif|jpe?g|woff2?)|fonts\/[\w.-]+\.(?:otf|woff2?)|readlr_main_logo\.svg)$/i;
const BOOK_IDS = ['gate', 'lanterns', 'market', 'garden', 'bridge', 'hall', 'keys', 'library', 'tower', 'crown'];

export function isPublicBookResource(path: string) {
  return PUBLIC_ASSET.test(path) && !path.includes('..');
}

export function parseBookResourceManifest(input: unknown): BookResourceManifest {
  const manifest = input as BookResourceManifest | null;
  const invalid = () => new Error('Readlr could not verify this download list.');
  if (!manifest || manifest.schemaVersion !== 1 || !HASH.test(manifest.version) || !Array.isArray(manifest.assets)
    || !manifest.assets.length || manifest.assets.length > 2500 || !Array.isArray(manifest.books)
    || manifest.books.length !== BOOK_IDS.length) throw invalid();

  const paths = new Set<string>();
  let total = 0;
  for (const asset of manifest.assets) {
    if (!asset || typeof asset.path !== 'string' || !isPublicBookResource(asset.path) || !HASH.test(asset.hash)
      || !Number.isSafeInteger(asset.bytes) || asset.bytes <= 0 || asset.bytes > MAX_BOOK_RESOURCE_BYTES || paths.has(asset.path)) throw invalid();
    paths.add(asset.path);
    total += asset.bytes;
  }
  if (total > MAX_BOOK_PACK_BYTES) throw invalid();
  const used = new Set<string>();
  manifest.books.forEach((book, index) => {
    if (!book || book.id !== BOOK_IDS[index] || typeof book.title !== 'string' || book.title.length > 100
      || !Array.isArray(book.paths) || !book.paths.length || new Set(book.paths).size !== book.paths.length
      || book.paths.some(path => !paths.has(path))) throw invalid();
    for (const path of book.paths) used.add(path);
  });
  if (used.size !== paths.size) throw invalid();
  return manifest;
}

export const bookResourceKey = ({ path, hash }: BookResource) => `${path}?readlr-resource=${hash}`;

export function formatBookResourceSize(bytes: number) {
  return bytes >= 1_000_000 ? `${(bytes / 1_000_000).toFixed(1)} MB` : `${Math.ceil(bytes / 1000)} kB`;
}
