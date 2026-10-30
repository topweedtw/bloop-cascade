import * as T from 'three';
import { MaterialCache } from './materials';
export class BlobLayers {
  readonly bodies: T.InstancedMesh[] = [];
  readonly bridges: T.InstancedMesh[] = [];
  readonly ghosts: T.InstancedMesh[] = [];
  readonly pops: T.InstancedMesh[] = [];
  readonly eyes: T.InstancedMesh;
  readonly highlights: T.InstancedMesh;
  readonly popEyes: T.InstancedMesh;
  readonly popHighlights: T.InstancedMesh;
  readonly ao: T.InstancedMesh;
  readonly garbage: T.InstancedMesh;
  private readonly meshes: T.InstancedMesh[] = [];
  private readonly previous: number[] = [];
  private readonly dirty: boolean[] = [];
  private readonly object = new T.Object3D();
  constructor(scene: T.Scene, cache: MaterialCache) {
    for (let i = 0; i < 5; i++) {
      this.bodies.push(this.make(scene, cache.sphere, cache.bodies[i]!, 80, true));
      this.bridges.push(this.make(scene, cache.cylinder, cache.bodies[i]!, 140, true));
      this.ghosts.push(this.make(scene, cache.sphere, cache.ghost[i]!, 2, false));
      this.pops.push(this.make(scene, cache.sphere, cache.popping[i]!, 80, false));
    }
    this.garbage = this.make(scene, cache.sphere, cache.garbage, 80, true);
    this.eyes = this.make(scene, cache.sphere, cache.eye, 160, false);
    this.highlights = this.make(scene, cache.sphere, cache.shine, 80, false);
    this.popEyes = this.make(scene, cache.sphere, cache.popEye, 160, false);
    this.popHighlights = this.make(scene, cache.sphere, cache.popShine, 80, false);
    this.ao = this.make(scene, cache.plane, cache.ao, 80, false);
  }
  private make(scene: T.Scene, geometry: T.BufferGeometry, material: T.Material, capacity: number, shadow: boolean): T.InstancedMesh {
    const mesh = new T.InstancedMesh(geometry, material, capacity);
    mesh.count = 0; mesh.castShadow = shadow; mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage); scene.add(mesh); this.meshes.push(mesh); this.previous.push(0); this.dirty.push(false); return mesh;
  }
  begin(): void { for (let i = 0; i < this.meshes.length; i++) { this.dirty[i] = false; this.previous[i] = this.meshes[i]!.count; this.meshes[i]!.count = 0; } }
  private put(mesh: T.InstancedMesh, x: number, y: number, z: number, sx: number, sy: number, sz: number, rotation = 0): void {
    this.object.position.set(x, y, z); this.object.scale.set(sx, sy, sz); this.object.rotation.set(0, 0, rotation);
    this.object.updateMatrix();
    const index = mesh.count++, offset = index * 16;
    const source = this.object.matrix.elements, target = mesh.instanceMatrix.array;
    for (let i = 0; i < 16; i++) {
      if (target[offset + i] !== Math.fround(source[i]!)) {
        mesh.setMatrixAt(index, this.object.matrix); this.dirty[this.meshes.indexOf(mesh)] = true; break;
      }
    }
  }
  blob(x: number, y: number, color: number, size: number, wobble: number, mode = 0): void {
    const mesh = color < 0 ? this.garbage : mode === 1 ? this.ghosts[color]! : mode === 2 ? this.pops[color]! : this.bodies[color]!;
    this.put(mesh, x, y, 0, size * (1 + wobble), size * (0.91 - wobble), size * 0.85);
    if (mode === 1) return;
    if (color < 0) {
      if (mode !== 2) this.put(this.ao, x, y - 0.035, -0.425, size * 1.1, size * 1.05, 1);
      return;
    }
    this.put(mode === 2 ? this.popEyes : this.eyes, x - size * 0.105, y - size * 0.025, size * 0.365, size * 0.09, size * 0.17, size * 0.055);
    this.put(mode === 2 ? this.popEyes : this.eyes, x + size * 0.105, y - size * 0.025, size * 0.365, size * 0.09, size * 0.17, size * 0.055);
    this.put(mode === 2 ? this.popHighlights : this.highlights, x - size * 0.15, y + size * 0.2, size * 0.31, size * 0.22, size * 0.12, size * 0.045, -0.4);
    if (mode !== 2) this.put(this.ao, x, y - 0.035, -0.425, size * 1.1, size * 1.05, 1);
  }
  bridge(x: number, y: number, color: number, horizontal: boolean, length = 1, size = 1): void {
    this.put(this.bridges[color]!, x, y, -0.015, size, length, size * 0.85, horizontal ? Math.PI / 2 : 0);
  }
  end(): void {
    for (let i = 0; i < this.meshes.length; i++) {
      const mesh = this.meshes[i]!;
      if (this.dirty[i]) mesh.instanceMatrix.needsUpdate = true;
      if (mesh.count !== this.previous[i]) mesh.visible = mesh.count > 0;
    }
  }
  dispose(): void { for (const mesh of this.meshes) { mesh.removeFromParent(); mesh.dispose(); } }
}
