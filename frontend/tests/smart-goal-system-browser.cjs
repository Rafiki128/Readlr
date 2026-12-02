// Run against Vite preview. Pass an installed Playwright module path and preview URL.
const { chromium } = require(process.argv[2] || 'playwright');
const assert = require('node:assert/strict');
const { join } = require('node:path');
const { readFileSync, writeFileSync } = require('node:fs');
const base = process.argv[3] || 'http://127.0.0.1:4173';
const qa = process.env.READLR_QA_DIR;
const wav = Buffer.alloc(44 + 2400);
wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(16000, 28); wav.writeUInt16LE(2, 32);
wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(wav.length - 44, 40);

async function audit(browser, label, viewport, delay, live, trial = 1) {
  const context = await browser.newContext({ viewport, serviceWorkers: 'block', reducedMotion: 'no-preference' });
  try {
    const events = [], responses = [], captured = [];
    let providerMs;
    let expectedSpeech = 'matched', completed = [];
    let checkpoint = { id: '00000000-0000-4000-8000-000000000001', words: ['am', 'at', 'mat'],
      results: { 0: 'matched', 1: 'matched', 2: 'matched' }, passed: false };
    let curriculum = { schemaVersion: 1, campOrientationStep: 3, guidedStops: ['gate:mango', 'gate:apple', 'gate:top', 'gate:blend'],
      guidedActivities: { 'book1-guide:skipped': true }, guidedRounds: {}, carouselFocus: 0, stickerBookOpened: false, soundRecordings: [],
      updatedAt: '2026-12-02T00:00:00.000Z', resetRevision: 0 };
    // No request leaves the test origin. API routes below use a synthetic account.
    await context.route('**/*', route => new URL(route.request().url()).origin === base ? route.continue() : route.abort());
    await context.route(/\.(wav|mp3|ogg)(\?.*)?$/i, route => route.fulfill({ contentType: 'audio/wav', body: wav }));
    await context.route('**/api/**', async route => {
      const req = route.request(), path = new URL(req.url()).pathname;
      let json = {}, status = 200;
      if (path.endsWith('/auth/profile')) json = { user: { id: 7, name: 'Test Reader', email: 'reader@example.test', role: 'learner' } };
      else if (path.endsWith('/learner/me')) json = { learner: { id: 45, name: 'Test Reader' } };
      else if (path.endsWith('/admin/classroom/me')) json = { policy: { mode: 'open', stage: null, message: '', surveyUrl: '', readingOpenChallenges: [1] } };
      else if (path.endsWith('/study/me')) json = { active: false };
      else if (path.endsWith('/frames/me')) json = { frames: [] };
      else if (path.endsWith('/evidence/me/reading-progress')) json = { completed, available: ['gate', ...(completed.length ? ['lanterns'] : [])], epoch: 0, openChallenges: [1] };
      else if (path.endsWith('/evidence/me/curriculum-state')) {
        if (req.method() === 'PUT') curriculum = { ...req.postDataJSON(), updatedAt: new Date().toISOString(), pendingSync: false };
        json = curriculum;
      } else if (path.endsWith('/evidence/me/summary')) json = { generatedAt: new Date().toISOString(), skills: [] };
      else if (path.endsWith('/learner/me/activity') && req.method() === 'POST') {
        events.push(req.postDataJSON());
        await route.fulfill({ status: 204 });
        return;
      } else if (path.endsWith('/evidence/me/attempts/sync')) {
        const attempts = req.postDataJSON().attempts;
        responses.push(...attempts);
        json = { accepted: attempts.map(attempt => attempt.attemptId), alreadySynced: [] };
      } else if (path.endsWith('/audio/cvc-recognize')) {
        const data = req.postDataBuffer();
        assert.ok(data && data.length > 200 && data.includes(Buffer.from('name="audio"')));
        if (live) {
          const form = await new Response(data, { headers: { 'Content-Type': req.headers()['content-type'] } }).formData();
          const audio = form.get('audio');
          assert.equal(form.get('target'), 'am');
          const start = performance.now();
          try {
            json = await live.recognize({ buffer: Buffer.from(await audio.arrayBuffer()), mimetype: audio.type }, 'am');
            captured.push(json.status);
          } catch (error) {
            status = 503;
            captured.push(`provider-error-${error.status ?? error.name}`);
          }
          providerMs = Math.round(performance.now() - start);
        } else {
          captured.push(expectedSpeech);
          await new Promise(resolve => setTimeout(resolve, delay));
          if (expectedSpeech === 'unavailable') status = 503;
          else json = { target: 'am', source: 'groq-whisper', status: expectedSpeech, transcript: expectedSpeech === 'matched' ? 'am' : expectedSpeech === 'different' ? 'at' : '' };
        }
      } else if (path.endsWith('/evidence/me/reading-checkpoints') && req.method() === 'POST') json = checkpoint;
      else if (path.endsWith('/' + checkpoint.id + '/meaning')) {
        assert.equal(req.postDataJSON().response, 'mat');
        checkpoint = { ...checkpoint, results: { ...checkpoint.results, meaning: 'matched' }, passed: true };
        completed = ['gate'];
        json = checkpoint;
      }
      await route.fulfill({ status, json });
    });
    const page = await context.newPage();
    const browserErrors = [];
    const audioCancellations = [];
    page.on('pageerror', error => {
      if (error.message === 'Stopped' && ['AbortError', 'DOMException'].includes(error.name)) audioCancellations.push(error.message);
      else browserErrors.push(`${error.name}: ${error.message}`);
    });
    await page.addInitScript(({ sample }) => {
      localStorage.setItem('auth_token', 'smart-audit-fixture');
      localStorage.setItem('readlr_book_download_choice_v1', 'online');
      window.speechSynthesis.speak = utterance => setTimeout(() => utterance.onend?.(new Event('end')), 150);
      window.testMic = 'silent';
      window.marks = {};
      const sources = new WeakMap();
      const startRecorder = MediaRecorder.prototype.start;
      MediaRecorder.prototype.start = function (...args) {
        startRecorder.apply(this, args);
        window.marks.record = performance.now();
        sources.get(this.stream)?.();
      };
      navigator.mediaDevices.getUserMedia = async () => {
        const ctx = new AudioContext(), output = ctx.createMediaStreamDestination();
        const fixture = window.testMic;
        if (fixture === 'voice') {
          const voice = ctx.createBufferSource();
          voice.buffer = await ctx.decodeAudioData(Uint8Array.from(atob(sample), c => c.charCodeAt(0)).buffer);
          voice.connect(output);
          sources.set(output.stream, () => voice.start(ctx.currentTime + 0.1));
        } else if (fixture !== 'silent') {
          const tone = ctx.createOscillator(), gain = ctx.createGain();
          gain.gain.value = 0.12;
          tone.connect(gain).connect(output);
          sources.set(output.stream, () => {
            const onset = ctx.currentTime + (fixture === 'delayed' ? 2 : 0.10);
            tone.start(onset);
            if (fixture !== 'sustained') tone.stop(onset + 0.42);
          });
        }
        const track = output.stream.getAudioTracks()[0];
        const stop = track.stop.bind(track);
        track.stop = () => { stop(); void ctx.close(); };
        await ctx.resume();
        return output.stream;
      };
      // The same RMS threshold as useCvcRecorder; the browser samples it every ~50 ms.
      const read = AnalyserNode.prototype.getFloatTimeDomainData;
      AnalyserNode.prototype.getFloatTimeDomainData = function (samples) {
        read.call(this, samples);
        if (!window.marks.voice && Math.sqrt(samples.reduce((s, x) => s + x * x, 0) / samples.length) >= 0.018) window.marks.voice = performance.now();
      };
      const originalFetch = window.fetch.bind(window);
      window.fetch = async (input, init) => {
        const voice = String(input).endsWith('/audio/cvc-recognize');
        if (voice) window.marks.request = performance.now();
        const response = await originalFetch(input, init);
        if (voice) window.marks.response = performance.now();
        return response;
      };
      const frame = () => {
        if (window.marks.response && document.querySelector('.reading-answer-banner.is-correct') && !window.marks.feedback) {
          window.marks.feedback = performance.now();
        }
        const train = document.querySelector('.gate-voice-journey.is-departing .gate-voice-train');
        if (window.marks.feedback && train && !window.marks.arrived && Math.abs(parseFloat(train.style.left) - 14) < 0.05) {
          window.marks.arrived = performance.now();
        }
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    }, { sample: live?.sample ?? '' });
    page.setDefaultTimeout(15000);
    await page.goto(base + '/home');
    await page.getByRole('button', { name: /open this book/i }).click();
    for (let n = 0; n < 2; n++) await page.getByRole('button', { name: 'Next page', exact: true }).click();
    await page.getByRole('button', { name: /word adventure/i }).click();
    for (const [word, letter] of [['mango', 'm'], ['apple', 'a'], ['top', 't']]) {
      await page.getByRole('button', { name: word, exact: true }).click();
      await page.getByRole('button', { name: 'Place in ' + letter + ' basket' }).click();
    }
    await page.getByRole('button', { name: 'To the word train' }).click();
    if (!live) {
      await page.locator('[data-book1-idle="hear"] .book1-hint__ring').waitFor({ timeout: 12000 });
      assert.equal(await page.getByRole('button', { name: 'Hear the mystery word' }).count(), 1);
      await page.locator('.reading-round-footer').getByRole('button', { name: 'Help', exact: true }).click();
    }
    await page.getByRole('button', { name: 'Hear the mystery word' }).click();
    await page.getByRole('button', { name: 'am', exact: true }).click();
    const next = () => page.locator('.reading-round-footer').getByRole('button', { name: 'Continue' }).click();
    const hear = () => page.locator('.book-sequential-action').getByRole('button', { name: 'Hear the word' }).click();
    await next();
    await hear();
    for (const [letter, slot] of [['a', 1], ['m', 2]]) {
      await page.getByRole('button', { name: 'Letter ' + letter, exact: true }).click();
      await page.getByRole('button', { name: 'Letter position ' + slot }).click();
    }
    await next();
    await hear();
    const mic = page.getByRole('button', { name: 'Say am', exact: true });
    const solved = page.locator('.reading-answer-banner.is-correct');
    const fallback = {};
    if (!live) {
      await mic.click();
      await page.getByText(/I could not hear your voice/).waitFor();
      assert.equal(captured.length, 0);
      assert.equal(await solved.count(), 0, 'silence');
      if (qa && label === 'phone') await page.screenshot({ path: join(qa, 'smart-quiet-phone.png') });
      for (const [outcome, fixture] of [['uncertain','sustained'], ['different','delayed'], ['unavailable','tone']]) {
        expectedSpeech = outcome;
        await page.evaluate(fixture => { window.testMic = fixture; window.marks = {}; }, fixture);
        const answer = page.waitForResponse(r => r.url().endsWith('/audio/cvc-recognize'));
        await mic.click();
        await answer;
        if (outcome === 'unavailable') await page.getByText(/Word checking is unavailable/).waitFor();
        await mic.waitFor();
        assert.equal(await solved.count(), 0, outcome);
        const m = await page.evaluate(() => window.marks);
        if (fixture === 'sustained') {
          fallback.sustainedMs = Math.round(m.request - m.record);
          assert.ok(fallback.sustainedMs >= 3800 && fallback.sustainedMs <= 4500);
        }
        if (fixture === 'delayed') {
          fallback.delayedOnsetMs = Math.round(m.voice - m.record);
          assert.ok(fallback.delayedOnsetMs > 1800);
        }
      }
    }
    expectedSpeech = 'matched';
    await page.evaluate(isLive => { window.marks = {}; window.testMic = isLive ? 'voice' : 'tone'; }, Boolean(live));
    await Promise.all([page.waitForResponse(r => r.url().endsWith('/audio/cvc-recognize')), mic.click()]);
    if (live && captured[0] !== 'matched') {
      return { label, viewport, mode:'live-provider', trial, providerMs, recognition:captured[0], timing:null };
    }
    await solved.waitFor();
    await page.waitForFunction(() => !!window.marks.arrived);
    const m = await page.evaluate(() => window.marks);
    assert.ok(m.voice < m.request && m.request < m.response && m.response <= m.feedback && m.feedback <= m.arrived);
    assert.deepEqual(captured, live ? ['matched'] : ['uncertain', 'different', 'unavailable', 'matched']);
    const timing = Object.fromEntries(Object.entries({
      capture: m.request - m.voice, transport: m.response - m.request, feedback: m.feedback - m.voice,
      arrival: m.arrived - m.voice, responseToFeedback: m.feedback - m.response,
    }).map(([key, value]) => [key, Math.round(value)]));
    if (live) {
      assert.deepEqual(browserErrors, []);
      return { label, viewport, mode:'live-provider', trial, providerMs, recognition:captured[0], timing };
    }
    assert.ok(timing.capture < 1600, 'short utterance should not wait for the four-second deadline');
    const practice = await page.evaluate(() => JSON.parse(localStorage.getItem('readlr_practice_v1_45') || '[]'));
    assert.equal(practice.length, 5);
    assert.ok(practice.every(row => row.totalDurationMs > 0 && row.accuracy === null));
    assert.ok(practice.some(row => row.outcome === 'silence'));
    assert.ok(practice.some(row => row.wordRecognition === 'matched'));
    if (qa && label === 'desktop') await page.screenshot({ path: join(qa, 'smart-voice-desktop.png') });

    await page.getByRole('button', { name: 'Back to journey' }).click();
    await page.getByRole('heading', { name: 'The First Gate', exact: true }).waitFor();
    const finalGate = page.getByRole('button', { name: /the final gate/i });
    for (let n = 0; n < 2 && !await finalGate.isVisible(); n++) {
      await page.getByRole('button', { name: 'Next page', exact: true }).click();
    }
    await finalGate.click();
    await page.getByRole('button', { name: 'mat', exact: true }).click();
    await next();
    await page.getByText('Challenge complete', { exact: true }).waitFor();
    await page.getByRole('heading', { name: 'The First Gate is open!', exact: true }).waitFor();
    await page.getByRole('button', { name: 'Back home', exact: true }).click();
    await page.getByRole('button', { name: 'Progress', exact: true }).click();
    const progress = page.getByRole('main').filter({ has: page.getByRole('heading', { name: 'My Progress', exact: true }) });
    await progress.getByText('1 of 10 books complete', { exact: true }).waitFor();
    assert.equal(await progress.locator('.reading-progress-books article').count(), 10);
    assert.equal(await progress.getByRole('button', { name: /previous week/i }).count(), 0);
    if (qa && label === 'desktop') {
      await page.waitForTimeout(1200);
      await page.screenshot({ path: join(qa, 'smart-progress-desktop.png') });
    }
    await page.getByRole('button', { name: 'Back to my world', exact: true }).click();
    await page.getByRole('button', { name: /^Stickers(?:, something new)?$/ }).click();
    await page.getByText('5 of 23 reading treasures found', { exact: true }).waitFor();
    await page.waitForTimeout(800);
    const kinds = [...new Set(events.map(row => row.kind))].sort();
    for (const kind of ['book-start', 'stop-start', 'task-start', 'retry', 'hint', 'incident', 'book-complete', 'stop-complete']) {
      assert.ok(kinds.includes(kind), kind);
    }
    assert.ok(events.every(row => Date.parse(row.occurred_at) && !('audio' in row)));
    const voice = responses.filter(row => row.responseType === 'speech_prediction');
    assert.ok(voice.some(row => row.result === 'correct' && row.startedAt && row.completedAt), 'timestamped voice evidence');
    assert.deepEqual(browserErrors, []);
    return { label, viewport, mode:'controlled', simulatedDelayMs: delay, timing, fallback, kinds, practiceAttempts: practice.length, speechStatuses: captured, audioCancellations: audioCancellations.length, checks: {
      idle_cue: true, silence_no_upload: true, negative_results_no_progress: true, retry_recovers: true, activity_events: true,
      book_completion: true, stickers: true, weekly_summary_in_current_view: false,
    } };
  } finally { await context.close(); }
}

(async () => {
  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || 'msedge' });
  try {
    const results = [];
    const profiles = [['desktop', { width: 1366, height: 900 }, 180], ['phone', { width: 393, height: 852 }, 750]];
    for (const [label, size, delay] of profiles) {
      const result = await audit(browser, label, size, delay);
      console.log(JSON.stringify(result));
      results.push(result);
    }
    if (process.env.READLR_QA_WAV) {
      const { recognizeCvcWord } = await import('../../backend/dist/modules/audio/audio.service.js');
      const live = { recognize:recognizeCvcWord, sample:readFileSync(process.env.READLR_QA_WAV).toString('base64') };
      for (const [label, size, delay] of profiles) for (let trial = 1; trial <= 3; trial++) {
        const result = await audit(browser, label, size, delay, live, trial);
        console.log(JSON.stringify(result));
        results.push(result);
      }
    }
    if (qa) writeFileSync(join(qa, 'smart-system-optimized-results.json'), JSON.stringify(results, null, 2));
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
