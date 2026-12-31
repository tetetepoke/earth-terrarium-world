// 働く姿：のこぎりのおがくず、金床の火花、炉とかまどの煙、回るろくろ、動く織機。近くの人の仕事だけを描く。
// 粒は全部で 120 までの1つの点の集まりにして、描く回数を増やさない
import * as THREE from 'three';
import type { Vec3 } from '@et/sim/cubesphere';
import { comb, cross, unit } from '../terrain/vec';

/** 仕事の手つき。音と、出る粒を決める */
export type Craft = 'saw' | 'clang' | 'chisel' | 'potter' | 'loom' | 'stove' | 'kiln' | 'grind' | 'knock';
export interface Worker { key: string; craft: Craft; /** 手もとの場所（地球の中心から） */ at: Vec3; /** 働いている設備 */ house: number | null }
export const SEE_WORK = 45, MAX_BITS = 120;
const LOOK: Record<'spark' | 'dust' | 'smoke' | 'chip' | 'steam', { c: number; size: number; life: number; up: number; out: number; fall: number; a: number }> = {
  spark: { c: 0xffc04a, size: 0.07, life: 0.55, up: 2.2, out: 2.4, fall: 7, a: 1 }, dust: { c: 0xe6c58c, size: 0.07, life: 0.8, up: 0.5, out: 0.7, fall: 2.6, a: 0.9 }, chip: { c: 0xb9bcc4, size: 0.08, life: 0.6, up: 1.6, out: 1.5, fall: 7, a: 1 }, smoke: { c: 0xd9dce2, size: 0.55, life: 3.4, up: 1.1, out: 0.16, fall: -0.1, a: 0.4 }, steam: { c: 0xffffff, size: 0.28, life: 1.6, up: 0.7, out: 0.12, fall: -0.1, a: 0.35 } };
type Kind = keyof typeof LOOK;
interface Bit { k: Kind; at: Vec3; up: Vec3; v: Vec3; age: number }
const FROM: Partial<Record<Craft, { k: Kind; every: number; n: number; h: number }>> = { saw: { k: 'dust', every: 0.12, n: 2, h: 0.85 }, clang: { k: 'spark', every: 0.95, n: 9, h: 0.72 }, chisel: { k: 'chip', every: 0.95, n: 5, h: 0.75 }, stove: { k: 'steam', every: 0.5, n: 1, h: 1 }, grind: { k: 'dust', every: 0.4, n: 1, h: 0.8 }, knock: { k: 'dust', every: 0.95, n: 2, h: 0.9 } };
export class WorkView {
  readonly points: THREE.Points; private bits: Bit[] = []; private due = new Map<string, number>(); private pos = new Float32Array(MAX_BITS * 3); private col = new Float32Array(MAX_BITS * 4); private size = new Float32Array(MAX_BITS); /** 煙の出ている炉やかまど：いつまで */ readonly hot = new Map<number, number>();
  constructor(private rnd: () => number = Math.random) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('tint', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage)); g.setDrawRange(0, 0);
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { px: { value: 600 }, light: { value: 1 } }, vertexShader: 'attribute vec4 tint; attribute float size; uniform float px; varying vec4 c; void main(){ c=tint; vec4 p=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*p; gl_PointSize=clamp(size*px/max(.2,-p.z),1.,160.); }', fragmentShader: 'varying vec4 c; uniform float light; void main(){ float r=length(gl_PointCoord-.5)*2.; float a=c.a*smoothstep(1.,.55,r); if(a<.01) discard; gl_FragColor=vec4(c.rgb*(c.r>.99&&c.b<.4?1.:light),a);\n#include <colorspace_fragment>\n}' });
    this.points = new THREE.Points(g, m); this.points.frustumCulled = false; this.points.renderOrder = 4;
  }
  get count() { return this.bits.length; }
  puff(k: Kind, at: Vec3, n: number) { const up = unit(at), a = unit(cross(up, Math.abs(up[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), b = cross(up, a), L = LOOK[k]; for (let i = 0; i < n && this.bits.length < MAX_BITS; i++) { const t = this.rnd() * 6.28, s = L.out * (0.3 + this.rnd() * 0.8); this.bits.push({ k, at: comb([at, 1], [a, (this.rnd() - 0.5) * 0.12], [b, (this.rnd() - 0.5) * 0.12]), up, v: comb([a, Math.cos(t) * s], [b, Math.sin(t) * s], [up, L.up * (0.6 + this.rnd() * 0.7)]), age: 0 }); } }
  /** 働いている人の手もとから粒を出し、設備の動く部分を動かす */
  update(dt: number, clock: number, l: Worker[], chimneys: { id: number; at: Vec3 }[], part: (id: number) => THREE.Object3D | null, rel: (v: Vec3) => THREE.Vector3, px: number, light: number) {
    if (dt > 0) {
      for (const w of l) { const F = FROM[w.craft]; if (F && clock >= (this.due.get(w.key) ?? 0)) { this.due.set(w.key, clock + F.every); this.puff(F.k, comb([w.at, 1], [unit(w.at), F.h]), F.n); } if (w.house !== null && (w.craft === 'stove' || w.craft === 'kiln')) this.hot.set(w.house, clock + 14); if (w.house !== null) this.move(part(w.house), w.craft, clock); }
      for (const c of chimneys) if ((this.hot.get(c.id) ?? 0) > clock && clock >= (this.due.get(`h${c.id}`) ?? 0)) { this.due.set(`h${c.id}`, clock + 0.28); this.puff('smoke', c.at, 1); }
      for (const b of this.bits) { b.age += dt; b.v = comb([b.v, 1], [b.up, -LOOK[b.k].fall * dt]); b.at = comb([b.at, 1], [b.v, dt]); } this.bits = this.bits.filter(b => b.age < LOOK[b.k].life); if (this.due.size > 200) this.due.clear();
    }
    const c = new THREE.Color(); this.bits.forEach((b, i) => { const L = LOOK[b.k], u = b.age / L.life, p = rel(b.at); this.pos.set([p.x, p.y, p.z], i * 3); c.setHex(L.c); this.col.set([c.r, c.g, c.b, L.a * (b.k === 'smoke' || b.k === 'steam' ? Math.min(1, u * 6) * (1 - u) : 1 - u * u)], i * 4); this.size[i] = L.size * (b.k === 'smoke' || b.k === 'steam' ? 0.6 + u * 1.8 : 1); });
    const g = this.points.geometry; g.setDrawRange(0, this.bits.length); this.points.visible = this.bits.length > 0; if (this.bits.length) for (const k of ['position', 'tint', 'size']) g.attributes[k].needsUpdate = true; const U = (this.points.material as THREE.ShaderMaterial).uniforms; U.px.value = px; U.light.value = 0.35 + 0.65 * light;
  }
  private move(o: THREE.Object3D | null, craft: Craft, t: number) { const m = o?.getObjectByName('move'); if (!m) return; const at = (m.userData.at ??= m.position.toArray()) as number[]; if (craft === 'potter') m.rotation.y = t * 7; else if (craft === 'loom') m.position.set(at[0], at[1] + Math.abs(Math.sin(t * 3)) * 0.12, at[2] + Math.sin(t * 3) * 0.08); else if (craft === 'chisel') m.rotation.z = Math.sin(t * 6.6) * 0.12; else if (craft === 'stove') m.scale.y = 1 + Math.sin(t * 11) * 0.25; }
  dispose() { this.points.geometry.dispose(); (this.points.material as THREE.Material).dispose(); this.bits = []; }
}
/** 作る物と道具から、手つきを決める */
export function craftOf(job: { do: string; item: string }, st: string | undefined, saw: boolean): Craft { return job.do === 'smelt' ? 'kiln' : job.do === 'beat' ? 'clang' : st === 'mason' ? 'chisel' : st === 'potter' || st === 'loom' || st === 'stove' ? st : saw ? 'saw' : 'knock'; }
