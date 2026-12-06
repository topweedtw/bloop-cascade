import * as T from 'three';
import { MaterialCache } from './materials';
import { FRAME_MARGIN } from './layout';
function rounded(w: number, h: number, r: number): T.Shape {
  const s = new T.Shape(); const x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y); return s;
}
export function buildWell(cache: MaterialCache, width = 6, height = 12, frame = FRAME_MARGIN): T.Group {
  const group = new T.Group();
  const pastel = cache.material(new T.MeshStandardMaterial({ color: '#e5ddf5', roughness: 1 }));
  const wall = cache.material(new T.MeshPhysicalMaterial({ color: '#f7b5d3', roughness: 0.3, clearcoat: 1 }));
  function box(w: number, h: number, d: number, x: number, y: number, z: number, material: T.Material): void {
    const mesh = new T.Mesh(cache.geometry(new T.BoxGeometry(w, h, d)), material);
    mesh.position.set(x, y, z); mesh.receiveShadow = true; group.add(mesh);
  }
  box(width, height, 0.12, 0, 0, -0.51, pastel);
  box(width, 0.15, 0.7, 0, -height / 2, -0.1, wall);
  box(width, 0.12, 0.7, 0, height / 2, -0.1, wall);
  box(0.15, height, 0.7, -width / 2, 0, -0.1, wall);
  box(0.15, height, 0.7, width / 2, 0, -0.1, wall);
  const lines: number[] = [];
  for (let x = 1; x < width; x++) lines.push(x - width / 2, -height / 2, -0.438, x - width / 2, height / 2, -0.438);
  for (let y = 1; y < height; y++) lines.push(-width / 2, y - height / 2, -0.438, width / 2, y - height / 2, -0.438);
  const grid = cache.geometry(new T.BufferGeometry()); grid.setAttribute('position', new T.Float32BufferAttribute(lines, 3));
  group.add(new T.LineSegments(grid, cache.material(new T.LineBasicMaterial({ color: '#b8a8d0', transparent: true, opacity: 0.23 }))));
  function ring(expand: number, inset: number, z: number, color: string, bevel: number): void {
    const shape = rounded(width + expand * 2, height + expand * 2, 0.32);
    const hole = rounded(width + inset * 2, height + inset * 2, 0.2);
    shape.holes.push(hole);
    const geometry = cache.geometry(new T.ExtrudeGeometry(shape, { depth: 0.16, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.89, bevelSegments: 6, steps: 1, curveSegments: 12 }));
    const mesh = new T.Mesh(geometry, cache.material(new T.MeshPhysicalMaterial({ color, clearcoat: 1, roughness: 0.24 })));
    mesh.position.z = z; mesh.castShadow = true; mesh.receiveShadow = true; group.add(mesh);
  }
  if (frame < 0.1) {
    ring(frame, 0.005, -0.12, '#ff78b2', 0.012);
    return group;
  }
  ring(frame - 0.02, 0.03, -0.12, '#b83172', 0.035);
  ring(0.23, 0.14, 0, '#ff78b2', 0.18);
  ring(0.07, 0.015, 0.17, '#ffdbec', 0.025);
  return group;
}
export function lightScene(scene: T.Scene, shadows: boolean): T.DirectionalLight {
  scene.add(new T.HemisphereLight('#ffffff', '#b4a2d0', 0.85));
  const key = new T.DirectionalLight('#ffffff', 2.4); key.position.set(-4, 7, 10); key.castShadow = shadows;
  const shadowSize = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches ? 512 : 1024;
  key.shadow.mapSize.set(shadowSize, shadowSize);
  key.shadow.camera.left = -5; key.shadow.camera.right = 5; key.shadow.camera.top = 8; key.shadow.camera.bottom = -8;
  key.shadow.normalBias = 0.015; key.shadow.radius = 3; key.shadow.bias = -0.0002; scene.add(key);
  const fill = new T.DirectionalLight('#e6eeff', 0.35); fill.position.set(6, 1, 8); scene.add(fill);
  const rim = new T.DirectionalLight('#ffd5ed', 0.6); rim.position.set(2, 6, -2); scene.add(rim); return key;
}
