import {
  AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color, CylinderGeometry, DirectionalLight,
  ExtrudeGeometry, HemisphereLight, InstancedMesh, LineBasicMaterial, LineSegments, Material, Mesh, MeshBasicMaterial,
  MeshPhysicalMaterial, MeshStandardMaterial, NeutralToneMapping, Object3D, PCFSoftShadowMap, PerspectiveCamera,
  PlaneGeometry, Points, PointsMaterial, Scene, Shape, SphereGeometry, SRGBColorSpace, WebGLRenderer, DynamicDrawUsage, Group,
} from 'three';
import { HEIGHT, VISIBLE_ROWS, WIDTH, movePair, pairCells, type GameState, type PairColors } from '../core';
import type { BoardRenderer, PopAnimation } from './renderer-types';
import { CanvasRenderer } from './renderer';
import { cellIndex, cellToWorld, forEachBridge, type WorldPoint } from './three-layout';

// red, blue, yellow, purple, green
const COLOR_HEX = [0xff2d55, 0x0a84ff, 0xffd60a, 0xbf5af2, 0x30d158] as const;
const COLOR_GLOW = [0xff8aa3, 0x7cc0ff, 0xffe97a, 0xdba5f8, 0x8aeaa6] as const;
const FOV = 22;
const TILT = (7 * Math.PI) / 180;
/** World units of frame/wall kept visible around the 6x12 grid so the 3D well reads. */
const FRAME_MARGIN = 0.42;
const BOARD_DEPTH = 0.7;
const FRAME_Z = 0.5;
const NUM_COLORS = COLOR_HEX.length;
const BLOB_R = 0.43;
const BRIDGE_R = 0.275;
const POP_MS = 300;
const MAX_CELLS = WIDTH * HEIGHT;
const MAX_BRIDGES = WIDTH * VISIBLE_ROWS * 2;
const MAX_PARTICLES = 512;
const PARTICLES_PER_CELL = 8;
const PARTICLE_LIFE = 0.55;
const NEXT_W = 1.75;
const NEXT_H = 2.5;
const HALF_PI = Math.PI / 2;

// Scratch objects reused by every draw call.
const dummy = new Object3D();
const scratchPoint: WorldPoint = { x: 0, y: 0 };
const scratchPoint2: WorldPoint = { x: 0, y: 0 };
const scratchColor = new Color();
const popMask = new Uint8Array(HEIGHT * WIDTH);

// Shared by the board renderer and the NEXT panel renderer (three uploads per GL context on demand).
let sharedGeometry: {
  sphere: SphereGeometry; cylinder: CylinderGeometry; plane: PlaneGeometry;
  bodyMaterials: MeshPhysicalMaterial[]; ghostMaterials: MeshPhysicalMaterial[]; popMaterials: MeshPhysicalMaterial[];
  garbageMaterial: MeshPhysicalMaterial; eyeMaterial: MeshStandardMaterial; shineMaterial: MeshBasicMaterial;
  dotTexture: CanvasTexture; aoTexture: CanvasTexture;
  frameMaterial: MeshPhysicalMaterial; wallMaterial: MeshPhysicalMaterial; panelMaterial: MeshStandardMaterial;
  boxGeometry: BoxGeometry;
} | null = null;

function physical(color: number, opacity = 1): MeshPhysicalMaterial {
  const material = new MeshPhysicalMaterial({
    color, roughness: 0.25, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.1,
    emissive: color, emissiveIntensity: 0.3,
    sheen: 0.5, sheenColor: new Color(0xffffff), sheenRoughness: 0.5,
  });
  if (opacity < 1) { material.transparent = true; material.opacity = opacity; material.depthWrite = false; }
  return material;
}

function shared(): NonNullable<typeof sharedGeometry> {
  if (sharedGeometry) return sharedGeometry;
  const dot = document.createElement('canvas');
  dot.width = dot.height = 32;
  const ctx = dot.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.6, 'rgba(255,255,255,.9)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 32, 32);
  }
  const ao = document.createElement('canvas');
  ao.width = ao.height = 64;
  const actx = ao.getContext('2d');
  if (actx) {
    const g = actx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(60,40,120,.55)');
    g.addColorStop(0.5, 'rgba(60,40,120,.25)');
    g.addColorStop(1, 'rgba(60,40,120,0)');
    actx.fillStyle = g;
    actx.fillRect(0, 0, 64, 64);
  }
  const aoTexture = new CanvasTexture(ao);
  aoTexture.colorSpace = SRGBColorSpace;
  const garbage = physical(0xc4cde6, 0.85);
  garbage.emissiveIntensity = 0.15;
  garbage.sheenColor = new Color(0xe7edff);
  sharedGeometry = {
    sphere: new SphereGeometry(1, 28, 20),
    cylinder: new CylinderGeometry(1, 1, 1, 16, 1, true),
    plane: new PlaneGeometry(1, 1),
    bodyMaterials: COLOR_HEX.map(c => physical(c)),
    ghostMaterials: COLOR_HEX.map(c => physical(c, 0.22)),
    popMaterials: COLOR_HEX.map(c => physical(c, 1)),
    garbageMaterial: garbage,
    eyeMaterial: new MeshStandardMaterial({ color: 0x19214a, roughness: 0.3 }),
    frameMaterial: new MeshPhysicalMaterial({ color: 0xff6fb5, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.1, emissive: 0xff6fb5, emissiveIntensity: 0.15 }),
    wallMaterial: new MeshPhysicalMaterial({ color: 0xcdbfff, roughness: 0.4, clearcoat: 0.6, clearcoatRoughness: 0.2 }),
    panelMaterial: new MeshStandardMaterial({ color: 0xcddcff, roughness: 0.9 }),
    boxGeometry: new BoxGeometry(1, 1, 1),
    aoTexture,
    shineMaterial: new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, depthWrite: false }),
    dotTexture: new CanvasTexture(dot),
  };
  for (const m of sharedGeometry.popMaterials) { m.transparent = true; m.depthWrite = false; }
  return sharedGeometry;
}

function webglOptions(canvas: HTMLCanvasElement): WebGLRenderer {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1.15;
  return renderer;
}

function addLights(scene: Scene, shadows: boolean): DirectionalLight {
  scene.add(new HemisphereLight(0xf2f7ff, 0xffd2a8, 1.9));
  const fill = new DirectionalLight(0xdbe7ff, 0.8);
  fill.position.set(5, -2, 8);
  scene.add(fill);
  const rim = new DirectionalLight(0xffffff, 0.9);
  rim.position.set(0, 4, -8);
  scene.add(rim);
  const sun = new DirectionalLight(0xfff4e6, 2.2);
  sun.position.set(-3, 6, 9);
  if (shadows) {
    sun.castShadow = true;
    // Smaller shadow map on touch devices to keep mobile GPUs smooth.
    const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
    sun.shadow.mapSize.set(coarse ? 512 : 1024, coarse ? 512 : 1024);
    sun.shadow.camera.left = -5; sun.shadow.camera.right = 5;
    sun.shadow.camera.top = 8; sun.shadow.camera.bottom = -8;
    sun.shadow.camera.near = 1; sun.shadow.camera.far = 30;
    sun.shadow.radius = 5;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.02;
  }
  scene.add(sun);
  return sun;
}

function roundedRect(shape: Shape, w: number, h: number, r: number): Shape {
  const x = -w / 2, y = -h / 2;
  shape.moveTo(x + r, y);
  shape.lineTo(x + w - r, y);
  shape.quadraticCurveTo(x + w, y, x + w, y + r);
  shape.lineTo(x + w, y + h - r);
  shape.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  shape.lineTo(x + r, y + h);
  shape.quadraticCurveTo(x, y + h, x, y + h - r);
  shape.lineTo(x, y + r);
  shape.quadraticCurveTo(x, y, x + r, y);
  return shape;
}

/**
 * Builds the static well (back panel, walls, floor, bevelled frame) centred at (cx, cy); the opening is w x h
 * with its front plane at z = 0 and the back panel `depth` behind it. Built once per scene.
 */
function buildWell(scene: Scene, s: NonNullable<typeof sharedGeometry>, cx: number, cy: number, w: number, h: number, depth: number, closedTop: boolean): Mesh {
  const panel = new Mesh(s.plane, s.panelMaterial);
  panel.scale.set(w + 0.2, h + 0.2, 1);
  panel.position.set(cx, cy, -depth);
  panel.receiveShadow = true;
  scene.add(panel);

  const wallT = 0.5;
  const wallD = depth + FRAME_Z;
  const wallZ = (FRAME_Z - depth) / 2;
  const walls: [number, number, number, number][] = [
    [cx - w / 2 - wallT / 2, cy, wallT, h + wallT * 2],
    [cx + w / 2 + wallT / 2, cy, wallT, h + wallT * 2],
    [cx, cy - h / 2 - wallT / 2, w, wallT],
  ];
  if (closedTop) walls.push([cx, cy + h / 2 + wallT / 2, w, wallT]);
  for (const [x, y, sw, sh] of walls) {
    const wall = new Mesh(s.boxGeometry, s.wallMaterial);
    wall.scale.set(sw, sh, wallD);
    wall.position.set(x, y, wallZ);
    wall.receiveShadow = true;
    scene.add(wall);
  }

  const outer = roundedRect(new Shape(), w + 1.6, h + 1.6, 0.6);
  outer.holes.push(roundedRect(new Shape(), w - 0.06, h - 0.06, 0.2));
  const frame = new Mesh(new ExtrudeGeometry(outer, {
    depth: 0.2, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.09, bevelSegments: 4, curveSegments: 10,
  }), s.frameMaterial);
  frame.position.set(cx, cy, FRAME_Z - 0.1);
  scene.add(frame);
  return panel;
}

/** Perspective camera slightly above the target, so the z = 0 plane fills `visibleHeight` world units. */
function aimCamera(camera: PerspectiveCamera, cx: number, cy: number, visibleHeight: number, aspect: number): void {
  camera.fov = FOV;
  camera.aspect = aspect;
  const d = visibleHeight / 2 / Math.tan((FOV * Math.PI) / 360);
  camera.position.set(cx, cy + d * Math.sin(TILT), d * Math.cos(TILT));
  camera.lookAt(cx, cy, 0);
  camera.near = Math.max(0.1, d - 8);
  camera.far = d + 12;
  camera.updateProjectionMatrix();
}

/** Places a blob body (squashed sphere) into an InstancedMesh slot. */
function setBody(mesh: InstancedMesh, index: number, x: number, y: number, sx: number, sy: number): void {
  dummy.position.set(x, y, 0);
  dummy.rotation.set(0, 0, 0);
  dummy.scale.set(BLOB_R * sx * 0.96, BLOB_R * sy, BLOB_R * 0.9 * sx);
  dummy.updateMatrix();
  mesh.setMatrixAt(index, dummy.matrix);
}

function setEyes(eyes: InstancedMesh, shine: InstancedMesh, index: number, x: number, y: number, s: number): void {
  const r = BLOB_R * s;
  for (let side = 0; side < 2; side++) {
    dummy.position.set(x + (side === 0 ? -0.23 : 0.23) * r, y - 0.08 * r, r * 0.82);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(r * 0.1, r * 0.16, r * 0.08);
    dummy.updateMatrix();
    eyes.setMatrixAt(index * 2 + side, dummy.matrix);
  }
  dummy.position.set(x - 0.34 * r, y + 0.38 * r, r * 0.86);
  dummy.rotation.set(0, 0, 0.5);
  dummy.scale.set(r * 0.2, r * 0.13, r * 0.06);
  dummy.updateMatrix();
  shine.setMatrixAt(index, dummy.matrix);
}

function setBridge(mesh: InstancedMesh, index: number, x: number, y: number, dx: number, dy: number, scale = 1): void {
  dummy.position.set(x + dx * 0.5, y - dy * 0.5, 0);
  dummy.rotation.set(0, 0, dx ? HALF_PI : 0);
  dummy.scale.set(BRIDGE_R * scale, 1, BRIDGE_R * scale);
  dummy.updateMatrix();
  mesh.setMatrixAt(index, dummy.matrix);
}

function instanced(geometry: BufferGeometry, material: Material, capacity: number, shadow: boolean): InstancedMesh {
  const mesh = new InstancedMesh(geometry, material, capacity);
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  mesh.count = 0;
  mesh.castShadow = shadow;
  mesh.frustumCulled = false;
  return mesh;
}

function commit(mesh: InstancedMesh, count: number): void {
  mesh.count = count;
  mesh.visible = count > 0;
  mesh.instanceMatrix.needsUpdate = true;
}

export class ThreeRenderer implements BoardRenderer {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(FOV, WIDTH / VISIBLE_ROWS, 10, 60);
  private readonly ao: InstancedMesh;
  private baseX = 0;
  private baseY = 0;
  private baseZ = 0;
  private readonly bodies: InstancedMesh[];
  private readonly ghosts: InstancedMesh[];
  private readonly pops: InstancedMesh[];
  private readonly bridges: InstancedMesh[];
  private readonly garbage: InstancedMesh;
  private readonly eyes: InstancedMesh;
  private readonly shine: InstancedMesh;
  private readonly counts = new Int32Array(NUM_COLORS);
  private readonly ghostCounts = new Int32Array(NUM_COLORS);
  private readonly popCounts = new Int32Array(NUM_COLORS);
  private readonly bridgeCounts = new Int32Array(NUM_COLORS);
  private readonly points: Points;
  private readonly positions = new Float32Array(MAX_PARTICLES * 3);
  private readonly colors = new Float32Array(MAX_PARTICLES * 3);
  private readonly velocities = new Float32Array(MAX_PARTICLES * 2);
  private readonly life = new Float32Array(MAX_PARTICLES);
  private readonly baseColors = new Float32Array(MAX_PARTICLES * 3);
  private aoCount = 0;
  private particleCursor = 0;
  private activeParticles = 0;
  private lastParticleTime = 0;
  private lastAnimation: PopAnimation | null = null;
  private chainPop: HTMLDivElement | null = null;
  private cell = 1;
  private nextView: NextPanelView | null = null;
  /** 2D fallback for the NEXT tray if its WebGL context cannot be created. */
  private nextFallback: CanvasRenderer | null = null;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = webglOptions(canvas);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFSoftShadowMap;
    const s = shared();
    this.scene.add(this.camera);
    addLights(this.scene, true);
    this.buildBackdrop(s);
    this.ao = this.add(instanced(s.plane, new MeshBasicMaterial({
      map: s.aoTexture, transparent: true, depthWrite: false, toneMapped: false,
    }), MAX_CELLS, false));
    this.ao.position.z = -BOARD_DEPTH + 0.02;
    this.ao.renderOrder = -1;

    this.bodies = s.bodyMaterials.map(m => this.add(instanced(s.sphere, m, MAX_CELLS, true)));
    this.ghosts = s.ghostMaterials.map(m => this.add(instanced(s.sphere, m, 2, false)));
    this.pops = s.popMaterials.map(m => this.add(instanced(s.sphere, m, MAX_CELLS, false)));
    this.bridges = s.bodyMaterials.map(m => this.add(instanced(s.cylinder, m, MAX_BRIDGES, true)));
    this.garbage = this.add(instanced(s.sphere, s.garbageMaterial, MAX_CELLS, false));
    this.eyes = this.add(instanced(s.sphere, s.eyeMaterial, MAX_CELLS * 2, false));
    this.shine = this.add(instanced(s.sphere, s.shineMaterial, MAX_CELLS, false));

    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(this.positions, 3).setUsage(DynamicDrawUsage));
    geometry.setAttribute('color', new BufferAttribute(this.colors, 3).setUsage(DynamicDrawUsage));
    geometry.setDrawRange(0, 0);
    this.points = new Points(geometry, new PointsMaterial({
      size: 8, sizeAttenuation: false, vertexColors: true, map: s.dotTexture, transparent: true,
      depthWrite: false, blending: AdditiveBlending,
    }));
    this.points.frustumCulled = false;
    this.points.position.z = 1;
    this.scene.add(this.points);
    this.resize();
  }

  private add<T extends Object3D>(object: T): T {
    this.scene.add(object);
    return object;
  }

  private buildBackdrop(s: NonNullable<typeof sharedGeometry>): void {
    buildWell(this.scene, s, 0, 0, WIDTH, VISIBLE_ROWS, BOARD_DEPTH, false);

    const z = -BOARD_DEPTH + 0.01;
    const verts: number[] = [];
    for (let x = 1; x < WIDTH; x++) verts.push(x - WIDTH / 2, -VISIBLE_ROWS / 2, z, x - WIDTH / 2, VISIBLE_ROWS / 2, z);
    for (let y = 1; y < VISIBLE_ROWS; y++) verts.push(-WIDTH / 2, y - VISIBLE_ROWS / 2, z, WIDTH / 2, y - VISIBLE_ROWS / 2, z);
    const gridGeometry = new BufferGeometry();
    gridGeometry.setAttribute('position', new BufferAttribute(new Float32Array(verts), 3));
    this.scene.add(new LineSegments(gridGeometry, new LineBasicMaterial({ color: 0x8f86d8, transparent: true, opacity: 0.22 })));
  }

  resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const width = Math.max(1, rect.width);
    const height = Math.max(1, rect.height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height, false);
    this.cell = Math.min(width / (WIDTH + FRAME_MARGIN * 2), height / (VISIBLE_ROWS + FRAME_MARGIN * 2));
    aimCamera(this.camera, 0, 0, height / this.cell, width / height);
    this.baseX = this.camera.position.x;
    this.baseY = this.camera.position.y;
    this.baseZ = this.camera.position.z;
    (this.points.material as PointsMaterial).size = Math.max(3, this.cell * 0.16) * this.renderer.getPixelRatio();
  }

  draw(state: GameState, animation: PopAnimation | null, now: number): void {
    const s = shared();
    this.counts.fill(0); this.ghostCounts.fill(0); this.popCounts.fill(0); this.bridgeCounts.fill(0);
    let eyeCount = 0;
    let garbageCount = 0;
    this.aoCount = 0;
    const progress = animation ? Math.min(1, Math.max(0, (now - animation.startedAt) / POP_MS)) : 0;

    if (animation && animation !== this.lastAnimation) this.startPop(animation, now);
    this.lastAnimation = animation;

    popMask.fill(0);
    if (animation) for (const c of animation.cells) popMask[cellIndex(c.x, c.y)] = 1;
    const board = animation ? animation.board : state.board;

    forEachBridge(board, animation ? popMask : null, (x, y, dx, dy, color) => {
      const i = color % NUM_COLORS;
      cellToWorld(x, y, scratchPoint);
      setBridge(this.bridges[i]!, this.bridgeCounts[i]!++, scratchPoint.x, scratchPoint.y, dx, dy);
    });

    for (let y = 1; y < HEIGHT; y++) {
      for (let x = 0; x < WIDTH; x++) {
        const value = board[y]![x];
        if (value === null || value === undefined || popMask[cellIndex(x, y)]) continue;
        cellToWorld(x, y, scratchPoint);
        if (value === 'garbage') {
          setBody(this.garbage, garbageCount++, scratchPoint.x, scratchPoint.y, 0.88, 0.88);
          this.addAo(scratchPoint.x, scratchPoint.y);
          continue;
        }
        eyeCount = this.placeBlob(value, scratchPoint.x, scratchPoint.y, x, y, now, eyeCount);
      }
    }

    if (state.phase === 'falling' && state.currentPair) {
      let ghost = state.currentPair;
      for (;;) {
        const next = movePair(state.board, ghost, 0, 1);
        if (next === ghost) break;
        ghost = next;
      }
      const ghostCells = pairCells(ghost);
      const ghostColors = [ghost.colors.pivot, ghost.colors.child];
      for (let k = 0; k < 2; k++) {
        const c = ghostCells[k]!;
        if (c.y < 1 || c.y > VISIBLE_ROWS) continue;
        const i = ghostColors[k]! % NUM_COLORS;
        cellToWorld(c.x, c.y, scratchPoint);
        setBody(this.ghosts[i]!, this.ghostCounts[i]!++, scratchPoint.x, scratchPoint.y, 1, 1);
      }
      const cells = pairCells(state.currentPair);
      const colors = [state.currentPair.colors.pivot, state.currentPair.colors.child];
      for (let k = 0; k < 2; k++) {
        const c = cells[k]!;
        if (c.y < 1 || c.y > VISIBLE_ROWS) continue;
        cellToWorld(c.x, c.y, scratchPoint);
        eyeCount = this.placeBlob(colors[k]!, scratchPoint.x, scratchPoint.y, c.x, c.y, now, eyeCount);
      }
    }

    if (animation) {
      const scale = 1 + progress * 0.8;
      s.popMaterials.forEach(m => { m.opacity = 1 - progress; });
      for (const c of animation.cells) {
        const i = c.color % NUM_COLORS;
        cellToWorld(c.x, c.y, scratchPoint);
        setBody(this.pops[i]!, this.popCounts[i]!++, scratchPoint.x, scratchPoint.y, scale, scale);
      }
    }

    for (let i = 0; i < NUM_COLORS; i++) {
      commit(this.bodies[i]!, this.counts[i]!);
      commit(this.ghosts[i]!, this.ghostCounts[i]!);
      commit(this.pops[i]!, this.popCounts[i]!);
      commit(this.bridges[i]!, this.bridgeCounts[i]!);
    }
    commit(this.ao, this.aoCount);
    commit(this.garbage, garbageCount);
    commit(this.eyes, eyeCount * 2);
    commit(this.shine, eyeCount);

    this.updateParticles(now);
    this.applyShake(animation, progress);
    this.renderer.render(this.scene, this.camera);
  }

  private placeBlob(color: number, x: number, y: number, cx: number, cy: number, now: number, eyeIndex: number): number {
    const i = color % NUM_COLORS;
    const phase = now / 420 + cx * 1.3 + cy * 0.7;
    const wobble = Math.sin(phase) * 0.025;
    const sx = 1 + wobble;
    const sy = 0.94 - wobble;
    const by = y - (1 - sy) * BLOB_R * 0.5;
    setBody(this.bodies[i]!, this.counts[i]!++, x, by, sx, sy);
    this.addAo(x, y);
    setEyes(this.eyes, this.shine, eyeIndex, x, by, sy);
    return eyeIndex + 1;
  }

  private addAo(x: number, y: number): void {
    dummy.position.set(x + 0.12, y - 0.18, 0);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1.7, 1.7, 1);
    dummy.updateMatrix();
    this.ao.setMatrixAt(this.aoCount++, dummy.matrix);
  }

  private applyShake(animation: PopAnimation | null, progress: number): void {
    if (animation && animation.chain >= 2 && progress < 1) {
      const amp = 0.07 * Math.min(3, animation.chain - 1) * (1 - progress) * (1 - progress);
      this.camera.position.set(this.baseX + Math.sin(progress * 60) * amp, this.baseY + Math.cos(progress * 47) * amp, this.baseZ);
    } else {
      this.camera.position.set(this.baseX, this.baseY, this.baseZ);
    }
  }

  private startPop(animation: PopAnimation, now: number): void {
    for (const cell of animation.cells) {
      const hex = COLOR_GLOW[cell.color % NUM_COLORS]!;
      scratchColor.setHex(hex);
      cellToWorld(cell.x, cell.y, scratchPoint2);
      for (let n = 0; n < PARTICLES_PER_CELL; n++) {
        const p = this.particleCursor;
        this.particleCursor = (p + 1) % MAX_PARTICLES;
        const angle = ((n + ((cell.x * 7 + cell.y * 3) % 5) * 0.2) / PARTICLES_PER_CELL) * Math.PI * 2;
        const speed = 1.6 + ((n * 37 + cell.x * 11 + cell.y * 5) % 10) * 0.18;
        this.positions[p * 3] = scratchPoint2.x;
        this.positions[p * 3 + 1] = scratchPoint2.y;
        this.positions[p * 3 + 2] = 0;
        this.velocities[p * 2] = Math.cos(angle) * speed;
        this.velocities[p * 2 + 1] = Math.sin(angle) * speed + 0.8;
        this.baseColors[p * 3] = scratchColor.r;
        this.baseColors[p * 3 + 1] = scratchColor.g;
        this.baseColors[p * 3 + 2] = scratchColor.b;
        this.life[p] = PARTICLE_LIFE;
      }
    }
    this.activeParticles = MAX_PARTICLES;
    this.lastParticleTime = now;
    this.showChainText(animation);
  }

  private updateParticles(now: number): void {
    if (this.activeParticles === 0) return;
    const dt = Math.min(0.05, Math.max(0, (now - this.lastParticleTime) / 1000));
    this.lastParticleTime = now;
    let alive = 0;
    for (let p = 0; p < MAX_PARTICLES; p++) {
      const life = this.life[p]!;
      if (life <= 0) {
        this.colors[p * 3] = this.colors[p * 3 + 1] = this.colors[p * 3 + 2] = 0;
        continue;
      }
      alive++;
      const remaining = life - dt;
      this.life[p] = remaining;
      this.velocities[p * 2 + 1] = this.velocities[p * 2 + 1]! - 5 * dt;
      this.positions[p * 3] = this.positions[p * 3]! + this.velocities[p * 2]! * dt;
      this.positions[p * 3 + 1] = this.positions[p * 3 + 1]! + this.velocities[p * 2 + 1]! * dt;
      const fade = Math.max(0, remaining / PARTICLE_LIFE);
      this.colors[p * 3] = this.baseColors[p * 3]! * fade;
      this.colors[p * 3 + 1] = this.baseColors[p * 3 + 1]! * fade;
      this.colors[p * 3 + 2] = this.baseColors[p * 3 + 2]! * fade;
    }
    const geometry = this.points.geometry;
    geometry.attributes.position!.needsUpdate = true;
    geometry.attributes.color!.needsUpdate = true;
    geometry.setDrawRange(0, MAX_PARTICLES);
    this.points.visible = alive > 0;
    if (alive === 0) this.activeParticles = 0;
  }

  private showChainText(animation: PopAnimation): void {
    if (animation.chain < 2 && animation.scoreGained <= 0) return;
    const parent = this.canvas.parentElement;
    if (!parent) return;
    if (!this.chainPop) {
      this.chainPop = document.createElement('div');
      this.chainPop.className = 'chain-pop';
      this.chainPop.setAttribute('aria-hidden', 'true');
      parent.appendChild(this.chainPop);
    }
    const el = this.chainPop;
    el.textContent = animation.chain >= 2 ? `${animation.chain} 連鎖! +${animation.scoreGained}` : `+${animation.scoreGained}`;
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
  }

  drawNextPanel(canvas: HTMLCanvasElement, nextPair: PairColors | undefined, nextNextPair: PairColors | undefined): void {
    if (!this.nextFallback && (!this.nextView || this.nextView.canvas !== canvas)) {
      try {
        this.nextView = new NextPanelView(canvas);
      } catch (error) {
        console.warn('NEXT tray WebGL unavailable, using 2D canvas.', error);
        this.nextView = null;
        this.nextFallback = new CanvasRenderer(document.createElement('canvas'));
      }
    }
    if (this.nextFallback) this.nextFallback.drawNextPanel(canvas, nextPair, nextNextPair);
    else this.nextView?.draw(nextPair, nextNextPair);
  }
}

/** Lightweight second renderer for the NEXT column; geometry and materials come from the shared cache. */
class NextPanelView {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(FOV, 1.75 / 2.5, 10, 60);
  private readonly slots: PreviewSlot[] = [];
  private readonly bridges: Mesh[] = [];

  constructor(readonly canvas: HTMLCanvasElement) {
    this.renderer = webglOptions(canvas);
    const s = shared();
    addLights(this.scene, false);
    buildWell(this.scene, s, NEXT_W / 2, -NEXT_H / 2, NEXT_W, NEXT_H, 0.45, true);
    for (let i = 0; i < 2; i++) {
      const bridge = new Mesh(s.cylinder, s.bodyMaterials[0]!);
      bridge.visible = false;
      this.bridges.push(bridge);
      this.scene.add(bridge);
    }
    for (let i = 0; i < 4; i++) {
      const slot = new PreviewSlot(s);
      this.slots.push(slot);
      this.scene.add(slot.group);
    }
  }

  draw(nextPair: PairColors | undefined, nextNextPair: PairColors | undefined): void {
    const rect = this.canvas.getBoundingClientRect();
    const width = Math.max(1, rect.width);
    const height = Math.max(1, rect.height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height, false);
    const u = Math.min(width / NEXT_W, height / NEXT_H);
    aimCamera(this.camera, NEXT_W / 2, -NEXT_H / 2, height / u, width / height);
    this.place(0, nextPair, 0.56, 0.55, 0.95);
    this.place(1, nextNextPair, 1.27, 1.4, 0.7);
    this.renderer.render(this.scene, this.camera);
  }

  private place(index: number, pair: PairColors | undefined, x: number, topY: number, size: number): void {
    const child = this.slots[index * 2]!;
    const pivot = this.slots[index * 2 + 1]!;
    const bridge = this.bridges[index]!;
    child.set(pair?.child, x, -topY, size);
    pivot.set(pair?.pivot, x, -(topY + size), size);
    bridge.visible = !!pair && pair.child === pair.pivot;
    if (pair && bridge.visible) {
      bridge.material = shared().bodyMaterials[pair.pivot % NUM_COLORS]!;
      bridge.position.set(x, -(topY + size / 2), 0);
      bridge.scale.set(BRIDGE_R * size, size, BRIDGE_R * size);
    }
  }
}

class PreviewSlot {
  readonly group = new Group();
  private readonly body: Mesh;

  constructor(s: NonNullable<typeof sharedGeometry>) {
    this.body = new Mesh(s.sphere, s.bodyMaterials[0]!);
    this.body.scale.set(BLOB_R * 0.96, BLOB_R * 0.94, BLOB_R * 0.9);
    this.group.add(this.body);
    for (const side of [-0.23, 0.23]) {
      const eye = new Mesh(s.sphere, s.eyeMaterial);
      eye.scale.set(BLOB_R * 0.1, BLOB_R * 0.16, BLOB_R * 0.08);
      eye.position.set(side * BLOB_R, -0.08 * BLOB_R, BLOB_R * 0.82);
      this.group.add(eye);
    }
    const shine = new Mesh(s.sphere, s.shineMaterial);
    shine.scale.set(BLOB_R * 0.2, BLOB_R * 0.13, BLOB_R * 0.06);
    shine.position.set(-0.34 * BLOB_R, 0.38 * BLOB_R, BLOB_R * 0.86);
    shine.rotation.z = 0.5;
    this.group.add(shine);
    this.group.visible = false;
  }

  set(color: number | undefined, x: number, y: number, size: number): void {
    this.group.visible = color !== undefined;
    if (color === undefined) return;
    this.body.material = shared().bodyMaterials[color % NUM_COLORS]!;
    this.group.position.set(x, y, 0);
    this.group.scale.setScalar(size);
  }
}

export function isWebGLAvailable(): boolean {
  try {
    const probe = document.createElement('canvas');
    return !!(probe.getContext('webgl2') || probe.getContext('webgl'));
  } catch {
    return false;
  }
}
