/**
 * 本機手動腳本、不進 CI；只證明事件接線，不證明真機手感。
 * Bloop Cascade：先 npm run build，再 node qa/tools/cdp-two-finger.mjs。
 * 使用 Node.js 22+ 原生 WebSocket 傳送 CDP；puppeteer-core 僅負責啟動及關閉 Chrome。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import { setTimeout as delay } from 'node:timers/promises';
import puppeteer from 'puppeteer-core';
import { preview } from 'vite';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const opts = {};
for (let i = 2; i < process.argv.length; i++) {
  const arg = process.argv[i];
  if (arg === '--headed') opts.headed = true;
  else if (arg === '--chrome' && process.argv[i + 1] && !process.argv[i + 1].startsWith('--')) opts.chrome = process.argv[++i];
  else {
    console.error('用法：node qa/tools/cdp-two-finger.mjs [--headed] [--chrome <路徑>]');
    process.exit(1);
  }
}

// 每個命令都有逾時；不經 Puppeteer 的輸入模擬，直接使用原生 CDP WebSocket。
async function connect(url, onEvent) {
  const socket = new WebSocket(url);
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('CDP 連線逾時')), 10000);
    socket.addEventListener('open', () => { clearTimeout(timeout); resolve(); }, { once: true });
    socket.addEventListener('error', () => { clearTimeout(timeout); reject(new Error('CDP 連線失敗')); }, { once: true });
  });
  let nextId = 0;
  const pending = new Map();
  socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    if (!message.id) { onEvent(message); return; }
    const entry = pending.get(message.id);
    if (!entry) return;
    pending.delete(message.id);
    clearTimeout(entry.timeout);
    if (message.error) entry.reject(new Error(JSON.stringify(message.error)));
    else entry.resolve(message.result);
  });
  socket.addEventListener('close', () => {
    for (const entry of pending.values()) {
      clearTimeout(entry.timeout);
      entry.reject(new Error('CDP 連線已關閉'));
    }
    pending.clear();
  });
  return {
    send(method, params = {}) {
      return new Promise((resolve, reject) => {
        const id = ++nextId;
        const timeout = setTimeout(() => { pending.delete(id); reject(new Error(`${method} 逾時`)); }, 10000);
        pending.set(id, { resolve, reject, timeout });
        socket.send(JSON.stringify({ id, method, params }));
      });
    },
    close() { socket.close(); },
  };
}

let browser, server, cdp;
const events = [];
const watchdog = setTimeout(() => { console.error('雙指驗證逾時，exit code：1'); process.exit(1); }, 60000);
watchdog.unref();
try {
  if (typeof WebSocket === 'undefined') throw new Error('請使用提供原生 WebSocket 的 Node.js 22+');
  if (!fs.existsSync(path.join(ROOT, 'dist/index.html'))) throw new Error('請先執行 npm run build');
  const executablePath = opts.chrome ?? process.env.CHROME_PATH ?? '/usr/bin/google-chrome';
  if (!fs.existsSync(executablePath)) throw new Error(`找不到 Chrome：${executablePath}`);
  server = await preview({ root: ROOT, preview: { host: '127.0.0.1', port: 0, strictPort: true }, logLevel: 'silent' });
  browser = await puppeteer.launch({ executablePath, headless: !opts.headed, args: ['--no-sandbox', '--disable-gpu'] });
  const page = await browser.newPage();
  await page.goto('about:blank#bloop-two-finger');
  const endpoint = new URL(browser.wsEndpoint());
  const targets = await (await fetch(`http://${endpoint.host}/json/list`)).json();
  const target = targets.find(t => t.type === 'page' && t.url === 'about:blank#bloop-two-finger');
  if (!target?.webSocketDebuggerUrl) throw new Error('找不到頁面 CDP WebSocket');
  cdp = await connect(target.webSocketDebuggerUrl, message => {
    if (message.method !== 'Runtime.consoleAPICalled') return;
    for (const arg of message.params.args) {
      if (typeof arg.value !== 'string') continue;
      try {
        const event = JSON.parse(arg.value);
        if (['down', 'move', 'up', 'cancel'].includes(event.type) && Number.isInteger(event.id)) events.push(event);
      } catch { /* 其他 console 訊息不是 inputlog。 */ }
    }
  });
  const evaluate = async expression => {
    const result = await cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    return result.result.value;
  };
  await cdp.send('Runtime.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 });
  await page.goto(`${server.resolvedUrls.local[0].replace(/\/$/, '')}/?seed=1&inputlog=1`, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await evaluate(`document.querySelector('#mode-overlay [data-mode="endless"]').click()`);
  await evaluate(`document.querySelector('.deck-stick').addEventListener('pointerdown', e => { window.__qaStickPointerId = e.pointerId; }, { capture: true })`);
  const points = await evaluate(`(() => {
    const center = selector => {
      const r = document.querySelector(selector).getBoundingClientRect();
      if (r.width < 64 || r.height <= 0) throw new Error('觸控區尺寸不符');
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    };
    return { a: center('.deck-stick'), b: center('[data-zone="cw"]'), stickTop: document.querySelector('.deck-stick').getBoundingClientRect().top };
  })()`);
  const a = { ...points.a, id: 11 }, b = { ...points.b, id: 22 };
  const touch = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  const start = performance.now();
  const until = async ms => delay(Math.max(0, start + ms - performance.now()));
  await touch('touchStart', [a]);
  const idA = await evaluate('window.__qaStickPointerId');
  if (!Number.isInteger(idA)) throw new Error('未取得 A 的 pointerId');
  const capture = () => evaluate(`document.querySelector('.deck-stick').hasPointerCapture(${idA}) === true`);
  const capturedAfterDown = await capture();
  await until(20);
  a.x -= 30;
  await touch('touchMove', [a]);
  const stickDirections = [];
  for (const [round, ms] of [100, 200, 300].entries()) {
    b.id = 22 + round; // 每次點按都是新的一指
    await until(ms);
    await touch('touchStart', [a, b]);
    await until(ms + 15);
    // 在 B 仍按著時再送 A 的 move，證明同時觸控沒有混用 pointerId。
    a.x += 1;
    await touch('touchMove', [a, b]);
    a.x -= 1;
    await touch('touchMove', [a, b]);
    stickDirections.push(await evaluate(`document.querySelector('.deck-stick').dataset.direction`));
    await until(ms + 30);
    // CDP：touchEnd 不得帶 touchPoints；只放開 B 要送少了 B 的 touchMove。
    await touch('touchMove', [a]);
  }
  const capturedBeforeOutside = await capture();
  // 中心起手若要越過上緣 48px，390×844 的水平空間不足以滿足 |dx| > |dy|。
  // 可行時走左上主水平扇區；否則明確驗證上方 neutral 與起點 CSS 記錄。
  const outsideDy = points.a.y - (points.stickTop - 48);
  const leftRoute = points.a.x - (outsideDy + 1) >= 1;
  a.x = leftRoute ? points.a.x - (outsideDy + 1) : points.a.x - 90;
  a.y = points.stickTop - 48;
  await touch('touchMove', [a]);
  await evaluate('true');
  const capturedOutside = await capture();
  const outsideOriginY = await evaluate(`document.querySelector('.deck-stick').style.getPropertyValue('--origin-y')`);
  const outsideDirection = await evaluate(`document.querySelector('.deck-stick').dataset.direction`);
  await until(520);
  await touch('touchEnd', []);
  // 同一連線的 Runtime 命令作為 console 事件的排空屏障。
  await evaluate('true');
  const downA = events.filter(e => e.type === 'down' && e.target === 'stick');
  const downB = events.filter(e => e.type === 'down' && e.target === 'cw');
  const released = await evaluate(`document.querySelector('.deck-stick').dataset.direction === undefined && !document.querySelector('.deck-stick').hasPointerCapture(${idA})`);
  const idsB = new Set(downB.map(e => e.id));
  const near = (v, expected) => Math.abs(v - expected) < 2;
  const movesA = events.filter(e => e.type === 'move' && near(e.y, points.a.y) && e.x < points.a.x - 20);
  const checks = {
    'A 按下路由為 stick': downA.length === 1 && downA[0].id === idA && near(downA[0].x, points.a.x),
    'B 三次按下目標為 cw': downB.length === 3 && downB.every(e => near(e.x, points.b.x) && near(e.y, points.b.y)),
    '兩指 id 不同': idA !== undefined && idsB.size > 0 && !idsB.has(idA),
    'A move 沒有混成 B': movesA.length >= 7 && movesA.every(e => e.id === idA) && events.filter(e => e.id === idA && e.type === 'down').length === 1,
    'B 按下期間 A 仍路由到 stick 左向': stickDirections.length === 3 && stickDirections.every(d => d === 'left'),
    'A 在 zone 按下、拖出前後皆持有 capture': capturedAfterDown && capturedBeforeOutside && capturedOutside,
    'A 拖出搖桿區收到同座標 move 且方向正確': a.y <= points.stickTop - 40 && a.x < points.a.x && events.some(e => e.type === 'move' && e.id === idA && near(e.x, a.x) && near(e.y, a.y)) && (leftRoute ? Math.abs(a.x - points.a.x) > Math.abs(a.y - points.a.y) && outsideDirection === 'left' : outsideDirection === 'neutral' && outsideOriginY.trim() !== ''),
    '放開後 stick 復位': released,
    '兩指皆正常放開': events.filter(e => e.type === 'up' && e.id === idA).length === 1 && events.filter(e => e.type === 'up' && idsB.has(e.id)).length === 3 && !events.some(e => e.type === 'cancel'),
  };
  // move/up 的 target 正常為 other；路由在 down 決定，不能用 move.target 判定歸屬。
  if (process.env.CDP_DUMP) for (const e of events) console.log(JSON.stringify(e));
  for (const [name, pass] of Object.entries(checks)) console.log(`${pass ? 'PASS' : 'FAIL'}：${name}`);
  process.exitCode = Object.values(checks).every(Boolean) ? 0 : 1;
  console.log(`雙指接線摘要：${process.exitCode ? 'FAIL' : 'PASS'}；事件 ${events.length} 筆，down ${events.filter(e => e.type === 'down').length}、move ${events.filter(e => e.type === 'move').length}、up ${events.filter(e => e.type === 'up').length}；A id=${idA}，B ids=${[...idsB].join(',')}`);
} catch (error) {
  process.exitCode = 1;
  console.error(`雙指接線摘要：FAIL；事件 ${events.length} 筆；${error.message}`);
} finally {
  cdp?.close();
  await browser?.close().catch(() => {});
  if (server) {
    server.httpServer.closeAllConnections?.();
    await new Promise(resolve => server.httpServer.close(resolve));
  }
  clearTimeout(watchdog);
  console.log(`exit code：${process.exitCode}`);
}
