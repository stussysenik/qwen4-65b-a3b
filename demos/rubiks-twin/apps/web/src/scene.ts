// three.js scene for any NxN cube: one mesh per cubie, stickers recolored from
// the engine state after every move, and a pivot group for layer animation.

import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { Cube, createCube, faceletAtN, FACE_NORMALS, type Move, type StateN } from "@rubiks/engine";

// Sticker palette indexed by facelet color (U R F D L B). Mutable per scene:
// setColors swaps it without rebuilding geometry.
export const DEFAULT_STICKER: readonly number[] = [0xf2f2f2, 0xd94f4f, 0x4fae5f, 0xf2d94f, 0xe8823a, 0x4f7fd9];
const DARK = 0x121212;

// BoxGeometry material order: +x, -x, +y, -y, +z, -z.
const SIDE_NORMALS: ReadonlyArray<readonly [number, number, number]> = [
  [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
];

const AXIS_NAME = ["x", "y", "z"] as const;

interface Cubie {
  mesh: THREE.Mesh;
  mats: THREE.MeshLambertMaterial[];
  grid: [number, number, number];
}

export class CubeScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private root = new THREE.Group();
  private pivot = new THREE.Group();
  private cubies: Cubie[] = [];
  private palette = new Map<number, THREE.MeshLambertMaterial>();
  private sticker: number[] = [...DEFAULT_STICKER];
  private geometry = new THREE.BoxGeometry(0.96, 0.96, 0.96);
  private observer: ResizeObserver;
  private generation = 0;
  private disposed = false;
  n = 3;
  private cube = new Cube(3);
  private state: StateN = createCube(3);

  constructor(private container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    container.appendChild(this.renderer.domElement);
    this.scene.background = new THREE.Color(0x0d0f12);

    this.camera = new THREE.PerspectiveCamera(40, container.clientWidth / Math.max(1, container.clientHeight), 0.1, 200);
    this.camera.position.set(5.2, 4.6, 6.2);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.enablePan = false;
    this.controls.minDistance = 3;
    this.controls.maxDistance = 40;

    this.scene.add(new THREE.AmbientLight(0xffffff, 1.4));
    const key = new THREE.DirectionalLight(0xffffff, 1.6);
    key.position.set(6, 10, 8);
    const fill = new THREE.DirectionalLight(0xffffff, 0.6);
    fill.position.set(-8, -4, -6);
    this.scene.add(key, fill);

    this.scene.add(this.root);
    this.root.add(this.pivot);

    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(container);

    this.renderer.setAnimationLoop(() => {
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
    });

    this.build(3, this.state);
  }

  private mat(color: number): THREE.MeshLambertMaterial {
    let m = this.palette.get(color);
    if (!m) {
      m = new THREE.MeshLambertMaterial({ color });
      this.palette.set(color, m);
    }
    return m;
  }

  // Recolor every sticker in place. Cached materials are per color, so the
  // cache is disposed first or old swatches would survive the swap.
  setColors(colors: readonly number[]): void {
    this.sticker = colors.slice(0, 6);
    for (const m of this.palette.values()) m.dispose();
    this.palette.clear();
    this.setStickers(this.state);
  }

  build(n: number, state: StateN): void {
    this.generation++;
    this.pivot.clear();
    this.pivot.rotation.set(0, 0, 0);
    for (const c of this.cubies) this.root.remove(c.mesh);
    this.cubies = [];
    this.n = n;
    this.cube = new Cube(n);
    this.state = state;
    const h = (n - 1) / 2;
    for (let ix = 0; ix < n; ix++) {
      for (let iy = 0; iy < n; iy++) {
        for (let iz = 0; iz < n; iz++) {
          if ((ix === 0 || ix === n - 1) && (iy === 0 || iy === n - 1) && (iz === 0 || iz === n - 1)) continue;
          if (ix > 0 && ix < n - 1 && iy > 0 && iy < n - 1 && iz > 0 && iz < n - 1) continue;
          const mats = SIDE_NORMALS.map(() => this.mat(DARK));
          const mesh = new THREE.Mesh(this.geometry, mats);
          mesh.position.set(ix - h, iy - h, iz - h);
          this.root.add(mesh);
          this.cubies.push({ mesh, mats, grid: [ix, iy, iz] });
        }
      }
    }
    this.setStickers(state);
    const dist = n * 1.9 + 2.4;
    this.camera.position.set(dist * 0.66, dist * 0.58, dist * 0.78);
    this.controls.target.set(0, 0, 0);
  }

  setStickers(state: StateN): void {
    this.state = state;
    const n = this.n;
    const h = (n - 1) / 2;
    for (const c of this.cubies) {
      const w = [c.grid[0] - h, c.grid[1] - h, c.grid[2] - h];
      for (let s = 0; s < 6; s++) {
        const nrm = SIDE_NORMALS[s];
        const axis = nrm[0] !== 0 ? 0 : nrm[1] !== 0 ? 1 : 2;
        const outer = w[axis] === nrm[axis] * h;
        c.mats[s] = outer
          ? this.mat(this.sticker[state[faceletAtN(w[0], w[1], w[2], nrm[0], nrm[1], nrm[2], n)]] ?? DARK)
          : this.mat(DARK);
      }
    }
  }

  // Rotate the turned layers visually. The caller owns the logical state and
  // recolors afterwards, so this is purely cosmetic; the angle sign is the
  // right-hand rotation about the outward normal that looks clockwise from
  // outside the face: -90 deg per clockwise quarter.
  animate(move: Move, durationMs: number): Promise<void> {
    const gen = this.generation;
    const normal = FACE_NORMALS[move.face];
    const axis = normal[0] !== 0 ? 0 : normal[1] !== 0 ? 1 : 2;
    const h = (this.n - 1) / 2;
    const selected = this.cubies.filter((c) => h - normal[axis] * (c.grid[axis] - h) < move.depth);
    for (const c of selected) this.pivot.add(c.mesh);
    const sign = move.turn === 0 ? 1 : move.turn === 1 ? 2 : -1;
    const angle = -(Math.PI / 2) * sign * normal[axis];
    const axisName = AXIS_NAME[axis];
    return new Promise((resolve) => {
      const t0 = performance.now();
      const step = (now: number) => {
        if (this.disposed || gen !== this.generation) {
          resolve();
          return;
        }
        const t = Math.min(1, (now - t0) / Math.max(1, durationMs));
        const e = t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t);
        this.pivot.rotation.set(0, 0, 0);
        this.pivot.rotation[axisName] = angle * e;
        if (t < 1) {
          requestAnimationFrame(step);
        } else {
          this.pivot.rotation.set(0, 0, 0);
          for (const c of selected) this.root.add(c.mesh);
          resolve();
        }
      };
      requestAnimationFrame(step);
    });
  }

  private resize(): void {
    const w = this.container.clientWidth;
    const hgt = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(w, hgt);
    this.camera.aspect = w / hgt;
    this.camera.updateProjectionMatrix();
  }

  dispose(): void {
    this.disposed = true;
    this.observer.disconnect();
    this.renderer.setAnimationLoop(null);
    this.renderer.dispose();
    this.geometry.dispose();
    for (const m of this.palette.values()) m.dispose();
    this.renderer.domElement.remove();
  }
}
