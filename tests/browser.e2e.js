'use strict';
// Drives the real client and the real Cloud Function code in Chromium.
// The Firebase SDK is replaced by a local test double, so this does NOT test
// Google's servers, the security rules or deployment.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert');
const { chromium } = require('playwright');
const fake = require('./fake-firebase');
const server = require('../functions/index');

const PUB = path.join(__dirname, '../public');
const SHOTS = process.argv[2] || path.join(__dirname, 'screenshots');
fs.mkdirSync(SHOTS, { recursive: true });

const MOCKS = {
  'firebase-app': 'export const initializeApp = () => ({});',
  'firebase-analytics': 'export const getAnalytics = () => ({}); export const isSupported = async () => false;',
  'firebase-auth': `const auth = { currentUser: null };
    export const getAuth = () => auth; export const browserLocalPersistence = 1; export const setPersistence = async () => {};
    export const onAuthStateChanged = (a, cb) => { setTimeout(cb); return () => {}; };
    export const signInAnonymously = async () => { auth.currentUser = { uid: window.__uid }; };`,
  'firebase-functions': `export const getFunctions = () => ({});
    export const httpsCallable = (_, name) => async (data) => {
      const r = await window.__call(name, data);
      if (r.error) throw Object.assign(new Error(r.error.message), { code: 'functions/' + r.error.code });
      return { data: r.data };
    };`,
  'firebase-database': `const subs = new Set();
    export const getDatabase = () => ({}); export const ref = (_, p) => p; export const query = (p) => p; export const limitToLast = () => {};
    const emit = async (s) => { const v = s.path === '.info/connected' ? true : s.path === '.info/serverTimeOffset' ? 0 : await window.__read(s.path);
      const j = JSON.stringify(v); if (j !== s.last && subs.has(s)) { s.last = j; s.cb({ val: () => JSON.parse(j) }); } };
    window.__changed = () => subs.forEach(emit);
    export const onValue = (path, cb) => { const s = { path, cb }; subs.add(s); emit(s); return () => subs.delete(s); };
    export const set = (p, v) => window.__write(p, v); export const push = (p) => p + '/m' + Math.random().toString(36).slice(2);
    export const onDisconnect = () => ({ set: async () => {}, cancel: async () => {} }); export const serverTimestamp = () => Date.now();`,
};

async function main() {
  const web = http.createServer((req, res) => {
    const url = req.url.split('?')[0];
    const file = path.join(PUB, url === '/' ? 'index.html' : url);
    if (!file.startsWith(PUB) || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html' }[path.extname(file)] });
    res.end(fs.readFileSync(file));
  });
  await new Promise((r) => web.listen(0, r));
  const base = `http://localhost:${web.address().port}/`;
  const browser = await chromium.launch();
  const pages = [];
  const errors = [];
  const broadcast = () => setImmediate(() => pages.forEach((p) => !p.isClosed() && p.evaluate(() => window.__changed?.()).catch(() => {})));
  fake.watchers.add(broadcast);

  async function open(i, viewport = { width: 1000, height: 700 }) {
    const context = await browser.newContext({ viewport, reducedMotion: 'no-preference' });
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(`p${i}: ${e.message}`));
    await page.route('https://www.gstatic.com/firebasejs/**', (r) => r.fulfill({ contentType: 'text/javascript', body: MOCKS[r.request().url().match(/(firebase-\w+)\.js/)[1]] }));
    await page.route('https://fonts.googleapis.com/**', (r) => r.fulfill({ contentType: 'text/css', body: '' }));
    await page.exposeFunction('__read', (p) => fake.read(p));
    await page.exposeFunction('__write', (p, v) => fake.write(p, v));
    await page.exposeFunction('__call', async (name, data) => {
      try { return { data: await server[name]({ auth: { uid: `u${i}` }, data }) }; }
      catch (e) { return { error: { code: e.code, message: e.message } }; }
    });
    await page.addInitScript((u) => { window.__uid = u; }, `u${i}`);
    await page.goto(base);
    pages[i] = page;
    return page;
  }

  const chars = ['boy', 'girl', 'cat', 'dog', 'rabbit', 'panda', 'fox', 'bear', 'penguin', 'robot', 'dinosaur', 'alien'];
  const names = ['Ana', 'Ben', 'Carla', 'Dino', 'Ella', 'Francis', 'Gina', 'Hugo', 'Ivy', 'Jun', 'Kyla', 'Leo'];

  const host = await open(0, { width: 1920, height: 1080 });
  await host.fill('#name', names[0]);
  await host.waitForTimeout(600);
  await host.screenshot({ path: `${SHOTS}/1-home.png` });
  await host.click('#create');
  await host.waitForSelector('#code');
  const code = await host.textContent('#code');

  for (let i = 1; i < 12; i++) {
    const p = await open(i, i === 1 ? { width: 390, height: 844 } : undefined);
    await p.fill('#name', names[i]);
    await p.click(`.pick[data-c="${chars[i]}"]`);
    await p.fill('#code', code.toLowerCase());
    await p.click('#join');
    await p.waitForSelector('#ready');
    await p.click('#ready');
  }
  await host.waitForFunction(() => document.querySelector('#count').textContent.includes('12 ready'));
  assert.ok(await pages[2].locator('.pick[data-c="boy"]').isDisabled(), 'taken character is disabled for others');
  await host.screenshot({ path: `${SHOTS}/2-lobby.png` });
  await host.click('#start');
  for (const p of pages) await p.waitForSelector('svg.board');
  assert.strictEqual(await host.locator('.token').count(), 12);
  assert.strictEqual(await host.locator('.num').count(), 99 + 1);
  await host.waitForTimeout(800);
  await host.screenshot({ path: `${SHOTS}/3-start.png` });

  const room = () => fake.read(`rooms/${code}`);
  // Real clicks for one full round.
  for (let turn = 0; turn < 12; turn++) {
    const page = pages[turn];
    await page.waitForFunction(() => !document.querySelector('#roll').disabled, null, { timeout: 20000 });
    assert.strictEqual(await pages[(turn + 1) % 12].locator('#roll').isDisabled(), true, 'only the current player can roll');
    await page.click('#roll');
    await page.waitForFunction((n) => !document.querySelector('#roll') || document.querySelector('#last').textContent.startsWith(n), names[turn], { timeout: 20000 });
  }
  await host.waitForTimeout(5000);
  for (const p of [host, pages[5], pages[11]]) {
    const shown = await p.$$eval('#players li', (els) => els.map((e) => [e.querySelector('.pname').textContent.replace(' (you)', ''), e.querySelector('b').textContent]));
    for (const [n, sq] of shown) assert.strictEqual(sq, String(Object.values(room().players).find((x) => x.name === n).position || '–'), 'positions synced');
  }
  await host.screenshot({ path: `${SHOTS}/4-midgame.png` });

  // Crowded square, then reconnect by reload.
  Object.keys(room().players).forEach((id, i) => fake.write(`rooms/${code}/players/${id}/position`, i < 8 ? 45 : 94));
  await host.waitForTimeout(600);
  await host.screenshot({ path: `${SHOTS}/5-crowded.png` });
  await pages[1].screenshot({ path: `${SHOTS}/6-mobile.png`, fullPage: true });
  const overflow = await pages[1].evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert.ok(overflow <= 0, `mobile horizontal overflow ${overflow}`);
  await pages[3].reload();
  await pages[3].waitForSelector('svg.board');
  assert.strictEqual(Object.keys(room().players).length, 12);

  for (const [w, h] of [[1920, 1080], [1366, 768]]) {
    await host.setViewportSize({ width: w, height: h });
    await host.waitForTimeout(500);
    const m = await host.evaluate(() => ({ sh: document.documentElement.scrollHeight, sw: document.documentElement.scrollWidth, tile: document.querySelector('svg.board').getScreenCTM().a * 100 }));
    assert.ok(m.sh <= h && m.sw <= w, `no scrolling at ${w}x${h}: ${JSON.stringify(m)}`);
    console.log(`${w}x${h}: board ${Math.round(m.tile * 10)}px square`);
    await host.screenshot({ path: `${SHOTS}/7-desktop-${w}.png` });
  }

  // Snake slide and ladder climb animate and end on the right square for everyone.
  for (const [kind, from, landed, final] of [['snake', 15, 17, 4], ['ladder', 26, 28, 55]]) {
    const mover = 'u2';
    const seq = room().game.seq + 1;
    fake.write(`rooms/${code}/players/${mover}/position`, from);
    await host.waitForTimeout(300);
    fake.write(`rooms/${code}`, (() => {
      const r = room();
      r.players[mover].position = final;
      r.game.seq = seq;
      r.game.lastAction = { seq, uid: mover, name: 'Carla', dice: landed - from, from, landed, final, kind, ts: Date.now() };
      return r;
    })());
    await host.waitForSelector(`#announce.show.${kind}`, { timeout: 8000 });
    await host.waitForTimeout(500);
    await host.screenshot({ path: `${SHOTS}/anim-${kind}.png` });
    await host.waitForFunction((v) => [...document.querySelectorAll('#players li')].some((li) => li.querySelector('.pname').textContent === 'Carla' && li.querySelector('b').textContent === v), String(final), { timeout: 8000 });
  }

  // Chat reaches other players and is rendered as text, not HTML.
  await host.fill('#chat input', '<img src=x onerror=alert(1)> hi');
  await host.click('#chat form button');
  await pages[4].waitForFunction(() => document.querySelector('#chat ul').textContent.includes('onerror'));
  assert.strictEqual(await pages[4].locator('#chat ul img').count(), 0);

  // Winning move, seen by everyone.
  let tries = 0;
  while (room().status === 'playing' && tries++ < 400) {
    fake.write(`rooms/${code}/players/${room().game.currentTurnUid}/position`, 99);
    fake.write(`rooms/${code}/game/turnReadyAt`, 0);
    await server.rollDice({ auth: { uid: room().game.currentTurnUid }, data: { roomId: code, turnNumber: room().game.turnNumber } });
  }
  for (const p of pages) await p.waitForSelector('#winner:not([hidden])', { timeout: 20000 });
  await host.waitForTimeout(1500);
  await host.screenshot({ path: `${SHOTS}/8-winner.png` });
  await host.click('#again');
  for (const p of pages) await p.waitForSelector('#seats');

  assert.deepStrictEqual(errors, []);
  console.log('BROWSER E2E PASSED (12 players)');
  await browser.close();
  web.close();
}
main().catch((e) => { console.error(e); process.exit(1); });
