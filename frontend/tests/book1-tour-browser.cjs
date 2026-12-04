// Run against Vite: node tests/book1-tour-browser.cjs [playwright-path] [base-url]
const { chromium } = require(process.argv[2] || 'playwright');
const assert = require('node:assert/strict');
const { join } = require('node:path');
const base = process.argv[3] || 'http://127.0.0.1:5173';

const wav = Buffer.alloc(44 + 2400);
wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(16000, 28); wav.writeUInt16LE(2, 32);
wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(wav.length - 44, 40);

async function openBook(page, choice) {
  page.setDefaultTimeout(15000);
  await page.route(/\.(wav|mp3|ogg)(\?.*)?$/i, route => route.fulfill({ contentType: 'audio/wav', body: wav }));
  await page.addInitScript(() => {
    window.speechSynthesis.speak = utterance => setTimeout(() => utterance.onend?.(new Event('end')), 150);
    if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = () => {
      throw new Error('The tour must never open the microphone');
    };
  });
  await page.goto(base + '/review');
  await page.getByRole('button', { name: /open this book/i }).click();
  await page.getByRole('button', { name: choice, exact: true }).click();
}

const next = page => page.getByRole('button', { name: 'Next page', exact: true });
const turn = page => page.getByText('Now you try.', { exact: true }).waitFor();
const screenshot = (page, name) => process.env.READLR_QA_DIR
  ? page.screenshot({ path: join(process.env.READLR_QA_DIR, name + '.png') })
  : Promise.resolve();

(async () => {
  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || 'msedge' });
  try {
    const desktop = await browser.newPage({ viewport: { width: 1440, height: 950 } });
    const errors = [];
    desktop.on('pageerror', error => errors.push(error.message));
    await openBook(desktop, 'Show me how');
    await turn(desktop);
    await desktop.getByRole('button', { name: 'Show me again', exact: true }).click();
    const guide = desktop.getByRole('dialog', { name: 'Book guide' });
    await guide.getByText('Tap the arrow to turn the page.', { exact: true }).waitFor();
    assert.equal(await guide.getByRole('button', { name: /hear|listen/i }).count(), 0);
    await turn(desktop);
    await next(desktop).click();
    await desktop.getByText('Tap the glowing stop to start.', { exact: true }).waitFor();
    await turn(desktop);
    await desktop.getByRole('button', { name: /m for mango/i }).click();
    await turn(desktop);
    await desktop.getByRole('button', { name: 'Hear mango', exact: true }).click();
    await desktop.getByRole('button', { name: 'Find the sound' }).click();
    const letDemo = desktop.locator('.book1-demo__tap');
    assert.equal(await letDemo.textContent(), 'm');
    assert.equal(await desktop.locator('.camp-record').count(), 0);
    await turn(desktop);
    await desktop.locator('.camp-word [data-book1-answer]').click();
    await desktop.locator('.book1-demo__mic').waitFor();
    assert.equal(await desktop.locator('[data-recording="true"]').count(), 0);
    await turn(desktop);
    await desktop.getByText('Need help?', { exact: true }).click();
    await desktop.getByRole('button', { name: 'Practice without recording' }).click();
    await desktop.getByRole('button', { name: 'Return to my trail' }).click();
    await next(desktop).click();
    await desktop.getByRole('button', { name: /bring sounds together/i }).click();
    await desktop.getByText('Tap here to hear the sounds.', { exact: true }).waitFor();
    await turn(desktop);
    await desktop.getByRole('button', { name: 'Hear am', exact: true }).click();
    const demo = desktop.locator('.book1-demo__piece.is-letter').first();
    let origin = await demo.boundingBox();
    assert.ok(origin);
    await desktop.waitForFunction(y => {
      const tile = document.querySelector('.book1-demo__piece.is-letter');
      return tile && Math.abs(tile.getBoundingClientRect().y - y) > 15;
    }, origin.y);
    await desktop.waitForFunction(() => Number(getComputedStyle(document.querySelector('.book1-demo__result')).opacity) > 0.8);
    await screenshot(desktop, 'book1-blend-desktop');
    assert.equal(await desktop.locator('[data-blend-slot].has-letter').count(), 0);
    assert.equal(await desktop.locator('.book1-demo__result').textContent(), 'am');
    await turn(desktop);
    const realTile = desktop.getByRole('button', { name: 'Drag a to dotted space 1' });
    const tile = await realTile.boundingBox(), slot = await desktop.locator('[data-blend-slot="0"]').boundingBox();
    await desktop.mouse.move(tile.x + tile.width / 2, tile.y + tile.height / 2);
    await desktop.mouse.down();
    await desktop.mouse.move(slot.x + slot.width / 2, slot.y + slot.height / 2, { steps: 12 });
    await desktop.mouse.up();
    await desktop.locator('[data-blend-slot="0"].has-letter').waitFor();
    await desktop.getByRole('button', { name: 'Back to book' }).click();
    await desktop.getByRole('button', { name: /word adventure/i }).click();
    const fruit = desktop.locator('.book1-demo__piece.is-picture');
    assert.equal(await fruit.textContent(), 'mango');
    origin = await fruit.boundingBox();
    assert.ok(origin);
    await desktop.waitForFunction(y => {
      const piece = document.querySelector('.book1-demo__piece.is-picture');
      return piece && Math.abs(piece.getBoundingClientRect().y - y) > 20;
    }, origin.y);
    await screenshot(desktop, 'book1-orchard-desktop');
    assert.equal(await desktop.locator('.gate-basket.is-filled').count(), 0);
    await turn(desktop);
    await desktop.getByRole('button', { name: 'mango', exact: true }).click();
    await desktop.getByRole('button', { name: 'Place in m basket' }).click();
    await desktop.getByRole('button', { name: 'mango collected in m basket' }).waitFor();
    await desktop.getByRole('button', { name: 'Back to journey' }).click();
    await desktop.getByRole('button', { name: /the final gate/i }).click();
    await desktop.locator('[data-book-checkpoint]').waitFor();
    await desktop.waitForTimeout(5300);
    assert.equal(await desktop.locator('.book1-demo,[data-book1-idle]').count(), 0);
    assert.deepEqual(errors, []);
    console.log('Desktop: correct letter, mic rehearsal, blend listen and moving tiles, and orchard handoff passed.');

    const phone = await browser.newPage({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
    await openBook(phone, 'I know how');
    await next(phone).click();
    await phone.getByRole('button', { name: /a for apple/i }).click();
    await phone.getByRole('button', { name: 'Hear apple', exact: true }).click();
    await phone.getByRole('button', { name: 'Find the sound' }).click();
    const hint = phone.locator('[data-book1-idle="find-letter"]');
    const replay = hint.getByRole('button', { name: 'Show me again', exact: true });
    const appleDemo = hint.locator('.book1-demo__tap');
    await phone.locator('.camp-word [data-book1-answer]').waitFor();
    await phone.waitForTimeout(4000);
    assert.equal(await hint.count(), 0);
    assert.equal(await appleDemo.textContent(), 'a');
    await screenshot(phone, 'book1-apple-phone');
    await appleDemo.waitFor({ state: 'hidden' });
    assert.equal(await phone.locator('.camp-record').count(), 0);
    await phone.waitForTimeout(5300);
    assert.equal(await hint.count(), 0);

    await phone.locator('.camp-word').getByRole('button', { name: 'p', exact: true }).first().click();
    await phone.waitForTimeout(4000);
    assert.equal(await replay.count(), 0);
    await replay.waitFor();
    assert.match(await replay.evaluate(button => getComputedStyle(button).boxShadow), /rgb\(255, 195, 67\)/);
    assert.equal(await replay.evaluate(button => getComputedStyle(button).animationName), 'none');
    assert.equal(await appleDemo.count(), 0);
    await screenshot(phone, 'book1-replay-phone');
    await replay.click();
    await appleDemo.waitFor();
    await replay.waitFor();
    await phone.locator('.camp-word [data-book1-answer]').click();
    await hint.waitFor({ state: 'hidden' });
    await phone.getByRole('button', { name: 'Back to sounds' }).click();
    await next(phone).click();
    await phone.getByRole('button', { name: /bring sounds together/i }).click();
    await phone.getByRole('button', { name: 'Hear am', exact: true }).click();
    const blendHint = phone.locator('[data-book1-idle="drag-letter"]');
    const result = blendHint.locator('.book1-demo__result');
    await phone.waitForFunction(() => {
      const word = document.querySelector('.book1-demo__result');
      return word && parseFloat(getComputedStyle(word).opacity) > 0.9;
    });
    const box = await result.boundingBox();
    assert.ok(box && box.x >= 0 && box.y >= 0 && box.x + box.width <= 393 && box.y + box.height <= 852);
    await screenshot(phone, 'book1-blend-phone');
    assert.equal(await phone.locator('[data-blend-slot].has-letter').count(), 0);
    console.log('Phone: automatic five-second hint, glowing replay only after an unsuccessful attempt, and no autoplay loop passed.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
