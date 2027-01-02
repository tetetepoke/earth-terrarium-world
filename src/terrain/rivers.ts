// 人工河川の水。水のもとから順に、水の量・深さ・水面を決める簡略計算で、点どうしの水の動きは追わない。だから長い川でも軽く、離れていても進められる
// 量は [m³/秒]、遊びの1分は60秒ぶん。入った水は、しみこみ・蒸発・流れ出し・たまった分のどれかになり、増えも消えもしない
import type { Vec3 } from '@et/sim/cubesphere';
import { isDug, sections, SPAN, type River, type RiverWork } from '../adventure/river-save';
import { toDir } from '../world/geo';
import { comb, cross, dot, unit } from './vec';

/** 岸の坂（1 m 広がると 1.1 m 上がる）、水路の粗さ（マニング） */ export const SIDE = 1.1, ROUGH = 0.035;
/** 底と岸から、1日にしみこむ水 [m]。土のままの水路の概数 */ export const SEEP = 0.05;
/** 1日に蒸発する水 [m] */ export const dries = (tempC: number) => Math.max(1, 1.5 + 0.28 * tempC) / 1000;
/** 池から流し始めてよい水の割合と、止める割合 */ const FULL = 0.97, LOW = 0.12;
const DAY = 86400, G = 9.81;
const area = (y: number, w: number) => y * (2 * w + y / SIDE), wet = (y: number, w: number) => 2 * w + 2 * y * Math.hypot(1, 1 / SIDE);
/** その深さで流れる量 [m³/秒] */ export const carry = (y: number, w: number, slope: number) => { const a = area(y, w); return a * Math.cbrt((a / wet(y, w)) ** 2) * Math.sqrt(slope) / ROUGH; };
/** その量が流れる深さ [m] */ export function depthFor(q: number, w: number, slope: number): number { if (q <= 0) return 0; let a = 0, b = 6; for (let k = 0; k < 18; k++) { const m = (a + b) / 2; if (carry(m, w, slope) < q) a = m; else b = m; } return b; }
/** 絵で見える、いちばん浅い深さ。少ない水でも、流れているのが分かるように（自然の沢と同じ、ゲームの決まり） */ const shown = (y: number, q: number) => Math.max(y, 0.22 * Math.min(1, q / 0.004));
export interface Reach { r: River; n: number; d: Vec3[]; /** 道のり [m] */ s: Float64Array; bed: Float64Array; /** 岸の高さ。分からなければ Infinity */ bank: Float64Array; q: Float64Array; level: Float64Array; /** ここまでに入る水 [m³] */ vol: Float64Array; /** 池の点の番号 */ pools: { w: RiverWork; k: number; /** 底と、いっぱいのときの水面 */ low: number; top: number }[]; /** 水のもとから取りこむ量 */ intake: number; /** しみこみと蒸発で、川全体から失う量 */ lost: number; /** 終わりから出る量 */ exit: number; /** 出口の、自然の水面 [m] */ tail: number; key: string }
export interface Spot { reach: Reach; k: number; t: number; s: number; /** 川のまん中からの距離 */ m: number; level: number; bed: number; q: number; speed: number; dir: Vec3; pond: boolean }
export interface Sky { tempC(d: Vec3): number; /** 年間の雨 [mm] */ mm(d: Vec3): number }

export class Rivers {
  readonly reaches: Reach[] = []; private cells = new Map<number, [Reach, number][]>(); /** 水面が変わるたびに増える */ rev = 0; /** 掘った池や水路が、川から引いている量：川の番号 → [道のり, 量] */ readonly side = new Map<number, [number, number]>();
  constructor(private R: number, private sky: Sky, /** 岸の地面の高さ */ private ground: (d: Vec3) => number = () => Infinity, /** ポンプに使える動力 [W] */ private power: (r: River) => number = () => 0, /** 自然の川や湖の水面 [m] */ private open: (d: Vec3) => number | null = () => null) {}
  /** 機械に仕事が無いので、流さずにためておく池 */ readonly idle = new Set<RiverWork>();
  get any() { return this.reaches.length > 0; }
  /** 記録から作り直す。掘り終えていない川には、水は入らない */
  set(l: River[]) {
    this.reaches.length = 0; this.cells.clear(); for (const r of l) {
      const n = r.pts.length, d = r.pts.map(p => toDir({ lat: p[0], lon: p[1] }) as Vec3), s = new Float64Array(n), f = () => new Float64Array(n), bed = Float64Array.from(r.pts, p => p[2]), bank = f(); for (let k = 1; k < n; k++) s[k] = s[k - 1] + Math.hypot(...comb([d[k], 1], [d[k - 1], -1])) * this.R;
      const x: Reach = { r, n, d, s, bed, bank, q: f(), level: f(), vol: f(), pools: [], intake: 0, lost: 0, exit: 0, key: '', tail: r.out === 'water' ? this.open(d[n - 1]) ?? -Infinity : -Infinity }; for (let k = 0; k < n; k++) { const t = unit(comb([d[Math.min(n - 1, k + 1)], 1], [d[Math.max(0, k - 1)], -1])), side = unit(cross(t, d[k])), far = (r.w + 4) / this.R; bank[k] = Math.min(this.ground(unit(comb([d[k], 1], [side, far]))), this.ground(unit(comb([d[k], 1], [side, -far])))); }
      for (const w of r.works) if (w.kind === 'pond') { const k = this.index(x, w.s), up = Math.max(0, k - 1); x.pools.push({ w, k, low: bed[Math.min(n - 1, k + 1)], top: bed[up] + 0.35 }); } x.pools.sort((a, b) => a.k - b.k);
      this.reaches.push(x); if (!isDug(r)) continue; for (let k = 0; k + 1 < n; k++) { const pond = x.pools.some(p => s[p.k] - p.w.size - 8 <= s[k + 1] && s[p.k] + 8 >= s[k]), pad = (pond ? Math.max(...x.pools.map(p => p.w.size)) : r.w + 3) + 11; this.reg(x, k, pad); } this.solve(x, true);
    } this.rev++;
  }
  private index(x: { s: Float64Array; n: number }, s: number) { let k = 0; while (k < x.n - 1 && x.s[k] < s) k++; return k; }
  private cell(x: number, y: number, z: number) { return (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) >>> 0; }
  private reg(x: Reach, k: number, pad: number) { const C = 20, R = this.R, a = x.d[k], b = x.d[k + 1], lo = [0, 1, 2].map(i => Math.floor((Math.min(a[i], b[i]) * R - pad) / C)), hi = [0, 1, 2].map(i => Math.floor((Math.max(a[i], b[i]) * R + pad) / C)); for (let i = lo[0]; i <= hi[0]; i++) for (let j = lo[1]; j <= hi[1]; j++) for (let l = lo[2]; l <= hi[2]; l++) { const c = this.cell(i, j, l); let o = this.cells.get(c); if (!o) this.cells.set(c, o = []); o.push([x, k]); } }

  // ---------- 水の量と水面 ----------
  /** 取りこめる水 [m³/秒]：水のもとの量と、水門で決まる */
  private intakeOf(x: Reach): number {
    const r = x.r, c = r.source; let q = c.q; if (c.kind === 'rain') q = (c.area ?? 0) * this.sky.mm(x.d[0]) / 1000 * runoff(this.sky.tempC(x.d[0])) / (365 * DAY); else if (c.kind === 'pump') q = Math.min(c.q, lifted(this.power(r), c.lift ?? 1)); const first = x.pools[0]?.k ?? x.n; for (const w of r.works) if (w.kind === 'gate' && this.index(x, w.s) < first) q = Math.min(q, c.q * w.size); return q;
  }
  /** 今の水の量から、川ぜんたいの流れと水面を決める */
  private solve(x: Reach, force = false) {
    const r = x.r, { n, s, bed, q, level, vol } = x, cold = this.sky.tempC(x.d[0]), dry = dries(cold) / DAY, seep = SEEP / DAY, rain = this.sky.mm(x.d[0]) / 1000 / (365 * DAY), slope = (k: number) => Math.max(0.0005, (bed[Math.max(0, k - (k === n - 1 ? 1 : 0))] - bed[Math.min(n - 1, k + 1)]) / Math.max(1, s[Math.min(n - 1, k + 1)] - s[Math.min(n - 2, k)])), side = this.side.get(r.id);
    let Q = this.intakeOf(x); const key = [Q.toFixed(5), ...r.works.map(w => `${w.kind[0]}${w.size}${w.run ? 1 : 0}${this.idle.has(w) ? 'z' : ''}${w.out ?? ''}${w.deep ? Math.round((w.hold ?? 0) / (Math.PI * w.size ** 2) * 50) : ''}`), side ? side[1].toFixed(3) : ''].join(); if (!force && key === x.key) return; x.key = key;
    // 行き止まりの川には、しみこみと蒸発の分しか入らない
    if (r.out === 'end') { let need = 0; for (let k = 1; k < n; k++) need += (s[k] - s[k - 1]) * (2 * r.w + 1.5) * (seep + dry); Q = Math.min(Q, need + 30 * seep); } x.intake = Q; x.lost = 0;
    let p = 0; for (let k = 0; k < n; k++) {
      if (k) { const y = depthFor(Q, r.w, slope(k)), L = s[k] - s[k - 1], loss = Math.min(Q, L * (wet(y, r.w) * seep + (2 * r.w + 2 * y / SIDE) * Math.max(0, dry - rain))); Q -= loss; x.lost += loss; if (side && s[k - 1] < side[0] && s[k] >= side[0]) Q = Math.max(0, Q - side[1]); }
      q[k] = Q; const o = x.pools[p]; if (o && o.k === k) { Q = this.outOf(o, Q); p++; } for (const w of r.works) if (w.kind === 'gate' && p > 0 && this.index(x, w.s) === k) Q = Math.min(Q, w.size < 0.02 ? 0 : Infinity);
    } x.exit = Q;
    // 水面は、下流から決める。堰と池の手前は、せき止められて高くなる
    for (let k = n - 1; k >= 0; k--) { let v = bed[k] + shown(depthFor(q[k], r.w, slope(k)), q[k]); if (k < n - 1) { const down = level[k + 1]; if (down > v) v = down; } else if (r.out === 'end' && q[k] + x.intake > 0) v = Math.max(v, Math.min(x.bank[k] - 0.2, bed[0] + 0.6)); for (const w of r.works) { const at = this.index(x, w.s) === k; if (!at) continue; if (w.kind === 'weir') v = Math.max(v, bed[k] + w.size + Math.cbrt((q[k] / (1.7 * 2 * r.w)) ** 2)); else if (w.kind === 'gate' && w.size < 1) v = Math.max(v, Math.min(bed[0] + 0.5, bed[k] + 0.9 * (1 - w.size))); } const o = x.pools.find(u => u.k === k); if (o) v = Math.max(v, o.low + this.high(o)); if (k === n - 1) v = Math.max(v, x.tail); level[k] = Math.min(v, Math.max(bed[k], x.bank[k] - 0.08, x.tail)); } // 出口の湖や川の水面より、低くはならない
    vol[0] = 0; for (let k = 1; k < n; k++) vol[k] = vol[k - 1] + (s[k] - s[k - 1]) * (area(Math.max(0, level[k] - bed[k]), r.w) + area(Math.max(0, level[k - 1] - bed[k - 1]), r.w)) / 2; this.rev++;
  }
  /** 池の水の高さ [m]（底から） */ private high(o: Reach['pools'][number]) { return (o.w.hold ?? 0) / (Math.PI * o.w.size ** 2); }
  /** 池いっぱいの水 [m³] */ room(o: Reach['pools'][number]) { return Math.PI * o.w.size ** 2 * Math.max(0.1, o.top - o.low); }
  /** 池から下流へ出る量。run の間だけ、決めた量を流す。あふれる分は、いつも流れる */
  private outOf(o: Reach['pools'][number], q: number) { const full = (o.w.hold ?? 0) >= this.room(o) * FULL; if (this.idle.has(o.w)) return full ? q : 0; return o.w.run ? Math.max(full ? q : 0, o.w.out ?? 0) : o.w.out === 0 || o.w.run === undefined ? full ? q : 0 : 0; }
  /** now [ms] まで進める。長い留守の分も、区切りながらまとめて進める */
  advance(now: number): boolean {
    let moved = false; for (const x of this.reaches) {
      const r = x.r; if (!isDug(r)) { r.at = now; continue; } let min = Math.max(0, (now - r.at) / 1000); if (min < 0.2) continue; moved = true; r.at = now; const many = x.pools.length > 0; for (let guard = 0; min > 0 && guard < 4000; guard++) {
        this.solve(x); const sec = (dt: number) => dt * 60; let dt = many ? Math.min(min, 60) : min; for (const o of x.pools) { const inQ = x.q[o.k] * (this.front(x) >= x.s[o.k] - 1 ? 1 : 0), outQ = this.outOf(o, x.q[o.k]), net = inQ - outQ, room = this.room(o); const has = o.w.hold ?? 0, goal = has < room * FULL ? FULL : 1; if (net > 1e-7) dt = Math.min(dt, Math.max(0.5, (room * goal - has) / net / 60 + 0.01)); if (net < -1e-7) dt = Math.min(dt, Math.max(0.5, (has - room * LOW) / -net / 60 + 0.01)); }
        for (const o of x.pools) { const A = Math.PI * o.w.size ** 2, T = this.sky.tempC(x.d[o.k]), inQ = this.front(x) >= x.s[o.k] - 1 ? x.q[o.k] : 0, air = A * (this.sky.mm(x.d[o.k]) / 1000 / 365 - dries(T) - SEEP * 0.3) / DAY, room = this.room(o); o.w.hold = Math.max(0, Math.min(room, (o.w.hold ?? 0) + (inQ + air - this.outOf(o, inQ)) * sec(dt))); if (o.w.run !== undefined && (o.w.out ?? 0) > 0) { if (!o.w.run && o.w.hold >= room * FULL) o.w.run = true; else if (o.w.run && o.w.hold <= room * LOW) o.w.run = false; } } // 底は粘土がたまり、水路よりしみこみにくい
        const all = x.vol[x.n - 1]; if (x.intake > 1e-6 || x.pools.some(o => o.w.run)) r.fill = Math.min(all, r.fill + Math.max(x.intake, ...x.pools.map(o => o.w.run ? o.w.out ?? 0 : 0)) * sec(dt)); else r.fill = Math.max(0, Math.min(all, r.fill) - Math.max(0.004, all / 7200) * sec(dt)); min -= dt; if (!many) break; } this.solve(x); }
    return moved;
  }
  /** 水が届いている先 [m]。水を入れたあとは、少しずつ先へ進む */
  front(x: Reach): number { const all = x.vol[x.n - 1]; if (!isDug(x.r) || all <= 0 || x.r.fill <= 0) return -1; if (x.r.fill >= all * 0.999) return x.s[x.n - 1] + 1; let k = 1; while (k < x.n - 1 && x.vol[k] < x.r.fill) k++; const a = x.vol[k - 1], b = x.vol[k]; return x.s[k - 1] + (x.s[k] - x.s[k - 1]) * Math.min(1, (x.r.fill - a) / Math.max(1e-9, b - a)); }

  // ---------- 場所から調べる ----------
  /** r [m] 以内の、いちばん近い川。dry：水の無い所もふくむ */
  nearest(d: Vec3, r: number, dry = false): Spot | null {
    if (!this.cells.size) return null; const R = this.R, l = this.cells.get(this.cell(Math.floor(d[0] * R / 20), Math.floor(d[1] * R / 20), Math.floor(d[2] * R / 20))); if (!l) return null; let best: Spot | null = null, far = r;
    for (const [x, k] of l) { const a = x.d[k], b = x.d[k + 1], bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], t = Math.max(0, Math.min(1, (bx * (d[0] - a[0]) + by * (d[1] - a[1]) + bz * (d[2] - a[2])) / (bx * bx + by * by + bz * bz))), m = R * Math.hypot(d[0] - a[0] - bx * t, d[1] - a[1] - by * t, d[2] - a[2] - bz * t), s = x.s[k] + (x.s[k + 1] - x.s[k]) * t;
      if (m < far && (dry || s <= this.front(x))) { far = m; const step = x.bed[k] - x.bed[k + 1] > 0.45, u = step ? t < 0.5 ? 0 : 1 : t, mix = (o: Float64Array) => o[k] + (o[k + 1] - o[k]) * u, level = mix(x.level), bed = mix(x.bed), q = mix(x.q), A = area(Math.max(0.03, level - bed), x.r.w); best = { reach: x, k, t, s, m, level, bed, q, speed: Math.min(3, q / A), dir: [bx, by, bz], pond: false }; }
      for (const o of x.pools) { if (o.k !== k && o.k !== k + 1) continue; const c = this.heart(x, o), g = R * Math.hypot(d[0] - c[0], d[1] - c[1], d[2] - c[2]) - o.w.size; if (g < Math.min(far, r) && (o.w.hold ?? 0) > 0.02 * this.room(o) && g < (best ? best.m - 0.5 : r)) { far = Math.max(0, g); best = { reach: x, k: o.k, t: 0, s: x.s[o.k], m: Math.max(0, g), level: o.low + this.high(o), bed: o.low, q: x.q[o.k], speed: 0, dir: [bx, by, bz], pond: true }; } }
    } return best;
  }
  /** 池のまん中。流れ出す口から、上流へ半径ぶん入った所 */
  heart(x: Reach, o: Reach['pools'][number]): Vec3 { const a = x.d[o.k], b = x.d[Math.max(0, o.k - 1)], v = unit(comb([b, 1], [a, -1])); return unit(comb([a, 1], [v, (o.w.size - 0.5) / this.R])); }
  /** その場所の水面 [m]。水が無ければ null。地面より低いかは、呼ぶ側で比べる */
  level(d: Vec3): number | null { if (!this.cells.size) return null; const p = this.nearest(d, 8); if (!p) return null; return p.pond ? p.m < 1.5 ? p.level : null : p.m < p.reach.r.w + Math.max(0, p.level - p.bed) / SIDE + 0.5 && p.level - p.bed > 0.02 ? p.level : null; }
  current(d: Vec3): { dir: Vec3; speed: number; fall: boolean } | null { const p = this.nearest(d, 5); if (!p || p.pond || p.speed < 0.03 || p.m > p.reach.r.w + (p.level - p.bed) / SIDE) return null; return { dir: unit(comb([p.dir, 1], [d, -dot(p.dir, d)])), speed: p.speed, fall: false }; }
  /** 水車のための流れ：その点の前後の落差と、使える水の全部 */
  mill(d: Vec3): { q: number; head: number; speed: number; depth: number; low: number; dir: Vec3; key: string } | null {
    const p = this.nearest(d, 2.6); if (!p || p.pond || p.q < 1e-4) return null; const x = p.reach, at = (s: number) => { if (s <= 0) return x.level[0]; let k = 1; while (k < x.n - 1 && x.s[k] < s) k++; const t = Math.min(1, (s - x.s[k - 1]) / (x.s[k] - x.s[k - 1])); return x.bed[k - 1] - x.bed[k] > 0.45 || x.level[k - 1] - x.level[k] > 0.45 ? x.level[t < 0.5 ? k - 1 : k] : x.level[k - 1] + (x.level[k] - x.level[k - 1]) * t; };
    const o = x.pools.find(u => Math.abs(x.s[u.k] - p.s) < 8), up = o && p.s > x.s[o.k] - 1 ? o.low + this.high(o) : at(p.s - 5), low = at(p.s + 4), q = o && p.s > x.s[o.k] - 1 ? x.q[Math.min(x.n - 1, o.k + 1)] : p.q; return q < 1e-4 ? null : { q, head: Math.max(0, Math.min(6, up - low)), speed: p.speed, depth: p.level - p.bed, low, dir: unit(comb([p.dir, 1], [d, -dot(p.dir, d)])), key: `${x.r.id}:${Math.round(p.s / 12)}` };
  }
  /** 橋の上なら、板の高さ [m] */
  deck(d: Vec3): number | null { if (!this.cells.size) return null; const p = this.nearest(d, 9, true); if (!p) return null; const w = p.reach.r.works.find(w => w.kind === 'bridge' && Math.abs(w.s - p.s) < 1.1); if (!w) return null; const k = this.index(p.reach, w.s), top = p.reach.bank[k]; return p.m < p.reach.r.w + Math.max(0, top - p.reach.bed[k]) / SIDE + 1.2 ? top + 0.12 : null; }
}
/** 降った雨のうち、地面を流れて集まる割合（自然の沢と同じ式） */ export const runoff = (tempC: number) => Math.max(0.12, Math.min(0.7, 0.62 - tempC * 0.012));
/** ポンプで上げられる水 [m³/秒]。木と革のポンプの効率を5割とする */ export const lifted = (watts: number, lift: number) => Math.max(0, watts) * 0.5 / (1000 * G * Math.max(0.5, lift));
export { sections, SPAN };
