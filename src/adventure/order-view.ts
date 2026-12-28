// 指示の見せ方：範囲の枠、現場に積んだ山、まわりの地図
import * as THREE from 'three';
import type { Vec3 } from '@et/sim/cubesphere';
import { groundRadius } from '../terrain/node';
import type { WorldTerrain } from '../terrain/terrain';
import { comb, unit } from '../terrain/vec';
import type { Frame3 } from './dig';
import type { Foreman } from './orders';

export class OrderView {
  readonly group = new THREE.Group(); private l = new Map<number, { line: THREE.LineLoop; heap: THREE.Group; at: Vec3; top: Vec3; key: string }>();
  constructor(private T: WorldTerrain, private F: Foreman) {}
  update(rel: (v: Vec3) => THREE.Vector3, me: Vec3, frame: number) {
    const R = this.T.R, far = (d: Vec3) => Math.hypot(...comb([d, 1], [me, -1])) * R; if (frame % 30 === 4) for (const [id, v] of this.l) if (!this.F.list.some(o => o.id === id)) { this.group.remove(v.line, v.heap); v.line.geometry.dispose(); this.l.delete(id); }
    for (const o of this.F.list) {
      const K = this.F.frame(o); if (far(K.at) > 250) { const v = this.l.get(o.id); if (v) v.line.visible = v.heap.visible = false; continue; } let v = this.l.get(o.id); const n = Object.values(o.pile).reduce((a, x) => a + x, 0), key = `${o.state}|${Math.min(6, Math.ceil(n / 10))}|${Math.floor(frame / 90)}`;
      if (!v) { const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(32 * 3), 3)), line = new THREE.LineLoop(g, new THREE.LineBasicMaterial({ transparent: true, depthTest: false, fog: false })); line.frustumCulled = false; line.renderOrder = 2; this.l.set(o.id, v = { line, heap: new THREE.Group(), at: K.at, top: K.at, key: '' }); this.group.add(line, v.heap); }
      if (v.key !== key) {
        v.key = key; v.at = comb([K.at, groundRadius(this.T, K.at).r]); const a = v.line.geometry.attributes.position as THREE.BufferAttribute; for (let k = 0; k < 32; k++) { const s = k >> 3, u = (k % 8) / 4 - 1, [x, z] = [[u, -1], [1, u], [-u, 1], [-1, -u]][s], d = unit(comb([K.at, 1], [K.x, x * o.w / R], [K.z, z * o.h / R])); a.setXYZ(k, ...comb([d, groundRadius(this.T, d).r + 0.08], [v.at, -1])); } a.needsUpdate = true; const m = v.line.material as THREE.LineBasicMaterial; m.color.set(o.state === 'on' ? '#7de0ff' : '#c9d2ea'); m.opacity = o.state === 'on' ? 0.9 : 0.5;
        const h = this.F.heap(o); v.top = comb([h, groundRadius(this.T, h).r]); v.heap.clear(); if (n) { const k = 0.35 + Math.min(1, n / 60) * 0.7, wood = (o.pile.log ?? 0) > 0, earth = Object.keys(o.pile).some(i => ['soil', 'sand', 'clay', 'stone'].includes(i)); if (earth || !wood) { const c = new THREE.Mesh(HEAP, SOIL); c.scale.setScalar(k * 1.3); v.heap.add(c); } if (wood) for (let i = 0; i < Math.min(9, o.pile.log); i++) { const c = new THREE.Mesh(LOG, BARK), r = i < 4 ? 0 : i < 7 ? 1 : 2; c.position.set((i - [0, 4, 7][r]) * 0.36 - 0.54 + r * 0.18 + (earth ? 1.6 : 0), 0.17 + r * 0.3, 0); v.heap.add(c); } v.heap.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...h)); }
      }
      v.line.visible = o.state !== 'done'; v.line.position.copy(rel(v.at)); v.heap.visible = n > 0; v.heap.position.copy(rel(v.top));
    }
  }
  dispose() { for (const v of this.l.values()) { v.line.geometry.dispose(); (v.line.material as THREE.Material).dispose(); } this.l.clear(); this.group.clear(); }
}
const HEAP = new THREE.ConeGeometry(0.8, 0.8, 8).translate(0, 0.36, 0), SOIL = new THREE.MeshLambertMaterial({ color: '#8a6440', flatShading: true }), LOG = new THREE.CylinderGeometry(0.17, 0.17, 2.6, 7).rotateX(Math.PI / 2), BARK = new THREE.MeshLambertMaterial({ color: '#7a5638', flatShading: true });

export interface MapDot { at: Vec3; icon?: string; color?: string; r?: number }
export interface MapBox { at: Frame3; w: number; h: number; color: string; fill?: string }
/** 上から見たまわりの地図。奥が上。span：はしからはしまで [m] */
export class LocalMap {
  private land: HTMLCanvasElement | null = null; private key = '';
  constructor(private T: WorldTerrain, private F: Frame3, public span: number) {}
  /** 画面の割合（0〜1）から場所へ */ at(u: number, v: number): Vec3 { return unit(comb([this.F.at, 1], [this.F.x, (u - 0.5) * this.span / this.T.R], [this.F.z, (0.5 - v) * this.span / this.T.R])); }
  xy(d: Vec3): [number, number] { const q = comb([d, this.T.R], [this.F.at, -this.T.R]), dot = (a: Vec3) => q[0] * a[0] + q[1] * a[1] + q[2] * a[2]; return [0.5 + dot(this.F.x) / this.span, 0.5 - dot(this.F.z) / this.span]; }
  draw(c: HTMLCanvasElement, boxes: MapBox[], dots: MapDot[], ground = true) {
    const N = 44, g = c.getContext('2d')!, S = c.width; if (this.key !== `${this.span}`) {
      this.key = `${this.span}`; const m = this.land = document.createElement('canvas'); m.width = m.height = N; const x = m.getContext('2d')!, img = x.createImageData(N, N), H = new Float32Array(N * N), W = new Uint8Array(N * N), B = new Uint8Array(N * N); let lo = Infinity, hi = -Infinity;
      for (let k = 0; k < N * N; k++) { const d = this.at((k % N + 0.5) / N, ((k / N | 0) + 0.5) / N), r = groundRadius(this.T, d); H[k] = r.r; W[k] = +(r.water !== null); B[k] = +!!this.T.edit?.at(d)?.touched; if (!W[k]) { lo = Math.min(lo, r.r); hi = Math.max(hi, r.r); } }
      for (let k = 0; k < N * N; k++) { const t = (H[k] - lo) / Math.max(2, hi - lo), s = k % N ? (H[k] - H[k - 1]) / (this.span / N) * 90 : 0, col = W[k] ? [74, 146, 210] : B[k] ? [168, 128, 88] : [86 + 60 * t, 150 + 40 * t, 74 + 30 * t]; for (let q = 0; q < 3; q++) img.data[k * 4 + q] = Math.max(0, Math.min(255, col[q] + (W[k] ? 0 : s))); img.data[k * 4 + 3] = 255; } x.putImageData(img, 0, 0);
    }
    g.imageSmoothingEnabled = true; if (ground) g.drawImage(this.land!, 0, 0, S, S); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = S / 110;
    for (const b of boxes) { const p = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => this.xy(unit(comb([b.at.at, 1], [b.at.x, x * b.w / this.T.R], [b.at.z, z * b.h / this.T.R])))); g.beginPath(); p.forEach(([x, y], i) => i ? g.lineTo(x * S, y * S) : g.moveTo(x * S, y * S)); g.closePath(); if (b.fill) { g.fillStyle = b.fill; g.fill(); } g.strokeStyle = b.color; g.stroke(); }
    for (const d of dots) { const [x, y] = this.xy(d.at); if (x < 0 || y < 0 || x > 1 || y > 1) continue; if (d.icon) { g.font = `${S / 17}px system-ui`; g.fillText(d.icon, x * S, y * S); } else { g.fillStyle = d.color!; g.beginPath(); g.arc(x * S, y * S, (d.r ?? 3) * S / 300, 0, 7); g.fill(); } }
  }
}
