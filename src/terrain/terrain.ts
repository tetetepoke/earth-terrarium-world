// 継ぎ目のない地形（試作）。地球上の向き → 高さ。宇宙から足元まで、この関数1つだけを使う。
//
//  高さ = 科学計算の標高（セルの中心では、その値と必ず同じ陸・海になる）
//       + 起伏の補完（大きさは傾斜と岩石から。乱数は地球全体で1つの種と、向きの3次元座標から作る）
//       − 川の谷（科学計算の「流れる先」と流量をたどる。水面は下流へ必ず下がる）
//
// 科学計算の値は読むだけ。補った分は sample().added で区別できる。
// 式を変えると建物が埋まるので、変えるときは TERRAIN_VERSION を上げ、前の版も残す。
import { CubeSphereGrid, dirToFace, faceToDir, type Vec3 } from '@et/sim/cubesphere';
import { Noise3 } from '@et/sim/noise';

export const TERRAIN_VERSION = 1;
/** 作る細かさの限界 [m] */
export const FINEST = 2;
/** 川として通す最小の流量 [m³/s]（generateRegion と同じ） */
const RIVER_Q = 50;
/** 川の水面の最小の傾き。大きな川の下流の代表値（およそ 1/300,000〜1/10,000）の小さい側 */
const RIVER_GRADE = 3e-6;
const ROUGH = [0.6, 0.6, 1, 1, 0.35]; // 岩石の種類ごとの険しさ（generateRegion と同じ）

export interface TerrainSource { N: number; seed: string; planetRadius: number; seaLevel: number; height: Float32Array; slope: Float32Array; rock: Uint8Array; receiver: Int32Array; discharge: Float32Array }
export interface Sample {
  /** 海面からの高さ [m] */ height: number;
  /** 科学計算の標高（セルの間は補間） [m] */ science: number;
  /** 補った分（起伏・海岸線・谷） [m] */ added: number;
  /** 水面の高さ。水が無ければ null */ water: number | null;
  kind: 'land' | 'sea' | 'river';
  /** いちばん近い川の岸までの距離 [m]。川の中は負。遠ければ Infinity */ bank: number;
}
/** 川の1区間：直線 a→b（向き）、両端の水面の高さ・川幅の半分、深さ、谷底の平地の広さ [川幅の半分の何倍か] */
export interface Seg { a: Vec3; b: Vec3; za: number; zb: number; ha: number; hb: number; depth: number; plain: number }

const smooth = (x: number) => { const u = x < 0 ? 0 : x > 1 ? 1 : x; return u * u * (3 - 2 * u); };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export class WorldTerrain {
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
    this.river = new Float64Array(n).fill(NaN); this.segs = new Array(n);
    this.traceRivers();
  }

  // ---------- 科学計算の値の補間 ----------
  /** セルを4つに分けて補間する。中心はそのセルの値、辺の中点は両側の平均、角は接するセルの平均。どの境目でも両側が同じ値になる */
  private blend(cell: ArrayLike<number>, corner: ArrayLike<number>, f: number, x: number, y: number) {
    const g = this.grid, N = g.N, i = Math.min(N - 1, Math.max(0, Math.floor(x))), j = Math.min(N - 1, Math.max(0, Math.floor(y))), c = g.cell(f, i, j), fx = x - i, fy = y - j;
    const rx = fx >= 0.5, ry = fy >= 0.5, v = cell[c], ex = (v + cell[g.neighbors[c * 4 + (rx ? 0 : 1)]]) / 2, ey = (v + cell[g.neighbors[c * 4 + (ry ? 2 : 3)]]) / 2;
    const k = corner[g.cornerIndex[f * (N + 1) * (N + 1) + (j + (ry ? 1 : 0)) * (N + 1) + i + (rx ? 1 : 0)]], a = Math.abs(fx - 0.5) * 2, b = Math.abs(fy - 0.5) * 2;
    return lerp(lerp(v, ex, a), lerp(ey, k, a), b);
  }
  /** 科学計算の標高 [m]（補間だけ） */
  science(d: Vec3) { const p = dirToFace(d[0], d[1], d[2]), N = this.grid.N; return this.blend(this.elev, this.corner, p.f, (p.s + 1) / 2 * N, (p.t + 1) / 2 * N); }

  // ---------- 川 ----------
  private traceRivers() {
    const g = this.grid, s = this.src, n = g.cellCount, L = this.cellSize, land = (c: number) => this.elev[c] >= 0, has = (c: number) => land(c) && s.discharge[c] / 1000 > RIVER_Q;
    const next = (c: number) => s.receiver[c], z = this.river, depth = (c: number) => 0.27 * (s.discharge[c] / 1000) ** 0.4;
    // 上流から順に並べる（流れる先が後になる）
    const into = new Int32Array(n), order: number[] = [];
    for (let c = 0; c < n; c++) if (has(c) && next(c) >= 0 && has(next(c))) into[next(c)]++;
    for (let c = 0; c < n; c++) if (has(c) && !into[c]) order.push(c);
    for (let k = 0; k < order.length; k++) { const r = next(order[k]); if (r >= 0 && has(r) && --into[r] === 0) order.push(r); }
    // 下から：海に出る川の水面は、海面より下がらない
    const floor = new Float64Array(n).fill(-Infinity);
    for (let k = order.length - 1; k >= 0; k--) { const c = order[k], r = next(c); if (r >= 0) floor[c] = (!land(r) ? 0 : floor[r]) + RIVER_GRADE * L; }
    // 上から：上流の水面より低くする。起伏の大きい土地では、谷底（起伏の低い側）を流れる
    const top = new Float64Array(n).fill(Infinity);
    for (const c of order) {
      const low = this.elev[c] - 2 - 0.5 * Math.min(this.relief[c], this.elev[c] * 0.85);
      z[c] = Math.max(floor[c], Math.min(low, top[c])); const r = next(c);
      if (r >= 0 && has(r)) top[r] = Math.min(top[r], z[c] - RIVER_GRADE * L);
    }
    // 道すじ：流れこむ辺の中点から、中心へ引かれながら曲がって、流れ出る点へ。支流は自然に合流する
    const N = g.N, mid = (c: number, q: number): Vec3 => { const f = g.faceOf(c), { i, j } = g.ijOf(c), e = [[1, 0.5], [0, 0.5], [0.5, 1], [0.5, 0]][q]; return faceToDir(f, -1 + (i + e[0]) * 2 / N, -1 + (j + e[1]) * 2 / N); };
    const ctr = (c: number): Vec3 => [g.center[c * 3], g.center[c * 3 + 1], g.center[c * 3 + 2]], side = (c: number, to: number) => [0, 1, 2, 3].find(q => g.neighbors[c * 4 + q] === to)!;
    const mix = (...w: [Vec3, number][]): Vec3 => { const v: Vec3 = [0, 0, 0]; for (const [p, k] of w) { v[0] += p[0] * k; v[1] += p[1] * k; v[2] += p[2] * k; } const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };
    const add = (c: number, x: Omit<Seg, 'depth' | 'plain'>, of: number) => { (this.segs[c] ??= []).push({ ...x, depth: depth(of), plain: this.ridge[of] ? 2 : 7 }); };
    const width = (c: number) => 2.3 * Math.sqrt(s.discharge[c] / 1000), inflow: number[][] = [];
    for (const c of order) { const r = next(c); if (r >= 0 && has(r)) (inflow[r] ??= []).push(c); }
    for (const c of order) {
      const r = next(c); if (r < 0) continue;
      const m = mid(c, side(c, r)), C = ctr(c), hc = width(c); let out = m, zo: number, ho = hc;
      if (land(r)) { const zr = has(r) ? z[r] : z[c] - RIVER_GRADE * L; zo = (z[c] + zr) / 2; ho = has(r) ? (hc + width(r)) / 2 : hc; if (!has(r)) add(r, { a: m, b: ctr(r), za: zo, zb: zr, ha: hc, hb: hc * 0.5 }, c); }
      else { // 海へ出る川：補間した標高が 0 m になる所（海岸）で、水面も 0 m にする
        const hm = (this.elev[c] + this.elev[r]) / 2;
        if (hm <= 0) { const t = this.elev[c] / (this.elev[c] - hm || 1); out = mix([C, 1 - t], [m, t]); zo = 0; add(c, { a: out, b: m, za: 0, zb: 0, ha: hc, hb: hc }, c); }
        else { const t = hm / (hm - this.elev[r]); zo = z[c] * t / (1 + t); const k = mix([m, 1 - t], [ctr(r), t]); add(r, { a: m, b: k, za: zo, zb: 0, ha: hc, hb: hc }, c); }
      }
      const from = inflow[c] ?? []; if (!from.length) { add(c, { a: C, b: out, za: z[c], zb: zo, ha: hc * 0.6, hb: ho }, c); continue; }
      for (const u of from) {
        const I = mid(c, side(c, u)), zi = (z[u] + z[c]) / 2, hi = (width(u) + hc) / 2, S = 8;
        const pt = (t: number) => mix([I, (1 - t) ** 2], [C, 2 * t * (1 - t)], [out, t * t]), zz = (t: number) => t < 0.5 ? lerp(zi, z[c], t * 2) : lerp(z[c], zo, t * 2 - 1), hh = (t: number) => t < 0.5 ? lerp(hi, hc, t * 2) : lerp(hc, ho, t * 2 - 1);
        for (let k = 0; k < S; k++) add(c, { a: k ? pt(k / S) : I, b: k === S - 1 ? out : pt((k + 1) / S), za: zz(k / S), zb: zz((k + 1) / S), ha: hh(k / S), hb: hh((k + 1) / S) }, c);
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

  /** detail：作る細かさ [m]。粗くすると、細かい波を順に省く（大きな形は変わらない） */
  sample(d: Vec3, detail = FINEST): Sample {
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
    // 川：谷を掘り、水面より低い岸は持ち上げる
    const q = base > 0 ? this.moved(d, sh.n, lerp(sh.w, 1, smooth(base / 60))) : Q, e0 = dirToFace(q[0], q[1], q[2]), c = g.cell(e0.f, Math.min(N - 1, Math.floor((e0.s + 1) / 2 * N)), Math.min(N - 1, Math.floor((e0.t + 1) / 2 * N)));
    let bank = Infinity, water: number | null = null, cut = Infinity, fill = -Infinity, vary = 0;
    for (let e = -1; e < 4; e++) for (const s of this.segs[e < 0 ? c : g.neighbors[c * 4 + e]] ?? NONE) {
      const abx = s.b[0] - s.a[0], aby = s.b[1] - s.a[1], abz = s.b[2] - s.a[2], apx = q[0] - s.a[0], apy = q[1] - s.a[1], apz = q[2] - s.a[2];
      const t = Math.max(0, Math.min(1, (abx * apx + aby * apy + abz * apz) / (abx * abx + aby * aby + abz * abz)));
      const cx = s.a[0] + abx * t, cy = s.a[1] + aby * t, cz = s.a[2] + abz * t, m = 1 / Math.sqrt(cx * cx + cy * cy + cz * cz); // 直線は地面の下を通るので、地表へ戻してから測る
      const D = this.R * Math.hypot(q[0] - cx * m, q[1] - cy * m, q[2] - cz * m), z = lerp(s.za, s.zb, t), half = lerp(s.ha, s.hb, t), o = D - half;
      if (o < 0) { const u = D / half; cut = Math.min(cut, z - s.depth * (1 - u * u) - 0.05); }
      else {
        // 谷の広さは場所によって変える（川から離れるほど効く）
        vary ||= 1 + 0.55 * this.nRelief.noise(d[0] * 2600, d[1] * 2600, d[2] * 2600) + 0.3 * this.nRelief.noise(d[0] * 11000, d[1] * 11000, d[2] * 11000);
        const v = o * lerp(1, vary, smooth(o / 60)), plain = s.plain * half;
        cut = Math.min(cut, z + 0.12 * Math.min(o, 8) + 0.008 * Math.min(v, plain) + 0.2 * Math.max(0, v - plain)); fill = Math.max(fill, z + 0.12 * Math.min(o, 8) - 0.06 * Math.max(0, v - 25));
      }
      if (o < bank) { bank = o; water = z; }
    }
    if (bank < Infinity) {
      const dry = h, k = Math.min(14, Math.max(0, bank) * 0.04); // 谷の縁を丸める
      h = k > 0 && cut < Infinity ? Math.min(h, cut) - Math.max(0, k - Math.abs(h - cut)) ** 2 / (4 * k) : Math.min(h, cut);
      if (bank >= 0 && dry > 0 && fill > h) h = lerp(h, fill, smooth(dry / 3));
    }
    const science = this.science(d), sea = h < 0;
    const river = bank < 0 && water !== null && water > h && base >= 0;
    return { height: h, science, added: h - science, water: river ? water : sea ? 0 : null, kind: river ? 'river' : sea ? 'sea' : 'land', bank };
  }
  /** いろいろな長さの波の重ね合わせ。細かい波ほど小さい。detail の近くの波は少しずつ消す（粗さの切り替えで段ができない） */
  private wave(n: Noise3, d: Vec3, k: number, detail: number) {
    let sum = 0, a = 1, f = k, len = this.R / k;
    for (let o = 0; o < 14 && len > detail * 2; o++) { sum += a * smooth(len / (detail * 2) - 1) * n.noise(d[0] * f + o * 17.31, d[1] * f - o * 9.17, d[2] * f + o * 3.71); f *= 2.05; len /= 2.05; a *= o < 5 ? 0.62 : 0.47; }
    return sum / 2.2;
  }
}
const NONE: Seg[] = [];
