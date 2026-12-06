import * as T from 'three';
import type { PairColors } from '../../core';
import { MaterialCache } from './materials';
import { BlobLayers } from './blobs';
import { buildWell, lightScene } from './well';
import { BOARD_WIDTH, cameraDistance } from './layout';
export function configureRenderer(renderer: T.WebGLRenderer): void {
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.NeutralToneMapping; renderer.toneMappingExposure = 1;
}
export class NextTray {
  private readonly renderer!: T.WebGLRenderer;
  private readonly scene = new T.Scene();
  private readonly camera = new T.PerspectiveCamera(22, 1, 0.1, 100);
  private readonly layers!: BlobLayers;
  private readonly wellCache = new MaterialCache();
  private next: PairColors | undefined;
  private later: PairColors | undefined;
  private width = 0;
  private height = 0;
  private disposed = false;
  constructor(private readonly canvas: HTMLCanvasElement, cache: MaterialCache, private readonly onLost: (next: PairColors | undefined, later: PairColors | undefined) => void) {
    try {
      this.renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true });
      configureRenderer(this.renderer);
      this.scene.add(buildWell(this.wellCache, 1.75, 2.5, 0.055)); lightScene(this.scene, false); this.layers = new BlobLayers(this.scene, cache);
      canvas.addEventListener('webglcontextlost', this.lost);
    } catch (error) { this.dispose(); throw error; }
  }
  private readonly lost = (event: Event): void => { event.preventDefault(); this.onLost(this.next, this.later); };
  draw(next: PairColors | undefined, later: PairColors | undefined): void {
    this.next = next; this.later = later;
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width !== this.width || rect.height !== this.height) {
      this.width = rect.width; this.height = rect.height;
      this.renderer.setSize(Math.max(1, rect.width), Math.max(1, rect.height), false);
      this.camera.aspect = Math.max(1, rect.width) / Math.max(1, rect.height);
      // Match the board's screen-space unit pitch, including column padding.
      const boardWidth = this.canvas.closest('.board-row')?.querySelector('#board')?.getBoundingClientRect().width;
      const viewWidth = boardWidth ? rect.width * BOARD_WIDTH / boardWidth : 2.05;
      this.camera.position.set(0, 0, cameraDistance(viewWidth, 0, this.camera.aspect) + 0.3);
      this.camera.updateProjectionMatrix();
    }
    this.layers.begin();
    if (next) this.pair(next, -0.38, 0.78, 0.95);
    if (later) this.pair(later, 0.48, -0.1, 0.7);
    this.layers.end(); this.renderer.render(this.scene, this.camera);
  }
  private pair(pair: PairColors, x: number, y: number, size: number): void {
    this.layers.blob(x, y, pair.child, size, 0); this.layers.blob(x, y - size, pair.pivot, size, 0);
    if (pair.child === pair.pivot) this.layers.bridge(x, y - size / 2, pair.pivot, false, size, size);
  }
  dispose(): void {
    if (this.disposed) return; this.disposed = true;
    this.canvas.removeEventListener('webglcontextlost', this.lost); this.layers?.dispose();
    this.scene.traverse(object => { if (object instanceof T.DirectionalLight) object.shadow.dispose(); });
    this.scene.clear(); this.wellCache.dispose(); this.renderer?.dispose();
  }
}
