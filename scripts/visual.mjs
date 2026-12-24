/**
 * Local visual regression check: headless Chrome screenshots vs. baselines in the repo.
 *
 * Usage (run `npm run build` first; capture serves dist/ with vite preview):
 *   node scripts/visual.mjs capture [--out <dir>]
 *       Screenshot every scene into <dir> (default qa/visual-diff/actual) and write metrics.json.
 *   node scripts/visual.mjs compare [--theme 3d|jewel] [--actual <dir>] [--baseline <dir>] [--diff <dir>] [--max-diff-ratio <n>]
 *       Defaults: theme 3d, baseline qa/baselines/<theme>, diff qa/visual-diff, max-diff-ratio 0.
 *       Without --actual, captures to <diff>/actual first. With --actual, compares that folder
 *       as is (no Chrome, no dist needed). Writes <name>.diff.png, <name>.compare.png
 *       (baseline | actual | diff, 8px magenta gaps), report.json and report.md into <diff>.
 *   Common options: --chrome <path> (default $CHROME_PATH or /usr/bin/google-chrome),
 *                   --scenes a,b (file names or scene names, e.g. desktop-menu,battle).
 *   npm scripts: visual:capture, test:visual, visual:update-baselines.
 *
 * Scenes (file name <viewport>-<scene>.png): viewports are desktop (1440x900 @1x) and
 * mobile (390x844 @2x, touch). Scenes:
 *   menu         mode-select overlay only.
 *   endless      endless mode after 10 scripted piece placements.
 *   battle       battle mode after 12 placements and ~19s of fake time (mid-match, garbage on the board).
 *   pop-default  first clear in endless, mid-animation, prefers-reduced-motion: no-preference.
 *   pop-reduced  same, with prefers-reduced-motion: reduce.
 * capture also measures layout (metrics.json) and fails on horizontal scroll, the touch pad
 * outside the viewport, or buttons shorter than 44px.
 *
 * Determinism (the app code is untouched):
 *   - URL is always /?seed=20261129&renderer=<theme>, so the piece sequence is fixed.
 *   - A fake clock replaces performance.now, Date.now and requestAnimationFrame. Time only
 *     advances through window.__visual.step(ms) in 16ms frames, so animations land on the
 *     same frame every run, independent of machine speed.
 *   - CSS animations follow real time, so right before each screenshot every animation
 *     (pseudo-elements included) is paused via the Web Animations API at a fixed time:
 *     infinite ones at 0, finite ones at 40% of their duration (score text visible).
 *     Score text (.chain-pop) whose animation already finished in real time is restarted
 *     first (inline style only, page-side), so it is always frozen at the same point.
 *   - Input goes through DOM events; each scene starts in a fresh browser context
 *     (empty localStorage); fonts are awaited; Chrome runs with fixed rendering flags.
 *
 * Tolerance: screenshots are deterministic, so the default max diff ratio is 0 (any differing
 * pixel fails). pixelmatch threshold 0.1 with includeAA false only absorbs tiny
 * anti-aliasing colour noise. Raise --max-diff-ratio only on purpose.
 */
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { preview } from 'vite';
import { PNG } from 'pngjs';
import pixelmatch from 'pixelmatch';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SEED = 20261129;
const VIEWPORTS = {
  desktop: { width: 1440, height: 900, deviceScaleFactor: 1 },
  mobile: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
};
const SCENES = ['menu', 'endless', 'battle', 'pop-default', 'pop-reduced'];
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

// ---------- args ----------
function parseArgs(argv) {
  const [command, ...rest] = argv;
  const opts = {};
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (!a.startsWith('--')) fail(`unexpected argument "${a}"`);
    const v = rest[++i];
    if (v === undefined || v.startsWith('--')) fail(`option ${a} needs a value`);
    opts[a.slice(2)] = v;
  }
  return { command, opts };
}

function fail(msg) {
  console.error(`visual: ${msg}`);
  process.exit(1);
}

// ---------- capture ----------
async function freePort() {
  const srv = net.createServer();
  await new Promise((res, rej) => srv.once('error', rej).listen(0, '127.0.0.1', res));
  const { port } = srv.address();
  await new Promise((res) => srv.close(res));
  return port;
}

const step = (page, ms) => page.evaluate((m) => window.__visual.step(m), ms);
const click = (page, sel) => page.evaluate((s) => document.querySelector(s).click(), sel);
// Steering uses keyboard events on window: same actions as the joystick and the cw/ccw pad
// buttons, which need real pointer capture and cannot be driven by synthetic events.
const KEYS = { left: 'ArrowLeft', right: 'ArrowRight', drop: 'ArrowUp', cw: 'x', ccw: 'z' };
const press = (page, action) =>
  page.evaluate((key) => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    window.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true, cancelable: true }));
  }, KEYS[action]).then(() => step(page, 16));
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
  // Touch pad (joystick + cw/ccw buttons); only rendered on touch devices.
  const pad = document.querySelector('.gamepad');
  const c = pad ? pad.getBoundingClientRect() : { top: 0, bottom: 0 };
  const heights = pad ? [...pad.querySelectorAll('button')].map((b) => b.getBoundingClientRect().height) : [];
  const b = [...document.querySelectorAll('#board')]
    .map((el) => el.getBoundingClientRect())
    .find((r) => r.width > 0 && r.height > 0) ?? { top: 0, bottom: 0 };
  return {
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    innerHeight: window.innerHeight,
    hasPad: !!pad,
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
  if (!m.hasPad) return p;
  if (m.controlsBottom > m.innerHeight + 0.5) p.push(`controls bottom ${m.controlsBottom} below viewport height ${m.innerHeight}`);
  if (m.controlsTop < 0) p.push(`controls top ${m.controlsTop} above viewport`);
  if (m.controlsMinButtonHeight < 44) p.push(`smallest control button is ${m.controlsMinButtonHeight}px (< 44px)`);
  return p;
}

// CSS animations (background glows, score text) run on the real document timeline, which the
// fake clock does not control. The score text animation (.chain-pop.show: chain-pop-rise, or
// chain-pop-fade under prefers-reduced-motion) lasts 0.6s of real time, so by screenshot time
// it has usually finished and been dropped (text back at opacity 0), and only sometimes is
// still running. To make this repeatable, every .chain-pop that has a CSS animation applied
// (computed animation-name != none) but no live chain-pop-* animation object is restarted
// first, by toggling its inline animation (page-side only; src/ is untouched).
// Then every animation (pseudo-elements included) is paused at a fixed time: infinite ones
// (background glows; animation: none under reduced motion) at their start, finite ones at
// delay + 40% of their active duration so the score text is visible (not at its opacity-0
// start or end). Then wait for a repaint. rAF is faked on the page, so the wait uses setTimeout.
// Only pop-* scenes stop mid-clear. In other scenes the .show class of an earlier clear is never
// removed, so restarting there would bring back a score text that had already disappeared.
const freezeCssAnimations = (restartFinishedPop) => {
  void document.body.offsetHeight; // flush style so animations from just-added classes exist
  const POP_ANIMS = ['chain-pop-rise', 'chain-pop-fade'];
  for (const el of restartFinishedPop ? document.querySelectorAll('.chain-pop') : []) {
    if (getComputedStyle(el).animationName === 'none') continue;
    const live = el.getAnimations().some((a) => POP_ANIMS.includes(a.animationName));
    if (live) continue;
    el.style.animation = 'none';
    void el.offsetHeight; // apply "none" so the next change starts a new animation
    el.style.animation = '';
    void el.offsetHeight; // flush style so the restarted animation exists below
  }
  for (const a of document.getAnimations()) {
    a.pause();
    const t = a.effect && a.effect.getComputedTiming ? a.effect.getComputedTiming() : null;
    const active = t && typeof t.activeDuration === 'number' ? t.activeDuration : Infinity;
    const delay = t && typeof t.delay === 'number' ? t.delay : 0;
    a.currentTime = Number.isFinite(active) ? delay + active * 0.4 : 0;
  }
  return new Promise((r) => setTimeout(r, 50));
};

async function capture(opts) {
  const out = path.resolve(opts.out ?? 'qa/visual-diff/actual');
  const executablePath = opts.chrome ?? process.env.CHROME_PATH ?? '/usr/bin/google-chrome';
  const only = opts.scenes?.split(',').map((s) => s.trim()).filter(Boolean);
  const targets = [];
  for (const scene of SCENES) for (const vp of Object.keys(VIEWPORTS)) targets.push({ vp, scene, name: `${vp}-${scene}` });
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
        await page.goto(`${origin}/?seed=${SEED}&renderer=${opts.theme === 'jewel' ? 'jewel' : '3d'}`, { waitUntil: 'load' });
        await page.evaluate(() => document.fonts.ready);
        await page.waitForFunction(() => !!window.__visual);
        await step(page, 100);
        await SCENE_RUNNERS[t.scene](page);
        // The game loop advances only via the fake clock (rAF is replaced); this real-time wait only lets Chrome finish layout/paint and does not advance game state.
        await page.evaluate(() => new Promise((r) => setTimeout(r, 50)));
        await page.evaluate(freezeCssAnimations, t.scene.startsWith('pop-'));
        await page.screenshot({ path: path.join(out, `${t.name}.png`), type: 'png' });
        metrics[t.name] = await page.evaluate(measureLayout);
        const problems = layoutProblems(metrics[t.name]);
        if (problems.length) failures.push(`${t.name}: layout: ${problems.join('; ')}`);
        console.log(`captured ${t.name}`);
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
  for (const f of failures) console.error(`FAIL ${f}`);
  console.log(`capture done: ${selected.length - failures.length}/${selected.length} scenes ok -> ${path.relative(process.cwd(), out) || '.'}`);
  return failures;
}

// ---------- compare ----------
const readPng = (f) => PNG.sync.read(fs.readFileSync(f));
const listScenes = (dir) => fs.readdirSync(dir).filter((f) => f.endsWith('.png')).map((f) => f.slice(0, -4)).sort();

function sideBySide(a, b, c) {
  const gap = 8;
  const { width: w, height: h } = a;
  const out = new PNG({ width: w * 3 + gap * 2, height: h });
  for (let i = 0; i < out.data.length; i += 4) {
    out.data[i] = 255; out.data[i + 1] = 0; out.data[i + 2] = 255; out.data[i + 3] = 255;
  }
  [a, b, c].forEach((img, k) => PNG.bitblt(img, out, 0, 0, w, h, k * (w + gap), 0));
  return out;
}

async function compare(opts) {
  const diffDir = path.resolve(opts.diff ?? 'qa/visual-diff');
  const baseDir = path.resolve(opts.baseline ?? `qa/baselines/${opts.theme === 'jewel' ? 'jewel' : '3d'}`);
  const maxRatio = Number(opts['max-diff-ratio'] ?? 0);
  if (!Number.isFinite(maxRatio) || maxRatio < 0) fail(`invalid --max-diff-ratio "${opts['max-diff-ratio']}"`);
  if (!fs.existsSync(baseDir)) fail(`baseline folder not found: ${baseDir}`);
  fs.mkdirSync(diffDir, { recursive: true });

  let actualDir;
  let captureFailures = [];
  if (opts.actual) {
    actualDir = path.resolve(opts.actual);
    if (!fs.existsSync(actualDir)) fail(`actual folder not found: ${actualDir}`);
  } else {
    actualDir = path.join(diffDir, 'actual');
    captureFailures = await capture({ ...opts, out: actualDir });
  }

  const only = opts.scenes?.split(',').map((s) => s.trim()).filter(Boolean);
  const names = listScenes(baseDir).filter((n) => !only || only.includes(n) || only.includes(n.replace(/^(desktop|mobile)-/, '')));
  if (!names.length) fail(`no baseline PNGs to compare in ${baseDir}`);

  const metricsFile = path.join(actualDir, 'metrics.json');
  const metrics = fs.existsSync(metricsFile) ? JSON.parse(fs.readFileSync(metricsFile, 'utf8')) : {};
  const rows = [];
  for (const name of names) {
    const row = { scene: name, diffPixels: null, ratio: null, pass: true, reasons: [] };
    rows.push(row);
    const actualFile = path.join(actualDir, `${name}.png`);
    if (!fs.existsSync(actualFile)) {
      row.pass = false;
      row.reasons.push('missing in actual');
    } else {
      const base = readPng(path.join(baseDir, `${name}.png`));
      const act = readPng(actualFile);
      if (base.width !== act.width || base.height !== act.height) {
        row.pass = false;
        row.reasons.push(`size mismatch: baseline ${base.width}x${base.height}, actual ${act.width}x${act.height}`);
      } else {
        const { width: w, height: h } = base;
        const diff = new PNG({ width: w, height: h });
        row.diffPixels = pixelmatch(base.data, act.data, diff.data, w, h, { threshold: 0.1, includeAA: false });
        row.ratio = row.diffPixels / (w * h);
        fs.writeFileSync(path.join(diffDir, `${name}.diff.png`), PNG.sync.write(diff));
        fs.writeFileSync(path.join(diffDir, `${name}.compare.png`), PNG.sync.write(sideBySide(base, act, diff)));
        if (row.ratio > maxRatio) {
          row.pass = false;
          row.reasons.push(`diff ratio ${row.ratio.toFixed(6)} > ${maxRatio}`);
        }
      }
    }
    if (metrics[name]) {
      const problems = layoutProblems(metrics[name]);
      if (problems.length) {
        row.pass = false;
        row.reasons.push(...problems.map((p) => `layout: ${p}`));
      }
    }
  }
  const extra = captureFailures.filter((f) => !rows.some((r) => f.startsWith(`${r.scene}:`) && !r.pass));
  const ok = rows.every((r) => r.pass) && captureFailures.length === 0;

  const md = [
    '# Visual comparison',
    '',
    `Baseline: \`${path.relative(process.cwd(), baseDir)}\`, actual: \`${path.relative(process.cwd(), actualDir)}\`, max diff ratio: ${maxRatio}`,
    '',
    '| scene | diffPixels | ratio | result | reason |',
    '| --- | --- | --- | --- | --- |',
    ...rows.map((r) => `| ${r.scene} | ${r.diffPixels ?? '-'} | ${r.ratio === null ? '-' : r.ratio.toFixed(6)} | ${r.pass ? 'PASS' : 'FAIL'} | ${r.reasons.join('; ') || '-'} |`),
    ...(extra.length ? ['', 'Capture failures:', ...extra.map((f) => `- ${f}`)] : []),
    '',
    `Overall: ${ok ? 'PASS' : 'FAIL'}`,
    '',
  ].join('\n');
  fs.writeFileSync(path.join(diffDir, 'report.md'), md);
  fs.writeFileSync(path.join(diffDir, 'report.json'), JSON.stringify({ ok, maxDiffRatio: maxRatio, scenes: rows, captureFailures }, null, 2) + '\n');
  console.log(md);
  return ok;
}

// ---------- main ----------
const { command, opts } = parseArgs(process.argv.slice(2));
if (command !== 'capture' && command !== 'compare') {
  fail('usage: node scripts/visual.mjs <capture|compare> [options] (see header of scripts/visual.mjs)');
}
// line/3d: the 3D appearance capture takes ~570s, so the watchdog is 25 min (~2.6x).
setTimeout(() => { console.error('visual: watchdog timeout'); process.exit(2); }, 1500000).unref();

try {
  const ok = command === 'capture' ? (await capture(opts)).length === 0 : await compare(opts);
  process.exit(ok ? 0 : 1);
} catch (err) {
  console.error(`visual: ${err.message}`);
  process.exit(1);
}
