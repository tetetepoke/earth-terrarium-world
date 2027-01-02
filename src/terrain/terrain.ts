// 継ぎ目のない地形（試作）。地球上の向き → 高さ。宇宙から足元まで、この関数1つだけを使う。
//
//  高さ = 科学計算の標高（セルの中心では、その値と必ず同じ陸・海になる）
//       + 起伏の補完（大きさは傾斜と岩石から。乱数は地球全体で1つの種と、向きの3次元座標から作る）
//       − 川の谷（科学計算の「流れる先」と流量をたどる。水面は下流へ必ず下がる）
//       − 湖（科学計算の湖の深さ。1つの湖の水面は平ら。版2から）
//
// 科学計算の値は読むだけ。補った分は sample().added で区別できる。
// 式を変えると建物が埋まるので、変えるときは TERRAIN_VERSION を上げ、前の版も残す。
// TerrainSource に lake を渡さなければ、版1（湖なし）の地形になる。湖の近くと、湖につながる川のほかは、版1と同じ高さ。
import type { Pools } from './pools';
import type { Rivers } from './rivers';
import type { Edits } from './edit';
import { CubeSphereGrid, dirToFace, faceToDir, type Vec3 } from '@et/sim/cubesphere';
import { Noise3 } from '@et/sim/noise';
import { STREAM_DETAIL, Streams } from './streams';

export const TERRAIN_VERSION = 3;
/** 作る細かさの限界 [m] */
export const FINEST = 2;
/** 川として通す最小の流量 [m³/s]（generateRegion と同じ） */
const RIVER_Q = 50;
/** 川の水面の最小の傾き。大きな川の下流の代表値（およそ 1/300,000〜1/10,000）の小さい側 */
const RIVER_GRADE = 3e-6;
const ROUGH = [0.6, 0.6, 1, 1, 0.35]; // 岩石の種類ごとの険しさ（generateRegion と同じ）

export interface TerrainSource { N: number; seed: string; planetRadius: number; seaLevel: number; height: Float32Array; slope: Float32Array; rock: Uint8Array; receiver: Int32Array; discharge: Float32Array;
  /** 湖の水の量。科学計算の値のまま（kg/m²。1000 で 1 m） */ lake?: Float32Array;
  /** 版1のころに建てた家。湖の中になる所は、島として残す */ keep?: Vec3[];
  /** 版3から：沢・小川・池。1年の雨 [mm] と気温 [℃]。渡さなければ、版2の地形になる */ rain?: Float32Array; temp?: Float32Array; /** 沢ができる前に作った物。そのまわりの地面は変えない */ hold?: Vec3[] }
export interface Sample {
  /** 海面からの高さ [m] */ height: number;
  /** 科学計算の標高（セルの間は補間） [m] */ science: number;
  /** 補った分（起伏・海岸線・谷） [m] */ added: number;
  /** 水面の高さ。水が無ければ null */ water: number | null;
  kind: 'land' | 'sea' | 'river' | 'lake';
  /** いちばん近い川か湖の岸までの、およその距離 [m]。水の中は負。遠ければ Infinity */ bank: number;
  /** それは川か、湖か */ by: 'river' | 'lake';
  /** 沢・小川・池（streams.ts） */ small?: true;
}
/** 川の1区間：直線 a→b（向き）、両端の水面の高さ・川幅の半分、深さ、谷底の平地の広さ [川幅の半分の何倍か] */
export interface Seg { a: Vec3; b: Vec3; za: number; zb: number; ha: number; hb: number; depth: number; plain: number; /** 岸から離れるほど、ならした地面が下がる傾き */ fall: number }

/** 湖の岸の位置。湖のセルの中心で1、となりのセルとの境目で0.5 になる値が、これより大きい所が湖 */
const SHORE = 0.6, WOBBLE = 0.08;
/** 水面の差がこれより小さい、となり合う湖のセルは、1つの湖とする [m] */
const SAME_LAKE = 5;
/** 版1の家を残す島：平らな所の半径と、水面からの高さ [m] */
const ISLE = 80, ISLE_UP = 3, ISLE_SLOPE = 0.05;
/** 角の丸い、小さい方・大きい方 */
const smin = (a: number, b: number, k: number) => Math.min(a, b) - (k > 0 ? Math.max(0, k - Math.abs(a - b)) ** 2 / (4 * k) : 0), smax = (a: number, b: number, k: number) => -smin(-a, -b, k);
const smooth = (x: number) => { const u = x < 0 ? 0 : x > 1 ? 1 : x; return u * u * (3 - 2 * u); };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export class WorldTerrain {
  /** 変える前の地面の、格子の点の高さ（node.ts の natural が使う）。地形の決め方を変えたら空にする */ readonly lattice = new Map<number, { h: number; safe: boolean }>();
  readonly grid: CubeSphereGrid;
  readonly R: number;
  /** セル1辺のおよその長さ [m] */
  readonly cellSize: number;
  private elev: Float64Array; private corner: Float32Array;
  private relief: Float32Array; private reliefCorner: Float32Array;
  private ridge: Float32Array; private ridgeCorner: Float32Array;
  /** セルの中を通る川の区間 */
  readonly segs: (Seg[] | undefined)[];
  /** セルの中心を通る川の水面の高さ。川が無ければ NaN */
  readonly river: Float64Array;
  /** セルがどの湖か（湖でなければ −1）と、湖ごとの水面の高さ */
  readonly lakeOf: Int16Array; readonly lakes: number[] = [];
  /** 島として残す所（建てた家） */
  /** 遊ぶ人が変えた地面。sample() には入らない（元の地形は変えない）。足元の高さと、描く地面だけが使う */ edit: Edits | null = null;
  /** 掘った所を流れる水。歩く画面だけが使う */ pools: Pools | null = null; /** 人工河川の水 */ rivers: Rivers | null = null;
  keep: Vec3[];
  private nLake: Noise3;
  private nWarp: Noise3; private nRelief: Noise3; private nRidge: Noise3;

  constructor(readonly src: TerrainSource) {
    const g = this.grid = new CubeSphereGrid(src.N), n = g.cellCount;
    this.R = src.planetRadius; this.cellSize = 2 * Math.PI * this.R / (4 * src.N);
    this.elev = Float64Array.from({ length: n }, (_, c) => src.height[c] - src.seaLevel);
    this.corner = g.toCorners(this.elev);
    this.relief = Float32Array.from({ length: n }, (_, c) => Math.min(2500, 150 + 40 * src.slope[c] * 111 + (this.elev[c] > 0 ? 0.25 * this.elev[c] : 0)) * ROUGH[src.rock[c]]);
    this.reliefCorner = g.toCorners(this.relief);
    this.ridge = Float32Array.from({ length: n }, (_, c) => ROUGH[src.rock[c]] > 0.8 ? 1 : 0); this.ridgeCorner = g.toCorners(this.ridge);
    this.nWarp = new Noise3(src.seed, 'world-terrain-1-warp'); this.nRelief = new Noise3(src.seed, 'world-terrain-1-relief'); this.nRidge = new Noise3(src.seed, 'world-terrain-1-ridge');
    this.nLake = new Noise3(src.seed, 'world-terrain-2-lake'); this.keep = src.keep ?? [];
    this.river = new Float64Array(n).fill(NaN); this.segs = new Array(n); this.lakeOf = new Int16Array(n).fill(-1); if (src.lake) this.findLakes(src.lake);
    this.traceRivers(); if (src.rain && src.temp) this.streams = new Streams(this, src.rain, src.temp, src.hold);
  }
  /** 沢・小川・池。版2の地形には無い */ streams: Streams | null = null;

  // ---------- 科学計算の値の補間 ----------
  /** セルを4つに分けて補間する。中心はそのセルの値、辺の中点は両側の平均、角は接するセルの平均。どの境目でも両側が同じ値になる */
  private blend(cell: ArrayLike<number>, corner: ArrayLike<number>, f: number, x: number, y: number) {
    const g = this.grid, N = g.N, i = Math.min(N - 1, Math.max(0, Math.floor(x))), j = Math.min(N - 1, Math.max(0, Math.floor(y))), c = g.cell(f, i, j), fx = x - i, fy = y - j;
    const rx = fx >= 0.5, ry = fy >= 0.5, v = cell[c], ex = (v + cell[g.neighbors[c * 4 + (rx ? 0 : 1)]]) / 2, ey = (v + cell[g.neighbors[c * 4 + (ry ? 2 : 3)]]) / 2;
    const k = corner[g.cornerIndex[f * (N + 1) * (N + 1) + (j + (ry ? 1 : 0)) * (N + 1) + i + (rx ? 1 : 0)]], a = Math.abs(fx - 0.5) * 2, b = Math.abs(fy - 0.5) * 2;
    return lerp(lerp(v, ex, a), lerp(ey, k, a), b);
  }
  /** セルの標高 [m] */
  elev0(c: number) { return this.elev[c]; }
  /** 科学計算の標高 [m]（補間だけ） */
  science(d: Vec3) { const p = dirToFace(d[0], d[1], d[2]), N = this.grid.N; return this.blend(this.elev, this.corner, p.f, (p.s + 1) / 2 * N, (p.t + 1) / 2 * N); }

  // ---------- 湖 ----------
  /** となり合う、水面の高さがほぼ同じセルを1つの湖にまとめる。水面は、面積で平均して平らにする */
  private findLakes(lake: Float32Array) {
    const g = this.grid, top = (c: number) => this.elev[c] + lake[c] / 1000;
    for (let c = 0; c < g.cellCount; c++) {
      if (!(lake[c] > 0) || this.elev[c] < 0 || this.lakeOf[c] >= 0) continue; const id = this.lakes.length, list = [c]; this.lakeOf[c] = id;
      for (let k = 0; k < list.length; k++) for (let q = 0; q < 4; q++) { const o = g.neighbors[list[k] * 4 + q]; if (lake[o] > 0 && this.elev[o] >= 0 && this.lakeOf[o] < 0 && Math.abs(top(o) - top(list[k])) < SAME_LAKE) { this.lakeOf[o] = id; list.push(o); } }
      let sum = 0, w = 0; for (const o of list) { sum += top(o) * g.solidAngle[o]; w += g.solidAngle[o]; } this.lakes.push(sum / w);
    }
  }
  /** 近くの湖。s：岸までのおよその距離 [m]（湖の中は負）、deep：水の深さのめやす [m] */
  private lakesAt(d: Vec3, f: number, x: number, y: number, detail: number): { z: number; s: number; deep: number }[] {
    const g = this.grid, N = g.N, i = Math.min(N - 1, Math.max(0, Math.floor(x))), j = Math.min(N - 1, Math.max(0, Math.floor(y))), c = g.cell(f, i, j), fx = x - i, fy = y - j, rx = fx >= 0.5, ry = fy >= 0.5, L = this.lakeOf;
    const k = g.cornerIndex[f * (N + 1) * (N + 1) + (j + (ry ? 1 : 0)) * (N + 1) + i + (rx ? 1 : 0)] * 4, C = g.cornerCells; let any = false; for (let q = 0; q < 4; q++) if (C[k + q] >= 0 && L[C[k + q]] >= 0) any = true; if (!any) return NO_LAKE;
    const ex = g.neighbors[c * 4 + (rx ? 0 : 1)], ey = g.neighbors[c * 4 + (ry ? 2 : 3)], a = Math.abs(fx - 0.5) * 2, b = Math.abs(fy - 0.5) * 2, src = this.src.lake!, out: { z: number; s: number; deep: number }[] = [], done: number[] = [];
    const v = this.wave(this.nLake, d, this.R / 40000, detail, 0.47), n = Math.max(-1, Math.min(1, v * 0.16 / WOBBLE));
    for (let q = 0; q < 4; q++) {
      const id = C[k + q] < 0 ? -1 : L[C[k + q]]; if (id < 0 || done.includes(id)) continue; done.push(id);
      const mix = (val: (c: number) => number) => { const m = val(c); let sum = 0, w = 0; for (let e = 0; e < 4; e++) { const o = C[k + e]; if (o >= 0) { sum += val(o) * g.solidAngle[o]; w += g.solidAngle[o]; } } return lerp(lerp(m, (m + val(ex)) / 2, a), lerp((m + val(ey)) / 2, sum / w, a), b); };
      out.push({ z: this.lakes[id], s: (SHORE - mix(o => L[o] === id ? 1 : 0) - n * WOBBLE) * this.cellSize, deep: Math.max(2, mix(o => L[o] === id ? src[o] / 1000 : 0) * (1 + 0.3 * n)) });
    }
    return out;
  }

  // ---------- 川 ----------
  private traceRivers() {
    const g = this.grid, s = this.src, n = g.cellCount, L = this.cellSize, land = (c: number) => this.elev[c] >= 0, has = (c: number) => land(c) && s.discharge[c] / 1000 > RIVER_Q;
    const to = Int32Array.from(s.receiver), next = (c: number) => to[c], z = this.river, lk = this.lakeOf, inLake = (c: number) => lk[c] >= 0, G = RIVER_GRADE * L, depth = (c: number) => 0.27 * (s.discharge[c] / 1000) ** 0.4;
    // 上流から順に並べる（流れる先が後になる）
    const into = new Int32Array(n), order: number[] = [];
    for (let c = 0; c < n; c++) if (has(c) && next(c) >= 0 && has(next(c))) into[next(c)]++;
    for (let c = 0; c < n; c++) if (has(c) && !into[c]) order.push(c);
    for (let k = 0; k < order.length; k++) { const r = next(order[k]); if (r >= 0 && has(r) && --into[r] === 0) order.push(r); }
    // 下から：海に出る川の水面は、海面より下がらない
    const floor = new Float64Array(n).fill(-Infinity);
    for (let k = order.length - 1; k >= 0; k--) { const c = order[k], r = next(c); 
      const need = r < 0 ? -Infinity : (!land(r) ? 0 : floor[r]) + G;
      // 湖の水面はその湖の高さ。流れ出る先の方が高い湖は、あふれていない（出口のない湖）
      if (inLake(c)) { floor[c] = this.lakes[lk[c]]; if (r >= 0 && lk[r] !== lk[c] && need > floor[c]) to[c] = -1; }
      // 先の湖より低い土地の川は、そこで終わる（乾いたくぼ地にしみこむ）
      else if (r >= 0 && land(r) && s.lake && need > this.elev[c] + 1) to[c] = -1;
      else if (r >= 0) floor[c] = need;
    }
    // 上から：上流の水面より低くする。起伏の大きい土地では、谷底（起伏の低い側）を流れる
    const top = new Float64Array(n).fill(Infinity), high = new Uint8Array(n); // high：先の湖に合わせて水面が高い川。まわりの低い土地も、ゆるやかに持ち上げる
    for (const c of order) {
      const low = this.elev[c] - 2 - 0.5 * Math.min(this.relief[c], this.elev[c] * 0.85);
      z[c] = inLake(c) ? floor[c] : Math.max(floor[c], Math.min(low, top[c])); if (s.lake && !inLake(c) && floor[c] > low + 1 && floor[c] > this.elev[c] * 0.15 + 5) high[c] = 1; const r = next(c);
      if (r >= 0 && has(r)) top[r] = Math.min(top[r], z[c] - G);
    }
    // 道すじ：流れこむ辺の中点から、中心へ引かれながら曲がって、流れ出る点へ。支流は自然に合流する
    const N = g.N, mid = (c: number, q: number): Vec3 => { const f = g.faceOf(c), { i, j } = g.ijOf(c), e = [[1, 0.5], [0, 0.5], [0.5, 1], [0.5, 0]][q]; return faceToDir(f, -1 + (i + e[0]) * 2 / N, -1 + (j + e[1]) * 2 / N); };
    const ctr = (c: number): Vec3 => [g.center[c * 3], g.center[c * 3 + 1], g.center[c * 3 + 2]], side = (c: number, to: number) => [0, 1, 2, 3].find(q => g.neighbors[c * 4 + q] === to)!;
    const mix = (...w: [Vec3, number][]): Vec3 => { const v: Vec3 = [0, 0, 0]; for (const [p, k] of w) { v[0] += p[0] * k; v[1] += p[1] * k; v[2] += p[2] * k; } const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };
    const add = (c: number, x: Omit<Seg, 'depth' | 'plain' | 'fall'>, of: number) => { (this.segs[c] ??= []).push({ ...x, depth: depth(of), plain: this.ridge[of] ? 2 : 7, fall: high[of] || high[c] ? 0.02 : 0.06 }); };
    const width = (c: number) => 2.3 * Math.sqrt(s.discharge[c] / 1000), inflow: number[][] = [];
    for (const c of order) { const r = next(c); if (r >= 0 && has(r)) (inflow[r] ??= []).push(c); }
    // セルの辺での水面：湖に入る川も、湖から出る川も、辺のところで湖の水面とほぼ同じ高さにする
    const edge = (u: number, r: number) => inLake(u) ? (lk[u] === lk[r] ? z[u] : z[u] - G / 2) : inLake(r) ? z[r] + G / 2 : (z[u] + z[r]) / 2;
    for (const c of order) {
      const r = next(c), from = inflow[c] ?? [], C = ctr(c), hc = width(c);
      if (r < 0) { if (s.receiver[c] < 0) continue; // 出口のない湖と、とちゅうで終わる川
        for (const u of from) { const I = mid(c, side(c, u)), zi = edge(u, c), q = mix([I, 0.96], [C, 0.04]); add(c, { a: I, b: q, za: zi, zb: z[c], ha: (width(u) + hc) / 2, hb: hc }, c); add(c, { a: q, b: C, za: z[c], zb: z[c], ha: hc, hb: hc * (inLake(c) ? 1 : 0.4) }, c); } continue; }
      const m = mid(c, side(c, r)); let out = m, zo: number, ho = hc;
      if (land(r)) { const zr = has(r) ? z[r] : z[c] - G; zo = has(r) ? edge(c, r) : (z[c] + zr) / 2; ho = has(r) ? (hc + width(r)) / 2 : hc; if (!has(r)) add(r, { a: m, b: ctr(r), za: zo, zb: zr, ha: hc, hb: hc * 0.5 }, c); }
      else { // 海へ出る川：補間した標高が 0 m になる所（海岸）で、水面も 0 m にする
        const hm = (this.elev[c] + this.elev[r]) / 2;
        if (hm <= 0) { const t = this.elev[c] / (this.elev[c] - hm || 1); out = mix([C, 1 - t], [m, t]); zo = 0; add(c, { a: out, b: m, za: 0, zb: 0, ha: hc, hb: hc }, c); }
        else { const t = hm / (hm - this.elev[r]); zo = z[c] * t / (1 + t); const k = mix([m, 1 - t], [ctr(r), t]); add(r, { a: m, b: k, za: zo, zb: 0, ha: hc, hb: hc }, c); }
      }
      if (!from.length) { add(c, { a: C, b: out, za: z[c], zb: zo, ha: hc * 0.6, hb: ho }, c); continue; }
      for (const u of from) {
        const I = mid(c, side(c, u)), zi = edge(u, c), hi = (width(u) + hc) / 2, S = 8;
        const pt = (t: number) => mix([I, (1 - t) ** 2], [C, 2 * t * (1 - t)], [out, t * t]), zz = (t: number) => inLake(c) && t < 0.5 ? (t < 0.02 ? lerp(zi, z[c], t / 0.02) : z[c]) : t < 0.5 ? lerp(zi, z[c], t * 2) : lerp(z[c], zo, t * 2 - 1), hh = (t: number) => t < 0.5 ? lerp(hi, hc, t * 2) : lerp(hc, ho, t * 2 - 1);
        const T = Array.from({ length: S + 1 }, (_, k) => k / S); if (inLake(c)) T.splice(1, 0, 0.02); // 高さのちがう湖の間は、辺のすぐ先で下りる
        for (let k = 0; k + 1 < T.length; k++) add(c, { a: k ? pt(T[k]) : I, b: k + 2 === T.length ? out : pt(T[k + 1]), za: zz(T[k]), zb: zz(T[k + 1]), ha: hh(T[k]), hb: hh(T[k + 1]) }, c);
      }
    }
  }

  // ---------- ゆがみ：海岸線と川を、格子の形から自然な曲線にする ----------
  /** 向き d の地形は、少しずらした向きの値を使う。land：セルの中心ではずらさないので、陸と海の判定は科学計算と一致する */
  private shift(d: Vec3): { n: Vec3; w: number } {
    const p = dirToFace(d[0], d[1], d[2]), N = this.grid.N, x = (p.s + 1) / 2 * N, y = (p.t + 1) / 2 * N, ex = Math.max(Math.abs(x - Math.floor(x) - 0.5), Math.abs(y - Math.floor(y) - 0.5));
    const k = this.R / (this.cellSize * 0.62), A = 0.1 * this.cellSize / this.R, n = this.nWarp, X = d[0] * k, Y = d[1] * k, Z = d[2] * k;
    // 大きな曲がりと、小さな曲がり（海岸の入り江・川の蛇行）
    const v = (o: number) => A * (n.noise(X + o, Y - o, Z + o * 0.5) + 0.34 * n.noise(X * 3.1 - o, Y * 3.1 + o, Z * 3.1) + 0.13 * n.noise(X * 9.7 + o, Y * 9.7, Z * 9.7 - o) + 0.05 * n.noise(X * 31 - o, Y * 31, Z * 31 + o) + 0.014 * n.noise(X * 120, Y * 120 + o, Z * 120 - o));
    return { n: [v(11.3), v(47.9), v(83.1)], w: smooth(ex / 0.3) };
  }
  private moved(d: Vec3, n: Vec3, w: number): Vec3 { const a = d[0] + n[0] * w, b = d[1] + n[1] * w, c = d[2] + n[2] * w, l = 1 / Math.sqrt(a * a + b * b + c * c); return [a * l, b * l, c * l]; }
  /** 川を測るときの向き。内陸ではセルの中心でも曲げる（テスト用に公開） */
  riverDir(d: Vec3): Vec3 { const s = this.shift(d), q = this.moved(d, s.n, s.w), p = dirToFace(q[0], q[1], q[2]), N = this.grid.N; return this.moved(d, s.n, lerp(s.w, 1, smooth(this.blend(this.elev, this.corner, p.f, (p.s + 1) / 2 * N, (p.t + 1) / 2 * N) / 60))); }

  /** detail：作る細かさ [m]。粗くすると、細かい波を順に省く（大きな形は変わらない）。rivers：川の谷を掘るか */
  sample(d: Vec3, detail = FINEST, rivers = true): Sample { const s = this.plain(d, detail, rivers); return this.streams && rivers && detail <= STREAM_DETAIL ? this.streams.carve(d, s) : s; }
  /** 沢・小川・池をほる前の地形 */
  plain(d: Vec3, detail = FINEST, rivers = true): Sample {
    const g = this.grid, N = g.N, sh = this.shift(d), Q = this.moved(d, sh.n, sh.w), p = dirToFace(Q[0], Q[1], Q[2]), x = (p.s + 1) / 2 * N, y = (p.t + 1) / 2 * N;
    const base = this.blend(this.elev, this.corner, p.f, x, y), rel = this.blend(this.relief, this.reliefCorner, p.f, x, y), rid = this.blend(this.ridge, this.ridgeCorner, p.f, x, y);
    // 起伏は、海面をまたがない大きさまで。海岸の近くほど低くなだらか
    const amp = Math.min(rel, Math.abs(base) * 0.85), k = this.R / 20000; // 20 km の波から始め、細かい波を重ねる
    let h = base;
    if (amp > 0.01) {
      // 険しい岩の土地では、約8 km ごとの尾根と谷を加える
      const n = this.wave(this.nRelief, d, k, detail), r = rid > 0 ? Math.max(0, 1 - 1.5 * Math.abs(this.wave(this.nRidge, d, k * 2.5, detail))) : 0;
      h += amp * lerp(n, 0.62 * (2 * r * r - 1) + 0.38 * n, rid);
    }
    // 川と湖を測る向き
    const q = base > 0 ? this.moved(d, sh.n, lerp(sh.w, 1, smooth(base / 60))) : Q, e0 = dirToFace(q[0], q[1], q[2]), c = g.cell(e0.f, Math.min(N - 1, Math.floor((e0.s + 1) / 2 * N)), Math.min(N - 1, Math.floor((e0.t + 1) / 2 * N)));
    // 湖：岸で水面と同じ高さになるように、まわりの起伏をなだらかにする。湖の中は、科学計算の深さへ向かって深くなる
    let lake: { z: number; s: number; deep: number } | null = null, off = Infinity;
    if (this.lakes.length) for (const l of this.lakesAt(d, e0.f, (e0.s + 1) / 2 * N, (e0.t + 1) / 2 * N, detail)) {
      off = Math.min(off, l.s); if (!lake || l.s < lake.s) lake = l;
      if (l.s < 0) { h = l.z - l.deep * (1 - Math.exp(0.03 * l.s / l.deep)); continue; }
      const s = l.s, beach = l.z + 0.03 * Math.min(s, 60), n = 0.5 + 0.35 * this.nRelief.noise(d[0] * 5200, d[1] * 5200, d[2] * 5200) + 0.15 * this.nRelief.noise(d[0] * 31000, d[1] * 31000, d[2] * 31000), k = Math.min(14, s * 0.02);
      h = smax(h, beach + Math.min(7, s * 0.006) * Math.max(0, n) - 0.05 * Math.max(0, s - 3000), k); h = smin(h, beach + 0.01 * Math.min(s, 1500) + 0.25 * Math.max(0, s - 1500), k);
    }
    // 川：谷を掘り、水面より低い岸は持ち上げる
    let bank = Infinity, water: number | null = null, cut = Infinity, fill = -Infinity, vary = 0;
    if (rivers) for (let e = -1; e < 4; e++) for (const s of this.segs[e < 0 ? c : g.neighbors[c * 4 + e]] ?? NONE) {
      const abx = s.b[0] - s.a[0], aby = s.b[1] - s.a[1], abz = s.b[2] - s.a[2], apx = q[0] - s.a[0], apy = q[1] - s.a[1], apz = q[2] - s.a[2];
      const t = Math.max(0, Math.min(1, (abx * apx + aby * apy + abz * apz) / (abx * abx + aby * aby + abz * abz)));
      const cx = s.a[0] + abx * t, cy = s.a[1] + aby * t, cz = s.a[2] + abz * t, m = 1 / Math.sqrt(cx * cx + cy * cy + cz * cz); // 直線は地面の下を通るので、地表へ戻してから測る
      const D = this.R * Math.hypot(q[0] - cx * m, q[1] - cy * m, q[2] - cz * m), z = lerp(s.za, s.zb, t), half = lerp(s.ha, s.hb, t), o = D - half;
      if (o < 0) { const u = D / half; cut = Math.min(cut, z - s.depth * (1 - u * u) - 0.05); }
      else {
        // 谷の広さは場所によって変える（川から離れるほど効く）
        vary ||= 1 + 0.55 * this.nRelief.noise(d[0] * 2600, d[1] * 2600, d[2] * 2600) + 0.3 * this.nRelief.noise(d[0] * 11000, d[1] * 11000, d[2] * 11000);
        const v = o * lerp(1, vary, smooth(o / 60)), plain = s.plain * half;
        cut = Math.min(cut, z + 0.12 * Math.min(o, 8) + 0.008 * Math.min(v, plain) + 0.2 * Math.max(0, v - plain)); fill = Math.max(fill, z + 0.12 * Math.min(o, 8) - s.fall * Math.max(0, v - 25));
      }
      if (o < bank) { bank = o; water = z; }
    }
    if (bank < Infinity) {
      const dry = Math.min(h, 0.03 * off), k = Math.min(14, Math.max(0, bank) * 0.04, Math.max(0, off) * 0.02); // 谷の縁を丸める
      h = k > 0 && cut < Infinity ? Math.min(h, cut) - Math.max(0, k - Math.abs(h - cut)) ** 2 / (4 * k) : Math.min(h, cut);
      if (bank >= 0 && dry > 0 && fill > h) h = lerp(h, fill, smooth(dry / 3));
    }
    const science = this.science(d); let by: 'river' | 'lake' = 'river';
    if (lake && lake.s < 0) { // 湖の中。建てた家のまわりは島にする
      let near = lake.s / 2.5; for (const p of this.keep) { const D = this.R * Math.hypot(d[0] - p[0], d[1] - p[1], d[2] - p[2]); if (D > 1500) continue; h = Math.max(h, lake.z + ISLE_UP - ISLE_SLOPE * Math.max(0, D - ISLE)); near = Math.max(near, ISLE + ISLE_UP / ISLE_SLOPE - D); }
      const wet = h < lake.z; return { height: h, science, added: h - science, water: wet ? lake.z : null, kind: wet ? 'lake' : 'land', bank: wet ? Math.min(-0.01, near) : Math.max(0, near), by: 'lake' };
    }
    const sea = h < 0, river = bank < 0 && water !== null && water > h && base >= 0; if (!river && off / 2.5 < bank) { bank = off / 2.5; by = 'lake'; }
    return { height: h, science, added: h - science, water: river ? water : sea ? 0 : null, kind: river ? 'river' : sea ? 'sea' : 'land', bank, by };
  }
  /** いろいろな長さの波の重ね合わせ。細かい波ほど小さい。detail の近くの波は少しずつ消す（粗さの切り替えで段ができない） */
  private wave(n: Noise3, d: Vec3, k: number, detail: number, fall = 0.62) {
    let sum = 0, a = 1, f = k, len = this.R / k;
    for (let o = 0; o < 14 && len > detail * 2; o++) { sum += a * smooth(len / (detail * 2) - 1) * n.noise(d[0] * f + o * 17.31, d[1] * f - o * 9.17, d[2] * f + o * 3.71); f *= 2.05; len /= 2.05; a *= o < 5 ? fall : 0.47; }
    return sum / 2.2;
  }
}
const NONE: Seg[] = [], NO_LAKE: { z: number; s: number; deep: number }[] = [];
