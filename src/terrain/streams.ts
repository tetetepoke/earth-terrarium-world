// 沢・小川・池：科学計算の大きな川（毎秒50トン以上、約150 km おき）の間を、雨と標高からおぎなう。科学計算の値は読むだけで、変えない。
// 約1.2 km ごとに、いちばん低い所を「節」に選び、低い方の節へ流す。必ず下るので、逆流もとぎれも無く、支流は節で合流して、大きな川・湖・海へ入る。
// 場所だけから決まるので、いつ来ても、どの端末でも同じ。保存はしない。水の量・川幅・深さは、見て遊べる大きさにしてある（ゲームの決まりで、科学の値ではない）
import { dirToFace, faceToDir, type Vec3 } from '@et/sim/cubesphere';
import type { Sample, WorldTerrain } from './terrain';
import { comb, cross, dot, unit } from './vec';

/** 節の細かさ、探すための区画の細かさ、これより粗い地面には作らない [m] */
export const NODE = 13, BUCKET = 16, STREAM_DETAIL = 40;
/** 谷がまわりの地面を変える広さ [m]。家などを守る広さ [m] */
const REACH = 130, SAFE = 26, SOFT = 30;
/** 上流をたどる深さ */ const DEEP = 7;
/** 滝にする段差 [m] */ const FALL = 2.4;
export interface Node { key: string; f: number; i: number; j: number; d: Vec3; /** 水面の高さ [m] */ z: number; /** 大きな川・湖・海 */ sink: boolean; /** ここで集まる水 [m³/s] */ q: number }
export interface Piece { a: Vec3; b: Vec3; za: number; zb: number; ha: number; hb: number; depth: number; /** 流れの速さ [m/秒] */ speed: number; /** 上流の節からの道のり [m] */ s: number; len: number; fall: boolean; /** 流れる水の量 [m³/秒] */ q: number; /** どの区間か */ of: string }
export interface Pond { key: string; d: Vec3; z: number; r: number; depth: number; /** 流れ出る先があるか */ open: boolean; /** 平らで浅い湿地 */ marsh: boolean }
interface Bucket { pieces: Piece[]; ponds: Pond[] }
const mixv = (a: Vec3, b: Vec3, t: number): Vec3 => unit([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t, clamp = (x: number, a: number, b: number) => x < a ? a : x > b ? b : x, smooth = (x: number) => { const u = clamp(x, 0, 1); return u * u * (3 - 2 * u); };
function rnd(a: number, b: number, c: number) { let h = Math.imul(a | 0, 0x9e3779b1) ^ Math.imul((b | 0) + 0x5bd1e995, 0x85ebca6b) ^ Math.imul((c | 0) + 0x1b873593, 0xc2b2ae35); h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; }
/** 流量 [m³/s] → 川幅の半分・深さ [m] */
export const halfOf = (q: number) => Math.min(9, 1.7 + 3.3 * Math.sqrt(q)), depthOf = (q: number) => Math.min(2.2, 0.42 + 0.95 * q ** 0.45);
/** これより水が少ない所は、ふだん流れていない */ const DRY = 0.0045;

export class Streams {
  private nodes = new Map<string, Node>(); private to = new Map<string, Node | null>(); private far = new Map<string, boolean>(); private sums = new Map<string, number>(); private segs = new Map<string, Piece[]>(); private buckets = new Map<string, Bucket>();
  private M = 2 ** NODE; readonly size: number;
  constructor(private T: WorldTerrain, private rain: ArrayLike<number>, private temp: ArrayLike<number>, private hold: Vec3[] = []) { this.size = Math.PI * T.R / 2 / this.M; }
  /** 川ができる前に建てた物を守る */
  setHold(l: Vec3[]) { this.hold = l; this.segs.clear(); this.buckets.clear(); this.T.lattice.clear(); }
  private gap(a: Vec3, b: Vec3) { return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) * this.T.R; }
  private cellOf(d: Vec3): [number, number, number] { const p = dirToFace(d[0], d[1], d[2]), M = this.M; return [p.f, Math.min(M - 1, Math.floor((p.s + 1) / 2 * M)), Math.min(M - 1, Math.floor((p.t + 1) / 2 * M))]; }
  /** 区画の中の点。面のはしを越えたら、となりの面の区画に直す */
  private at(f: number, x: number, y: number): Vec3 { return faceToDir(f, -1 + x * 2 / this.M, -1 + y * 2 / this.M); }
  private side(n: { f: number; i: number; j: number }, a: number, b: number): Node { const x = n.i + a, y = n.j + b; return x >= 0 && y >= 0 && x < this.M && y < this.M ? this.node(n.f, x, y) : this.node(...this.cellOf(this.at(n.f, x + 0.5, y + 0.5))); }

  node(f: number, i: number, j: number): Node {
    const key = `${f}/${i}/${j}`; let n = this.nodes.get(key); if (n) return n; if (this.nodes.size > 30000) { this.nodes.clear(); this.to.clear(); this.far.clear(); this.sums.clear(); }
    let best: Vec3 | null = null, low = Infinity, wetD: Vec3 | null = null, wetS: Sample | null = null, nearD: Vec3 | null = null, bank = Infinity; const T = this.T;
    for (let k = 0; k < 9; k++) {
      const d = this.at(f, i + 0.2 + 0.3 * (k % 3) + (rnd(i, j, k + f * 16) - 0.5) * 0.18, j + 0.2 + 0.3 * Math.floor(k / 3) + (rnd(j, i, k + 9 + f * 16) - 0.5) * 0.18), s = T.plain(d, 60);
      if (s.kind !== 'land') { if (!wetS || s.bank < wetS.bank) { wetS = s; wetD = d; } continue; } if (s.height < low) { low = s.height; best = d; } if (s.bank < bank) { bank = s.bank; nearD = d; }
    }
    // 大きな川や湖がこの区画を通るなら、その水ぎわを流れこむ先にする
    if (!wetD && nearD && bank < this.size * 0.8) { const E = unit(cross(Math.abs(nearD[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], nearD)), N = cross(nearD, E); for (const m of [1.15, 1.6, 2.4]) { for (let a = 0; a < 12 && !wetD; a++) { const r = (bank * m + 6) / T.R, d = unit(comb([nearD, 1], [E, Math.cos(a * Math.PI / 6) * r], [N, Math.sin(a * Math.PI / 6) * r])), s = T.plain(d, 60); if (s.kind !== 'land') { const c = this.cellOf(d); if (c[0] === f && c[1] === i && c[2] === j) { wetD = d; wetS = s; } } } if (wetD) break; } }
    if (wetD) n = { key, f, i, j, d: wetD, z: wetS!.water ?? 0, sink: true, q: 0 };
    else {
      let d = best!; { const E = unit(cross(Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], d)), N = cross(d, E), r = this.size * 0.13 / T.R, d0 = d; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const e = unit(comb([d0, 1], [E, a * r], [N, b * r])), s = T.plain(e, 60); if (s.kind === 'land' && s.height < low) { low = s.height; d = e; } } }
      const w = T.riverDir(d), c = T.grid.cellAt(w[0], w[1], w[2]), mm = this.rain[c], keep = clamp(0.62 - this.temp[c] * 0.012, 0.12, 0.7); n = { key, f, i, j, d, z: Math.max(0.3, low - 0.5), sink: false, q: this.temp[c] < -12 ? 0 : this.size ** 2 * mm / 1000 * keep / 3.156e7 };
    }
    this.nodes.set(key, n); return n;
  }
  private straight(n: Node): Node | null { let b: Node | null = null, v = 0; for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) { if (!x && !y) continue; const o = this.side(n, x, y); if (o.key === n.key || o.z > n.z - 0.3) continue; const g = (n.z - o.z) / Math.max(80, this.gap(n.d, o.d)); if (g > v) { v = g; b = o; } } return b; }
  /** 流れる先。くぼ地なら、2つ先までの低い節へあふれ出る。それも無ければ、池で終わる */
  next(n: Node): Node | null {
    if (n.sink) return null; const old = this.to.get(n.key); if (old !== undefined) return old; let b = this.straight(n);
    // ななめの流れが、ほかの流れと交差しないようにする：高い方は、ななめをやめる
    if (b && b.f === n.f && b.i !== n.i && b.j !== n.j) { const c = this.node(n.f, b.i, n.j), e = this.node(n.f, n.i, b.j), cut = (p: Node, q: Node) => p.z < n.z && this.straight(p)?.key === q.key; if (cut(c, e) || cut(e, c)) { const l = [c, e].filter(o => o.z < n.z - 0.3).sort((p, q) => p.z - q.z); b = l[0] ?? null; } }
    let deep = false; if (!b) { let v = 0; for (let x = -2; x <= 2; x++) for (let y = -2; y <= 2; y++) { if (Math.max(Math.abs(x), Math.abs(y)) < 2) continue; const o = this.side(n, x, y); if (o.z > n.z - 0.5) continue; const g = (n.z - o.z) / this.gap(n.d, o.d); if (g > v) { v = g; b = o; } } deep = !!b; }
    this.to.set(n.key, b); this.far.set(n.key, deep); return b;
  }
  /** 上流から集まる水 [m³/s] */
  flow(n: Node, deep = DEEP): number {
    const k = `${n.key}:${deep}`, old = this.sums.get(k); if (old !== undefined) return old; let q = n.q; if (deep > 0) for (let x = -2; x <= 2; x++) for (let y = -2; y <= 2; y++) { if (!x && !y) continue; const o = this.side(n, x, y); if (o.z <= n.z || o.sink) continue; if (this.next(o)?.key === n.key && (Math.max(Math.abs(x), Math.abs(y)) < 2 || this.far.get(o.key))) q += this.flow(o, deep - 1); }
    this.sums.set(k, q); return q;
  }
  private heading(n: Node): Vec3 { const b = this.next(n), a = b ?? n; return b ? unit(comb([b.d, 1], [n.d, -dot(b.d, n.d)])) : unit(cross([0.3, 1, 0.2], a.d)); }
  private free(d: Vec3) { let g = Infinity; for (const h of this.hold) g = Math.min(g, this.gap(h, d)); return g; }

  /** 登りをできるだけさけて、谷づたいに行く道（約70 m ごとの点） */
  private route(n: Node, m: Node): Vec3[] {
    const T = this.T, R = T.R, L = this.gap(n.d, m.d), K = Math.max(3, Math.round(L / 72)), P = 3, W = 7, st = L / K / R, ax = unit(comb([m.d, 1], [n.d, -dot(m.d, n.d)])), bx = cross(ax, n.d), A = K + 1 + P * 2, B = W * 2 + 1, N = A * B, at: Vec3[] = [], h = new Float64Array(N);
    for (let a = 0; a < A; a++) for (let b = 0; b < B; b++) { const k = a * B + b, t = (a - P) / K, base = t <= 0 || t >= 1 ? unit(comb([n.d, 1], [ax, (a - P) * st])) : mixv(n.d, m.d, t), d = a === P && b === W ? n.d : a === P + K && b === W ? m.d : unit(comb([base, 1], [bx, (b - W) * st])); at.push(d); const s = T.plain(d, 40); h[k] = s.kind === 'land' ? s.height : (s.water ?? 0); if (this.hold.length) h[k] += 160 * smooth((110 - this.free(d)) / 70); }
    const S = P * B + W, E = (P + K) * B + W, cost = new Float64Array(N).fill(Infinity), from = new Int32Array(N).fill(-1), done = new Uint8Array(N), len = L / K; cost[S] = 0; h[S] = n.z; h[E] = m.z;
    for (;;) { let k = -1, v = Infinity; for (let q = 0; q < N; q++) if (!done[q] && cost[q] < v) { v = cost[q]; k = q; } if (k < 0 || k === E) break; done[k] = 1; const a = (k / B) | 0, b = k % B; for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) { const c = a + x, e = b + y; if ((!x && !y) || c < 0 || e < 0 || c >= A || e >= B) continue; const q = c * B + e, w = v + len * Math.hypot(x, y) + 26 * Math.max(0, h[q] - h[k]) + 1.6 * Math.max(0, h[q] - n.z); if (w < cost[q]) { cost[q] = w; from[q] = k; } } }
    const o: Vec3[] = []; for (let k = E; k >= 0; k = from[k]) o.push(at[k]); return o.reverse();
  }
  /** 節から、流れる先までの道すじ。低い所を通り、平らな所では曲がる。急な所は滝になる */
  path(n: Node): Piece[] {
    const old = this.segs.get(n.key); if (old) return old; if (this.segs.size > 4000) this.segs.clear(); const out: Piece[] = [], m = this.next(n), q = this.flow(n); this.segs.set(n.key, out); if (!m || q < DRY) return out;
    const T = this.T, R = T.R, L = this.gap(n.d, m.d), qb = m.sink ? q : Math.max(q, this.flow(m)), grade = Math.max(0, n.z - m.z) / L, way = this.route(n, m), pts: Vec3[] = [];
    // 角をとって、なめらかな曲線にする。節では、ほかの流れとまっすぐつながる
    for (let r = 0; r < 2; r++) { const w = way.slice(); for (let k = 1; k + 1 < way.length; k++) way[k] = unit(comb([w[k - 1], 1], [w[k], 2], [w[k + 1], 1])); }
    const ghost = (d: Vec3, t: Vec3, k: number) => unit(comb([d, 1], [t, k * 70 / R])), P = [ghost(n.d, this.heading(n), -1), ...way, ghost(m.d, m.sink ? unit(comb([m.d, 1], [n.d, -dot(m.d, n.d)])) : this.heading(m), 1)], swing = 13 * smooth((0.05 - grade) / 0.05) + 2.5, ph = rnd(n.i, n.j, n.f + 77) * 6.283; let run0 = 0;
    for (let k = 1; k + 2 < P.length; k++) { const [a, b, c, d] = [P[k - 1], P[k], P[k + 1], P[k + 2]], step = Math.max(2, Math.round(this.gap(b, c) / 16)); for (let i = 0; i < step; i++) { const t = i / step, u = t * t, v = u * t, p = unit(comb([a, -0.5 * v + u - 0.5 * t], [b, 1.5 * v - 2.5 * u + 1], [c, -1.5 * v + 2 * u + 0.5 * t], [d, 0.5 * v - 0.5 * u])), l = unit(cross(comb([c, 1], [b, -1]), p)), e = Math.min(1, (k - 1 + t) * 1.2, (P.length - 2 - k - t) * 1.2), w = swing * (Math.sin(ph + run0 / 17) + 0.5 * Math.sin(ph * 2 + run0 / 41)) * Math.max(0, e) * 0.8; pts.push(k === 1 && !i ? n.d : unit(comb([p, 1], [l, w / R]))); run0 += this.gap(b, c) / step; } } pts.push(m.d); const S = pts.length - 1;
    // 水面：地面より少し低く、必ず下る
    const z = [n.z]; let end = S; for (let k = 1; k <= S; k++) { const s = k === S ? null : T.plain(pts[k], 8); if (s && s.kind !== 'land' && s.water !== null && s.water <= z[k - 1] + 0.5) { z.push(Math.min(z[k - 1], s.water)); end = k; break; } z.push(k === S ? m.z : Math.max(m.z + (S - k) * 0.002, Math.min(z[k - 1] - 0.002, s!.height - 0.35))); }
    let deep = 0; for (let k = 1; k < end; k++) deep = Math.max(deep, T.plain(pts[k], 40).height - z[k]); if (deep > 24) return out; // 高い尾根をこえる所には流れない。手前のくぼ地が池になる
    if (this.hold.length && pts.some((p, k) => k > 0 && k < end && this.free(p) < SAFE + 8)) return out; // どうしてもよけられなければ、この区間は流さない
    // 流れの中の段：急な所は、平らな流れと滝をくり返す
    const da = depthOf(q), db = depthOf(qb), ha = halfOf(q), hb = halfOf(qb); let s = 0;
    for (let k = 0; k < end; k++) {
      const A = pts[k], B = pts[k + 1], len = this.gap(A, B), t = k / S, t2 = (k + 1) / S, drop = z[k] - z[k + 1], h1 = lerp(ha, hb, t), h2 = lerp(ha, hb, t2), depth = lerp(da, db, t), run = (p: Omit<Piece, 'speed' | 'of' | 'depth' | 'q'>) => { const g = Math.max(0, p.za - p.zb) / Math.max(0.5, p.len); out.push({ ...p, depth: p.fall ? depth * 0.6 : depth, q: lerp(q, qb, t), speed: p.fall ? 5 : clamp(0.35 + 5.5 * Math.sqrt(g) * Math.sqrt(depth), 0.3, 3.2), of: n.key }); };
      if (drop > FALL && (drop > 6 || rnd(n.i + k, n.j, n.f + 31) > 0.45)) { const e = 1 - 2.6 / len, F = mixv(A, B, e), z1 = z[k] - Math.min(0.12, drop * 0.05); run({ a: A, b: F, za: z[k], zb: z1, ha: h1, hb: lerp(h1, h2, e), s, len: len * e, fall: false }); run({ a: F, b: B, za: z1, zb: z[k + 1], ha: lerp(h1, h2, e), hb: h2, s: s + len * e, len: len * (1 - e), fall: true }); } else run({ a: A, b: B, za: z[k], zb: z[k + 1], ha: h1, hb: h2, s, len, fall: false }); s += len;
    }
    return out;
  }
  /** くぼ地の池と湿地 */
  pond(n: Node): Pond | null {
    if (n.sink) return null; const m = this.next(n), open = !!m && this.path(n).length > 0; if (open && !this.far.get(n.key)) return null; const q = this.flow(n); if (q < DRY * 1.4) return null; const u = rnd(n.i, n.j, n.f + 5), r = Math.min(75, 15 + 26 * u + 60 * Math.sqrt(q)); if (this.free(n.d) < r + SAFE + SOFT) return null; const marsh = u < 0.28; return { key: n.key, d: n.d, z: n.z, r, depth: marsh ? 0.45 : 1.1 + 1.8 * rnd(n.j, n.i, n.f + 6), open, marsh };
  }
  private bucket(d: Vec3): Bucket {
    const p = dirToFace(d[0], d[1], d[2]), B = 2 ** BUCKET, x = Math.min(B - 1, Math.floor((p.s + 1) / 2 * B)), y = Math.min(B - 1, Math.floor((p.t + 1) / 2 * B)), key = `${p.f}/${x}/${y}`; let b = this.buckets.get(key); if (b) return b; if (this.buckets.size > 6000) this.buckets.clear();
    const c = faceToDir(p.f, -1 + (x + 0.5) * 2 / B, -1 + (y + 0.5) * 2 / B), rad = Math.PI * this.T.R / 2 / B * 0.75 + REACH; b = this.within(c, rad); this.buckets.set(key, b); return b;
  }
  /** 重い計算を少しずつ先にすませる。全部すんだら true */
  warm(c: Vec3, r: number, ms: number): boolean { const t0 = performance.now(), [f, i, j] = this.cellOf(c), n = Math.ceil(r / this.size) + 2; for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) { const N = this.side({ f, i, j }, a, b); if (!N.sink && this.gap(N.d, c) < r + this.size * 2) this.path(N); if (performance.now() - t0 > ms) return a === n && b === n; } return true; }
  /** 中心から r [m] 以内にかかる流れと池 */
  within(c: Vec3, r: number): Bucket {
    const [f, i, j] = this.cellOf(c), o: Bucket = { pieces: [], ponds: [] }, seen = new Set<string>(), n = Math.ceil(r / this.size) + 2;
    for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) {
      const N = this.side({ f, i, j }, a, b); if (seen.has(N.key) || N.sink) continue; seen.add(N.key); if (this.gap(N.d, c) > r + this.size * 3) continue; const m = this.next(N);
      if (m) { const ab = comb([m.d, 1], [N.d, -1]), t = clamp(dot(comb([c, 1], [N.d, -1]), ab) / dot(ab, ab), 0, 1); if (this.gap(comb([N.d, 1], [ab, t]), c) < r + 420) for (const p of this.path(N)) { const g = Math.min(this.gap(p.a, c), this.gap(p.b, c)); if (g < r + p.len + 10) o.pieces.push(p); } }
      const w = this.pond(N); if (w && this.gap(w.d, c) < r + w.r * 1.4 + 30) o.ponds.push(w);
    }
    return o;
  }
  /** 池の岸までの距離 [m]。水の中は負。岸はでこぼこ */
  edge(w: Pond, d: Vec3) { const D = this.gap(w.d, d); if (D > w.r * 1.4 + REACH) return Infinity; const v = comb([d, 1], [w.d, -1]), k = 1 / Math.max(1e-12, Math.hypot(...v)), x = v[0] * k, y = v[1] * k, z = v[2] * k, u = w.r * 0.37; return D - w.r * (1 + 0.16 * Math.sin(x * 3 + u) + 0.12 * Math.sin(y * 4 - u) + 0.09 * Math.sin(z * 6 + u * 2)); }
  /** 元の地形 s に、谷・川底・池をほる */
  carve(d: Vec3, s: Sample): Sample {
    if (s.kind !== 'land') return s; const B = this.bucket(d); if (!B.pieces.length && !B.ponds.length) return s; const R = this.T.R; let cut = Infinity, fill = -Infinity, bank = Infinity, water = 0, lake = false, near = Infinity;
    for (const p of B.pieces) {
      const ax = p.a[0], ay = p.a[1], az = p.a[2], bx = p.b[0] - ax, by = p.b[1] - ay, bz = p.b[2] - az, x = d[0] - ax, y = d[1] - ay, z = d[2] - az, l2 = bx * bx + by * by + bz * bz, t = clamp((bx * x + by * y + bz * z) / l2, 0, 1), D = R * Math.hypot(x - bx * t, y - by * t, z - bz * t); if (D > REACH + 12) continue;
      const half = lerp(p.ha, p.hb, t), h = lerp(p.za, p.zb, t), o = D - half; if (o < near) near = o;
      if (o >= bank) continue; bank = o; water = h; lake = false; // いちばん近い流れが決める。滝の上と下が混ざらない
      if (o < 0) { const u = D / half; cut = h - p.depth * (1 - u * u * u) - 0.06; fill = -Infinity; } else { cut = h + 0.3 * Math.min(o, 2) + 0.04 * clamp(o - 2, 0, half * 3) + 0.42 * Math.max(0, o - 2 - half * 3) + 0.5 * Math.max(0, o - 70); fill = h + 0.3 * Math.min(o, 2) - 0.25 * Math.max(0, o - 5); }
    }
    for (const w of B.ponds) {
      const o = this.edge(w, d); if (o > REACH) continue; if (o < near) near = o;
      if (o < 0) { const c = w.z - w.depth * (1 - Math.exp(o / 5)) - 0.04; cut = bank < 0 ? Math.min(cut, c) : c; fill = -Infinity; if (bank >= 0 || w.z > water) { water = w.z; lake = true; } bank = Math.min(bank, o); }
      else if (o < bank) { bank = o; water = w.z; lake = true; cut = w.z + 0.1 * Math.min(o, 5) + 0.03 * clamp(o - 5, 0, 25) + 0.42 * Math.max(0, o - 30); fill = w.z + 0.1 * Math.min(o, 5) - 0.3 * Math.max(0, o - 7); }
    }
    if (near > REACH) return s; let h = s.height; const k = Math.min(9, Math.max(0, bank) * 0.12); h = k > 0 ? Math.min(h, cut) - Math.max(0, k - Math.abs(h - cut)) ** 2 / (4 * k) : Math.min(h, cut); if (bank >= 0 && fill > h) h = fill;
    if (this.hold.length) { const g = this.free(d); if (g < SAFE + SOFT) h = lerp(s.height, h, smooth((g - SAFE) / SOFT)); } h = lerp(h, s.height, smooth((near - REACH + 40) / 40)); h = Math.max(h, Math.min(s.height, 0.15 - (bank < 0 ? 3 : 0))); // 海ぞいで、海面より下まで谷をほらない
    const wet = bank < 0 && water > h; if (!wet && s.bank < bank) return h === s.height ? s : { ...s, height: h, added: h - s.science };
    return { height: h, science: s.science, added: h - s.science, water: wet ? water : null, kind: wet ? lake ? 'lake' : 'river' : 'land', bank: wet ? bank : Math.max(0, bank), by: lake ? 'lake' : 'river', small: true };
  }
  /** その場所の流れ：向きと速さ [m/秒]。流れの外なら null */
  current(d: Vec3): { dir: Vec3; speed: number; fall: boolean } | null { let b: Piece | null = null, v = 0; for (const p of this.bucket(d).pieces) { const ab = comb([p.b, 1], [p.a, -1]), t = clamp(dot(comb([d, 1], [p.a, -1]), ab) / dot(ab, ab), 0, 1), D = this.gap(d, comb([p.a, 1], [ab, t])), h = lerp(p.ha, p.hb, t); if (D < h && 1 - D / h > v) { v = 1 - D / h; b = p; } } if (!b) return null; const ab = comb([b.b, 1], [b.a, -1]); return { dir: unit(comb([ab, 1], [d, -dot(ab, d)])), speed: b.speed * Math.min(1, 0.35 + v), fall: b.fall }; }
  /** その場所を流れる区間 */
  piece(d: Vec3): Piece | null { let b: Piece | null = null, v = Infinity; for (const p of this.bucket(d).pieces) { const ab = comb([p.b, 1], [p.a, -1]), t = clamp(dot(comb([d, 1], [p.a, -1]), ab) / dot(ab, ab), 0, 1), D = this.gap(d, comb([p.a, 1], [ab, t])) - lerp(p.ha, p.hb, t); if (D < v) { v = D; b = p; } } return v < 3 ? b : null; }
  /** いちばん近い水ぎわ（岸から少し陸側）。r [m] より遠ければ null */
  shore(d: Vec3, r: number): Vec3 | null { const B = this.within(d, r); let best: Vec3 | null = null, v = r; for (const p of B.pieces) { if (p.fall) continue; const ab = comb([p.b, 1], [p.a, -1]), t = clamp(dot(comb([d, 1], [p.a, -1]), ab) / dot(ab, ab), 0, 1), c = unit(comb([p.a, 1], [ab, t])), D = this.gap(d, c), h = lerp(p.ha, p.hb, t) + 0.5; if (D - h < v) { v = Math.max(0, D - h); best = D < 0.01 ? d : unit(comb([c, 1], [comb([d, 1], [c, -1]), Math.min(1, h / D)])); } } for (const w of B.ponds) { const D = this.gap(w.d, d), o = this.edge(w, d); if (o < v) { v = Math.max(0, o); best = unit(comb([w.d, 1], [comb([d, 1], [w.d, -1]), Math.min(1, (D - o + 0.5) / Math.max(1, D))])); } } return best; }
}
