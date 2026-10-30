import './style.css';
import { createGame, hardDrop, moveLeft, moveRight, rotateCCW, rotateCW, softDrop, stepResolve, tick, type GameState } from './core';
import { bindInput } from './ui/input';
import { CanvasRenderer } from './ui/renderer';
import type { BoardRenderer, PopAnimation } from './ui/renderer-types';
import { ThreeRenderer, isWebGLAvailable } from './ui/three-renderer';
import { loadHighScore, saveHighScore } from './ui/storage';
import { gravityInterval, randomSeed } from './ui/pacing';

const app = document.querySelector<HTMLElement>('#app');
if (!app) throw new Error('Application root is missing.');

app.innerHTML = `
  <section class="game">
    <div class="game-shell">
      <header class="topbar"><h1>Bloop Cascade <span lang="zh-Hant">啵啵連鎖</span></h1><div class="actions"><button id="pause" type="button">暫停</button><button id="restart" type="button">重新開始</button></div></header>
      <div class="board-row">
      <div class="play-area">
        <canvas id="board" aria-label="遊戲棋盤"></canvas>
        <div class="overlay" id="start-overlay"><div><h2>準備好了嗎？</h2><p>點一下開始</p><button type="button">開始</button></div></div>
        <div class="overlay" id="pause-overlay" hidden><div><h2>暫停中</h2><button type="button">繼續</button></div></div>
        <div class="overlay" id="gameover-overlay" hidden><div><h2>遊戲結束</h2><p id="final-score"></p><button type="button">再玩一次</button></div></div>
      </div>
      <aside class="next-col" aria-label="下一組與下下組"><span class="next-label">NEXT</span><canvas id="next-panel" aria-label="下一組（大）與下下組（小）預覽"></canvas></aside>
      </div>
      <section class="hud" aria-label="分數資訊">
        <div>分數<strong id="score">0</strong></div><div>最高分<strong id="high-score">0</strong></div><div>連鎖<strong id="chain">0 / 0</strong></div>
      </section>
      <nav class="controls" aria-label="遊戲操作"><button type="button" data-action="left" aria-label="向左">←</button><button type="button" data-action="ccw" aria-label="逆時針旋轉">↺</button><button type="button" data-action="cw" aria-label="順時針旋轉">↻</button><button type="button" data-action="right" aria-label="向右">→</button><button type="button" data-action="soft" aria-label="加速落下">↓</button><button type="button" data-action="drop" aria-label="直接落下">⤓</button></nav>
    </div>
  </section>`;

let board = requireElement<HTMLCanvasElement>('#board');
const nextPanel = requireElement<HTMLCanvasElement>('#next-panel');
const score = requireElement<HTMLElement>('#score');
const highScore = requireElement<HTMLElement>('#high-score');
const chain = requireElement<HTMLElement>('#chain');
const startOverlay = requireElement<HTMLElement>('#start-overlay');
const pauseOverlay = requireElement<HTMLElement>('#pause-overlay');
const gameOverOverlay = requireElement<HTMLElement>('#gameover-overlay');
const finalScore = requireElement<HTMLElement>('#final-score');
function createRenderer(): BoardRenderer {
  if (isWebGLAvailable()) {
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
const renderer = createRenderer();
const seedParam = Number.parseInt(new URLSearchParams(location.search).get('seed') ?? '', 10);
const newSeed = (): number => (Number.isFinite(seedParam) ? seedParam >>> 0 : randomSeed());
let state = createGame({ seed: newSeed() });
let high = loadHighScore();
let started = false;
let paused = false;
let animation: PopAnimation | null = null;
let lastFrame = performance.now();
let fallElapsed = 0;
let playMs = 0;
let animationClock = 0;
let hudScore = -1, hudChain = -1, hudMaxChain = -1;
let hudPhase: GameState['phase'] | undefined;
let previewColors: number[] = [];
const playArea = requireElement<HTMLElement>('.play-area');

function requireElement<T extends HTMLElement>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`Missing element: ${selector}`);
  return element;
}


function act(action: (game: GameState) => GameState): void {
  if (!started || paused || animation || state.phase !== 'falling') return;
  state = action(state);
}

function resolve(): void {
  const before = state.board;
  const result = stepResolve(state);
  state = result.state;
  const event = result.events[0];
  if (event) animation = { cells: event.popped, board: before, startedAt: animationClock, chain: event.chain, scoreGained: event.scoreGained };
}

function updateHud(force = false): void {
  const queueChanged = state.nextQueue.length * 2 !== previewColors.length || state.nextQueue.some(
    (pair, i) => pair.pivot !== previewColors[i * 2] || pair.child !== previewColors[i * 2 + 1]);
  if (!force && state.score === hudScore && state.chain === hudChain && state.maxChain === hudMaxChain && state.phase === hudPhase && !queueChanged) return;
  hudScore = state.score; hudChain = state.chain; hudMaxChain = state.maxChain; hudPhase = state.phase;
  if (state.score > high) high = saveHighScore(state.score);
  score.textContent = String(state.score);
  highScore.textContent = String(high);
  chain.textContent = `${state.chain} / ${state.maxChain}`;
  if (force || queueChanged) {
    previewColors = state.nextQueue.flatMap(pair => [pair.pivot, pair.child]);
    renderer.drawNextPanel(nextPanel, state.nextQueue[0], state.nextQueue[1]);
  }
  if (state.phase === 'gameover') {
    finalScore.textContent = `本次分數：${state.score}`;
    gameOverOverlay.hidden = false;
  }
}

function frame(now: number): void {
  const elapsed = Math.min(100, Math.max(0, now - lastFrame));
  lastFrame = now;
  if (!paused) animationClock += elapsed;
  if (started && !paused) {
    if (animation && animationClock - animation.startedAt >= 300) {
      animation = null;
      resolve();
    } else if (!animation && state.phase === 'resolving') {
      resolve();
    } else if (!animation && state.phase === 'falling') {
      fallElapsed += elapsed;
      playMs += elapsed;
      if (fallElapsed >= gravityInterval(state.score, playMs)) {
        fallElapsed = 0;
        state = tick(state);
      }
    }
  }
  renderer.draw(state, animation, animationClock);
  updateHud();
  requestAnimationFrame(frame);
}

function start(): void {
  started = true;
  paused = false;
  playArea.classList.remove('paused');
  startOverlay.hidden = true;
  pauseOverlay.hidden = true;
}

function togglePause(): void {
  if (!started || state.phase === 'gameover') return;
  paused = !paused;
  pauseOverlay.hidden = !paused;
  playArea.classList.toggle('paused', paused);
}

function restart(): void {
  state = createGame({ seed: newSeed() });
  animation = null;
  fallElapsed = 0;
  playMs = 0;
  gameOverOverlay.hidden = true;
  start();
}

const actions = {
  left: () => act(moveLeft),
  right: () => act(moveRight),
  softDrop: () => act(softDrop),
  hardDrop: () => act(hardDrop),
  rotateCW: () => act(rotateCW),
  rotateCCW: () => act(rotateCCW),
  pause: togglePause,
  restart,
  cellSize: () => board.getBoundingClientRect().width / (document.documentElement.dataset.renderer === 'webgl' ? 6.84 : 6),
};
bindInput(board, actions);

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
startOverlay.addEventListener('click', start);
pauseOverlay.addEventListener('click', togglePause);
gameOverOverlay.addEventListener('click', restart);
// WebGL context loss: pause, then reload on restore (high score is persisted; the run in progress is lost).
board.addEventListener('webglcontextlost', event => {
  event.preventDefault();
  if (started && !paused && state.phase !== 'gameover') togglePause();
});
board.addEventListener('webglcontextrestored', () => location.reload());
document.addEventListener('visibilitychange', () => { if (document.hidden && started && !paused && state.phase !== 'gameover') togglePause(); });
window.addEventListener('resize', () => { renderer.resize(); updateHud(true); });
renderer.resize();
updateHud();
requestAnimationFrame(frame);
