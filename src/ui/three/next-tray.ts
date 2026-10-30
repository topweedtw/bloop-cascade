import * as T from 'three';
import type { PairColors } from '../../core';
import { MaterialCache } from './materials';
import { BlobLayers } from './blobs';
import { buildWell, lightScene } from './well';
import { cameraDistance } from './layout';
export function configureRenderer(renderer: T.WebGLRenderer): void {
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15;
}
export class NextTray {
  private readonly renderer: T.WebGLRenderer;
  private readonly scene = new T.Scene();
  private readonly camera = new T.PerspectiveCamera(22, 1, 0.1, 100);
  private readonly layers: BlobLayers;
  constructor(private readonly canvas: HTMLCanvasElement, cache: MaterialCache) {
    this.renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true }); configureRenderer(this.renderer);
    this.scene.add(buildWell(cache, 1.75, 2.5)); lightScene(this.scene, false); this.layers = new BlobLayers(this.scene, cache);
    canvas.addEventListener('webglcontextlost', this.lost);
  }
  private readonly lost = (event: Event): void => { event.preventDefault(); };
  draw(next: PairColors | undefined, later: PairColors | undefined): void {
    const rect = this.canvas.getBoundingClientRect(); this.renderer.setSize(Math.max(1, rect.width), Math.max(1, rect.height), false);
    this.camera.aspect = Math.max(1, rect.width) / Math.max(1, rect.height);
    this.camera.position.set(0, 0, cameraDistance(2.59, 3.34, this.camera.aspect)); this.camera.updateProjectionMatrix();
    this.layers.begin();
    if (next) this.pair(next, -0.4, 0.72, 0.95);
    if (later) this.pair(later, 0.48, -0.1, 0.7);
    this.layers.end(); this.renderer.render(this.scene, this.camera);
  }
  private pair(pair: PairColors, x: number, y: number, size: number): void {
    this.layers.blob(x, y, pair.child, size, 0); this.layers.blob(x, y - size, pair.pivot, size, 0);
    if (pair.child === pair.pivot) this.layers.bridge(x, y - size / 2, pair.pivot, false, size, size);
  }
  dispose(): void { this.canvas.removeEventListener('webglcontextlost', this.lost); this.layers.dispose(); this.scene.clear(); this.renderer.dispose(); }
}
