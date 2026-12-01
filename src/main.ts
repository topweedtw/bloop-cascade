import '@fontsource/press-start-2p/latin-400.css';
import './style.css';
import {
  createBattle, hardDrop, isGrounded, lockTick, moveLeft, moveRight, rotateCCW, rotateCW, setSide, softDrop, stepBattleResolve, tick,
  type BattleState, type GameState, type Side,
} from './core';
import { bindInput } from './ui/input';
import { mountTouchDeck } from './ui/touch-deck';
import { CanvasRenderer } from './ui/renderer';
import type { BoardRenderer, PopAnimation } from './ui/renderer-types';
import { ThreeRenderer, isWebGLAvailable } from './ui/three-renderer';
import { loadHighScore, saveHighScore } from './ui/storage';
import { applyStoneWall } from './ui/stone-wall';
import { gravityInterval, randomSeed } from './ui/pacing';
import { garbageLabel, newCpuDriver, resultScores, resultTitle, stepCpu, type CpuDriver, type Mode } from './ui/cpu-driver';

const LOCK_TICK_MS = 33;
const CPU_STEP_MS = 120;
const POP_MS = 300;

applyStoneWall();

const app = document.querySelector<HTMLElement>('#app');
if (!app) throw new Error('Application root is missing.');

const sideMarkup = (side: Side, name: string, boardId: string, nextId: string): string => `
      <section class="side side-${side}" aria-label="${name}">
        <div class="side-head"><span class="side-name">${name}</span><span class="side-score" id="${side}-score">0</span><span class="garbage-badge" id="${side}-garbage" hidden></span></div>
        <div class="board-row">
          <div class="play-area"><canvas id="${boardId}" aria-label="${name}棋盤"></canvas></div>
          <aside class="next-col" aria-label="${name}下一組與下下組"><span class="next-label">NEXT</span><canvas id="${nextId}" aria-label="${name}下一組（大）與下下組（小）預覽"></canvas></aside>
        </div>
      </section>`;

app.innerHTML = `
  <section class="game">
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
      <nav class="controls" aria-label="遊戲操作"><button type="button" data-action="left" aria-label="向左">←</button><button type="button" data-action="ccw" aria-label="逆時針旋轉">↺</button><button type="button" data-action="cw" aria-label="順時針旋轉">↻</button><button type="button" data-action="right" aria-label="向右">→</button><button type="button" data-action="soft" aria-label="加速落下">↓</button><button type="button" data-action="drop" aria-label="直接落下">⤓</button></nav>
    </div>
  </section>`;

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
const controls = requireElement<HTMLElement>('nav.controls');
const modeOverlay = requireElement<HTMLElement>('#mode-overlay');
const pauseOverlay = requireElement<HTMLElement>('#pause-overlay');
const gameOverOverlay = requireElement<HTMLElement>('#gameover-overlay');
const resultHeading = requireElement<HTMLElement>('#result-title');
const finalScore = requireElement<HTMLElement>('#final-score');

function createRenderer(): BoardRenderer {
  if (new URLSearchParams(location.search).get('renderer') === '3d' && isWebGLAvailable()) {
    try {
      const webgl = new ThreeRenderer(board);
      document.documentElement.dataset.renderer = 'webgl';
      return webgl;
    } catch (error) {
      console.warn('WebGL renderer unavailable, using 2D canvas.', error);
      const replacement = board.cloneNode(false) as HTMLCanvasElement;
      board.replaceWith(replacement);
      board = replacement;
    }
  }
  document.documentElement.dataset.renderer = 'canvas2d';
  return new CanvasRenderer(board);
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
  shown: { score: number; chain: number; maxChain: number; phase: GameState['phase'] | undefined; pending: number; queue: number[] };
}
const makeView = (side: Side, renderer: BoardRenderer, nextSelector: string): SideView => ({
  side, renderer, nextCanvas: requireElement<HTMLCanvasElement>(nextSelector), scoreEl: requireElement(`#${side}-score`), garbageEl: requireElement(`#${side}-garbage`),
  animation: null, lockElapsed: 0, shown: { score: -1, chain: -1, maxChain: -1, phase: undefined, pending: -1, queue: [] },
});
const views: Record<Side, SideView> = {
  player: makeView('player', createRenderer(), '#next-panel'),
  cpu: makeView('cpu', new CanvasRenderer(cpuBoard), '#cpu-next-panel'),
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
const overlays = [modeOverlay, pauseOverlay, gameOverOverlay];
const syncControlsInert = (): void => { controls.inert = overlays.some(overlay => !overlay.hidden); };
const setHidden = (element: HTMLElement, hidden: boolean): void => {
  element.hidden = hidden;
  if (overlays.includes(element)) syncControlsInert();
};
syncControlsInert();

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
    if (view.animation && animationClock - view.animation.startedAt >= POP_MS) {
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
  const shown = view.shown;
  const queue = game.nextQueue.flatMap(pair => [pair.pivot, pair.child]);
  const queueChanged = queue.length !== shown.queue.length || queue.some((color, i) => color !== shown.queue[i]);
  if (!force && game.score === shown.score && game.chain === shown.chain && game.maxChain === shown.maxChain && game.phase === shown.phase && game.pendingGarbage === shown.pending && !queueChanged) return;
  Object.assign(shown, { score: game.score, chain: game.chain, maxChain: game.maxChain, phase: game.phase, pending: game.pendingGarbage });
  view.scoreEl.textContent = String(game.score);
  view.garbageEl.textContent = garbageLabel(game.pendingGarbage);
  setHidden(view.garbageEl, game.pendingGarbage <= 0);
  if (force || queueChanged) {
    shown.queue = queue;
    view.renderer.drawNextPanel(view.nextCanvas, game.nextQueue[0], game.nextQueue[1]);
  }
  if (view.side === 'player') {
    // The saved high score is endless-only.
    if (mode === 'endless' && game.score > high) high = saveHighScore(game.score);
    score.textContent = String(game.score);
    highScore.textContent = String(high);
    chain.textContent = `${game.chain} / ${game.maxChain}`;
  }
}

function updateHud(force = false): void {
  for (const side of activeSides()) updateSideHud(views[side], force);
}

function showGameOver(): void {
  resetDeck();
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
  resetDeck();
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
  if (!started || isOver()) return;
  resetDeck();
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
  cellSize: () => board.getBoundingClientRect().width / (document.documentElement.dataset.renderer === 'webgl' ? 6.84 : 6),
};
// Input is bound to the player's canvas and the on-screen buttons only; the CPU is watch-only.
const buttonRow = [...controls.children];
const mobileControls = window.matchMedia('(max-width: 719px)');
const controlParams = new URLSearchParams(location.search);
let cleanupInput: (() => void) | undefined;
let cleanupDeck: (() => void) | undefined;

function resetDeck(): void {
  cleanupDeck?.(); // cleanup calls touchReset before removing the deck.
  cleanupDeck = undefined;
  if (!controls.classList.contains('has-deck')) return;
  cleanupDeck = mountTouchDeck(controls, actions, controlParams.get('inputlog') === '1' ? { inputLog: true } : {});
  const stick = controls.querySelector('.deck-stick');
  for (const [direction, symbol] of [['left', '←'], ['right', '→'], ['down', '↓']]) {
    const arrow = document.createElement('span');
    arrow.className = `deck-arrow deck-arrow-${direction}`;
    arrow.textContent = symbol ?? '';
    arrow.setAttribute('aria-hidden', 'true');
    stick?.append(arrow);
  }
}

function syncControls(): void {
  cleanupDeck?.();
  cleanupDeck = undefined;
  cleanupInput?.();
  const useDeck = mobileControls.matches && controlParams.get('controls') !== 'buttons';
  controls.replaceChildren(...(useDeck ? [] : buttonRow));
  controls.classList.toggle('has-deck', useDeck);
  shell.classList.toggle('has-deck', useDeck);
  cleanupInput = bindInput(board, actions, { gestures: !useDeck });
  resetDeck();
  for (const side of activeSides()) views[side].renderer.resize();
  updateHud(true);
}
mobileControls.addEventListener('change', syncControls);
syncControls();

for (const button of buttonRow as HTMLButtonElement[]) {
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
