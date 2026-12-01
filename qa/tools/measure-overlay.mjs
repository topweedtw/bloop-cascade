/** 本機 QA，不進 CI；先建置 dist。本工具不更新任何視覺基線。 */
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import puppeteer from 'puppeteer-core';
import { preview } from 'vite';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const opts = {};
for (let i = 2; i < process.argv.length; i++) {
  const arg = process.argv[i];
  if (!['--chrome', '--out', '--shots'].includes(arg) || !process.argv[i + 1] || process.argv[i + 1].startsWith('--')) {
    console.error('用法：node qa/tools/measure-overlay.mjs [--chrome <路徑>] [--out <JSON 檔案>] [--shots <目錄>]');
    process.exit(1);
  }
  opts[arg.slice(2)] = process.argv[++i];
}
async function freePort() {
  const srv = net.createServer();
  await new Promise((resolve, reject) => srv.once('error', reject).listen(0, '127.0.0.1', resolve));
  const { port } = srv.address();
  await new Promise(resolve => srv.close(resolve));
  return port;
}
// 保留未四捨五入的 CSS px，避免邊界接觸因取整被誤算為相交。
function measure() {
  const visible = el => el && !el.closest('[hidden]') && getComputedStyle(el).visibility !== 'hidden' && el.getClientRects().length && el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().height > 0;
  const rect = el => {
    if (!visible(el)) return null;
    const b = el.getBoundingClientRect();
    return { x: b.x, y: b.y, w: b.width, h: b.height, r: b.right, b: b.bottom };
  };
  const q = s => document.querySelector(s);
  const all = s => [...document.querySelectorAll(s)].filter(visible).map(rect);
  const board = rect(q('#board'));
  const heights = all('.controls button').map(r => r.h);
  return {
    viewport: { width: innerWidth, height: innerHeight, dpr: devicePixelRatio },
    scrollWidth: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth),
    deck: rect(q('.touch-deck')), deckCount: document.querySelectorAll('.touch-deck').length,
    controls: rect(q('nav.controls')), navPosition: q('nav.controls') ? getComputedStyle(q('nav.controls')).position : null,
    buttonCount: heights.length, controlsMinButtonHeight: heights.length ? Math.min(...heights) : 0,
    zones: { stick: rect(q('.deck-stick')), drop: rect(q('[data-zone="drop"]')), ccw: rect(q('[data-zone="ccw"]')), cw: rect(q('[data-zone="cw"]')) },
    board, cpuBoard: rect(q('#cpu-board')), next: rect(q('.side-player .next-col')), cpuNext: rect(q('.side-cpu .next-col')),
    hud: all('.hud > div'), sideHead: all('.side-head'), topbar: rect(q('.topbar')),
    spawnRows: board ? { ...board, h: board.h / 6, b: board.y + board.h / 6 } : null,
    overlays: all('.overlay'),
  };
}
function intersection(a, b) {
  if (!a || !b) return null;
  const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y);
  const r = Math.min(a.r, b.r), bottom = Math.min(a.b, b.b);
  return r > x && bottom > y ? { x, y, w: r - x, h: bottom - y, r, b: bottom } : null;
}
function containment(m) {
  return { deck: m.deck, overlays: m.overlays, pass: !!m.deck && m.overlays.some(o => m.deck.x >= o.x && m.deck.y >= o.y && m.deck.r <= o.r && m.deck.b <= o.b) };
}
function analyze(m) {
  const targets = { topbar: m.topbar, spawnRows: m.spawnRows, next: m.next, cpuNext: m.cpuNext, cpuBoard: m.cpuBoard };
  m.hud.forEach((r, i) => { targets[`hud${i}`] = r; });
  m.sideHead.forEach((r, i) => { targets[`sideHead${i}`] = r; });
  const forbiddenIntersections = [], boardIntersections = [];
  for (const [zone, r] of Object.entries(m.zones)) {
    for (const [target, t] of Object.entries(targets)) {
      const overlap = intersection(r, t);
      if (overlap) forbiddenIntersections.push({ zone, target, rect: overlap });
    }
    const overlap = intersection(r, m.board);
    if (overlap) boardIntersections.push({ zone, rect: overlap, rowsFromBottom: (m.board.b - overlap.y) / (m.board.h / 12) });
  }
  const boardRowsCoveredFromBottom = Math.max(0, ...boardIntersections.map(o => o.rowsFromBottom));
  const checks = {
    '量測目標齊全': !!(m.board && m.topbar && m.next),
    '不可疊元素零相交': forbiddenIntersections.length === 0,
    '棋盤底覆蓋不超過兩列': boardRowsCoveredFromBottom <= 2,
    '無水平捲動': m.scrollWidth <= m.viewport.width,
    '四個熱區均在視窗內': Object.values(m.zones).every(r => r && r.x >= 0 && r.y >= 0 && r.r <= m.viewport.width && r.b <= m.viewport.height),
    '控制按鈕最小高至少 44px': m.controlsMinButtonHeight >= 44,
  };
  return { cellPx: m.board ? m.board.h / 12 : null, forbiddenIntersections, boardIntersections, boardRowsCoveredFromBottom, checks };
}
async function shots(page, m, mode) {
  fs.mkdirSync(path.resolve(opts.shots), { recursive: true });
  const shot = state => page.screenshot({ path: path.resolve(opts.shots, `390-${mode}-${state}.png`), fullPage: false });
  await shot('idle');
  if (!m.zones.stick || !m.zones.cw) throw new Error('截圖缺少 stick 或 ↻');
  const cdp = await page.createCDPSession();
  const center = (r, id) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2, id });
  const a = center(m.zones.stick, 1), b = center(m.zones.cw, 2);
  const touch = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  try {
    await touch('touchStart', [a]);
    a.x -= 30;
    await touch('touchMove', [a]);
    await touch('touchStart', [a, b]);
    await delay(120);
    await shot('pressed');
  } finally {
    try { await touch('touchEnd', []); } finally { await cdp.detach(); }
  }
}

const out = path.resolve(opts.out ?? 'qa/visual-diff/overlay-metrics.json');
const results = {};
let server, browser;
try {
  if (!fs.existsSync(path.join(ROOT, 'dist/index.html'))) throw new Error('請先執行 npm run build');
  const executablePath = opts.chrome ?? process.env.CHROME_PATH ?? '/usr/bin/google-chrome';
  if (!fs.existsSync(executablePath)) throw new Error(`找不到 Chrome：${executablePath}`);
  server = await preview({ root: ROOT, preview: { host: '127.0.0.1', port: await freePort(), strictPort: true }, logLevel: 'silent' });
  browser = await puppeteer.launch({ executablePath, headless: true, args: ['--no-sandbox', '--hide-scrollbars', '--disable-gpu'] });
  const origin = server.resolvedUrls.local[0].replace(/\/$/, '');
  const scenarios = [[390, 844, 'endless'], [390, 844, 'battle'], [375, 667, 'endless'], [375, 667, 'battle'], [390, 844, 'buttons']];
  for (const [width, height, mode] of scenarios) {
    const name = `${width}x${height}-${mode}`;
    const context = await browser.createBrowserContext();
    try {
      const page = await context.newPage();
      await page.setViewport({ width, height, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
      await page.goto(`${origin}/?seed=1${mode === 'buttons' ? '&controls=buttons' : ''}`, { waitUntil: 'networkidle0' });
      await page.evaluate(() => document.fonts.ready);
      const menu = containment(await page.evaluate(measure));
      await page.click(`#mode-overlay [data-mode="${mode === 'buttons' ? 'endless' : mode}"]`);
      await delay(100);
      const m = await page.evaluate(measure);
      results[name] = m;
      if (mode === 'buttons') {
        m.checks = { '無觸控 deck': m.deckCount === 0, '六鍵列六顆': m.buttonCount === 6, '導覽列留在版面內': !!m.controls && m.navPosition !== 'absolute' && m.navPosition !== 'fixed' };
      } else {
        m.analysis = analyze(m);
        m.checks = m.analysis.checks;
        if (mode === 'battle') m.checks['雙方對戰目標齊全'] = !!(m.cpuBoard && m.cpuNext) && m.sideHead.length === 2;
        else m.checks['無盡 HUD 三塊齊全'] = m.hud.length === 3;
        if (opts.shots && width === 390) await shots(page, m, mode);
        await page.click('#pause');
        await page.waitForSelector('#pause-overlay', { visible: true });
        m.overlayStates = { menu, pause: containment(await page.evaluate(measure)) };
        m.checks['選單遮罩包含 deck'] = menu.pass;
        m.checks['暫停遮罩包含 deck'] = m.overlayStates.pause.pass;
      }
      m.pass = Object.values(m.checks).every(Boolean);
    } catch (error) {
      results[name] = { ...results[name], pass: false, error: error.message };
    } finally {
      await context.close();
    }
    const m = results[name];
    const failed = Object.entries(m.checks ?? {}).filter(([, pass]) => !pass).map(([key]) => key);
    console.log(`${name}：${m.pass ? 'PASS' : 'FAIL'}；不可疊相交 ${m.analysis?.forbiddenIntersections.length ?? '—'}；覆蓋底部 ${m.analysis?.boardRowsCoveredFromBottom.toFixed(2) ?? '—'} 列${failed.length ? `；未通過：${failed.join('、')}` : ''}${m.error ? `；錯誤：${m.error}` : ''}`);
  }
  process.exitCode = Object.values(results).every(m => m.pass) ? 0 : 1;
} catch (error) {
  results.executionError = { pass: false, error: error.message };
  process.exitCode = 1;
  console.error(`量測失敗：${error.message}`);
} finally {
  await browser?.close().catch(() => {});
  if (server) {
    server.httpServer.closeAllConnections?.();
    await new Promise(resolve => server.httpServer.close(resolve));
  }
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(results, null, 2) + '\n');
  console.log(`懸浮層量測總結：${process.exitCode === 0 ? 'PASS' : 'FAIL'}；JSON：${out}；exit code：${process.exitCode}`);
}
