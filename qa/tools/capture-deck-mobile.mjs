/** 本機手動腳本，不進 CI。擷取 Bloop Cascade 手機 deck 證據；不更新基線。 */
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { preview } from 'vite';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SEED = 20261129;
const VIEWPORTS = {
  desktop: { width: 1440, height: 900, deviceScaleFactor: 1 },
  mobile: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
};
const SCENES = ['endless', 'battle', 'pop-default', 'pop-reduced'];
const SHIFTS = [-2, 2, -1, 1, 0, 3];
const ROTATIONS = [0, 1, 0, 2, 1, 0];

const FAKE_CLOCK = () => {
  let now = 0;
  let queue = [];
  performance.now = () => now;
  const base = 1764000000000;
  Date.now = () => base + Math.floor(now);
  window.requestAnimationFrame = (cb) => { queue.push(cb); return queue.length; };
  window.cancelAnimationFrame = () => {};
  window.__visual = {
    step(ms) {
      const n = Math.max(1, Math.round(ms / 16));
      for (let i = 0; i < n; i++) {
        now += 16;
        const cbs = queue;
        queue = [];
        for (const cb of cbs) cb(now);
      }
    },
    get now() { return now; },
  };
};

const opts = {};
for (let i = 2; i < process.argv.length; i++) {
  const arg = process.argv[i];
  if (!['--out', '--chrome'].includes(arg) || !process.argv[i + 1] || process.argv[i + 1].startsWith('--')) {
    console.error('用法：node qa/tools/capture-deck-mobile.mjs [--out <目錄>] [--chrome <路徑>]');
    process.exit(1);
  }
  opts[arg.slice(2)] = process.argv[++i];
}
function fail(message) { throw new Error(message); }
async function freePort() {
  const srv = net.createServer();
  await new Promise((res, rej) => srv.once('error', rej).listen(0, '127.0.0.1', res));
  const { port } = srv.address();
  await new Promise((res) => srv.close(res));
  return port;
}

const step = (page, ms) => page.evaluate((m) => window.__visual.step(m), ms);
const click = (page, sel) => page.evaluate((s) => document.querySelector(s).click(), sel);
const press = (page, action) => page.evaluate((a) => {
  const key = { left: 'ArrowLeft', right: 'ArrowRight', cw: 'x', drop: 'ArrowUp' }[a];
  if (!key) throw new Error(`未知操作：${a}`);
  for (const type of ['keydown', 'keyup']) {
    window.dispatchEvent(new KeyboardEvent(type, { key, bubbles: true, cancelable: true }));
  }
}, action).then(() => step(page, 16));
const isGameOver = (page) => page.evaluate(() => !document.querySelector('#gameover-overlay').hidden);

async function steer(page, i) {
  for (let r = 0; r < ROTATIONS[i % 6]; r++) await press(page, 'cw');
  const shift = SHIFTS[i % 6];
  for (let s = 0; s < Math.abs(shift); s++) await press(page, shift < 0 ? 'left' : 'right');
}

async function placePiece(page, i) {
  await steer(page, i);
  await press(page, 'drop');
  await step(page, 400);
}

async function popScene(page) {
  await click(page, '#mode-overlay [data-mode="endless"]');
  await step(page, 16);
  for (let i = 0; i < 60; i++) {
    await steer(page, i);
    await press(page, 'drop');
    for (let k = 0; k < 40; k++) {
      await step(page, 16);
      if (await page.evaluate(() => document.querySelector('#score').textContent !== '0')) {
        await step(page, 144);
        return;
      }
    }
  }
  throw new Error('no clear happened within 60 pieces');
}

const SCENE_RUNNERS = {
  async menu(page) {
    await step(page, 100);
  },
  async endless(page) {
    await click(page, '#mode-overlay [data-mode="endless"]');
    await step(page, 16);
    for (let i = 0; i < 10; i++) await placePiece(page, i);
    await step(page, 200);
    if (await isGameOver(page)) throw new Error('game over appeared during endless scene');
  },
  async battle(page) {
    await click(page, '#mode-overlay [data-mode="battle"]');
    await step(page, 16);
    for (let i = 0; i < 12; i++) {
      await placePiece(page, i);
      await step(page, 1200);
      if (await isGameOver(page)) break;
    }
    await step(page, 100);
  },
  'pop-default': popScene,
  'pop-reduced': popScene,
};

const measureLayout = () => {
  const c = document.querySelector('.controls').getBoundingClientRect();
  const heights = [...document.querySelectorAll('.controls button')].map((b) => b.getBoundingClientRect().height);
  const b = [...document.querySelectorAll('#board')]
    .map((el) => el.getBoundingClientRect())
    .find((r) => r.width > 0 && r.height > 0) ?? new DOMRect();
  return {
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    innerHeight: window.innerHeight,
    controlsRect: c.toJSON(),
    boardRect: b.toJSON(),
    horizontalScroll: document.documentElement.scrollWidth > window.innerWidth,
    controlsTop: c.top,
    controlsBottom: c.bottom,
    controlsMinButtonHeight: heights.length ? Math.min(...heights) : 0,
    boardTop: b.top,
    boardBottom: b.bottom,
  };
};

function layoutProblems(m) {
  const p = [];
  if (m.scrollWidth > m.innerWidth) p.push(`horizontal scroll (scrollWidth ${m.scrollWidth} > innerWidth ${m.innerWidth})`);
  if (m.controlsBottom > m.innerHeight + 0.5) p.push(`controls bottom ${m.controlsBottom} below viewport height ${m.innerHeight}`);
  if (m.controlsTop < 0) p.push(`controls top ${m.controlsTop} above viewport`);
  if (m.controlsMinButtonHeight < 44) p.push(`smallest control button is ${m.controlsMinButtonHeight}px (< 44px)`);
  return p;
}

async function capture(opts) {
  const out = path.resolve(opts.out ?? 'qa/visual-diff/deck-actual');
  const executablePath = opts.chrome ?? process.env.CHROME_PATH ?? '/usr/bin/google-chrome';
  const only = opts.scenes?.split(',').map((s) => s.trim()).filter(Boolean);
  const targets = [];
  for (const scene of SCENES) for (const vp of ['mobile']) targets.push({ vp, scene, name: `${vp}-${scene}` });
  const selected = only ? targets.filter((t) => only.includes(t.name) || only.includes(t.scene)) : targets;
  if (!selected.length) fail(`--scenes matched nothing (available: ${targets.map((t) => t.name).join(', ')})`);

  if (!fs.existsSync(path.join(ROOT, 'dist', 'index.html'))) fail('dist/index.html not found. Run `npm run build` first.');
  if (!fs.existsSync(executablePath)) fail(`Chrome not found at ${executablePath}. Use --chrome <path> or set CHROME_PATH.`);
  fs.mkdirSync(out, { recursive: true });

  const server = await preview({
    root: ROOT,
    preview: { host: '127.0.0.1', port: await freePort(), strictPort: true },
    logLevel: 'silent',
  });
  const origin = server.resolvedUrls.local[0].replace(/\/$/, '');
  let browser;
  const metrics = {};
  const failures = [];
  try {
    browser = await puppeteer.launch({
      executablePath,
      headless: true,
      args: ['--no-sandbox', '--hide-scrollbars', '--disable-gpu', '--force-color-profile=srgb', '--font-render-hinting=none', '--disable-lcd-text'],
      protocolTimeout: 60000,
    });
    for (const t of selected) {
      const context = await browser.createBrowserContext();
      try {
        const page = await context.newPage();
        await page.setViewport(VIEWPORTS[t.vp]);
        if (t.scene.startsWith('pop-')) {
          await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: t.scene === 'pop-reduced' ? 'reduce' : 'no-preference' }]);
        }
        await page.evaluateOnNewDocument(FAKE_CLOCK);
        await page.goto(`${origin}/?seed=${SEED}`, { waitUntil: 'load' });
        await page.evaluate(() => document.fonts.ready);
        await page.waitForFunction(() => !!window.__visual);
        await step(page, 100);
        await SCENE_RUNNERS[t.scene](page);
        // The game loop advances only via the fake clock (rAF is replaced); this real-time wait only lets Chrome finish layout/paint and does not advance game state.
        await page.evaluate(() => new Promise((r) => setTimeout(r, 50)));
        await page.screenshot({ path: path.join(out, `${t.name}.png`), type: 'png' });
        metrics[t.name] = await page.evaluate(measureLayout);
        const problems = layoutProblems(metrics[t.name]);
        if (problems.length) failures.push(`${t.name}: layout: ${problems.join('; ')}`);
        console.log(`已擷取 ${t.name}`);
      } catch (err) {
        failures.push(`${t.name}: ${err.message}`);
      } finally {
        await context.close().catch(() => {});
      }
    }
  } finally {
    if (browser) await browser.close().catch(() => {});
    server.httpServer.closeAllConnections?.();
    await new Promise((res) => server.httpServer.close(res));
  }
  fs.writeFileSync(path.join(out, 'metrics.json'), JSON.stringify(metrics, null, 2) + '\n');
  for (const f of failures) console.error(`失敗 ${f}`);
  console.log(`擷取摘要： ${selected.length - failures.length}/${selected.length} 場景通過 → ${path.relative(process.cwd(), out) || '.'}`);
  return failures;
}

const watchdog = setTimeout(() => { console.error('擷取逾時，exit code：1'); process.exit(1); }, 300000);
watchdog.unref();
try {
  process.exitCode = (await capture(opts)).length ? 1 : 0;
} catch (error) {
  console.error(`擷取失敗：${error.message}`);
  process.exitCode = 1;
} finally {
  clearTimeout(watchdog);
  console.log(`exit code：${process.exitCode}`);
}
