// 沢・小川・池・滝の水面と、水ぎわの石・葦・流木・しぶき。形は terrain/streams.ts と同じ道すじから作るので、地面とずれない
import * as THREE from 'three';
import type { Vec3 } from '@et/sim/cubesphere';
import { groundRadius } from '../terrain/node';
import type { WorldTerrain } from '../terrain/terrain';
import type { Piece, Pond } from '../terrain/streams';
import { comb, cross, dot, unit } from '../terrain/vec';

/** 水面を出す広さ、石や葦を出す広さ、作り直すまでに歩く距離 [m] */
const MOVE = 60, ROCKS = 700, REEDS = 800, LOGS = 40, DROPS = 120;
const rnd = (a: number, b: number) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
const hashOf = (s: string) => { let h = 7; for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0; return Math.abs(h % 100000); };
const COLS = [-1, -0.62, 0, 0.62, 1];

export class StreamView {
  readonly group = new THREE.Group(); private at: Vec3 = [0, 0, 0]; private done = ''; /** 水面を出す広さ、石や葦を出す広さ [m]、しぶきの量 0〜1 */ private far = { stream: 620, bank: 150, bits: 1 };
  setFar(f: { stream: number; bank: number; bits: number }) { const o = this.far; if (o.stream === f.stream && o.bank === f.bank && o.bits === f.bits) return; this.far = { stream: f.stream, bank: f.bank, bits: f.bits }; this.done = this.done && ' '; this.stale = true; }
  private stale = false;
  private mesh: THREE.Mesh | null = null; private time = { value: 0 }; private light = { value: 1 };
  private mat: THREE.MeshLambertMaterial; private rocks: THREE.InstancedMesh; private reeds: THREE.InstancedMesh; private logs: THREE.InstancedMesh; private foam: THREE.InstancedMesh; private drops: THREE.Points; private falls: { top: Vec3; low: Vec3; side: Vec3; w: number }[] = []; private want: Vec3 | null = null; private deco = false;
  /** 近くの流れ（釣りと地図も使う） */ near: { pieces: Piece[]; ponds: Pond[] } = { pieces: [], ponds: [] };
  constructor(private T: WorldTerrain) {
    this.mat = new THREE.MeshLambertMaterial({ color: '#ffffff', transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
    this.mat.onBeforeCompile = s => {
      s.uniforms.uT = this.time; s.uniforms.uL = this.light; s.vertexShader = s.vertexShader.replace('void main() {', 'attribute vec4 flow; attribute float wide; varying highp vec4 vFlow; varying float vWide;\nvoid main() {\nvFlow = flow; vWide = wide;');
      // flow：x＝ここまで流れてくる時間、y＝流れの真ん中からの距離、z＝深さ、w＝白さ。x − 今の時刻 で模様を動かすので、速さが変わっても模様がちぎれない
      s.fragmentShader = s.fragmentShader.replace('void main() {', `uniform highp float uT; uniform float uL; varying highp vec4 vFlow; varying float vWide;
highp float h2(highp vec2 p) { p = fract(p * vec2(0.1031, 0.1137)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 17.0); }
float n2(highp vec2 p) { highp vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h2(i), h2(i + vec2(1., 0.)), f.x), mix(h2(i + vec2(0., 1.)), h2(i + vec2(1., 1.)), f.x), f.y); }
void main() {`).replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;').replace('#include <color_fragment>', `highp float t = vFlow.x - uT; float d = clamp(vFlow.z / 1.4, 0., 1.);
float a = n2(vec2(t * 1.15, vFlow.y * 0.75)), b = n2(vec2(t * 2.7 + 9.3, vFlow.y * 1.9 + 4.1)); float w = a * 0.62 + b * 0.38;
vec3 col = mix(vec3(0.30, 0.66, 0.74), vec3(0.03, 0.27, 0.52), smoothstep(0.02, 0.8, d)); col += (floor(w * 5.) / 5. - 0.45) * vec3(0.10, 0.16, 0.18);
float line = smoothstep(0.70, 0.74, w) * (0.20 + 0.5 * vFlow.w), edge = smoothstep(0.62, 0.95, vWide) * smoothstep(0.42, 0.62, b) * 0.5, white = clamp(line + edge + smoothstep(0.62 - vFlow.w * 0.62, 0.78 - vFlow.w * 0.5, w) * step(0.02, vFlow.w) * (0.35 + vFlow.w), 0., 0.96);
float fallen = smoothstep(0.93, 1., vFlow.w), streak = n2(vec2(t * 0.9, vFlow.y * 3.2)) * 0.65 + n2(vec2(t * 2.1, vFlow.y * 7.)) * 0.35; diffuseColor.rgb = mix(col, mix(vec3(0.94, 0.98, 1.), mix(vec3(0.42, 0.70, 0.86), vec3(0.97, 0.99, 1.), smoothstep(0.32, 0.58, streak)), fallen), white); diffuseColor.a = mix(mix(0.42, 0.80, smoothstep(0., 0.75, d)), 0.96, white);`);
    };
    const lam = (c: string) => new THREE.MeshLambertMaterial({ color: c, flatShading: true }), inst = (g: THREE.BufferGeometry, m: THREE.Material, n: number) => { const o = new THREE.InstancedMesh(g, m, n); o.count = 0; o.frustumCulled = false; o.setColorAt(0, new THREE.Color()); this.group.add(o); return o; };
    this.rocks = inst(new THREE.IcosahedronGeometry(1, 0), lam('#ffffff'), ROCKS); this.reeds = inst(reed(), new THREE.MeshLambertMaterial({ color: '#ffffff', side: THREE.DoubleSide, flatShading: true }), REEDS); this.logs = inst(new THREE.CylinderGeometry(0.11, 0.17, 2.6, 6).rotateZ(Math.PI / 2), lam('#8a7458'), LOGS);
    this.foam = inst(new THREE.RingGeometry(0.8, 1.35, 11).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: '#f4fbff', transparent: true, opacity: 0.5, depthWrite: false }), 160); this.foam.renderOrder = 2;
    this.drops = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(DROPS * 3), 3)), new THREE.PointsMaterial({ color: '#f4fbff', size: 0.11, transparent: true, opacity: 0.65, depthWrite: false })); this.drops.frustumCulled = false; this.drops.visible = false; this.drops.renderOrder = 2; this.group.add(this.drops);
  }
  /** foot：主人公の位置（地球の中心から）。seen：地上を見ているか */
  update(foot: Vec3, dt: number, seen: boolean) {
    const S = this.T.streams; if (!S) return; this.time.value = (this.time.value + dt) % 4096; const me = unit(foot), gap = (a: Vec3, b: Vec3) => Math.hypot(...comb([a, 1], [b, -1])) * this.T.R;
    if (!this.done || this.stale || gap(me, this.at) > MOVE) { if (!this.want || gap(me, this.want) > MOVE / 2) this.want = me; if (S.warm(this.want, this.far.stream, this.done ? 4 : 60)) { this.stale = false; this.build(this.want); this.want = null; this.deco = true; } }
    else if (this.deco) { this.deco = false; this.dress(); }
    if (this.done) { const g = comb([this.at, this.T.R], [foot, -1]); this.group.position.set(...g); } this.group.visible = seen; this.spray(dt, me);
  }
  private build(c: Vec3) {
    const S = this.T.streams!, R = this.T.R, N = this.near = S.within(c, this.far.stream), pos: number[] = [], nor: number[] = [], flow: number[] = [], wide: number[] = [], ix: number[] = []; this.at = c; this.done = c.join();
    const put = (d: Vec3, h: number, x: number, y: number, z: number, w: number, u: number) => { const p = comb([d, R + h], [c, -R]); pos.push(...p); nor.push(...d); flow.push(x, y, z, w); wide.push(u); return pos.length / 3 - 1; };
    const chains = new Map<string, Piece[]>(); for (const p of N.pieces) { const l = chains.get(p.of); if (l) l.push(p); else chains.set(p.of, [p]); }
    this.falls = [];
    for (const [of, l] of chains) {
      let row: number[] | null = null, last: Piece | null = null, time = rnd(hashOf(of), 3) * 50; const side = (p: Piece, d: Vec3) => unit(cross(comb([p.b, 1], [p.a, -1]), d)), steep = (p: Piece) => p.fall ? 1 : Math.max(0, Math.min(0.75, ((p.za - p.zb) / Math.max(1, p.len) - 0.02) * 7));
      const line = (d: Vec3, h: number, half: number, depth: number, white: number, s: Vec3) => COLS.map(u => { const e = Math.abs(u) === 1, r = u * (half + (e ? 2.1 : 0)); return put(unit(comb([d, 1], [s, r / R])), h, time, r, e ? 0 : depth * (1 - Math.abs(u) ** 3), white, Math.abs(r) / (half + 0.4)); }), join = (a: number[], b: number[]) => { for (let k = 0; k + 1 < COLS.length; k++) ix.push(a[k], b[k], a[k + 1], a[k + 1], b[k], b[k + 1]); };
      for (const [k, p] of l.entries()) {
        const mid = last && last.b === p.a, sa = mid ? unit(comb([side(last!, p.a), 1], [side(p, p.a), 1])) : side(p, p.a), nx = l[k + 1], sb = nx && nx.a === p.b ? unit(comb([side(p, p.b), 1], [side(nx, p.b), 1])) : side(p, p.b); if (!mid) row = null; row ??= line(p.a, p.za, p.ha, p.depth, steep(p), sa);
        if (p.fall) { const on = (m: number) => unit(comb([p.a, 1 - m / p.len], [p.b, m / p.len])), lip = p.len + 1.5; time += 0.6; let r = line(on(lip), p.za - 0.06, p.ha, 0.6, 0.8, sb); join(row, r); row = r; const n = 5; for (let q = 1; q <= n; q++) { const t = q / n; time += 0.22; r = line(on(lip + 0.3 + t * 1.6), p.za - 0.06 - (p.za - p.zb - 0.1) * t ** 1.6, p.ha + (p.hb - p.ha) * t, 1, 1, sb); join(row, r); row = r; } // 水は、がけの面より前を落ちる
          this.falls.push({ top: p.a, low: p.b, side: sb, w: p.hb }); time += 0.2; row = line(p.b, p.zb + 0.02, p.hb, p.depth * 2, 0.9, sb); }
        else { time += p.len / p.speed; const w = nx?.fall ? 0.35 : nx ? (steep(p) + steep(nx)) / 2 : steep(p), r = line(p.b, p.zb, p.hb, p.depth, w, sb); join(row, r); row = r; }
        last = p;
      }
    }
    for (const w of N.ponds) { const n = flat1(w.d), e = cross(n, w.d), K = 30, C = put(w.d, w.z + 0.01, 0, 0, w.depth, 0, 0); let a: number[] = []; for (const f of [0.75, 1.0]) { const b = Array.from({ length: K }, (_, k) => { const t = k / K * Math.PI * 2, q = comb([n, Math.cos(t)], [e, Math.sin(t)]); let lo = w.r * 0.5, hi = w.r * 1.45; for (let i = 0; i < 8; i++) { const m = (lo + hi) / 2; if (S.edge(w, unit(comb([w.d, 1], [q, m / R]))) < 0) lo = m; else hi = m; } const r = f < 1 ? lo * f : lo + 2.1; return put(unit(comb([w.d, 1], [q, r / R])), w.z + 0.01, Math.cos(t) * r * 0.22, Math.sin(t) * r * 0.22, f < 1 ? w.depth * 0.8 : 0, 0, f < 1 ? 0 : 1); }); for (let k = 0; k < K; k++) { const m = (k + 1) % K; if (!a.length) ix.push(C, b[k], b[m]); else ix.push(a[k], b[k], a[m], a[m], b[k], b[m]); } a = b; } }
    if (this.mesh) { this.group.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh = null; } if (!ix.length) return;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('flow', new THREE.Float32BufferAttribute(flow, 4)); g.setAttribute('wide', new THREE.Float32BufferAttribute(wide, 1)); g.setIndex(pos.length / 3 > 65000 ? new THREE.Uint32BufferAttribute(ix, 1) : new THREE.Uint16BufferAttribute(ix, 1)); g.computeBoundingSphere(); this.mesh = new THREE.Mesh(g, this.mat); this.mesh.renderOrder = 1; this.group.add(this.mesh);
  }
  /** 川底と岸の石、葦、流木。場所は道すじから決まるので、いつ来ても同じ */
  private dress() {
    const R = this.T.R, c = this.at, m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), col = new THREE.Color(), n = { rock: 0, reed: 0, log: 0, foam: 0 };
    const set = (o: THREE.InstancedMesh, k: number, d: Vec3, h: number, turn: number, s: [number, number, number], color: string | null) => { up.setFromUnitVectors(Y, new THREE.Vector3(...d)); q.setFromAxisAngle(Y, turn).premultiply(up); m.compose(new THREE.Vector3(...comb([d, R + h], [c, -R])), q, new THREE.Vector3(...s)); o.setMatrixAt(k, m); if (color) o.setColorAt(k, col.set(color)); }, floor = (d: Vec3) => groundRadius(this.T, d);
    const greys = ['#8f9299', '#a39a8c', '#7d828c', '#b3a78f'], greens = ['#6f9a44', '#87ab4e', '#5c8a45', '#a8a858'];
    for (const p of this.near.pieces) {
      const M = unit(comb([p.a, 1], [p.b, 1])), far = Math.hypot(...comb([M, 1], [c, -1])) * R; if (far > this.far.bank || p.fall) continue; const id = hashOf(p.of) + Math.round(p.s), ab = comb([p.b, 1], [p.a, -1]), sd = unit(cross(ab, M)), fast = p.speed > 1, spot = (k: number, r: number) => unit(comb([p.a, 1], [ab, rnd(id, k)], [sd, r / R]));
      for (let k = 0; k < (fast ? 7 : 5) && n.rock < ROCKS; k++) { const r = (rnd(id, k + 20) * 2 - 1) * (p.ha + 1.6), d = spot(k, r), g = floor(d), big = fast && k < 2 && Math.abs(r) < p.ha * 0.8, s = big ? 0.35 + 0.45 * rnd(id, k + 40) : 0.08 + 0.2 * rnd(id, k + 40) ** 2; set(this.rocks, n.rock++, d, g.r - R + s * 0.15, rnd(id, k + 60) * 6, [s, s * 0.62, s * (0.8 + 0.4 * rnd(id, k))], greys[Math.floor(rnd(id, k + 80) * 4)]); if (big && g.water !== null && n.foam < 160 && g.water - g.r < s) set(this.foam, n.foam++, d, g.water - R + 0.03, 0, [s * 1.25, 1, s * 1.25], null); }
      if (!fast) for (const e of [-1, 1]) if (rnd(id, e + 90) < 0.42) for (let k = 0; k < 6 && n.reed < REEDS; k++) { const r = e * (p.ha - 0.5 + 1.5 * rnd(id, k + 100 + e * 7)), d = spot(k + 100, r), g = floor(d), s = 0.7 + 0.7 * rnd(id, k + 130); if (g.water !== null && g.water - g.r > 0.55) continue; set(this.reeds, n.reed++, d, g.r - R - 0.05, k * 1.7, [s, s * (0.9 + 0.5 * rnd(id, k + 160)), s], greens[Math.floor(rnd(id, k + 170) * 4)]); }
      if (rnd(id, 200) < 0.05 && n.log < LOGS) { const e = rnd(id, 201) < 0.5 ? -1 : 1, d = spot(202, e * (p.ha + 0.4)), g = floor(d), s = 0.7 + 0.6 * rnd(id, 203); set(this.logs, n.log++, d, g.r - R + 0.1, rnd(id, 204) * 6, [s, s, s], '#ffffff'); }
    }
    for (const w of this.near.ponds) { if (Math.hypot(...comb([w.d, 1], [c, -1])) * R > this.far.bank + w.r) continue; const id = hashOf(w.key), N = flat1(w.d), E = cross(N, w.d); for (let k = 0; k < (w.marsh ? 260 : 110) && n.reed < REEDS; k++) { const a = rnd(id, k) * 6.283, r = w.r * (w.marsh ? 0.35 + 0.75 * rnd(id, k + 300) : 0.9 + 0.2 * rnd(id, k + 300)), d = unit(comb([w.d, 1], [N, Math.cos(a) * r / R], [E, Math.sin(a) * r / R])), g = floor(d); if (g.water !== null && g.water - g.r > 0.6) continue; if (g.water === null && this.T.sample(d).bank > 3) continue; const s = 0.8 + 0.7 * rnd(id, k + 600); set(this.reeds, n.reed++, d, g.r - R - 0.05, k, [s, s * 1.2, s], greens[k % 4]); } }
    for (const [o, k] of [[this.rocks, n.rock], [this.reeds, n.reed], [this.logs, n.log], [this.foam, n.foam]] as const) { o.count = k; o.visible = k > 0; o.instanceMatrix.needsUpdate = true; if (o.instanceColor) o.instanceColor.needsUpdate = true; }
  }
  /** 滝つぼのしぶき */
  private life = Float32Array.from({ length: DROPS }, () => Math.random());
  private spray(dt: number, me: Vec3) {
    const R = this.T.R, l = this.falls.map(f => ({ f, m: Math.hypot(...comb([f.low, 1], [me, -1])) * R })).filter(x => x.m < 70).sort((a, b) => a.m - b.m).slice(0, 4); this.drops.visible = l.length > 0; if (!l.length) return; const a = this.drops.geometry.attributes.position as THREE.BufferAttribute, many = Math.round(DROPS * this.far.bits); this.drops.geometry.setDrawRange(0, many);
    for (let i = 0; i < many; i++) { const f = l[i % l.length].f, t = this.life[i] = (this.life[i] + dt * (0.9 + (i % 7) * 0.09)) % 1, w = (rnd(i, 1) * 2 - 1) * f.w * 0.9, h = Math.sin(t * Math.PI) * (0.5 + rnd(i, 2) * 0.9), out = 3 + t * (0.8 + rnd(i, 3)), go = unit(comb([f.low, 1], [f.top, -1])), g = this.low.get(f) ?? this.level(f), p = comb([f.low, R + g + h], [f.side, w], [go, out], [this.at, -R]); a.setXYZ(i, ...p); } a.needsUpdate = true;
  }
  private low = new WeakMap<object, number>(); private level(f: { low: Vec3 }) { const g = groundRadius(this.T, f.low), v = (g.water ?? g.r) - this.T.R; this.low.set(f, v); return v; }
  /** 変えた家などに合わせて作り直す */ reset() { this.done = ''; }
  dispose() { this.mesh?.geometry.dispose(); this.mat.dispose(); for (const o of [this.rocks, this.reeds, this.logs, this.foam]) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); o.dispose(); } this.drops.geometry.dispose(); (this.drops.material as THREE.Material).dispose(); }
}
const flat1 = (d: Vec3): Vec3 => { const a: Vec3 = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]; return unit(comb([a, 1], [d, -dot(a, d)])); };
/** 葦：細い葉4枚と、穂1つ */
export function reed() { const v: number[] = []; for (let i = 0; i < 4; i++) { const a = i * 1.7, x = Math.cos(a), z = Math.sin(a), h = 1.1 + (i % 3) * 0.22; v.push(-z * 0.035, 0, x * 0.035, z * 0.035, 0, -x * 0.035, x * 0.2, h, z * 0.2); } v.push(-0.03, 1.05, 0, 0.03, 1.05, 0, 0, 1.6, 0.02); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals(); return g; }

