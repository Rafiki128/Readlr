// Run against Vite preview after building. Pass a Playwright module path and base URL as needed.
const { chromium } = require(process.argv[2] || 'playwright');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { createHash } = require('node:crypto');
const assert = require('node:assert/strict');
const base = process.argv[3] || 'http://127.0.0.1:4173';
const build = join(__dirname, '../dist');
const manifest = JSON.parse(readFileSync(join(build, 'book-resources.json'), 'utf8'));
const assetIndex = new Map(manifest.assets.map(asset => [asset.path, asset]));

for (const asset of manifest.assets) {
  const data = readFileSync(join(build, '.' + asset.path));
  assert.equal(data.length, asset.bytes, asset.path);
  assert.equal(createHash('sha256').update(data).digest('hex'), asset.hash, asset.path);
}
assert.ok(manifest.books[0].paths.includes('/audio/stage3/classic-milo/PronounceAM.wav'));
assert.ok(manifest.books.every(book => book.paths.some(path => /\/Pronounce.*\.wav$/.test(path))));
assert.ok(manifest.books[0].paths.some(path => /^\/assets\/main-.*\.js$/.test(path)));
assert.ok(manifest.books[0].paths.some(path => /^\/assets\/main-.*\.css$/.test(path)));

const used = new Set();
const books = manifest.books.map(book => {
  const path = book.paths.find(path => /\/Pronounce.*\.wav$/.test(path) && !used.has(path));
  assert.ok(path, book.title);
  used.add(path);
  return { ...book, paths: [path] };
});
const fixture = { ...manifest, books, assets: [...used].map(path => assetIndex.get(path)) };

async function mockLearner(context, smallPack = true) {
  await context.addInitScript(() => localStorage.setItem('auth_token', 'book-download-test'));
  await context.route('**/api/**', async route => {
    const pathname = new URL(route.request().url()).pathname;
    const data = pathname.endsWith('/auth/profile') ? { user: { id: 7, email: 'reader@example.test', name: 'Reader', role: 'learner' } }
      : pathname.endsWith('/learner/me') ? { learner: { id: 45, name: 'Reader' } }
        : pathname.endsWith('/admin/classroom/me') ? { policy: { mode: 'open', stage: null, message: '', surveyUrl: '', readingOpenChallenges: [1] } }
          : pathname.endsWith('/study/me') ? { active: false }
            : pathname.endsWith('/evidence/me/reading-progress') ? { completed: [], available: ['gate'], epoch: 0, openChallenges: [1] }
              : pathname.endsWith('/evidence/me/curriculum-state') ? {
                schemaVersion: 1, campOrientationStep: 3, guidedStops: [], guidedActivities: {}, guidedRounds: {},
                carouselFocus: 0, stickerBookOpened: false, soundRecordings: [], updatedAt: '2026-12-02T00:00:00.000Z', resetRevision: 0,
              } : pathname.endsWith('/frames/me') ? { frames: [] } : {};
    await route.fulfill({ json: data });
  });
  if (smallPack) await context.route('**/book-resources.json', route => route.fulfill({ json: fixture }));
}

const dialog = page => page.getByRole('dialog', { name: 'Book downloads' });
const clickSettings = async page => {
  await page.getByRole('button', { name: /^Grown-ups/ }).click();
  await page.getByRole('menuitem', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Manage book downloads' }).click();
};

(async () => {
  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || 'msedge' });
  try {
    if (process.argv.includes('--full')) {
      const context = await browser.newContext({ viewport: { width: 393, height: 852 }, reducedMotion: 'reduce' });
      await mockLearner(context, false);
      const page = await context.newPage();
      await page.goto(base + '/home');
      if (process.env.READLR_QA_DIR) {
        await dialog(page).waitFor();
        await page.screenshot({ path: join(process.env.READLR_QA_DIR, 'book-download-full-phone.png') });
      }
      await dialog(page).getByRole('button', { name: 'Download books', exact: true }).click();
      await dialog(page).getByText('Book 1 is ready', { exact: true }).waitFor({ timeout: 90000 });
      console.log('Full production pack: Book 1 installed first.');
      await dialog(page).getByText('10 of 10 books ready', { exact: true }).waitFor({ timeout: 220000 });
      const count = await page.evaluate(async () => (await (await caches.open('readlr-book-resources-v1')).keys()).length);
      assert.equal(count, manifest.assets.length + 1);
      console.log(`Full production pack: ${manifest.assets.length} verified assets across 10 books saved to the browser.`);
      return;
    }
    const context = await browser.newContext({ viewport: { width: 393, height: 852 }, reducedMotion: 'reduce' });
    await mockLearner(context);
    const seen = [];
    let failSecond = true, releaseSecond;
    const secondFile = new Promise(resolve => { releaseSecond = resolve; });
    await context.route(/\?readlr-resource=[a-f0-9]{64}$/, async route => {
      const { pathname } = new URL(route.request().url());
      seen.push(pathname);
      if (pathname === books[1].paths[0] && failSecond) {
        await secondFile;
        await route.fulfill({ status: 503 });
      } else await route.continue();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    page.on('pageerror', error => console.error('Browser error:', error.message));
    await page.goto(base + '/home');
    await dialog(page).waitFor();
    if (process.env.READLR_QA_DIR) await page.screenshot({ path: join(process.env.READLR_QA_DIR, 'book-download-offer-phone.png') });
    assert.equal(seen.length, 0, 'Nothing downloads before consent');
    await dialog(page).getByRole('button', { name: 'Download books', exact: true }).click();
    await dialog(page).getByText('Book 1 is ready', { exact: true }).waitFor();
    assert.equal(seen[0], books[0].paths[0]);
    await dialog(page).getByRole('button', { name: 'Keep reading' }).click();
    await page.locator('.chronicle-home').waitFor().catch(async error => {
      if (process.env.READLR_QA_DIR) await page.screenshot({ path: join(process.env.READLR_QA_DIR, 'book-download-failure.png') });
      console.error((await page.locator('body').innerText()).slice(0, 500));
      throw error;
    });
    if (!seen.includes(books[1].paths[0])) await page.waitForEvent('request', { predicate: req => req.url().includes(books[1].paths[0] + '?readlr-resource=') });
    releaseSecond();
    await clickSettings(page);
    await dialog(page).getByRole('button', { name: 'Resume download' }).waitFor();
    failSecond = false;
    await dialog(page).getByRole('button', { name: 'Resume download' }).click();
    await dialog(page).getByText('10 of 10 books ready', { exact: true }).waitFor();
    assert.equal(seen.filter(path => path === books[0].paths[0]).length, 1);
    assert.equal(seen.length, 11);
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);

    await context.setOffline(true);
    const media = await page.evaluate(async path => {
      const response = await fetch(path, { headers: { Range: 'bytes=0-31' } });
      const body = new Uint8Array(await response.arrayBuffer());
      const cache = await caches.open('readlr-book-resources-v1');
      return { status: response.status, bytes: body.length, firstBytes: String.fromCharCode(...body.slice(0, 4)),
        keys: (await cache.keys()).map(request => new URL(request.url).pathname) };
    }, books[0].paths[0]);
    assert.deepEqual([media.status, media.bytes, media.firstBytes], [206, 32, 'RIFF']);
    assert.ok(media.keys.every(path => used.has(path) || path === '/book-resources-catalog.json'));
    await context.setOffline(false);

    await page.reload();
    await page.locator('.chronicle-home').waitFor();
    assert.equal(await dialog(page).count(), 0);
    assert.equal(seen.length, 11, 'A saved pack is not requested on the next sign-in');
    await clickSettings(page);
    await dialog(page).getByText('10 of 10 books ready', { exact: true }).waitFor();
    await dialog(page).getByRole('button', { name: 'Remove downloads' }).click();
    await dialog(page).getByText('0 of 10 books ready', { exact: true }).waitFor();
    assert.equal(seen.length, 11);

    const desktop = await browser.newContext({ viewport: { width: 1300, height: 900 } });
    await mockLearner(desktop);
    const skip = await desktop.newPage();
    await skip.goto(base + '/home');
    await dialog(skip).getByRole('button', { name: 'Continue online' }).click();
    await skip.reload();
    await skip.locator('.chronicle-home').waitFor();
    const choice = await skip.evaluate(() => localStorage.getItem('readlr_book_download_choice_v1'));
    assert.equal(choice, 'online');
    assert.equal(await dialog(skip).count(), 0);
    console.log('Verified manifest hashes, first-sign-in opt-in, Book 1 first, resume, cached offline audio ranges, removal, and continue online.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
