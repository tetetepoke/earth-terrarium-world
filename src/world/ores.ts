// 補完した鉱床。科学計算の鉱床（earth-geo.bin）は変えず、別のデータとして持つ（画面を使わない）。
// 科学計算はプレートを100万年に1回動かすが、今の地球は約6万年しか進めていないので、銅などの鉱床がまだ1つも無い。
// そこで、計算済みのプレートの向きと速さ・地殻・気候から「今の動きがそれまでも続いていたなら、どこに何ができるか」を決める。
// 大きな鉱床は tools/build-ores.mts が1回だけ作り、data/earth/earth-ores.bin に残す。小さな鉱脈は、同じ条件からその場で決める
import { dirToFace, faceToDir, type Vec3 } from '@et/sim/cubesphere';
import type { Earth } from '@et/earth/data';
import type { EarthGeo } from '../earth/geo-data';
import { hash } from '../terrain/node';
import { comb, cross, unit } from '../terrain/vec';
import { toDir, toGeo, type GeoPos } from './geo';

/** プレートの今の動きから出した、場所の性質（0〜1）。arc 火山弧、coll 大陸の衝突、rift 大陸の裂け目、hot ホットスポット、inner 境目から遠い古い大陸 */
export const BELTS = ['arc', 'coll', 'rift', 'hot', 'inner'] as const;
export type Belt = typeof BELTS[number];
export interface Env extends Record<Belt, number> { /** 海面からの高さ [m] */ high: number; tempC: number; mm: number; /** セルの傾き [度] */ slope: number; /** 海まで2セル以内 */ coast: boolean; /** 出口のない盆地 */ closed: boolean; bauxite: number }
const c01 = (x: number) => Math.max(0, Math.min(1, x)), flat = (e: Env) => c01((0.4 - e.slope) / 0.3) * c01((1800 - e.high) / 700), dry = (e: Env) => c01((600 - e.mm) / 350), hotwet = (e: Env) => c01((e.tempC - 19) / 5) * c01((e.mm - 900) / 600);
type Mix = [item: string, share: number][];
export interface System {
  key: string; name: string; /** 目当ての資源（元素記号か物の名） */ of: string[];
  /** 地表に近い所（酸化した部分）と、その下で取れる物の割合 */ cap: Mix; deep: Mix;
  /** 品位：[中央値 %, ばらつき（10の対数）]。鉱床の大きさ：[中央値 百万t, ばらつき] */ grade: Record<string, [number, number]>; mt: [number, number];
  /** 条件が1のとき、10万 km² あたりの大きな鉱床の数と、約600 m 四方に小さな鉱脈がある割合 */ dens: number; small: number;
  /** 地表に顔を出している割合と、かくれているときのいちばん深い所 [m] */ out: number; down: number;
  /** 掘りにくさ。1 やわらかい、2 ふつう、3 かたい、4 とてもかたい */ hard: 1 | 2 | 3 | 4;
  /** できる条件（0〜1） */ favor(e: Env): number; /** なぜここにできるか */ why: string; /** 根拠にした文献 */ ref: string;
}
/** 品位と大きさは世界の鉱床の概数。ref の無い数と small・out は、ゲームの仮定 */
export const SYSTEMS: System[] = [
  { key: 'porphyry', name: '斑岩銅鉱床', of: ['Cu', 'Au'], cap: [['copper_ore', 0.74], ['native_copper', 0.16], ['quartz', 0.1]], deep: [['copper_sulfide', 0.85], ['quartz', 0.15]], grade: { Cu: [0.5, 0.2], Au: [0.00001, 0.4] }, mt: [150, 0.5], dens: 1.6, small: 0.06, out: 0.45, down: 900, hard: 3, favor: e => e.arc, why: '海のプレートが沈みこみ、その上の火山の下で、熱い水が銅を集めた', ref: 'Singer 2008・Singer ほか 2005（USGS）' },
  { key: 'vms', name: '火山性の硫化物鉱床', of: ['Cu', 'Zn', 'Pb'], cap: [['bog_iron', 0.35], ['copper_ore', 0.5], ['native_copper', 0.05], ['zinc_ore', 0.1]], deep: [['copper_sulfide', 0.45], ['zinc_ore', 0.4], ['lead_ore', 0.15]], grade: { Cu: [1.3, 0.3], Zn: [2, 0.4], Pb: [0.4, 0.5] }, mt: [1.5, 0.8], dens: 2, small: 0.045, out: 0.5, down: 400, hard: 2, favor: e => Math.max(0.6 * e.arc, 0.6 * e.rift, 0.25 * e.inner), why: '昔の海底で、熱い水がわき出した所が、陸に残った', ref: 'Cox & Singer 1986（USGS B1693）' },
  { key: 'basalt_cu', name: '玄武岩の自然銅', of: ['Cu'], cap: [['native_copper', 0.75], ['copper_ore', 0.25]], deep: [['native_copper', 0.9], ['quartz', 0.1]], grade: { Cu: [1.5, 0.25] }, mt: [4, 0.6], dens: 1.2, small: 0.07, out: 0.6, down: 300, hard: 3, favor: e => Math.max(e.hot, 0.8 * e.rift), why: '大地の裂け目やホットスポットの溶岩のすき間に、銅がそのまま固まった', ref: 'キウィーノー半島の鉱床の型。数は仮定' },
  { key: 'sed_cu', name: '堆積岩の銅鉱床', of: ['Cu', 'Ag'], cap: [['copper_ore', 1]], deep: [['copper_sulfide', 0.93], ['silver_ore', 0.07]], grade: { Cu: [2, 0.3], Ag: [0.002, 0.5] }, mt: [20, 0.6], dens: 1.2, small: 0.05, out: 0.5, down: 500, hard: 2, favor: e => dry(e) * Math.max(e.rift, 0.35 * e.inner), why: '雨の少ない盆地で、地下水が運んだ銅が、砂や泥の層にたまった', ref: 'Cox & Singer 1986（USGS B1693）' },
  { key: 'tin', name: 'スズの鉱脈', of: ['Sn'], cap: [['tin_ore', 0.6], ['quartz', 0.4]], deep: [['tin_ore', 0.6], ['quartz', 0.4]], grade: { Sn: [0.8, 0.3] }, mt: [2, 0.7], dens: 2, small: 0.05, out: 0.5, down: 500, hard: 3, favor: e => Math.max(e.coll, 0.25 * e.arc, 0.04 * e.inner), why: '大陸がぶつかって厚くなった地殻がとけ、できた花こう岩にスズが集まった', ref: 'Gardiner ほか 2024・Cox & Singer 1986' },
  { key: 'pegmatite', name: 'リチウムのペグマタイト', of: ['Li'], cap: [['lithium_ore', 0.5], ['quartz', 0.42], ['tin_ore', 0.08]], deep: [['lithium_ore', 0.55], ['quartz', 0.3], ['tin_ore', 0.15]], grade: { Li2O: [1.2, 0.2] }, mt: [6, 0.8], dens: 0.8, small: 0.03, out: 0.6, down: 300, hard: 3, favor: e => Math.max(e.coll, 0.35 * e.inner), why: '花こう岩のマグマの、最後に残った分が、大きな結晶になった', ref: 'Bradley & McCauley 2013（USGS）' },
  { key: 'gold_q', name: '石英の金鉱脈', of: ['Au'], cap: [['quartz', 0.72], ['gold_ore', 0.28]], deep: [['quartz', 0.75], ['gold_ore', 0.25]], grade: { Au: [0.0012, 0.3] }, mt: [0.03, 0.9], dens: 2.4, small: 0.035, out: 0.5, down: 500, hard: 3, favor: e => Math.max(0.9 * e.coll, 0.3 * e.inner, 0.3 * e.arc), why: '山ができるときに、熱い水が岩の割れ目を通り、石英と金を残した', ref: 'Cox & Singer 1986（USGS B1693）' },
  { key: 'epithermal', name: '火山の金銀鉱脈', of: ['Ag', 'Au'], cap: [['silver_ore', 0.45], ['gold_ore', 0.15], ['quartz', 0.4]], deep: [['silver_ore', 0.45], ['gold_ore', 0.15], ['quartz', 0.4]], grade: { Ag: [0.012, 0.5], Au: [0.0006, 0.4] }, mt: [0.8, 0.8], dens: 2, small: 0.03, out: 0.55, down: 300, hard: 3, favor: e => Math.max(e.arc, 0.3 * e.rift), why: '火山の浅い所で、温泉のような熱い水が、銀と金を残した', ref: 'Cox & Singer 1986（USGS B1693）' },
  { key: 'mvt', name: '石灰岩の鉛・亜鉛鉱床', of: ['Pb', 'Zn', 'Ag'], cap: [['lead_ore', 0.45], ['zinc_ore', 0.4], ['limestone', 0.15]], deep: [['zinc_ore', 0.55], ['lead_ore', 0.35], ['limestone', 0.1]], grade: { Zn: [4, 0.3], Pb: [1.5, 0.4], Ag: [0.001, 0.6] }, mt: [20, 0.7], dens: 1.4, small: 0.045, out: 0.45, down: 400, hard: 2, favor: e => Math.max(0.7 * e.coll, 0.4 * e.inner) * (0.4 + 0.6 * flat(e)), why: '盆地の塩水が石灰岩にしみこみ、鉛と亜鉛を残した', ref: 'Cox & Singer 1986（USGS B1693）' },
  { key: 'bif', name: '縞状鉄鉱層', of: ['Fe'], cap: [['iron_ore', 1]], deep: [['iron_ore', 1]], grade: { Fe: [45, 0.1] }, mt: [170, 0.8], dens: 0.8, small: 0.06, out: 0.7, down: 300, hard: 3, favor: e => e.inner, why: '大昔の海で、酸素と結びついた鉄が沈み、古い大陸に残った', ref: 'Cox & Singer 1986（USGS B1693）。大昔の海の酸素の歴史は、この地球では計算していないので仮定' },
  { key: 'skarn_fe', name: '花こう岩のまわりの鉄鉱床', of: ['Fe', 'Cu'], cap: [['iron_ore', 0.9], ['copper_ore', 0.1]], deep: [['iron_ore', 0.85], ['copper_sulfide', 0.15]], grade: { Fe: [48, 0.1], Cu: [0.3, 0.4] }, mt: [7, 0.8], dens: 1.6, small: 0.045, out: 0.5, down: 400, hard: 3, favor: e => Math.max(0.9 * e.arc, 0.6 * e.coll), why: 'マグマが石灰岩にふれて、鉄の多い岩に変わった', ref: 'Cox & Singer 1986（USGS B1693）' },
  { key: 'bog', name: '沼鉄鉱と褐鉄鉱', of: ['Fe'], cap: [['bog_iron', 1]], deep: [['bog_iron', 1]], grade: { Fe: [35, 0.12] }, mt: [0.01, 0.6], dens: 1.2, small: 0.13, out: 0.95, down: 2, hard: 1, favor: e => c01((e.slope < 0.35 ? 1 : 0.4) * c01((e.mm - 350) / 350) * (0.35 + 0.65 * c01((22 - e.tempC) / 8)) + 0.7 * hotwet(e)), why: '地下水にとけた鉄が、空気や細菌のはたらきで、湿った土の中に固まった', ref: 'Bricker ほか 2004（USGS、ナサワンゴ川の沼鉄鉱）' },
  { key: 'ni_lat', name: 'ニッケルの赤土', of: ['Ni', 'Fe'], cap: [['nickel_ore', 0.8], ['bog_iron', 0.2]], deep: [['nickel_ore', 1]], grade: { Ni: [1.4, 0.12], Fe: [25, 0.2] }, mt: [40, 0.5], dens: 1.5, small: 0.05, out: 0.8, down: 20, hard: 1, favor: e => hotwet(e) * Math.max(e.arc, e.coll, 0.5 * e.hot, 0.2 * e.inner), why: 'マントルの岩が地表に出て、暑くて雨の多い土地で風化した', ref: 'Cox & Singer 1986（USGS B1693）' },
  { key: 'chromite', name: 'クロム鉄鉱', of: ['Cr'], cap: [['chrome_ore', 1]], deep: [['chrome_ore', 1]], grade: { Cr2O3: [44, 0.08] }, mt: [0.02, 0.9], dens: 1.2, small: 0.02, out: 0.6, down: 300, hard: 4, favor: e => Math.max(0.8 * e.coll, 0.4 * e.arc, 0.3 * e.inner), why: 'マントルの岩やマグマの底に、重いクロム鉄鉱が沈んだ', ref: 'Cox & Singer 1986（USGS B1693）' },
  { key: 'coal', name: '石炭層', of: ['石炭'], cap: [['coal', 1]], deep: [['coal', 1]], grade: { C: [65, 0.08] }, mt: [80, 0.7], dens: 3, small: 0.06, out: 0.35, down: 600, hard: 1, favor: e => flat(e) * c01((e.mm - 250) / 500) * (1 - 0.6 * e.arc), why: '昔の湿地の植物が、うまって固まった', ref: '科学計算には無い。低くて平らな盆地に、昔の湿地があったという仮定' },
  { key: 'oil', name: '石油のしみ出し', of: ['石油'], cap: [['bitumen', 1]], deep: [['bitumen', 1]], grade: { 石油: [10, 0.2] }, mt: [30, 0.9], dens: 1.2, small: 0.02, out: 0.2, down: 3000, hard: 1, favor: e => flat(e) * Math.max(e.rift, e.coast ? 0.7 : 0, 0.3 * e.coll), why: '昔の海の小さな生き物が深くうまり、熱で油になって、割れ目から上がってきた', ref: '科学計算には無い。海ぞいの低地と裂け目の盆地という仮定' },
  { key: 'lime', name: '石灰岩', of: ['石灰石'], cap: [['limestone', 1]], deep: [['limestone', 1]], grade: { CaCO3: [90, 0.03] }, mt: [300, 0.6], dens: 0.5, small: 0.09, out: 0.8, down: 200, hard: 2, favor: e => c01(0.25 + 0.6 * flat(e) + (e.coast ? 0.25 : 0) - 0.4 * e.arc), why: '昔の浅い海で、貝やサンゴのからが積もった', ref: '科学計算には無い。陸の堆積岩の約1割が石灰岩という概数から' },
  { key: 'quartz', name: '石英の脈', of: ['石英'], cap: [['quartz', 1]], deep: [['quartz', 1]], grade: { SiO2: [98, 0.01] }, mt: [0.5, 0.6], dens: 0.3, small: 0.1, out: 0.85, down: 100, hard: 3, favor: e => c01(0.3 + 0.6 * e.coll + 0.4 * e.arc + 0.2 * e.inner), why: '岩の割れ目を通った熱い水から、石英が固まった', ref: '数は仮定' },
  { key: 'sulfur', name: '火山の硫黄', of: ['硫黄'], cap: [['sulfur', 1]], deep: [['sulfur', 1]], grade: { S: [30, 0.2] }, mt: [1, 0.7], dens: 1.6, small: 0.045, out: 0.9, down: 50, hard: 1, favor: e => Math.max(e.arc, e.hot, 0.5 * e.rift), why: '火山のガスが冷えて、噴気の口に硫黄が固まった', ref: '数は仮定' }
];
export const SYS = new Map(SYSTEMS.map((s, i) => [s.key, i]));

/** 大きな鉱床1つ。mt 鉱石の量 [百万t]、top 上のはしの深さ [m]、grade 品位 [%] */
export interface Lode { n: number; sys: System; lat: number; lon: number; cell: number; mt: number; top: number; rich: number }
export const gradeOf = (l: Lode) => Object.fromEntries(Object.entries(l.sys.grade).map(([k, [m, s]]) => [k, Math.min(99.5, m * 10 ** (s * l.rich))]));
/** 掘り出すむずかしさ。1〜5：岩のかたさと深さから */
export const effort = (l: Lode) => Math.min(5, l.sys.hard + (l.top > 20 ? 2 : l.top > 6 ? 1 : 0));
export interface OreHead { kind: string; version: number; seed: string; N: number; base: { sha256: string }; made: string; note: string; belts: string[]; systems: string[]; lodes: number }
/** 地面にあらわれた鉱脈1つ。r 広さ [m] */
export interface Body { id: string; sys: System; d: Vec3; r: number; top: number; seed: number; lode: Lode | null }
/** 小さな鉱脈のます目：面を 2^14 に分けた、約 610 m 四方 */
const LEVEL = 14, M = 2 ** LEVEL;
/** 地表の、酸化した部分の厚さ [m]（本物は数十 m。遊びに合わせて縮めた） */ export const CAP = 3.5;

export class Ores {
  readonly lodes: Lode[] = []; private at = new Map<number, Lode[]>(); private envs = new Map<number, Env>(); private bodies = new Map<string, Body | null>(); private bySquare = new Map<string, Lode[]>();
  constructor(readonly head: OreHead, private belts: Uint8Array, raw: DataView, private e: Earth, private geo: EarthGeo, private R: number) {
    const n = e.cells, N = head.N; for (let k = 0; k < head.lodes; k++) { const o = k * 11, cell = raw.getUint16(o, true), f = Math.floor(cell / (N * N)), y = Math.floor((cell - f * N * N) / N), x = cell - f * N * N - y * N, at = toGeo(faceToDir(f, -1 + (x + raw.getUint16(o + 3, true) / 65536) * 2 / N, -1 + (y + raw.getUint16(o + 5, true) / 65536) * 2 / N)), l: Lode = { n: k, sys: SYSTEMS[SYS.get(head.systems[raw.getUint8(o + 2)])!], cell, lat: at.lat, lon: at.lon, mt: 10 ** (raw.getUint8(o + 7) / 25 - 5), top: raw.getUint16(o + 8, true) / 10, rich: (raw.getUint8(o + 10) - 128) / 64 }; if (!l.sys || l.cell >= n) throw new Error('補完した鉱床のデータがこわれています'); this.lodes.push(l); (this.at.get(l.cell) ?? this.at.set(l.cell, []).get(l.cell)!).push(l); const s = square(dirOf(l)); (this.bySquare.get(s) ?? this.bySquare.set(s, []).get(s)!).push(l); }
  }
  inCell(c: number) { return this.at.get(c) ?? []; }
  env(c: number): Env { let v = this.envs.get(c); if (!v) this.envs.set(c, v = envOf(this.e, this.geo, this.belts, c)); return v; }
  /** その場所の性質 */ belt(c: number, b: Belt) { return this.belts[c * 5 + BELTS.indexOf(b)] / 250; }
  /** ある資源ができやすい度合い（0〜1） */
  favor(c: number, i: number) { return SYSTEMS[i].favor(this.env(c)); }
  /** 近くの鉱脈（m メートル以内。近い順） */
  near(d: Vec3, m: number): { b: Body; m: number }[] {
    const E = unit(cross(Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], d)), U = cross(d, E), st = 240, n = Math.ceil((m + 150) / st), seen = new Set<string>(), out: { b: Body; m: number }[] = [];
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) { const q = unit(comb([d, 1], [E, i * st / this.R], [U, j * st / this.R])), k = square(q); if (seen.has(k)) continue; seen.add(k); for (const b of this.inSquare(k)) { const g = Math.hypot(b.d[0] - d[0], b.d[1] - d[1], b.d[2] - d[2]) * this.R; if (g <= m + b.r) out.push({ b, m: g }); } }
    return out.sort((a, b) => a.m - b.m);
  }
  private inSquare(k: string): Body[] {
    const l = (this.bySquare.get(k) ?? []).map(l => this.lodeBody(l)); let s = this.bodies.get(k); if (s === undefined) { if (this.bodies.size > 6000) this.bodies.clear(); this.bodies.set(k, s = this.small(k)); } return s ? [...l, s] : l;
  }
  private lodeBody(l: Lode): Body { return { id: `L${l.n}`, sys: l.sys, d: dirOf(l), r: Math.min(150, 45 + 22 * Math.log10(1 + l.mt * 20)), top: l.top, seed: l.n + 1, lode: l }; }
  /** 小さな鉱脈：ます目に1つまで。できやすさに比例して、種類を選ぶ */
  private small(k: string): Body | null {
    const [f, x, y] = k.split('/').map(Number), u = hash(x, y, f + 301), v = hash(y, x, f + 337), w = hash(x + 7, y + 3, f + 349), d = faceToDir(f, -1 + (x + 0.15 + 0.7 * v) * 2 / M, -1 + (y + 0.15 + 0.7 * w) * 2 / M) as Vec3, c = this.e.grid.cellAt(d[0], d[1], d[2]); if (this.e.f.depth[c] > 0) return null;
    let t = u; for (const s of SYSTEMS) { const p = s.small * s.favor(this.env(c)); if (t < p) { const a = hash(x, y, f + 401), b = hash(y, x, f + 409); return { id: `${f}_${x}_${y}`, sys: s, d, r: 12 + 24 * b, top: a < Math.max(0.6, s.out) ? 0 : Math.min(s.down, 1.5 + 5 * b), seed: Math.floor(u * 1e6), lode: null }; } t -= p; } return null;
  }
  /** 掘った点から出る鉱石。dep：元の地面からの深さ [m] */
  dig(l: Body[], d: Vec3, i: number, j: number, dep: number): string | null {
    for (const b of l) {
      if (dep < b.top) continue; const g = Math.hypot(b.d[0] - d[0], b.d[1] - d[1], b.d[2] - d[2]) * this.R; if (g > b.r) continue;
      const vein = hash(Math.floor(i / 5) + b.seed, Math.floor(j / 5), Math.floor(dep / 1.5)) < (b.lode ? 0.5 : 0.36), p = (vein ? 0.42 : 0.05) * Math.min(1, 1.25 - g / b.r); if (hash(i, j, Math.floor(dep * 2) + 977) >= p) continue;
      return pick(dep - b.top < CAP ? b.sys.cap : b.sys.deep, hash(j, i, Math.floor(dep * 2) + 613));
    } return null;
  }
  /** 地表に落ちている鉱石のかけら。顔を出している鉱脈だけ */
  stones(b: Body): { id: string; item: string; d: Vec3; size: number; turn: number }[] {
    if (b.top > 0.6) return []; const n = b.lode ? 32 : 9 + Math.floor(hash(b.seed, 5, 1) * 7), E = unit(cross(Math.abs(b.d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], b.d)), U = cross(b.d, E);
    return Array.from({ length: n }, (_, k) => { const a = hash(b.seed, k, 11) * Math.PI * 2, r = (b.lode ? 11 : b.r * 0.75) * Math.sqrt(hash(b.seed, k, 23)) / this.R, [cx, cy] = b.lode ? spur(b, k % 4) : [0, 0]; return { id: `o1:${b.lode ? `9/${b.lode.n}` : b.id.replace(/_/g, '/')}:${k}`, item: pick(b.sys.cap, hash(b.seed, k, 37)), d: unit(comb([b.d, 1], [E, Math.cos(a) * r + cx / this.R], [U, Math.sin(a) * r + cy / this.R])), size: 0.16 + 0.2 * hash(b.seed, k, 41), turn: hash(b.seed, k, 43) * 6.28 }; });
  }
}
/** 大きな鉱床は、4か所の露頭のまわりに、かけらが集まる。真ん中からの位置 [m] */
export const spur = (b: Body, k: number): [number, number] => { const a = (k + hash(b.seed, k, 61) * 0.7) * Math.PI / 2, r = b.r * (0.25 + 0.45 * hash(b.seed, k, 67)); return [Math.cos(a) * r, Math.sin(a) * r]; };
export const pick = (m: Mix, r: number) => { let t = r * m.reduce((a, x) => a + x[1], 0); return (m.find(x => (t -= x[1]) <= 0) ?? m[m.length - 1])[0]; };
export const dirOf = (p: GeoPos) => toDir(p) as Vec3;
const square = (d: Vec3) => { const p = dirToFace(d[0], d[1], d[2]), c = (v: number) => Math.max(0, Math.min(M - 1, Math.floor((v + 1) / 2 * M))); return `${p.f}/${c(p.s)}/${c(p.t)}`; };
/** その場所の条件。気温は、その高さの気温に直す */
export function envOf(e: Earth, g: EarthGeo, belts: Uint8Array, c: number): Env {
  const high = Math.max(0, e.f.height[c] - e.head.seaLevel), N = e.grid.neighbors; let coast = false; for (let k = 0; k < 4 && !coast; k++) { const a = N[c * 4 + k]; coast = e.f.depth[a] > 0; for (let q = 0; q < 4 && !coast; q++) coast = e.f.depth[N[a * 4 + q]] > 0; }
  return { ...Object.fromEntries(BELTS.map((b, k) => [b, belts[c * 5 + k] / 250])) as Record<Belt, number>, high, tempC: e.f.tempC[c] - 0.0065 * high, mm: e.f.precipMm[c], slope: e.f.slope[c], coast, closed: g.receiver[c] === -2, bauxite: g.f.bauxite[c] };
}
export function parseOres(buf: ArrayBuffer, e: Earth, g: EarthGeo): Ores {
  const v = new DataView(buf), len = v.getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, len))) as OreHead, n = e.cells;
  if (h.kind !== 'etw/earth-ores' || h.version !== 1 || h.seed !== e.head.seed || h.N !== e.head.N) throw new Error('補完した鉱床のデータが、この地球の物ではありません');
  if (buf.byteLength !== 4 + len + n * 5 + h.lodes * 11) throw new Error('補完した鉱床のデータの大きさが違います');
  return new Ores(h, new Uint8Array(buf, 4 + len, n * 5), new DataView(buf, 4 + len + n * 5), e, g, e.head.planetRadius);
}
