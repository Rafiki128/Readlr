// Run against Vite. Supply an installed Playwright module path if needed.
const { chromium } = require(process.argv[2] || 'playwright');
const assert = require('node:assert/strict');
const base = process.argv[3] || 'http://127.0.0.1:5173';

(async () => {
  const browser = await chromium.launch({ headless: true, channel: process.env.PLAYWRIGHT_CHANNEL || 'msedge' });
  try {
    const page = await browser.newPage({ viewport: { width: 393, height: 852 }, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => {
      if (!sessionStorage.getItem('test-initialized')) {
        localStorage.setItem('auth_token', 'recovery-test-session');
        localStorage.setItem('readlr_book_download_choice_v1', 'online');
        sessionStorage.setItem('test-initialized', 'yes');
      }
    });
    let auth = 503, profile = 503, canSave = false, recoveredCheckpoint = 0;
    let holdSave;
    const id = '00000000-0000-4000-8000-000000000001';
    let checkpoint = { id, words: ['mat', 'tap', 'sat'], results: { 0: 'matched', 1: 'matched', 2: 'matched' }, passed: false };
    let remote = {
      schemaVersion: 1, campOrientationStep: 3, guidedStops: [], guidedActivities: {},
      guidedRounds: {}, carouselFocus: 0, stickerBookOpened: false, soundRecordings: [],
      updatedAt: '2026-12-02T00:00:00.000Z', resetRevision: 0,
    };
    await page.route('**/api/**', async route => {
      const req = route.request(), path = new URL(req.url()).pathname;
      let json = {}, status = 200;
      if (path.endsWith('/auth/profile')) {
        status = auth;
        json = { user: { id: 7, email: 'reader@example.test', name: 'Reader', role: 'learner' } };
      } else if (path.endsWith('/learner/me')) {
        status = profile;
        json = { learner: { id: 45, name: 'Reader' } };
      } else if (path.endsWith('/admin/classroom/me')) {
        json = { policy: { mode: 'open', stage: null, message: '', surveyUrl: '', readingOpenChallenges: [1] } };
      } else if (path.endsWith('/study/me')) json = { active: false };
      else if (path.endsWith('/frames/me')) json = { frames: [] };
      else if (path.endsWith('/progress/me/journeys')) json = { journeys: [] };
      else if (path.endsWith('/progress/me/reset-state')) json = { stages: [] };
      else if (path.endsWith('/progress/me')) json = { stages: [] };
      else if (path.endsWith('/evidence/me/reading-progress')) {
        json = { completed: checkpoint.passed ? ['gate'] : [], available: ['gate'], epoch: 0, openChallenges: [1] };
      } else if (path.endsWith('/evidence/me/curriculum-state')) {
        if (req.method() === 'PUT') {
          const incoming = req.postDataJSON();
          if (holdSave) await holdSave;
          if (!canSave) { status = 503; json = { message: 'Temporary write failure' }; }
          else if (incoming.resetRevision !== remote.resetRevision) { status = 409; json = { code: 'curriculum_reset', state: remote }; }
          else { remote = { ...incoming, pendingSync: false, updatedAt: new Date().toISOString() }; json = remote; }
        } else json = remote;
      } else if (path.endsWith('/reading-checkpoints') && req.method() === 'POST') json = checkpoint;
      else if (path.endsWith('/' + id + '/meaning')) {
        assert.equal(req.postDataJSON().response, 'mat');
        checkpoint = { ...checkpoint, results: { ...checkpoint.results, meaning: 'matched' }, passed: true };
        await route.abort('failed');
        return;
      } else if (path.endsWith('/reading-checkpoints/' + id)) {
        recoveredCheckpoint++;
        json = checkpoint;
      }
      await route.fulfill({status, json});
    });

    await page.goto(base + '/home');
    const reconnect = page.getByRole('heading', { name: 'Let us reconnect' });
    await reconnect.waitFor();
    assert.equal(await page.evaluate(() => localStorage.getItem('auth_token')), 'recovery-test-session');
    auth = 200;
    const learnerAttempt = page.waitForResponse(r => r.url().endsWith('/learner/me') && r.status() === 503);
    await page.getByRole('button', { name: 'Try again', exact: true }).click();
    await learnerAttempt;
    await reconnect.waitFor();
    assert.equal(await page.evaluate(() => localStorage.getItem('auth_token')), 'recovery-test-session');
    profile = 200;
    await page.getByRole('button', { name: 'Try again', exact: true }).click();
    await page.locator('.chronicle-home').waitFor();

    const finishStop = stop => page.evaluate(async stop => {
      const { patchLearnerCurriculumState, readLearnerCurriculumState } = await import('/src/hooks/learnerCurriculumState.ts');
      patchLearnerCurriculumState(45, { guidedStops: [...readLearnerCurriculumState(45).guidedStops, stop] });
    }, stop);
    const readLocal = () => page.evaluate(() => JSON.parse(localStorage.getItem('readlr_curriculum_state_v1_45')));
    const ordinaryToast = page.getByRole('status').filter({ hasText: /Saved on this device|Progress synced to your account|Account sync is unavailable/i });
    canSave = true;
    let releaseSave;
    holdSave = new Promise(resolve => { releaseSave = resolve; });
    const sending = page.waitForRequest(r => r.url().endsWith('/curriculum-state') && r.method() === 'PUT');
    await finishStop('gate:tap');
    assert.equal(await ordinaryToast.count(), 0);
    await sending;
    assert.equal(await ordinaryToast.count(), 0);
    releaseSave();
    holdSave = null;
    const waitForSaved = () => page.waitForFunction(() => JSON.parse(localStorage.getItem('readlr_curriculum_state_v1_45'))?.pendingSync === false);
    await waitForSaved();
    assert.ok(remote.guidedStops.includes('gate:tap'));
    assert.equal(await ordinaryToast.count(), 0);
    canSave = false;
    const failed = page.waitForResponse(r => r.url().endsWith('/curriculum-state') && r.request().method() === 'PUT' && r.status() === 503);
    await finishStop('gate:mango');
    await failed;
    const pending = page.getByText('Saved on this device. Waiting to sync.', { exact: true });
    await pending.waitFor();
    assert.equal((await readLocal()).pendingSync, true);
    assert.ok((await readLocal()).guidedStops.includes('gate:mango'));

    // It survives reload, and no additional learner action is needed after reconnect.
    await page.reload();
    await pending.waitFor();
    canSave = true;
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await waitForSaved();
    await pending.waitFor({ state: 'hidden' });
    assert.equal(await ordinaryToast.count(), 0);
    assert.equal((await readLocal()).pendingSync, false);
    assert.ok(remote.guidedStops.includes('gate:mango'));

    remote = { ...remote, resetRevision: 1, guidedStops: [], updatedAt: new Date().toISOString() };
    const reset = page.waitForResponse(r => r.url().endsWith('/curriculum-state') && r.status() === 409);
    await finishStop('gate:apple');
    await reset;
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('readlr_curriculum_state_v1_45')).resetRevision === 1);
    assert.deepEqual((await readLocal()).guidedStops, []);
    assert.equal((await readLocal()).pendingSync, false);

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.getByRole('button', { name: 'Open this book', exact: false }).click();
    for (let i = 0; i < 2; i++) await page.getByRole('button', { name: 'Next page' }).click();
    await page.getByRole('button', { name: /The final gate/i }).click();
    await page.getByRole('button', {name: 'mat', exact: true}).click();
    await page.getByText('Challenge complete', {exact: true}).waitFor();
    assert.equal(recoveredCheckpoint, 1);

    auth = 401;
    await page.reload();
    await page.waitForFunction(() => !localStorage.getItem('auth_token'));
    assert.equal(await reconnect.count(), 0);
    assert.deepEqual(errors, []);
    console.log('Profile recovery, durable progress, teacher reset, lost checkpoint response, and expired sign-in passed.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
