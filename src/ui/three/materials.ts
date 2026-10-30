import * as T from 'three';
export const PALETTE = ['#ff2d55', '#0a84ff', '#ffd60a', '#bf5af2', '#30d158'];
export class MaterialCache {
  readonly sphere = new T.SphereGeometry(0.44, 24, 16);
  readonly cylinder = new T.CylinderGeometry(0.27, 0.27, 1, 16);
  readonly plane = new T.PlaneGeometry(1, 1);
  readonly bodies = PALETTE.map(color => new T.MeshPhysicalMaterial({ color, emissive: color, emissiveIntensity: 0.16, clearcoat: 1, clearcoatRoughness: 0.1, roughness: 0.25 }));
  readonly ghost = PALETTE.map(color => new T.MeshPhysicalMaterial({ color, transparent: true, opacity: 0.19, depthWrite: false, roughness: 0.25 }));
  readonly popping = this.bodies.map(material => { const copy = material.clone(); copy.transparent = true; copy.depthWrite = false; return copy; });
  readonly garbage = new T.MeshPhysicalMaterial({ color: '#e5e9f5', transparent: true, opacity: 0.6, clearcoat: 1, roughness: 0.15 });
  readonly eye = new T.MeshBasicMaterial({ color: '#20213e' });
  readonly shine = new T.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85 });
  readonly popEye = this.eye.clone();
  readonly popShine = this.shine.clone();
  readonly aoTexture: T.CanvasTexture;
  readonly ao: T.MeshBasicMaterial;
  readonly geometries: T.BufferGeometry[] = [];
  readonly materials: T.Material[] = [];
  constructor() {
    this.popEye.transparent = true; this.popEye.depthWrite = false;
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    const gradient = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
    gradient.addColorStop(0, 'rgba(55,26,85,0.3)'); gradient.addColorStop(1, 'rgba(55,26,85,0)');
    ctx.fillStyle = gradient; ctx.fillRect(0, 0, 64, 64);
    this.aoTexture = new T.CanvasTexture(canvas);
    this.ao = new T.MeshBasicMaterial({ map: this.aoTexture, transparent: true, depthWrite: false });
  }
  geometry<G extends T.BufferGeometry>(geometry: G): G { this.geometries.push(geometry); return geometry; }
  material<M extends T.Material>(material: M): M { this.materials.push(material); return material; }
  dispose(): void {
    this.sphere.dispose(); this.cylinder.dispose(); this.plane.dispose(); this.aoTexture.dispose(); this.ao.dispose();
    this.garbage.dispose(); this.eye.dispose(); this.shine.dispose(); this.popEye.dispose(); this.popShine.dispose();
    for (const material of [...this.bodies, ...this.ghost, ...this.popping, ...this.materials]) material.dispose();
    for (const geometry of this.geometries) geometry.dispose();
  }
}
