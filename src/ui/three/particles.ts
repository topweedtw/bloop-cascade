import * as T from 'three';
import type { PopAnimation } from '../renderer-types';
import { PALETTE } from './materials';
import { worldX, worldY } from './layout';
export class Particles {
  private readonly positions = new Float32Array(512 * 3);
  private readonly colors = new Float32Array(512 * 3);
  private readonly origins = new Float32Array(512 * 3);
  private readonly velocity = new Float32Array(512 * 3);
  private readonly positionAttribute = new T.BufferAttribute(this.positions, 3).setUsage(T.DynamicDrawUsage);
  private readonly colorAttribute = new T.BufferAttribute(this.colors, 3);
  private readonly geometry = new T.BufferGeometry();
  private readonly material = new T.PointsMaterial({ size: 6, sizeAttenuation: false, vertexColors: true, transparent: true, depthWrite: false, toneMapped: false });
  private readonly sprite: T.CanvasTexture;
  private readonly color = new T.Color();
  private readonly points: T.Points;
  private count = 0;
  private start = 0;
  constructor(scene: T.Scene) {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    const gradient = ctx.createRadialGradient(32, 32, 12, 32, 32, 32);
    gradient.addColorStop(0, '#fff'); gradient.addColorStop(0.65, '#ddd'); gradient.addColorStop(1, '#000');
    ctx.fillStyle = gradient; ctx.fillRect(0, 0, 64, 64);
    this.sprite = new T.CanvasTexture(canvas); this.material.alphaMap = this.sprite;
    this.geometry.setAttribute('position', this.positionAttribute);
    this.geometry.setAttribute('color', this.colorAttribute); this.geometry.setDrawRange(0, 0);
    this.points = new T.Points(this.geometry, this.material); this.points.frustumCulled = false; scene.add(this.points);
  }
  // Three multiplies non-attenuated point size by renderer pixelRatio internally.
  resize(cellPixels: number): void { this.material.size = 0.18 * cellPixels; }
  burst(animation: PopAnimation): void {
    this.count = 0; this.start = animation.startedAt; this.material.opacity = 1;
    for (let c = 0; c < animation.cells.length; c++) {
      const cell = animation.cells[c]!; if (cell.y < 1) continue;
      this.color.set(PALETTE[cell.color]!);
      for (let p = 0; p < 12 && this.count < 512; p++) {
        const i = this.count++ * 3, angle = p * 2.39996 + c;
        this.origins[i] = worldX(cell.x); this.origins[i + 1] = worldY(cell.y); this.origins[i + 2] = 0.35;
        this.velocity[i] = Math.cos(angle) * (2 + p % 4); this.velocity[i + 1] = Math.sin(angle) * (2 + p % 4); this.velocity[i + 2] = 1 + p % 3;
        this.colors[i] = this.color.r; this.colors[i + 1] = this.color.g; this.colors[i + 2] = this.color.b;
      }
    }
    this.colorAttribute.needsUpdate = true; this.geometry.setDrawRange(0, this.count);
  }
  update(now: number): void {
    const t = Math.max(0, (now - this.start) / 1000);
    if (!this.count) return;
    if (t > 0.6) { this.count = 0; this.geometry.setDrawRange(0, 0); return; }
    for (let i = 0; i < this.count * 3; i += 3) {
      this.positions[i] = this.origins[i]! + this.velocity[i]! * t;
      this.positions[i + 1] = this.origins[i + 1]! + this.velocity[i + 1]! * t - 5 * t * t;
      this.positions[i + 2] = this.origins[i + 2]! + this.velocity[i + 2]! * t;
    }
    this.material.opacity = 1 - t / 0.6; this.positionAttribute.needsUpdate = true;
  }
  dispose(): void { this.points.removeFromParent(); this.geometry.dispose(); this.material.dispose(); this.sprite.dispose(); }
}
