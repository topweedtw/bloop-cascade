import '@fontsource/press-start-2p/latin-400.css';
import './style.css';
import {
  createBattle, hardDrop, isGrounded, lockTick, moveLeft, moveRight, rotateCCW, rotateCW, setSide, softDrop, stepBattleResolve, tick,
  type BattleState, type GameState, type Side,
} from './core';
import { bindGamepad, bindInput } from './ui/input';
import { BlobCanvasRenderer, CanvasRenderer, replaceCanvas } from './ui/renderer';
import { POP_DURATION_MS, type BoardRenderer, type PopAnimation } from './ui/renderer-types';
import { ThreeRenderer, isWebGLAvailable } from './ui/three-renderer';
import { loadHighScore, saveHighScore } from './ui/storage';
import { applyStoneWall } from './ui/stone-wall';
import { gravityInterval, randomSeed } from './ui/pacing';
import { garbageLabel, newCpuDriver, resultScores, resultTitle, stepCpu, type CpuDriver, type Mode } from './ui/cpu-driver';
import { createHudSnapshot, diffSideHud, shouldSaveHighScore, type SideHudSnapshot } from './ui/hud-state';

const LOCK_TICK_MS = 33;
const CPU_STEP_MS = 120;

// Appearance theme: 3D is the default; ?renderer=jewel selects the jewel theme.
const theme = new URLSearchParams(location.search).get('renderer') === 'jewel' ? 'jewel' : '3d';
document.documentElement.dataset.theme = theme;
if (theme === 'jewel') applyStoneWall();

const app = document.querySelector<HTMLElement>('#app');
if (!app) throw new Error('Application root is missing.');

const controlIcon = (body: string): string => `<svg class="ctrl-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">${body}</svg>`;
const CONTROL_ICONS = {
  left: controlIcon('<path d="M2 8L8 2.5V6H14V10H8V13.5Z"/>'),
  ccw: controlIcon('<path fill="none" stroke="currentColor" stroke-width="2.2" d="M4.5 11.5A4.5 4.5 0 1 0 8 4"/><path d="M3.5 4L8 1.2V6.8Z"/>'),
  cw: controlIcon('<path fill="none" stroke="currentColor" stroke-width="2.2" d="M11.5 11.5A4.5 4.5 0 1 1 8 4"/><path d="M12.5 4L8 1.2V6.8Z"/>'),
  right: controlIcon('<path d="M14 8L8 2.5V6H2V10H8V13.5Z"/>'),
  soft: controlIcon('<path d="M8 14L2.5 8H6V2H10V8H13.5Z"/>'),
  drop: controlIcon('<path d="M8 11.5L3 6.5H6V2H10V6.5H13ZM2 12.5H14V14.5H2Z"/>'),
} as const;

const sideMarkup = (side: Side, name: string, boardId: string, nextId: string): string => `
      <section class="side side-${side}" aria-label="${name}">
        <div class="side-head"><span class="side-name">${name}</span><span class="side-score" id="${side}-score">0</span><span class="garbage-badge" id="${side}-garbage" hidden></span></div>
        <div class="board-row">
          <div class="play-area"><canvas id="${boardId}" aria-label="${name}棋盤"></canvas></div>
          <aside class="next-col" aria-label="${name}下一組與下下組"><span class="next-label">NEXT</span><canvas id="${nextId}" aria-label="${name}下一組（大）與下下組（小）預覽"></canvas></aside>
        </div>
      </section>`;

const touchParam = new URLSearchParams(location.search).get('touch');
const touchEnabled = touchParam === '1' ||
  (touchParam === null && navigator.maxTouchPoints > 0 && matchMedia('(pointer: coarse)').matches);
app.innerHTML = `
  <section class="game${touchEnabled ? ' with-pad' : ''}">
    <div class="game-shell" data-mode="endless">
      <header class="topbar"><h1>Bloop Cascade <span lang="zh-Hant">啵啵連鎖</span></h1><div class="actions"><button id="pause" type="button">暫停</button><button id="restart" type="button">重新開始</button></div></header>
      <div class="boards">${sideMarkup('cpu', '電腦', 'cpu-board', 'cpu-next-panel')}${sideMarkup('player', '玩家', 'board', 'next-panel')}
        <section class="hud" aria-label="分數資訊">
          <div class="hud-score"><span class="hud-label"><b>SCORE</b><i>分數</i></span><strong id="score">0</strong></div>
          <div class="hud-high"><span class="hud-label"><b>HI-SCORE</b><i>最高分</i></span><strong id="high-score">0</strong></div>
          <div class="hud-chain"><span class="hud-label"><b>CHAIN</b><i>連鎖</i></span><strong id="chain">0 / 0</strong></div>
        </section>
        <div class="overlay" id="mode-overlay"><div><h2>準備好了嗎？</h2><p>選擇模式</p><div class="choices"><button type="button" data-mode="endless">無盡模式</button><button type="button" data-mode="battle">對戰電腦</button></div></div></div>
        <div class="overlay" id="pause-overlay" hidden><div><h2>暫停中</h2><div class="choices"><button type="button" data-resume>繼續</button><button type="button" data-menu>返回選單</button></div></div></div>
        <div class="overlay" id="gameover-overlay" hidden><div><h2 id="result-title">遊戲結束</h2><p id="final-score"></p><div class="choices"><button type="button" data-again>再玩一次</button><button type="button" data-menu>返回選單</button></div></div></div>
      </div>
      <nav class="controls" aria-label="遊戲操作"><button type="button" data-action="left" aria-label="向左">${CONTROL_ICONS.left}</button><button type="button" data-action="ccw" aria-label="逆時針旋轉">${CONTROL_ICONS.ccw}</button><button type="button" data-action="cw" aria-label="順時針旋轉">${CONTROL_ICONS.cw}</button><button type="button" data-action="right" aria-label="向右">${CONTROL_ICONS.right}</button><button type="button" data-action="soft" aria-label="加速落下">${CONTROL_ICONS.soft}</button><button type="button" data-action="drop" aria-label="直接落下">${CONTROL_ICONS.drop}</button></nav>
    </div>
  </section>
  ${touchEnabled ? `
      <nav class="gamepad" aria-label="遊戲操作">
        <div class="stick" role="img" aria-label="向左 向右 加速落下"><span class="knob"></span></div>
        <button type="button" data-pad="rotate-ccw" aria-label="逆時針旋轉">${CONTROL_ICONS.ccw}逆轉</button>
        <button type="button" data-pad="rotate" aria-label="順時針旋轉">${CONTROL_ICONS.cw}順轉</button>
        <button type="button" data-pad="drop" aria-label="直接落下">${CONTROL_ICONS.drop}直落</button>
      </nav>` : ''}`;

function requireElement<T extends HTMLElement>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`Missing element: ${selector}`);
  return element;
}

let board = requireElement<HTMLCanvasElement>('#board');
const cpuBoard = requireElement<HTMLCanvasElement>('#cpu-board');
const shell = requireElement<HTMLElement>('.game-shell');
const score = requireElement<HTMLElement>('#score');
const highScore = requireElement<HTMLElement>('#high-score');
const chain = requireElement<HTMLElement>('#chain');
const modeOverlay = requireElement<HTMLElement>('#mode-overlay');
const pauseOverlay = requireElement<HTMLElement>('#pause-overlay');
const gameOverOverlay = requireElement<HTMLElement>('#gameover-overlay');
const resultHeading = requireElement<HTMLElement>('#result-title');
const finalScore = requireElement<HTMLElement>('#final-score');

function createRenderer(): BoardRenderer {
  if (theme === '3d' && isWebGLAvailable()) {
    try {
      const webgl = new ThreeRenderer(board);
      document.documentElement.dataset.renderer = 'webgl';
      return webgl;
    } catch (error) {
      console.warn('WebGL renderer unavailable, using 2D canvas.', error);
      board = replaceCanvas(board);
    }
  }
  document.documentElement.dataset.renderer = 'canvas2d';
  return theme === 'jewel' ? new CanvasRenderer(board) : new BlobCanvasRenderer(board);
}

/** Per-side view state. The CPU board always uses the 2D renderer, so only one WebGL context ever exists. */
interface SideView {
  side: Side;
  renderer: BoardRenderer;
  nextCanvas: HTMLCanvasElement;
  scoreEl: HTMLElement;
  garbageEl: HTMLElement;
  animation: PopAnimation | null;
  lockElapsed: number;
  shown: SideHudSnapshot;
}
const makeView = (side: Side, renderer: BoardRenderer, nextSelector: string): SideView => ({
  side, renderer, nextCanvas: requireElement<HTMLCanvasElement>(nextSelector), scoreEl: requireElement(`#${side}-score`), garbageEl: requireElement(`#${side}-garbage`),
  animation: null, lockElapsed: 0, shown: createHudSnapshot(),
});
const views: Record<Side, SideView> = {
  player: makeView('player', createRenderer(), '#next-panel'),
  cpu: makeView('cpu', theme === 'jewel' ? new CanvasRenderer(cpuBoard) : new BlobCanvasRenderer(cpuBoard), '#cpu-next-panel'),
};

const seedParam = Number.parseInt(new URLSearchParams(location.search).get('seed') ?? '', 10);
const newSeed = (): number => (Number.isFinite(seedParam) ? seedParam >>> 0 : randomSeed());

/** Endless mode also runs on a BattleState; its idle `cpu` game is never stepped, drawn or shown. */
let mode: Mode = 'endless';
let battle: BattleState = createBattle({ seed: newSeed() });
let cpuDriver: CpuDriver = newCpuDriver();
let cpuElapsed = 0;
let high = loadHighScore();
let started = false;
let paused = false;
let gameOverShown = false;
let lastFrame = performance.now();
let fallElapsed = 0;
let playMs = 0;
let animationClock = 0;

const activeSides = (): Side[] => (mode === 'battle' ? ['cpu', 'player'] : ['player']);
const isOver = (): boolean => (mode === 'battle' ? battle.winner !== null : battle.player.phase === 'gameover');
const setHidden = (element: HTMLElement, hidden: boolean): void => { element.hidden = hidden; };

function act1(action: (game: GameState) => GameState): void {
  const view = views.player;
  if (!started || paused || view.animation || isOver() || battle.player.phase !== 'falling') return;
  battle = setSide(battle, 'player', action(battle.player));
}

function resolve(side: Side): void {
  const before = battle[side].board;
  const result = stepBattleResolve(battle, side);
  battle = result.battle;
  const event = result.events[0];
  if (event) views[side].animation = { cells: event.popped, board: before, startedAt: animationClock, chain: event.chain, scoreGained: event.scoreGained };
}

/** Calls lockTick every 33ms while the side's pair is grounded (never on the gravity interval). */
function runLockDelay(view: SideView, elapsed: number): void {
  const game = battle[view.side];
  if (view.animation || game.phase !== 'falling' || !isGrounded(game)) { view.lockElapsed = 0; return; }
  view.lockElapsed += elapsed;
  while (view.lockElapsed >= LOCK_TICK_MS) {
    view.lockElapsed -= LOCK_TICK_MS;
    battle = setSide(battle, view.side, lockTick(battle[view.side]));
    if (battle[view.side].phase !== 'falling') { view.lockElapsed = 0; return; }
  }
}

function runCpu(elapsed: number): void {
  const cpu = battle.cpu;
  if (cpu.phase !== 'falling' || views.cpu.animation) { cpuDriver = newCpuDriver(); cpuElapsed = 0; return; }
  cpuElapsed += elapsed;
  if (cpuElapsed < CPU_STEP_MS) return;
  cpuElapsed -= CPU_STEP_MS;
  const stepped = stepCpu(cpu, cpuDriver);
  cpuDriver = stepped.driver;
  if (stepped.state !== cpu) battle = setSide(battle, 'cpu', stepped.state);
}

function simulate(elapsed: number): void {
  for (const side of activeSides()) {
    if (isOver()) return;
    const view = views[side];
    if (view.animation && animationClock - view.animation.startedAt >= POP_DURATION_MS) {
      view.animation = null;
      resolve(side);
    } else if (!view.animation && battle[side].phase === 'resolving') {
      resolve(side);
    } else if (!view.animation && battle[side].phase === 'falling') {
      runLockDelay(view, elapsed);
      if (side === 'player' && battle.player.phase === 'falling') {
        fallElapsed += elapsed;
        playMs += elapsed;
        // Endless speeds up; vs-CPU stays at the initial interval.
        const interval = mode === 'battle' ? gravityInterval(0, 0) : gravityInterval(battle.player.score, playMs);
        if (fallElapsed >= interval) {
          fallElapsed = 0;
          battle = setSide(battle, 'player', tick(battle.player));
        }
      }
    }
  }
  if (mode === 'battle' && !isOver()) runCpu(elapsed);
}

function updateSideHud(view: SideView, force: boolean): void {
  const game = battle[view.side];
  const { hudChanged, previewChanged } = diffSideHud(view.shown, game, force);
  if (!hudChanged) return;
  view.scoreEl.textContent = String(game.score);
  view.garbageEl.textContent = garbageLabel(game.pendingGarbage);
  setHidden(view.garbageEl, game.pendingGarbage <= 0);
  if (previewChanged) {
    view.renderer.drawNextPanel(view.nextCanvas, game.nextQueue[0], game.nextQueue[1]);
  }
  if (view.side === 'player') {
    if (shouldSaveHighScore(mode, game.score, high)) high = saveHighScore(game.score);
    score.textContent = String(game.score);
    highScore.textContent = String(high);
    chain.textContent = `${game.chain} / ${game.maxChain}`;
  }
}

function updateHud(force = false): void {
  for (const side of activeSides()) updateSideHud(views[side], force);
}

function showGameOver(): void {
  resetPad?.();
  gameOverShown = true;
  resultHeading.textContent = resultTitle(mode, battle.winner);
  finalScore.textContent = resultScores(mode, battle.player.score, battle.cpu.score);
  setHidden(gameOverOverlay, false);
  gameOverOverlay.querySelector('button')?.focus();
}

function frame(now: number): void {
  const elapsed = Math.min(100, Math.max(0, now - lastFrame));
  lastFrame = now;
  if (!paused) animationClock += elapsed;
  if (started && !paused && !isOver()) simulate(elapsed);
  for (const side of activeSides()) views[side].renderer.draw(battle[side], views[side].animation, animationClock);
  updateHud();
  if (started && !gameOverShown && isOver()) showGameOver();
  requestAnimationFrame(frame);
}

/** Layout changes with the mode, so canvases are re-measured and panels redrawn. */
function syncLayout(): void {
  shell.dataset.mode = mode;
  for (const side of activeSides()) views[side].renderer.resize();
  updateHud(true);
}

function newMatch(): void {
  resetPad?.();
  battle = createBattle({ seed: newSeed() });
  for (const view of Object.values(views)) { view.animation = null; view.lockElapsed = 0; }
  cpuDriver = newCpuDriver();
  cpuElapsed = 0;
  fallElapsed = 0;
  playMs = 0;
  gameOverShown = false;
  setHidden(gameOverOverlay, true);
}

function startMatch(chosen: Mode): void {
  mode = chosen;
  newMatch();
  started = true;
  paused = false;
  shell.classList.remove('paused');
  setHidden(modeOverlay, true);
  setHidden(pauseOverlay, true);
  syncLayout();
}

function goToMenu(): void {
  resetPad?.();
  mode = 'endless';
  started = false;
  paused = false;
  newMatch();
  shell.classList.remove('paused');
  setHidden(pauseOverlay, true);
  setHidden(modeOverlay, false);
  syncLayout();
  modeOverlay.querySelector('button')?.focus();
}

function togglePause(): void {
  resetPad?.();
  if (!started || isOver()) return;
  paused = !paused;
  setHidden(pauseOverlay, !paused);
  shell.classList.toggle('paused', paused);
}

/** Restart keeps the current mode; it does nothing while the mode menu is showing. */
function restart(): void {
  if (started) startMatch(mode);
}

const actions = {
  left: () => act1(moveLeft),
  right: () => act1(moveRight),
  softDrop: () => act1(softDrop),
  hardDrop: () => act1(hardDrop),
  rotateCW: () => act1(rotateCW),
  rotateCCW: () => act1(rotateCCW),
  pause: togglePause,
  restart,
  cellSize: () => board.getBoundingClientRect().width / views.player.renderer.cellUnits,
};
// Input is bound to the player's canvas and the on-screen buttons only; the CPU is watch-only.
const resetPad = touchEnabled
  ? bindGamepad(requireElement('.gamepad'), actions, () => started && !paused && !isOver())
  : undefined;
bindInput(board, actions, () => touchParam === '1' && mode === 'battle');

for (const button of document.querySelectorAll<HTMLButtonElement>('[data-action]')) {
  const action = button.dataset.action;
  const handler = (): void => {
    if (action === 'left') actions.left();
    else if (action === 'right') actions.right();
    else if (action === 'ccw') actions.rotateCCW();
    else if (action === 'cw') actions.rotateCW();
    else if (action === 'soft') actions.softDrop();
    else if (action === 'drop') actions.hardDrop();
  };
  button.addEventListener('pointerdown', event => { event.preventDefault(); handler(); });
}
requireElement<HTMLButtonElement>('#pause').addEventListener('click', togglePause);
requireElement<HTMLButtonElement>('#restart').addEventListener('click', restart);
for (const button of modeOverlay.querySelectorAll<HTMLButtonElement>('[data-mode]')) {
  button.addEventListener('click', () => startMatch(button.dataset.mode === 'battle' ? 'battle' : 'endless'));
}
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-menu]')) button.addEventListener('click', goToMenu);
requireElement<HTMLButtonElement>('[data-again]').addEventListener('click', restart);
pauseOverlay.addEventListener('click', event => { if (!(event.target as HTMLElement).closest('[data-menu]')) togglePause(); });
// WebGL context loss: pause, then reload on restore (high score is persisted; the run in progress is lost).
board.addEventListener('webglcontextlost', event => {
  event.preventDefault();
  if (started && !paused && !isOver()) togglePause();
});
board.addEventListener('webglcontextrestored', () => location.reload());
document.addEventListener('visibilitychange', () => { if (document.hidden && started && !paused && !isOver()) togglePause(); });
window.addEventListener('resize', () => { for (const side of activeSides()) views[side].renderer.resize(); updateHud(true); });
syncLayout();
requestAnimationFrame(frame);
