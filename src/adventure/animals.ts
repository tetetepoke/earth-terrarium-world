// 主人公のまわりで暮らす動物。どの種がいるかは、その場所の気候から（図鑑と同じ決め方）。
// 陸を歩く野生の動物は beasts.ts の決まりで動く。鳥・海の動物・小さな動物・家畜は、決まった輪を回るだけ
import * as THREE from 'three';
import type { Vec3 } from '@et/sim/cubesphere';
import { dirToFace, faceToDir } from '@et/sim/cubesphere';
import type { FaunaSource, GroundAnimal } from '@et/render/ground-fauna';
import { entryById } from '@et/atlas/entries';
import type { WorldTerrain } from '../terrain/terrain';
import { groundRadius } from '../terrain/node';
import { dot, cross, unit, comb, flat } from '../terrain/vec';
import type { SpeciesDef } from '@et/game/catalog';
import { fighter, makeBeast, stepBeast, type Beast, type BeastEvent, type Person } from './beasts';

const LEVEL = 19, FAR = 70;
export interface One { key: string; b: Beast | null; a: GroundAnimal; home: Vec3; e: Vec3; n: Vec3; roam: number; speed: number; phase: number; tall: number; long: number; obj: THREE.Group | null; dead: boolean; at: Vec3; high: number; /** まだ動かしていない時間。遠い動物は、まとめて動かす */ owe: number; /** 前に置いた所と、そのときの足元の高さ */ seen?: { d: Vec3; g: ReturnType<typeof groundRadius> } }
const hash = (x: number, y: number, z: number, k: number) => { const v = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719 + k * 19.19) * 43758.5453; return v - Math.floor(v); };
const SHADE = new THREE.CircleGeometry(0.42, 14).rotateX(-Math.PI / 2);
export const SHADE_MAT = new THREE.MeshBasicMaterial({ color: '#0a1230', transparent: true, opacity: 0.25, depthWrite: false });

export class Animals {
  readonly group = new THREE.Group();
  private all = new Map<string, One>(); private first: string | null; private tick = 0; private placed = false;
  /** しとめた動物の場所。遊びの1日（24分）は、同じ所に出さない */ private gone = new Map<string, number>(); private clock = 0;
  constructor(private T: WorldTerrain, private source: FaunaSource) { this.first = source.first(); }
  /** 一度に出す数 */ max = 14;
  get count() { return [...this.all.values()].filter(o => o.obj).length; }
  /** 動物を dt 秒動かす。起きたことを返す */
  live(dt: number, now: number, who: Person, blocked: (d: Vec3) => boolean = () => false, water: (d: Vec3) => Vec3 | null = () => null): { o: One; e: BeastEvent }[] {
    this.clock = now; const out: { o: One; e: BeastEvent }[] = [], wet = (d: Vec3) => { if (blocked(d)) return true; const g = groundRadius(this.T, d); return g.water !== null && g.water - g.r > 0.5; };
    for (const o of this.all.values()) if (o.b && o.obj) { const b0 = o.b, m = Math.hypot(b0.d[0] - who.dir[0], b0.d[1] - who.dir[1], b0.d[2] - who.dir[2]) * this.T.R; o.owe += dt; if (m > 22 && b0.mood !== 'charge' && (m > 45 || b0.speed < 2.5) && o.owe < (m > 45 ? 0.24 : 0.12)) continue; const dt1 = o.owe; o.owe = 0; if (!o.b.drink && (o.b.mood === 'graze' || o.b.mood === 'wander') && now > (o.b.thirstAt ??= now + Math.random() * 60)) { o.b.thirstAt = now + 90 + Math.random() * 150; o.b.drink = water(o.b.d); } for (const e of stepBeast(o.b, dt1, now, who, this.T.R, wet, Math.random)) out.push({ o, e }); }
    return out;
  }
  /** 音を鳴らすための、近くの動物 */
  creatures(): { key: string; id: string; at: Vec3; fly: boolean; sea: boolean; moving: boolean; run: boolean; kg: number }[] { return [...this.all.values()].filter(o => o.obj && !o.dead && o.b?.mood !== 'dead').map(o => ({ key: o.key, id: o.a.id, at: o.at, fly: o.a.fly, sea: o.a.sea, moving: !o.b || o.b.speed > 0.2, run: !!o.b && o.b.speed > 3, kg: o.b?.sp.massKg ?? entryById(o.a.id)?.animal?.massKg ?? 1 })); }
  /** ここで暮らせる動物の図鑑番号 */ local(d: Vec3): string[] { return this.source.at(this.T.grid.cellAt(...this.T.riverDir(d))).map(a => a.id); }
  get beasts() { return [...this.all.values()].filter((o): o is One & { b: Beast; obj: THREE.Group } => !!o.b && !!o.obj); }
  /** わなのまわりで暮らす、陸の野生の動物。実際に現れる動物と同じ決め方 */
  census(at: Vec3, r: number): { key: string; sp: SpeciesDef }[] {
    const T = this.T, E = flat([0.3, 0.9, 0.2], at), N = cross(E, at), M = 2 ** LEVEL, step = 9.5, n = Math.ceil(r / step), out: { key: string; sp: SpeciesDef }[] = [], seen = new Set<string>();
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) { if (Math.hypot(i, j) * step > r) continue; const p = dirToFace(...unit(comb([at, 1], [E, i * step / T.R], [N, j * step / T.R]))), q: [number, number, number] = [p.f, Math.floor((p.s + 1) / 2 * M), Math.floor((p.t + 1) / 2 * M)], key = q.join('/'); if (seen.has(key)) continue; seen.add(key); const cut = this.gone.get(key); if (hash(...q, 1) > 0.3 || (cut !== undefined && this.clock - cut < 1440)) continue; const d = this.spot(q); if (groundRadius(T, d).water !== null) continue; const a = this.kindAt(q, d, 0), sp = a && !a.sea && !a.fly ? fighter(a.id) : null; if (sp) out.push({ key, sp }); }
    return out;
  }
  private spot(q: [number, number, number]) { const M = 2 ** LEVEL; return faceToDir(q[0], -1 + (q[1] + hash(...q, 2)) * 2 / M, -1 + (q[2] + hash(...q, 3)) * 2 / M); }
  /** その区画に現れる動物。離れていても見つけやすい、大きめの動物を多めに出す */
  private kindAt(q: [number, number, number], d: Vec3, deep: number) { const list = this.source.at(this.T.grid.cellAt(...this.T.riverDir(d))).filter(a => a.fly || (a.sea ? deep > 1.5 : deep === 0)).flatMap(a => (entryById(a.id)?.heightM ?? 0) >= 0.5 ? [a, a, a] : [a]); return list[Math.floor(hash(...q, 4) * list.length)]; }
  /** 捕まえた・わなにかかった動物を、野から消す */
  take(key: string) { const o = this.all.get(key); if (o) this.remove(o); else this.gone.set(key, this.clock); }
  /** 解体した・土にかえった動物を消す */
  remove(o: One) { o.dead = true; if (o.obj) this.group.remove(o.obj); this.all.delete(o.key); this.gone.set(o.key, this.clock); }
  /** 主人公が倒れたあと：近くの戦える動物を片づける */
  calm() { for (const o of [...this.all.values()]) if (o.b?.sp.attack) this.remove(o); }
  update(foot: Vec3, look: Vec3, now: number) {
    if (this.tick++ % 40 === 0) { this.gather(foot, look); for (const o of this.all.values()) o.seen = undefined; }
    const p = new THREE.Vector3(), x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3(), m = new THREE.Matrix4();
    for (const o of this.all.values()) {
      if (!o.obj) continue;
      if (o.b) { // 陸の動物：いる所と向きは beasts.ts から
        const b = o.b, g = o.seen?.d === b.d ? o.seen.g : (o.seen = { d: b.d, g: groundRadius(this.T, b.d) }).g, dead = b.mood === 'dead', hit = Math.max(0, 1 - (now - b.hitAt) / 0.35), bite = b.sip ? 0.75 + 0.15 * Math.sin(now * 5) : b.bite ? Math.max(0, 1 - Math.abs(b.bite - now - 0.12) / 0.3) : 0, hop = dead ? 0 : b.speed > 0.3 ? Math.abs(Math.sin(now * Math.min(9, 3 + b.speed) + o.phase)) * Math.min(0.12, 0.05 + b.speed * 0.01) * o.high : 0;
        if (dead && now - b.deadAt > 2880) { this.remove(o); continue; } // 2日で土にかえる
        o.at = comb([b.d, g.r]); y.set(...b.d); z.set(...b.h); x.crossVectors(y, z).normalize(); o.obj.quaternion.setFromRotationMatrix(m.makeBasis(x, y, z)); const fall = dead ? Math.min(1, (now - b.deadAt) * 3) : 0;
        if (fall) o.obj.quaternion.multiply(this.roll.setFromAxisAngle(this.fwd, fall * 1.45)); else if (bite) o.obj.quaternion.multiply(this.roll.setFromAxisAngle(this.side, -bite * 0.35));
        o.obj.position.set(o.at[0] - foot[0], o.at[1] - foot[1], o.at[2] - foot[2]).addScaledVector(y, hop + hit * 0.18 * o.high + fall * o.long * 0.12).addScaledVector(z, bite * 0.3); o.obj.scale.setScalar(o.long * (1 + hit * 0.12)); continue;
      }
      const a = o.phase + now * o.speed / o.roam, d = unit(comb([o.home, this.T.R], [o.e, Math.cos(a) * o.roam], [o.n, Math.sin(a) * o.roam])), g = groundRadius(this.T, d), s = Math.sign(o.speed);
      // 海の動物は陸へ、陸の動物は水へ出ない
      const bad = o.a.sea ? g.water === null || g.water - g.r < o.high * 0.7 : !o.a.fly && g.water !== null, use = bad ? o.home : d, h = bad ? groundRadius(this.T, use) : g;
      const lift = o.a.fly ? 2.2 + Math.sin(now * 1.7 + o.phase) * 0.4 : 0, r = o.a.sea && h.water !== null ? Math.max(h.r, h.water - o.high * 0.75) : (o.a.fly && h.water !== null ? h.water : h.r) + lift;
      o.at = comb([use, r]); p.set(o.at[0] - foot[0], o.at[1] - foot[1], o.at[2] - foot[2]); y.set(...use);
      z.set(...comb([o.e, -Math.sin(a) * s], [o.n, Math.cos(a) * s])); x.crossVectors(y, z).normalize(); z.crossVectors(x, y).normalize();
      o.obj.position.copy(p); o.obj.quaternion.setFromRotationMatrix(m.makeBasis(x, y, z));
    }
  }
  private roll = new THREE.Quaternion(); private fwd = new THREE.Vector3(0, 0, 1); private side = new THREE.Vector3(1, 0, 0);
  private gather(foot: Vec3, look: Vec3) {
    const T = this.T, up = unit(foot), E = unit(cross(look, up)), N = cross(up, E), M = 2 ** LEVEL, step = 9.5, n = Math.ceil(FAR / step), want: { key: string; d: Vec3; q: [number, number, number]; far: number }[] = [], seen = new Set<string>();
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
      const v = comb([foot, 1], [E, i * step], [N, j * step]), p = dirToFace(...v), q: [number, number, number] = [p.f, Math.floor((p.s + 1) / 2 * M), Math.floor((p.t + 1) / 2 * M)], key = q.join('/'); if (seen.has(key)) continue; seen.add(key);
      if (hash(...q, 1) > 0.3) continue; const d = this.spot(q), far = Math.hypot(d[0] * T.R - up[0] * T.R, d[1] * T.R - up[1] * T.R, d[2] * T.R - up[2] * T.R); if (far > 7) want.push({ key, d, q, far });
    }
    want.sort((a, b) => a.far - b.far);
    // 図鑑で「会いに行く」を選んだ動物は、降りた所の正面で待っている
    if (this.first) want.unshift({ key: 'first', d: unit(comb([foot, 1], [look, 9], [E, 2])), q: [0, 0, 0], far: 0 });
    // 一度出した動物は、遠く離れるまで消さない。新しい動物は、目の前に急に現れないよう遠くにだけ置く（降りた直後を除く）
    for (const [k, o] of this.all) if (Math.hypot(...comb([o.b?.d ?? o.home, T.R], [up, -T.R])) > FAR * 1.25) { o.dead = true; if (o.obj) this.group.remove(o.obj); this.all.delete(k); }
    const start = !this.placed; this.placed = true;
    for (const w of want) {
      if (this.all.size >= this.max) break;
      const cut = this.gone.get(w.key); if (cut !== undefined && this.clock - cut < 1440) continue;
      if (this.all.has(w.key) || (!start && w.key !== 'first' && w.far < FAR * 0.6)) continue;
      const g = groundRadius(T, w.d), deep = g.water === null ? 0 : g.water - g.r, c = T.riverDir(w.d);
      const a = w.key === 'first' ? this.source.at(T.grid.cellAt(...c)).find(x => x.id === this.first) : this.kindAt(w.q, w.d, deep); if (w.key === 'first') this.first = null; if (!a) continue;
      const e = unit(cross(Math.abs(w.d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], w.d)), h = entryById(a.id)?.heightM ?? 0.5;
      const sp = a.sea || a.fly ? null : fighter(a.id); if (start && w.key !== 'first' && w.far < 30 && sp?.attack && sp.temperament !== 'shy') continue; // 降りた目の前に、襲ってくる動物を置かない
      const o: One = { key: w.key, b: null, a, home: w.d, e, n: cross(w.d, e), roam: w.key === 'first' ? 1.5 : a.fly ? 9 : 2.5 + 5 * hash(...w.q, 5), speed: (hash(...w.q, 6) > 0.5 ? 1 : -1) * (a.fly ? 2.4 : 0.35 + 0.35 * hash(...w.q, 7)), phase: hash(...w.q, 8) * 6.28, tall: 0.4, long: 1, obj: null, dead: false, at: comb([w.d, g.r]), high: h, owe: 0 };
      this.all.set(w.key, o);
      void this.source.model(a.id).then(m => {
        if (o.dead) return; const y = new THREE.Box3().setFromObject(m).max.y; o.tall = Number.isFinite(y) && y > 0.05 ? y : 0.4;
        // 図鑑の高さ [m] に合わせる。小さすぎると見つけられないので、いちばん長い所を 0.45 m 以上にする
        o.long = Math.min(14, Math.max(0.45, h / o.tall)); o.high = o.long * o.tall; if (sp) o.b = makeBeast(sp, o.home, flat([hash(...w.q, 9) - 0.5, hash(...w.q, 10) - 0.5, hash(...w.q, 11) - 0.5], o.home), Math.min(1.6, o.long * 0.3), hash(...w.q, 12) < 0.25);
        const b = new THREE.Group(); b.add(m.clone()); if (!a.sea && !a.fly) { const s = new THREE.Mesh(SHADE, SHADE_MAT); s.position.y = 0.03; b.add(s); } b.scale.setScalar(o.long); o.obj = b; this.group.add(b);
      }).catch(x => console.warn('動物の模型を読めませんでした', a.id, x));
    }
  }
  /** 画面で押した所にいる動物の図鑑ID。小さな動物は、すぐ近くなら押したことにする */
  /** 向いている方（左右に約35度、30 m まで）の、いちばん近い動物 */
  ahead(me: Vec3, look: Vec3): string | null {
    let best: string | null = null, m = 30; for (const o of this.all.values()) { if (!o.obj) continue; const to = flat(comb([o.b?.d ?? o.home, 1], [me, -1], [look, 1e-12]), me), g = Math.hypot(...comb([o.b?.d ?? o.home, 1], [me, -1])) * this.T.R; if (g < m && dot(unit(to), look) > 0.82) { m = g; best = o.a.id; } } return best;
  }
  pick(ray: THREE.Ray): string | null {
    let best: string | null = null, bd = 1; const c = new THREE.Vector3();
    for (const o of this.all.values()) { if (!o.obj) continue; c.set(...(o.b?.d ?? o.home)).multiplyScalar(o.high * 0.5).add(o.obj.position); const far = ray.origin.distanceTo(c), d = ray.distanceToPoint(c) / (o.long * 0.45 + far * 0.03); if (d < bd) { bd = d; best = o.a.id; } }
    return best;
  }
}
