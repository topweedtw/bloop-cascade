import * as T from 'three';
import type { GameState, PairColors } from '../../core';
import { POP_DURATION_MS, type BoardRenderer, type PopAnimation } from '../renderer-types';
import { CanvasRenderer } from '../renderer';
import { MaterialCache } from './materials';
import { BlobLayers } from './blobs';
import { Particles } from './particles';
import { buildWell, lightScene } from './well';
import { NextTray, configureRenderer } from './next-tray';
import { BOARD_WIDTH, TILT, cameraDistance, childDX, childDY, enumerateBridges, ghostDrop, worldX, worldY } from './layout';
export function isWebGLAvailable(): boolean {
  try { const canvas = document.createElement('canvas'); return !!(canvas.getContext('webgl2') || canvas.getContext('webgl')); } catch { return false; }
}
export class ThreeRenderer implements BoardRenderer {
  readonly cellUnits = BOARD_WIDTH;
  private readonly renderer!: T.WebGLRenderer;
  private readonly scene = new T.Scene();
  private readonly camera = new T.PerspectiveCamera(22, 1, 0.1, 150);
  private readonly cache = new MaterialCache();
  private readonly layers!: BlobLayers;
  private readonly particles!: Particles;
  private readonly bridges = new Float32Array(131 * 4);
  private readonly popped = new Uint8Array(78);
  private readonly chainText = document.createElement('div');
  private readonly trays = new Map<HTMLCanvasElement, NextTray | CanvasRenderer>();
  private animation: PopAnimation | null = null;
  private distance = 35;
  private disposed = false;
  constructor(private readonly canvas: HTMLCanvasElement) {
    try {
      this.renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true });
      configureRenderer(this.renderer); this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = T.PCFSoftShadowMap;
      this.scene.add(buildWell(this.cache)); lightScene(this.scene, true);
      this.layers = new BlobLayers(this.scene, this.cache); this.particles = new Particles(this.scene);
      this.chainText.className = 'chain-pop'; canvas.parentElement?.appendChild(this.chainText);
      canvas.addEventListener('webglcontextlost', this.lost); this.resize();
    } catch (error) { this.dispose(); throw error; }
  }
  private readonly lost = (event: Event): void => { event.preventDefault(); };
  resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const width = Math.max(1, rect.width), height = Math.max(1, rect.height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); this.renderer.setSize(width, height, false);
    this.particles.resize(width / BOARD_WIDTH);
    this.camera.aspect = width / height;
    // Width is calibrated at the grid plane (BOARD_WIDTH units).
    this.distance = cameraDistance(BOARD_WIDTH, 0, this.camera.aspect);
    this.camera.position.set(0, this.distance * Math.sin(TILT), this.distance * Math.cos(TILT));
    this.camera.lookAt(0, 0, 0); this.camera.updateProjectionMatrix();
  }
  draw(state: GameState, animation: PopAnimation | null, now: number): void {
    if (this.disposed) return;
    const board = animation ? animation.board : state.board;
    const progress = animation ? Math.max(0, Math.min(1, (now - animation.startedAt) / POP_DURATION_MS)) : 0;
    if (animation !== this.animation) {
      this.popped.fill(0);
      if (animation) {
        for (let i = 0; i < animation.cells.length; i++) {
          const cell = animation.cells[i]!; this.popped[cell.y * 6 + cell.x] = 1;
        }
        this.particles.burst(animation);
        this.chainText.textContent = animation.chain >= 2 ? `${animation.chain} 連鎖! +${animation.scoreGained}` : `+${animation.scoreGained}`;
        this.chainText.classList.remove('show'); void this.chainText.offsetWidth; this.chainText.classList.add('show');
      }
      this.animation = animation;
    }
    for (let c = 0; c < 5; c++) this.cache.popping[c]!.opacity = 1 - progress;
    this.cache.popEye.opacity = 1 - progress; this.cache.popShine.opacity = (1 - progress) * 0.85;
    this.layers.begin();
    for (let y = 1; y <= 12; y++) for (let x = 0; x < 6; x++) {
      const value = board[y]![x]; if (value === null || value === undefined) continue;
      const popping = this.popped[y * 6 + x] !== 0;
      this.layers.blob(worldX(x), worldY(y), value === 'garbage' ? -1 : value,
        popping ? 1 + progress * 0.65 : 1, Math.sin(now * 0.003 + x * 1.7 + y) * 0.018, popping ? 2 : 0);
    }
    const count = enumerateBridges(board, this.bridges);
    for (let i = 0; i < count * 4; i += 4) {
      const x = this.bridges[i]!, y = this.bridges[i + 1]!, axis = this.bridges[i + 3]!;
      if (this.popped[y * 6 + x] || this.popped[(y + axis) * 6 + x + 1 - axis]) continue;
      this.layers.bridge(worldX(x) + (1 - axis) * 0.5, worldY(y) - axis * 0.5, this.bridges[i + 2]!, axis === 0);
    }
    const pair = state.currentPair;
    if (!animation && state.phase === 'falling' && pair) {
      const dx = childDX(pair), dy = childDY(pair), drop = ghostDrop(board, pair);
      if (pair.y + drop >= 1) this.layers.blob(worldX(pair.x), worldY(pair.y + drop), pair.colors.pivot, 1, 0, 1);
      if (pair.y + dy + drop >= 1) this.layers.blob(worldX(pair.x + dx), worldY(pair.y + dy + drop), pair.colors.child, 1, 0, 1);
      if (pair.y >= 1) this.layers.blob(worldX(pair.x), worldY(pair.y), pair.colors.pivot, 1, Math.sin(now * 0.004) * 0.015);
      if (pair.y + dy >= 1) this.layers.blob(worldX(pair.x + dx), worldY(pair.y + dy), pair.colors.child, 1, Math.sin(now * 0.004) * 0.015);
      if (pair.colors.pivot === pair.colors.child && pair.y >= 1 && pair.y + dy >= 1)
        this.layers.bridge(worldX(pair.x) + dx * 0.5, worldY(pair.y) - dy * 0.5, pair.colors.pivot, dx !== 0);
    }
    this.layers.end(); this.particles.update(now);
    const shake = animation && animation.chain >= 2 ? 0.07 * (1 - progress) : 0;
    this.camera.position.x = Math.sin(now * 0.085) * shake;
    this.camera.position.y = this.distance * Math.sin(TILT) + Math.cos(now * 0.073) * shake;
    this.renderer.render(this.scene, this.camera);
  }
  drawNextPanel(canvas: HTMLCanvasElement, next: PairColors | undefined, later: PairColors | undefined): void {
    let tray = this.trays.get(canvas);
    if (!tray) {
      try { tray = new NextTray(canvas, this.cache, (next, later) => {
        const current = this.trays.get(canvas);
        current?.dispose();
        const fallback = this.fallbackTray(canvas);
        this.trays.set(canvas, fallback);
        fallback.drawNextPanel(fallback.element, next, later);
      }); }
      catch { tray = this.fallbackTray(canvas); }
      this.trays.set(canvas, tray);
    }
    if (tray instanceof NextTray) {
      try { tray.draw(next, later); return; }
      catch { tray.dispose(); tray = this.fallbackTray(canvas); this.trays.set(canvas, tray); }
    }
    tray.drawNextPanel(tray.element, next, later);
  }
  private fallbackTray(canvas: HTMLCanvasElement): CanvasRenderer {
    // An acquired WebGL context cannot become a 2D context, even after disposal.
    const replacement = canvas.cloneNode(false) as HTMLCanvasElement;
    canvas.replaceWith(replacement);
    return new CanvasRenderer(replacement);
  }

  dispose(): void {
    if (this.disposed) return; this.disposed = true;
    this.canvas.removeEventListener('webglcontextlost', this.lost); this.chainText.remove();
    for (const tray of this.trays.values()) tray.dispose(); this.trays.clear();
    this.layers?.dispose(); this.particles?.dispose();
    this.scene.traverse(object => { if (object instanceof T.DirectionalLight) object.shadow.dispose(); });
    this.cache.dispose(); this.renderer?.dispose(); this.scene.clear();
  }
}
