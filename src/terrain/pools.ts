// 掘った所を流れる水。科学計算の川と地形は読むだけで、変えない。
// 地面を変えた点（約60 cm おき）と、そのまわり3 m だけを計算する。水の量は点ごとの深さで持ち、流れこんだ分・流れ出た分・しみこんだ分がいつも合う。
// 水のもとは、となりの川・沢・池・湖。取りこめる量には、その流れの大きさに応じた上限がある。落ち着いたら計算を休み、地面が変わるか、雨が降るか、時間がたつと、また動く
import { dirToFace, type Vec3 } from '@et/sim/cubesphere';
import type { Edits } from './edit';
import { CHUNK, GRID, chunkOf } from './edit';
import { latticeDir } from './node';
import type { WorldTerrain } from './terrain';
import { comb, dot, unit } from './vec';

/** 計算する広さ（主人公から、点の数で前後左右） */ export const HALF = 110;
const W = HALF * 2 + 1, SIZE = W * W, MARGIN = 5, STEP = 0.07, G = 9.8, ROUGH = 0.045;
/** これより浅い水は、見えず、数えない [m] */ export const FILM = 0.025;
/** 留守の間や眠っている間の分を、まとめて進める長さの限り [秒] */ const DEBT = 420;
/** 川や沢から取りこめる割合。残りは川に残る */ export const SHARE = 0.5;
export interface Base { h: number; /** 自然の水ぎわから近いか */ near: boolean }
/** 堰・水門・ダム：線の上の高さ crest [m] まで、水をせき止める。open 0〜1 は水門の開き具合 */
export interface Barrier { at: Vec3; along: Vec3; half: number; crest: number; open?: number }
export interface Wet { key: string; /** [点の番号, 深さ mm] の並び */ wet: number[] }
export interface Cell { d: Vec3; /** 水面 [m] */ level: number; depth: number; speed: number; /** 段差で落ちているか */ drop: number }

export class Pools {
  private f = -1; private i0 = 0; private j0 = 0; private z = new Float32Array(SIZE); private h = new Float32Array(SIZE); private qx = new Float32Array(SIZE); private qy = new Float32Array(SIZE); private out = new Float32Array(SIZE); private src = new Int16Array(SIZE); private top = new Float32Array(SIZE); private dom = new Uint8Array(SIZE); private wall = new Float32Array(SIZE).fill(-1e9); private gate = new Float32Array(SIZE);
  private list = new Int32Array(0); private L = 0.6; private supply: number[] = []; private used: number[] = []; private kept = new Map<string, Map<number, number>>(); private at: Vec3 | null = null; private barriers: Barrier[] = [];
  /** 形が変わるたびに増える番号。絵の作り直しに使う */ rev = 0; /** 落ち着いて、計算を休んでいるか */ calm = true; private still = 0; private rest = 0; private debt = 0; private left = 0; private moved = 0; dirty = false;
  /** 合計 [m³]：流れこんだ・川へもどった・しみこんだり乾いたりした・雨 */ readonly sum = { in: 0, back: 0, lost: 0, rain: 0 };
  constructor(private T: WorldTerrain, private E: Edits, private base: (f: number, i: number, j: number) => Base) {}
  /** 保存してあった水を入れる。min：それから何分（遊びの時間）たったか */
  load(l: Iterable<Wet>, min = 0) { for (const p of l) this.kept.set(p.key, new Map(Array.from({ length: p.wet.length / 2 }, (_, k) => [p.wet[k * 2], p.wet[k * 2 + 1] / 1000]))); this.debt = Math.min(DEBT, min); this.wait(min); }
  private wait(min: number) { const mm = min / 1440 * 0.03; if (mm > 0) for (const m of this.kept.values()) for (const [q, v] of m) { if (v - mm < 0.002) m.delete(q); else m.set(q, v - mm); } }
  get count() { return this.list.length; } get any() { return this.wetN > 0; } private wetN = 0;
  private idx(f: number, i: number, j: number) { const a = i - this.i0, b = j - this.j0; return f === this.f && a >= 0 && b >= 0 && a < W && b < W ? b * W + a : -1; }
  private cellOf(d: Vec3): [number, number, number] { const p = dirToFace(d[0], d[1], d[2]); return [p.f, (p.s + 1) / 2 * GRID, (p.t + 1) / 2 * GRID]; }
  /** 主人公のまわりを計算の範囲にする。遠くへ動いたときだけ作り直す。作り直したら true */
  around(me: Vec3): boolean {
    if (!this.E.size) { return false; } if (this.at && Math.hypot(...comb([me, 1], [this.at, -1])) * this.T.R < 24) return false;
    this.stow(); this.at = me; const [f, x, y] = this.cellOf(me); this.f = f; this.i0 = Math.round(x) - HALF; this.j0 = Math.round(y) - HALF; this.dom.fill(0); this.h.fill(0); this.qx.fill(0); this.qy.fill(0); this.src.fill(0); this.supply = []; this.groups.clear();
    const o = latticeDir(f, Math.round(x), Math.round(y)); this.L = (Math.hypot(...comb([latticeDir(f, Math.round(x) + 1, Math.round(y)), 1], [o, -1])) + Math.hypot(...comb([latticeDir(f, Math.round(x), Math.round(y) + 1), 1], [o, -1]))) / 2 * this.T.R;
    const seen: number[] = []; for (let b = this.j0 >> 6; b <= (this.j0 + W) >> 6; b++) for (let a = this.i0 >> 6; a <= (this.i0 + W) >> 6; a++) { const key = `${f}/${a}/${b}`; if (!this.E.has(key)) continue; for (const q of this.E.cellsIn(key)) { const k = this.idx(f, a * CHUNK + q % CHUNK, b * CHUNK + (q / CHUNK | 0)); if (k >= 0) seen.push(k); } const w = this.kept.get(key); if (w) for (const [q, v] of w) { const k = this.idx(f, a * CHUNK + q % CHUNK, b * CHUNK + (q / CHUNK | 0)); if (k >= 0) this.h[k] = v; } }
    this.mark(seen); this.walls(); this.wake(); return true;
  }
  /** 変えた点と、そのまわりを、計算に入れる */
  private mark(l: number[]) {
    const fresh: number[] = []; for (const k of l) { const x = k % W, y = (k / W) | 0; for (let b = Math.max(1, y - MARGIN); b <= Math.min(W - 2, y + MARGIN); b++) for (let a = Math.max(1, x - MARGIN); a <= Math.min(W - 2, x + MARGIN); a++) { const m = b * W + a; if (!this.dom[m]) { this.dom[m] = 1; fresh.push(m); } } } for (const k of l) if (this.dom[k]) this.dom[k] = 2;
    for (const k of fresh) this.ground(k, true); for (const k of l) if (this.dom[k]) this.ground(k, false); if (fresh.length) { const a: number[] = []; for (let k = 0; k < SIZE; k++) if (this.dom[k]) a.push(k); this.list = Int32Array.from(a); }
  }
  private groups = new Map<string, number>();
  private ground(k: number, first: boolean) {
    const i = this.i0 + k % W, j = this.j0 + ((k / W) | 0), b = this.base(this.f, i, j); this.z[k] = b.h + this.E.now(this.f, i, j) / 1000; const r = this.T.rivers?.any ? this.T.rivers.nearest(latticeDir(this.f, i, j), 24) : null; if (r && (r.pond ? r.m < 1 : r.m < r.reach.r.w + Math.max(0, r.level - r.bed) / 1.1) && r.level > this.z[k] + 0.02) { // 人工河川の水は、川の計算（rivers.ts）が決める。ここでは、水のもととしてあつかう
      const key = `r${r.reach.r.id}`; let g = this.groups.get(key); if (g === undefined) { this.groups.set(key, g = this.supply.length); const s = this.T.rivers!.side.get(r.reach.r.id); this.supply.push(Math.max(1e-4, (r.q + (s && r.s >= s[0] ? s[1] : 0)) * 0.8)); } this.src[k] = g + 1; this.top[k] = r.level; this.z[k] = Math.min(this.z[k], r.level - 0.35); this.h[k] = 0; return; }
    if (!first || !b.near) return;
    const d = latticeDir(this.f, i, j), s = this.T.sample(d, 2.4); if (s.kind === 'land' || s.kind === 'sea' || s.water === null) return; const p = s.small && s.kind === 'river' ? this.T.streams?.piece(d) : null, key = p ? p.of : s.kind; let g = this.groups.get(key); if (g === undefined) { this.groups.set(key, g = this.supply.length); this.supply.push(p ? Math.max(0.12, p.ha * p.depth * p.speed * SHARE) : s.small ? 0.7 : 2.5); }
    this.src[k] = g + 1; this.top[k] = s.water; this.z[k] = Math.min(this.z[k], s.water - 0.35); this.h[k] = 0;
  }
  /** 地面が変わった */
  touch(l: [number, number, number][]) { const a: number[] = []; for (const [f, i, j] of l) { const k = this.idx(f, i, j); if (k >= 0) a.push(k); } if (!a.length) return; const was = a.map(k => this.dom[k] ? this.z[k] : NaN); this.mark(a); a.forEach((k, n) => { if (this.z[k] > was[n] && this.h[k] > 0) this.push(k, this.z[k] - was[n]); }); this.walls(); this.wake(); }
  /** 埋めた所の水は、まわりへ押し出す。行き場がなければ、土にしみこむ */
  private push(k: number, up: number) { const v = Math.min(this.h[k], up); this.h[k] -= v; const n = [k - 1, k + 1, k - W, k + W].filter(m => this.dom[m] && !this.src[m] && this.h[m] > 0); if (n.length) for (const m of n) this.h[m] += v / n.length; else this.sum.lost += v * this.L ** 2; }
  /** 人工河川の水面が変わった：次のこまで、範囲を作り直す */ stale() { this.at = null; }
  /** 川の番号ごとの、今引いている量 [m³/s] */ drawn(id: number) { const g = this.groups.get(`r${id}`); return g === undefined ? 0 : Math.min(this.used[g] ?? 0, this.supply[g]); }
  wake() { this.calm = false; this.still = 0; this.rest = 0; }
  setBarriers(l: Barrier[]) { this.barriers = l; this.walls(); this.wake(); }
  private walls() { this.wall.fill(-1e9); for (const b of this.barriers) { const n = Math.ceil(b.half * 2 / (this.L * 0.5)); for (let k = 0; k <= n; k++) for (const s of [-0.25, 0.25]) { const side = unit([b.at[1] * b.along[2] - b.at[2] * b.along[1], b.at[2] * b.along[0] - b.at[0] * b.along[2], b.at[0] * b.along[1] - b.at[1] * b.along[0]]), d = unit(comb([b.at, 1], [b.along, (k / n * 2 - 1) * b.half / this.T.R], [side, s * this.L / this.T.R])), [f, x, y] = this.cellOf(d), m = this.idx(f, Math.round(x), Math.round(y)); if (m >= 0) { this.wall[m] = b.crest; this.gate[m] = b.open ?? 0; } } } }
  /** 雨 [mm] と、乾く・しみこむ分。min：遊びの何分ぶんか */
  weather(min: number, tempC: number, rainMm = 0) {
    if (!this.list.length || min <= 0) return; const dry = min / 1440 * (Math.max(1, 1.5 + 0.28 * tempC) + 14) / 1000, wet = rainMm / 1000, A = this.L ** 2, puddle = wet > 0; for (const k of this.list) { if (this.src[k] || this.dom[k] < 2) continue; const o = this.h[k]; if (o <= 0 && !puddle) continue; const v = Math.max(0, o + wet - dry); this.sum.rain += wet * A; this.sum.lost += (o + wet - v) * A; this.h[k] = v; } if (puddle && this.calm) this.wake(); if (min > 30) { this.debt = Math.min(DEBT, this.debt + min); this.wake(); }
  }
  /** 実時間を dt 秒進める。ms：使ってよい時間 */
  tick(dt: number, ms = 2.5): void {
    if (!this.list.length) return; if (this.calm) { this.rest += dt; if (this.rest > 25) { this.rest = 0; this.calm = false; this.still = 1.5; } return; }
    this.left = Math.min(0.5, this.left + dt); const t0 = performance.now(); let n = 0; while (this.left >= STEP) { this.left -= STEP; n += STEP; this.step(STEP); if (performance.now() - t0 > ms) { this.left = 0; break; } } while (this.debt > 0 && performance.now() - t0 < ms) { this.debt -= STEP; n += STEP; this.step(STEP); }
    if (n) { this.rev++; this.dirty = true; if (this.moved < 0.0006) this.still += n; else this.still = 0; if (this.still > 4 && this.debt <= 0) { this.calm = true; this.rest = 0; this.rev++; } }
  }
  /** 1歩。浅い水の流れ（重力と、底のこすれ）を、となりの点との間で解く */
  step(dt: number) {
    const { z, h, qx, qy, out, src, top, dom, list, L, wall, gate } = this, A = L * L; let big = 0, wetN = 0; this.used = this.supply.map(() => 0); const cut = this.supply.map(() => 1);
    const open = (a: number, b: number) => dom[b] > 0 && (src[a] ? dom[b] === 2 && !src[b] : src[b] ? dom[a] === 2 : true); // 自然の岸からは、変えた所にだけ流れこむ
    const flux = (q: number, a: number, b: number) => { const za = z[a], zb = z[b], Ha = src[a] ? top[a] : za + h[a], Hb = src[b] ? top[b] : zb + h[b]; let bed = za > zb ? za : zb; const w = Math.max(wall[a], wall[b]); if (w > bed) { const o = wall[a] > wall[b] ? gate[a] : gate[b]; bed = w - (w - bed) * o; } const d = Math.min(2, (Ha > Hb ? Ha : Hb) - bed); if (d <= 0.002) return 0; const v = q - G * d * dt * (Hb - Ha) / L, r = v / (1 + G * d * dt * ROUGH * ROUGH * Math.abs(q) / Math.cbrt(d) ** 10), lim = d * 3.5; return r > lim ? lim : r < -lim ? -lim : r; };
    for (let n = 0; n < list.length; n++) { const k = list[n]; out[k] = 0; const r = k + 1, u = k + W; qx[k] = open(k, r) ? flux(qx[k] * 0.84 + (qx[k - 1] + qx[r]) * 0.08, k, r) : 0; qy[k] = open(k, u) ? flux(qy[k] * 0.84 + (qy[k - W] + qy[u]) * 0.08, k, u) : 0; } // となりの流れと少しならして、水面のゆれをしずめる
    for (let n = 0; n < list.length; n++) { const k = list[n]; const a = qx[k], b = qy[k]; if (a > 0) out[k] += a; else if (a < 0) out[k + 1] -= a; if (b > 0) out[k] += b; else if (b < 0) out[k + W] -= b; }
    for (let n = 0; n < list.length; n++) { const k = list[n]; if (src[k]) this.used[src[k] - 1] += out[k] * L; } this.used.forEach((u, g) => { if (u > this.supply[g]) cut[g] = this.supply[g] / u; });
    // 持っている水より多くは、流れ出ない
    for (let n = 0; n < list.length; n++) { const k = list[n]; out[k] = src[k] ? cut[src[k] - 1] : out[k] * dt / L > h[k] ? h[k] * L / (out[k] * dt) : 1; }
    for (let n = 0; n < list.length; n++) { const k = list[n]; for (let s = 0; s < 2; s++) { const m = s ? k + W : k + 1, Q = s ? qy : qx; let q = Q[k]; if (!q) continue; const from = q > 0 ? k : m, to = q > 0 ? m : k; q *= out[from]; Q[k] = q; const v = Math.abs(q) * dt / L; if (src[from]) this.sum.in += v * A; else h[from] -= v; if (src[to]) this.sum.back += v * A; else h[to] += v; } }
    for (let n = 0; n < list.length; n++) { const k = list[n]; if (src[k]) continue; if (h[k] < 0) h[k] = 0; if (dom[k] === 1 && h[k] > 0) { const v = h[k] * Math.min(1, dt * 0.9); h[k] -= v; this.sum.lost += v * A; } const c = Math.abs(h[k] - this.old[k]); if (c > big && dom[k] === 2) big = c; this.old[k] += (h[k] - this.old[k]) * 0.1; if (h[k] > FILM) wetN++; } this.moved = big * 0.1; this.wetN = wetN;
  }
  private old = new Float32Array(SIZE);
  /** 今ある水の量 [m³] */ volume() { let v = 0; for (const k of this.list) v += this.h[k]; return v * this.L ** 2; }
  /** もとの川から、今取りこんでいる量 [m³/s] */ get intake() { return this.used.reduce((a, u, g) => a + Math.min(u, this.supply[g]), 0); }
  private is(k: number) { return this.src[k] > 0 || this.h[k] > FILM; }
  /** その場所の水面 [m]。掘った所に水が無ければ null */
  level(d: Vec3): number | null {
    if (!this.wetN) return null; const [f, x, y] = this.cellOf(d), i = Math.floor(x), j = Math.floor(y), k = this.idx(f, i, j); if (k < 0 || !this.dom[k]) return null; const u = x - i, v = y - j, l: [number, number][] = u >= v ? [[k, 1 - u], [k + 1, u - v], [k + W + 1, v]] : [[k, 1 - v], [k + W, v - u], [k + W + 1, u]]; let a = 0, w = 0; for (const [m, t] of l) if (t > 0 && !this.src[m] && this.h[m] > FILM) { a += (this.z[m] + this.h[m]) * t; w += t; } return w > 0.05 ? a / w : null;
  }
  /** 流れの向きと速さ [m/秒] */
  current(d: Vec3): { dir: Vec3; speed: number; fall: boolean } | null { const [f, x, y] = this.cellOf(d), k = this.idx(f, Math.round(x), Math.round(y)); if (k < 0 || !this.dom[k] || this.src[k] || this.h[k] <= FILM) return null; const [a, b] = this.vel(k), s = Math.hypot(a, b); if (s < 0.04) return null; const i = this.i0 + k % W, j = this.j0 + ((k / W) | 0), o = latticeDir(f, i, j), X = comb([latticeDir(f, i + 1, j), 1], [o, -1]), Y = comb([latticeDir(f, i, j + 1), 1], [o, -1]), v = comb([X, a], [Y, b]); return { dir: unit(comb([v, 1], [d, -dot(v, d)])), speed: Math.min(3, s), fall: false }; }
  private vel(k: number): [number, number] { const d = Math.max(0.08, this.h[k]), c = (q: number) => Math.max(-3.5, Math.min(3.5, q / d)); return [c((this.qx[k] + this.qx[k - 1]) / 2), c((this.qy[k] + this.qy[k - W]) / 2)]; }
  private drop(k: number) { let v = 0; const H = this.z[k] + this.h[k]; for (const [m, q] of [[k + 1, this.qx[k]], [k - 1, -this.qx[k - 1]], [k + W, this.qy[k]], [k - W, -this.qy[k - W]]]) if (this.dom[m] && !this.src[m] && q > 0.004) v = Math.max(v, H - Math.max(this.z[m] + this.h[m], this.z[m])); return v; }
  /** 水のある点を順にわたす */
  each(f: (c: Cell, k: number) => void) { if (this.f < 0) return; for (const k of this.list) if (!this.src[k] && this.h[k] > FILM) { const [a, b] = this.vel(k); f({ d: latticeDir(this.f, this.i0 + k % W, this.j0 + ((k / W) | 0)), level: this.z[k] + this.h[k], depth: this.h[k], speed: Math.hypot(a, b), drop: this.drop(k) }, k); } }
  /** r [m] 以内の、いちばん近い水：距離と、地面から水面までの高さ */
  nearest(d: Vec3, r: number): { m: number; level: number; at: Vec3 } | null { if (!this.wetN) return null; const [f, x, y] = this.cellOf(d), n = Math.ceil(r / this.L); let best = r, b = -1; for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) { const k = this.idx(f, Math.round(x) + i, Math.round(y) + j); if (k < 0 || !this.dom[k] || this.src[k] || this.h[k] < 0.06) continue; const m = Math.hypot(this.i0 + k % W - x, this.j0 + ((k / W) | 0) - y) * this.L; if (m < best) { best = m; b = k; } } return b < 0 ? null : { m: best, level: this.z[b] + this.h[b], at: latticeDir(f, this.i0 + b % W, this.j0 + ((b / W) | 0)) }; }
  /** 川とつながっている水か。落ち着くたびに調べ直す */
  private linked = new Uint8Array(0); private linkRev = -1;
  private link() { if (this.linkRev === this.rev && this.linked.length) return this.linked; this.linkRev = this.rev; const o = this.linked = new Uint8Array(SIZE), l: number[] = []; for (const k of this.list) if (this.src[k]) { o[k] = 1; l.push(k); } while (l.length) { const k = l.pop()!; for (const m of [k + 1, k - 1, k + W, k - W]) if (this.dom[m] && !o[m] && this.h[m] > 0.12) { o[m] = 1; l.push(m); } } return o; }
  /** 魚がすめる数：まわり6 m の、深さ0.45 m 以上の広さ 6 m² に1匹 */
  roomAt(d: Vec3) { const [f, x, y] = this.cellOf(d), c = this.idx(f, Math.round(x), Math.round(y)); if (c < 0 || !this.link()[c]) return 0; let n = 0; const r = Math.ceil(6 / this.L); for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const k = this.idx(f, Math.round(x) + i, Math.round(y) + j); if (k >= 0 && this.dom[k] && this.h[k] > 0.45) n++; } return Math.min(5, Math.floor(n * this.L ** 2 / 6)); }
  /** 水面の絵の材料：水のある点と、そのまわり1点 */
  mesh(c: Vec3): { pos: number[]; vel: number[]; info: number[]; nor: number[]; ix: number[] } | null {
    if (!this.wetN) return null; const id = new Map<number, number>(), pos: number[] = [], vel: number[] = [], info: number[] = [], nor: number[] = [], ix: number[] = [], R = this.T.R, H = (m: number) => this.src[m] ? this.top[m] : this.z[m] + this.h[m];
    const put = (k: number) => {
      let n = id.get(k); if (n !== undefined) return n; const d = latticeDir(this.f, this.i0 + k % W, this.j0 + ((k / W) | 0)); let y: number, a = 0, b = 0, dep = 0, fall = 0; if (this.is(k)) { y = H(k) - (this.src[k] ? 0.03 : 0); if (!this.src[k]) { [a, b] = this.vel(k); dep = this.h[k]; fall = Math.min(1, Math.max(0, this.drop(k) - 0.18) * 2.2); } else dep = 0.3; } else { y = -1e9; for (const m of [k - 1, k + 1, k - W, k + W, k - W - 1, k + W + 1, k - W + 1, k + W - 1]) if (this.dom[m] && this.is(m) && !this.src[m]) y = Math.max(y, Math.min(H(m), this.z[k] - 0.01)); if (y < -1e8) y = this.z[k] - 0.3; }
      id.set(k, n = pos.length / 3); pos.push(...comb([d, R + y], [c, -R])); nor.push(...d); vel.push(a, b, (this.i0 % 4096 + k % W) * this.L, (this.j0 % 4096 + ((k / W) | 0)) * this.L); info.push(dep, fall); return n; };
    const done = new Set<number>(); for (const k of this.list) { if (this.src[k] || this.h[k] <= FILM) continue; for (const q of [k, k - 1, k - W, k - W - 1]) { if (done.has(q) || !this.dom[q] || !this.dom[q + 1] || !this.dom[q + W] || !this.dom[q + W + 1]) continue; done.add(q); const A = put(q), B = put(q + 1), C = put(q + W + 1), D = put(q + W); ix.push(A, B, C, A, C, D); } } return { pos, vel, info, nor, ix };
  }
  /** 範囲の水を、まとまりごとの覚えに書きもどす */
  private stow() { if (this.f < 0) return; const seen = new Map<string, Map<number, number>>(); for (const k of this.list) { if (this.dom[k] !== 2) continue; const i = this.i0 + k % W, j = this.j0 + ((k / W) | 0), key = chunkOf(this.f, i, j); let m = seen.get(key); if (!m) { m = this.kept.get(key) ?? new Map(); seen.set(key, m); this.kept.set(key, m); } const q = (j & 63) * CHUNK + (i & 63); if (!this.src[k] && this.h[k] > 0.004) m.set(q, this.h[k]); else m.delete(q); } }
  private last = new Map<string, string>();
  /** 前に取り出してから変わった、保存する水 */
  take(): Wet[] { this.stow(); this.dirty = false; const o: Wet[] = []; for (const [key, m] of this.kept) { const wet = [...m].filter(([, v]) => v >= 0.005).sort((a, b) => a[0] - b[0]).flatMap(([q, v]) => [q, Math.min(29999, Math.round(v * 1000 / 5) * 5)]), t = wet.join(); if (t === (this.last.get(key) ?? '')) continue; this.last.set(key, t); o.push({ key, wet }); } return o; }
}
