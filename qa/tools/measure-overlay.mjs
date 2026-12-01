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
function measure(synthetic = false) {
  const badges = synthetic ? ['#cpu-garbage', '#player-garbage'].map(selector => {
    const el = document.querySelector(selector);
    if (!el) throw new Error(`缺少垃圾徽章：${selector}`);
    return { el, hidden: el.hidden, text: el.textContent };
  }) : [];
  try {
    for (const { el } of badges) { el.hidden = false; el.textContent = '+6'; }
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
      shellHasDeck: q('.game-shell').classList.contains('has-deck'), controlsInert: q('nav.controls').inert,
      cpuGarbage: rect(q('#cpu-garbage')), playerGarbage: rect(q('#player-garbage')),
      controls: rect(q('nav.controls')), navPosition: q('nav.controls') ? getComputedStyle(q('nav.controls')).position : null,
      buttonCount: heights.length, controlsMinButtonHeight: heights.length ? Math.min(...heights) : 0,
      zones: { stick: rect(q('.deck-stick')), drop: rect(q('[data-zone="drop"]')), ccw: rect(q('[data-zone="ccw"]')), cw: rect(q('[data-zone="cw"]')) },
      board, cpuBoard: rect(q('#cpu-board')), next: rect(q('.side-player .next-col')), cpuNext: rect(q('.side-cpu .next-col')),
      hud: all('.hud > div'), sideHead: all('.side-head'), topbar: rect(q('.topbar')),
      spawnRows: board ? { ...board, h: board.h / 6, b: board.y + board.h / 6 } : null,
      overlays: all('.overlay'),
    };
  } finally {
    for (const { el, hidden, text } of badges) { el.hidden = hidden; el.textContent = text; }
  }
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
async function inspectOverlay(page, selector, { tap }) {
  const containmentResult = containment(await page.evaluate(measure));
  const zones = Object.entries((await page.evaluate(measure)).zones);
  const hits = [];
  for (const [zone, rect] of zones) {
    if (!rect) {
      hits.push({ zone, pass: false, error: '缺少熱區' });
      continue;
    }
    const x = rect.x + rect.w / 2, y = rect.y + rect.h / 2;
    const hit = await page.evaluate(({ selector, x, y }) => {
      const overlay = document.querySelector(selector);
      const target = document.elementFromPoint(x, y);
      return !!overlay && overlay.matches('.overlay') && !overlay.closest('[hidden]')
        && getComputedStyle(overlay).visibility !== 'hidden' && overlay.getClientRects().length > 0
        && !!target && overlay.contains(target);
    }, { selector, x, y });
    // 暫停遮罩點擊非 [data-menu] 處即繼續是既有設計；只驗證命中與 inert，不 tap。
    if (tap && hit) await page.touchscreen.tap(x, y);
    const blocked = await page.evaluate(selector => {
      const overlay = document.querySelector(selector);
      return !overlay.hidden && document.querySelector('nav.controls').inert
        && !document.querySelector('.touch-deck [data-pressed], .deck-stick[data-direction]');
    }, selector);
    hits.push({ zone, hit, tapped: tap && hit, pass: hit && blocked });
  }
  const inert = await page.$eval('nav.controls', el => el.inert);
  return { ...containmentResult, inert, hits, pass: containmentResult.pass && inert && hits.every(h => h.pass) };
}
function analyze(m) {
  const targets = { cpuGarbage: m.cpuGarbage, playerGarbage: m.playerGarbage, topbar: m.topbar, spawnRows: m.spawnRows, next: m.next, cpuNext: m.cpuNext, cpuBoard: m.cpuBoard };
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
  const scenarios = [[390, 844, 'endless'], [390, 844, 'battle'], [375, 667, 'endless'], [375, 667, 'battle'], [375, 559, 'endless'], [375, 559, 'battle'], [390, 844, 'buttons']];
  for (const [width, height, mode] of scenarios) {
    const name = `${width}x${height}-${mode}`;
    const context = await browser.createBrowserContext();
    try {
      const page = await context.newPage();
      await page.setViewport({ width, height, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
      await page.goto(`${origin}/?seed=1${mode === 'buttons' ? '&controls=buttons' : ''}`, { waitUntil: 'networkidle0' });
      await page.evaluate(() => document.fonts.ready);
      const menu = mode === 'buttons' ? containment(await page.evaluate(measure))
        : await inspectOverlay(page, '#mode-overlay', { tap: true });
      await page.click(`#mode-overlay [data-mode="${mode === 'buttons' ? 'endless' : mode}"]`);
      await delay(100);
      const m = await page.evaluate(measure);
      results[name] = m;
      if (mode === 'buttons') {
        m.checks = {
          '無觸控 deck': m.deckCount === 0,
          'shell 無 has-deck': !m.shellHasDeck,
          '六鍵列六顆': m.buttonCount === 6,
          'controls 位於棋盤下方': !!m.controls && !!m.board && m.controls.y >= m.board.b,
          '控制按鈕最小高至少 44px': m.controlsMinButtonHeight >= 44,
          '無水平捲動': m.scrollWidth <= m.viewport.width,
          '導覽列 position 為 static': m.navPosition === 'static',
          'controls 符合 before y=768 h=64': !!m.controls && Math.abs(m.controls.y - 768) <= 1 && Math.abs(m.controls.h - 64) <= 1,
          '遊玩時 controls 不為 inert': m.controlsInert === false,
        };
      } else {
        const { checks, ...analysis } = analyze(m);
        m.analysis = analysis;
        m.checks = { ...checks, '選單恢復後 controls 不為 inert': m.controlsInert === false };
        if (mode === 'battle') {
          const synthetic = await page.evaluate(measure, true);
          const { checks: syntheticChecks, ...syntheticAnalysis } = analyze(synthetic);
          m.syntheticGarbage = { synthetic: true, measurements: synthetic, analysis: syntheticAnalysis };
          m.checks['合成垃圾雙方徽章可見'] = !!(synthetic.cpuGarbage && synthetic.playerGarbage);
          for (const [key, pass] of Object.entries(syntheticChecks)) m.checks[`合成垃圾：${key}`] = pass;
        }
        if (mode === 'battle') m.checks['雙方對戰目標齊全'] = !!(m.cpuBoard && m.cpuNext) && m.sideHead.length === 2;
        else m.checks['無盡 HUD 三塊齊全'] = m.hud.length === 3;
        if (opts.shots && width === 390) await shots(page, m, mode);
        await page.click('#pause');
        await page.waitForSelector('#pause-overlay', { visible: true });
        m.overlayStates = { menu, pause: await inspectOverlay(page, '#pause-overlay', { tap: false }) };
        m.checks['選單遮罩包含 deck'] = menu.pass;
        m.checks['暫停遮罩包含 deck'] = m.overlayStates.pause.pass;
        if (await page.$eval('#pause-overlay', el => !el.hidden)) {
          await page.click('#pause-overlay [data-resume]');
        }
        m.checks['恢復遊玩後 controls 不為 inert'] = await page.$eval('nav.controls', el => !el.inert);
        for (let drops = 0; drops < 60 && await page.$eval('#gameover-overlay', el => el.hidden); drops++) {
          await page.keyboard.press('ArrowUp');
          await delay(350);
        }
        if (await page.$eval('#gameover-overlay', el => el.hidden)) {
          m.overlayStates.gameover = { pass: false, error: '直落 60 次後仍未取得結算遮罩' };
          m.checks['結算遮罩包含 deck'] = false;
          m.checks['結算再玩後 controls 不為 inert'] = false;
          throw new Error(m.overlayStates.gameover.error);
        }
        // 結算遮罩沒有點背景即動作的事件；維持四個熱區中心的 tap 檢查。
        m.overlayStates.gameover = await inspectOverlay(page, '#gameover-overlay', { tap: true });
        m.checks['結算遮罩包含 deck'] = m.overlayStates.gameover.pass;
        await page.click('#gameover-overlay [data-again]');
        m.checks['結算再玩後 controls 不為 inert'] = await page.$eval('nav.controls', el => !el.inert);
      }
      m.pass = Object.values(m.checks).every(Boolean);
    } catch (error) {
      results[name] = { ...results[name], pass: false, error: error.message, stack: error.stack?.split('\n').slice(0, 6).join('\n') };
    } finally {
      await context.close();
    }
    const m = results[name];
    const failed = Object.entries(m.checks ?? {}).filter(([, pass]) => !pass).map(([key]) => key);
    console.log(`${name}：${m.pass ? 'PASS' : 'FAIL'}；不可疊相交 ${m.analysis?.forbiddenIntersections.length ?? '—'}；覆蓋底部 ${m.analysis?.boardRowsCoveredFromBottom.toFixed(2) ?? '—'} 列；合成垃圾覆蓋底部 ${m.syntheticGarbage?.analysis.boardRowsCoveredFromBottom.toFixed(2) ?? '—'} 列${failed.length ? `；未通過：${failed.join('、')}` : ''}${m.error ? `；錯誤：${m.error}` : ''}`);
  }
  process.exitCode = Object.values(results).every(m => m.pass) ? 0 : 1;
} catch (error) {
  results.executionError = { pass: false, error: error.message, stack: error.stack?.split('\n').slice(0, 6).join('\n') };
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
