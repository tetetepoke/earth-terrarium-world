// 水の中を泳ぐ魚、浮きと糸、波紋。魚は水のある所だけを動く
import * as THREE from 'three';
import type { Vec3 } from '@et/sim/cubesphere';
import type { FaunaSource } from '@et/render/ground-fauna';
import { groundRadius } from '../terrain/node';
import type { WorldTerrain } from '../terrain/terrain';
import { comb, cross, flat, unit } from '../terrain/vec';
import { fishAt, lengthOf, weigh, type FishDef, type Near, type Water } from './fish';

const MAX = 9, FAR = 46, LEAST = 0.32;
export interface Spotted { water: Water; depth: number; /** 水面と底の、地球の中心からの距離 */ top: number; bed: number }
/** その場所の水。無ければ null */
export function waterAt(T: WorldTerrain, d: Vec3): Spotted | null { const g = groundRadius(T, d); if (g.water === null) return null; const s = T.sample(d), depth = g.water - g.r; return depth < 0.05 ? null : { water: s.kind === 'land' ? 'pond' : s.kind === 'sea' ? 'sea' : s.kind === 'river' ? 'river' : s.small ? 'pond' : 'lake', depth, top: g.water, bed: g.r }; }
/** 減った数を数える広さ。約60 m 四方 */
export const zoneOf = (T: WorldTerrain, d: Vec3) => d.map(v => Math.round(v * T.R / 60)).join('/');
interface Swimmer { key: string; def: FishDef; kg: number; cm: number; water: Water; zone: string; d: Vec3; h: Vec3; r: number; goal: number; turn: number; scared: number; look: number; obj: THREE.Group | null; time: { value: number }; dead: boolean; lure: Vec3 | null; held: Vec3 | null; /** 釣り上げた魚の、頭の向き */ axis: Vec3 | null; w: Spotted }

export class FishView {
  readonly group = new THREE.Group(); all: Swimmer[] = []; private n = 0; private frames = 0; private float = new THREE.Group(); private rings: { m: THREE.Mesh; t: number; at: Vec3; big: number }[] = []; private line: THREE.Line; private aim: THREE.Mesh; private ripples: THREE.BufferGeometry;
  constructor(private T: WorldTerrain, private source: FaunaSource, private climate: (d: Vec3) => { tempC: number; height: number }, private room: (zone: string, w: Water) => number, private rnd: () => number = Math.random) {
    const mat = (c: string) => new THREE.MeshLambertMaterial({ color: c }), ball = new THREE.SphereGeometry(0.1, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2); this.float.add(new THREE.Mesh(ball, mat('#ff4d3d')), new THREE.Mesh(ball.clone().rotateX(Math.PI), mat('#fff6e0')), new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.24, 5).translate(0, 0.16, 0), mat('#fff6e0'))); this.float.visible = false;
    this.line = new THREE.Line(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(13 * 3), 3)), new THREE.LineBasicMaterial({ color: '#fffbe8', transparent: true, opacity: 0.85 })); this.line.frustumCulled = false; this.line.visible = false;
    this.ripples = new THREE.RingGeometry(0.82, 1, 20).rotateX(-Math.PI / 2); this.aim = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.42, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffd34a', transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide })); this.aim.visible = false; this.aim.renderOrder = 3; this.group.add(this.float, this.line, this.aim);
  }
  private gap(a: Vec3, b: Vec3) { return Math.hypot(...comb([a, 1], [b, -1])) * this.T.R; }
  /** 近くの水のある所を1つ選んで、そこにすむ魚を置く */
  private spawn(me: Vec3, first: boolean) {
    const T = this.T, R = T.R, u = this.rnd, near = T.streams?.within(me, 36), ps = near?.pieces.filter(p => !p.fall && p.depth > 0.5) ?? []; let d: Vec3;
    if (ps.length && u() < 0.7) { const p = ps[Math.floor(u() * ps.length)], t = u(), c = unit(comb([p.a, 1 - t], [p.b, t])), side = unit(cross(comb([p.b, 1], [p.a, -1]), c)); d = unit(comb([c, 1], [side, (u() - 0.5) * p.ha / R])); }
    else { const n = flat([0.3, 1, 0.2], me), a = u() * Math.PI * 2, r = 5 + u() * 34; d = unit(comb([me, 1], [n, Math.cos(a) * r / R], [cross(n, me), Math.sin(a) * r / R])); }
    const m = this.gap(d, me); if (m > FAR || m < (first ? 3 : 9)) return; const w = waterAt(T, d); if (!w || w.depth < 0.42) return; const zone = zoneOf(T, d), here = this.all.filter(f => f.zone === zone).length; if (here >= this.room(zone, w.water)) return; if (T.pools && T.sample(d).kind === 'land' && here >= T.pools.roomAt(d)) return; // 作った池：川とつながり、広くて深いほど、多くすむ
    const l = fishAt({ water: w.water, depth: w.depth, ...this.climate(d) }); if (!l.length) return; const def = l[Math.floor(u() * l.length)]; let kg = weigh(def, u(), u()); const most = w.depth * 95; if (lengthOf(def, kg) > most) kg *= (most / lengthOf(def, kg)) ** 3; // 浅い所には、大きな魚はいない
    const h = flat([u() - 0.5, u() - 0.5, u() - 0.5], d), o: Swimmer = { key: `f${this.n++}`, def, kg, cm: lengthOf(def, kg), water: w.water, zone, d, h, r: w.top, goal: 0.2, turn: u() * 3, scared: 0, look: 0, obj: null, time: { value: u() * 9 }, dead: false, lure: null, held: null, axis: null, w }; o.r = this.level(o, w); this.all.push(o);
    void this.source.model(def.id).then(m => { if (o.dead) return; o.obj = this.dress(m, o); this.group.add(o.obj); }).catch(e => console.warn('魚の模型を読めませんでした', def.id, e));
  }
  private level(o: Swimmer, w: Spotted) { const lo = w.bed + 0.1, hi = w.top - 0.2; return hi <= lo ? (lo + w.top) / 2 : hi - (hi - lo) * Math.min(1, o.def.deep) * 0.9; }
  /** 図鑑の形のまま、体を左右にくねらせて泳がせる */
  private dress(src: THREE.Object3D, o: Swimmer) {
    const m = src.clone(), box = new THREE.Box3().setFromObject(m), size = box.getSize(new THREE.Vector3()), long = Math.max(size.z, size.x * 0.6, 0.01), k = Math.max(LEAST, o.cm / 100) / long, g = new THREE.Group(); m.updateMatrixWorld(true); const inv = m.matrixWorld.clone().invert();
    m.traverse(q => { const e = q as THREE.Mesh; if (!e.isMesh) return; e.frustumCulled = false; e.renderOrder = 2; const to = inv.clone().multiply(e.matrixWorld), back = to.clone().invert(), one = (a: THREE.Material) => { const c = a.clone(); c.onBeforeCompile = s => { s.uniforms.uT = o.time; s.uniforms.uTo = { value: to }; s.uniforms.uBack = { value: back }; s.uniforms.uZ = { value: new THREE.Vector2(box.max.z, long) }; s.vertexShader = s.vertexShader.replace('void main() {', 'uniform float uT; uniform mat4 uTo; uniform mat4 uBack; uniform vec2 uZ;\nvoid main() {').replace('#include <begin_vertex>', '#include <begin_vertex>\nvec4 sw = uTo * vec4(transformed, 1.); float sb = clamp((uZ.x - sw.z) / uZ.y, 0., 1.); sw.x += sin(uT - sb * 4.2) * uZ.y * (0.015 + 0.11 * sb * sb); transformed = (uBack * sw).xyz;'); }; c.customProgramCacheKey = () => 'swim'; c.transparent = true; c.opacity = 0.66; return c; }; e.material = Array.isArray(e.material) ? e.material.map(one) : one(e.material); });
    m.position.y = -(box.min.y + box.max.y) / 2; g.add(m); g.scale.setScalar(k); return g;
  }
  private drop(o: Swimmer) { o.dead = true; if (o.obj) { this.group.remove(o.obj); o.obj.traverse(q => { const m = (q as THREE.Mesh).material; if (m) for (const x of Array.isArray(m) ? m : [m]) x.dispose(); }); } }
  /** 釣った・逃げた魚を消す */
  remove(key: string) { const o = this.all.find(f => f.key === key); if (o) { this.drop(o); this.all.splice(this.all.indexOf(o), 1); } }
  scare(at: Vec3, r: number) { for (const o of this.all) if (this.gap(o.d, at) < r) this.flee(o, at); }
  private flee(o: Swimmer, from: Vec3) { o.scared = 2.2; o.lure = null; const v = comb([o.d, 1], [from, -1]); if (Math.hypot(...v) > 1e-9) o.h = flat(v, o.d); }
  /** 浮きの近くの魚 */
  near(at: Vec3): Near[] { return this.all.filter(o => o.scared <= 0 && !o.held).map(o => ({ key: o.key, def: o.def, kg: o.kg, gap: Math.max(0, this.gap(o.d, at) - o.cm / 200) })).filter(n => n.gap < 10); }
  lure(key: string | null, at: Vec3 | null) { for (const o of this.all) o.lure = o.key === key ? at : null; }
  /** えさのにおいで、少しずつ近くへ来る */
  smell(at: Vec3, dt: number) { for (const o of this.all) { const g = this.gap(o.d, at); if (o.lure || o.held || o.scared > 0 || g < 3 || g > 30) continue; o.h = flat(comb([o.h, 1], [flat(comb([at, 1], [o.d, -1]), o.d), dt * 2.6]), o.d); o.goal = Math.max(o.goal, 0.8); } }
  get(key: string) { return this.all.find(o => o.key === key); }
  /** 泳がせる。quiet：しゃがんでいる・じっとしている */
  update(me: Vec3, dt: number, quiet: boolean, swim: boolean) {
    this.frames++; const T = this.T, R = T.R; for (const o of [...this.all]) if (this.gap(o.d, me) > FAR * 1.4) this.remove(o.key);
    const start = this.frames < 40; if (this.all.length < MAX && (start || this.frames % 12 === 0)) for (let k = 0; k < 2; k++) this.spawn(me, start); if (!dt) return;
    for (const o of this.all) {
      if (o.held) continue; const far = this.gap(o.d, me); if (o.scared > 0) o.scared -= dt; else if (!o.lure && far < (swim ? 5 : quiet ? 1 : 2.6)) this.flee(o, me);
      let v: number; const c = o.water === 'river' ? T.streams?.current(o.d) : null;
      if (o.lure) { const to = comb([o.lure, 1], [o.d, -1]), g = Math.hypot(...to) * R; if (g > 0.02) o.h = flat(comb([o.h, 1], [flat(to, o.d), dt * 5]), o.d); v = Math.min(o.def.speed, g * 1.2); }
      else { o.turn -= dt; if (o.turn <= 0) { o.turn = 1.2 + this.rnd() * 4; o.goal = o.scared > 0 ? 1 : this.rnd() < 0.35 ? 0.05 : 0.25 + this.rnd() * 0.5; const a = (this.rnd() - 0.5) * 1.8; o.h = unit(comb([o.h, Math.cos(a)], [cross(o.h, o.d), Math.sin(a)])); } if (c && o.scared <= 0) o.h = flat(comb([o.h, 1], [c.dir, -dt * 1.6]), o.d); v = o.scared > 0 ? o.def.speed * 3 : o.def.speed * o.goal * (c && o.goal < 0.8 ? 0.35 : 1); } // 川の魚は、上流を向いて泳ぐ
      const to = unit(comb([o.d, 1], [o.h, v * dt / R])); o.look -= dt; if (o.look <= 0 || o.lure) { o.look = 0.2; const w = waterAt(T, unit(comb([to, 1], [o.h, 0.5 / R]))); if (w && w.depth > (o.lure ? 0.14 : 0.3)) { o.w = w; o.d = to; } else if (o.lure) { /* 浅くて近づけない */ } else { const a = (this.rnd() < 0.5 ? 1 : -1) * (1.6 + this.rnd()); o.h = unit(comb([o.h, Math.cos(a)], [cross(o.h, o.d), Math.sin(a)])); o.look = 0; o.turn = Math.max(o.turn, 0.8); } } else o.d = to;
      o.h = flat(o.h, o.d); o.r += (this.level(o, o.w) - o.r) * Math.min(1, dt * 2); o.time.value += dt * (3 + v * 9);
    }
  }
  /** 浮きの近くの波紋 */
  ring(at: Vec3, big = 1) { if (this.rings.length > 6) return; const m = new THREE.Mesh(this.ripples, new THREE.MeshBasicMaterial({ color: '#f4fbff', transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide })); m.renderOrder = 3; this.group.add(m); this.rings.push({ m, t: 0, at, big }); }
  /** 絵にする。rel：画面の中の位置。float：浮きの場所（水面）、sink：沈み 0〜1、tip：竿の先、aim：投げる先の印、slack：糸のたるみ [m] */
  draw(rel: (v: Vec3) => THREE.Vector3, dt: number, o: { float: Vec3 | null; sink: number; tip: THREE.Vector3 | null; aim: Vec3 | null; slack: number; clock: number }) {
    const M = new THREE.Matrix4(), V = (v: Vec3) => new THREE.Vector3(...v), up = (at: Vec3) => new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), V(unit(at)));
    for (const f of this.all) if (f.obj) { if (f.held) f.obj.traverse(q => { const m = (q as THREE.Mesh).material as THREE.Material; if (m && 'opacity' in m) m.opacity = 1; }); const at = f.held ?? comb([f.d, f.r]), y = f.d, z = f.axis ?? f.h; f.obj.position.copy(rel(at)); if (f.held) { f.obj.quaternion.setFromRotationMatrix(M.makeBasis(V(unit(cross(y, z))), V(y), V(flat(z, y)))); f.time.value += dt * 14; } else f.obj.quaternion.setFromRotationMatrix(M.makeBasis(V(cross(f.d, f.h)), V(f.d), V(f.h))); }
    this.float.visible = !!o.float; if (o.float) { const u = unit(o.float), h = Math.hypot(...o.float); this.float.position.copy(rel(comb([u, h + Math.sin(o.clock * 2.3) * 0.02 - o.sink * 0.42]))); this.float.quaternion.copy(up(o.float)); this.float.scale.setScalar(Math.max(1, this.float.position.length() / 7)); }
    this.line.visible = !!o.float && !!o.tip; if (o.float && o.tip) { const a = this.line.geometry.getAttribute('position') as THREE.BufferAttribute, b = this.float.position, u = V(unit(o.float)); for (let k = 0; k <= 12; k++) { const t = k / 12, p = o.tip.clone().lerp(b, t).addScaledVector(u, -4 * o.slack * t * (1 - t)); a.setXYZ(k, p.x, p.y, p.z); } a.needsUpdate = true; }
    this.aim.visible = !!o.aim; if (o.aim) { this.aim.position.copy(rel(comb([o.aim, 1], [unit(o.aim), 0.05]))); this.aim.quaternion.copy(up(o.aim)); this.aim.scale.setScalar(1 + Math.sin(o.clock * 4) * 0.08); }
    for (const r of [...this.rings]) { r.t += dt; const k = r.t / 1.1; if (k >= 1) { this.group.remove(r.m); (r.m.material as THREE.Material).dispose(); this.rings.splice(this.rings.indexOf(r), 1); continue; } r.m.position.copy(rel(comb([r.at, 1], [unit(r.at), 0.03]))); r.m.quaternion.copy(up(r.at)); r.m.scale.setScalar(0.12 + k * 0.9 * r.big); (r.m.material as THREE.MeshBasicMaterial).opacity = 0.8 * (1 - k); }
  }
  dispose() { for (const o of this.all) this.drop(o); this.all = []; }
}
