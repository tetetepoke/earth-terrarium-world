// 世界の人々（画面を使わない）。プレイヤーのほかにも、世界の陸に、集落・遊牧民・狩猟の民・漁の民が暮らしている。
// 地球の気候から、同じ所なら必ず同じ人々になるように決める。近くを調べたときだけ計算し、保存はしない（会って聞いた所だけを残す）。
// 地球のデータも科学計算の結果も、読むだけで変えない
import { dirToFace, faceToDir, type Vec3 } from '@et/sim/cubesphere';
import { mulberry } from '@et/game/rng';
import type { CellEnv } from '@et/atlas/habitat';
import { toGeo } from './geo';

export type Way = 'village' | 'nomad' | 'hunter' | 'fisher';
export const WAYS: Record<Way, { name: string; icon: string; tail: string[]; note: string; /** 1日に歩く距離 [km] */ pace: number; skills: ('gather' | 'farm' | 'hunt' | 'cook' | 'herd' | 'build')[] }> = {
  village: { name: '集落の人', icon: '🏘', tail: ['の里', '村', 'の原'], note: '畑をたがやし、同じ所で暮らす', pace: 32, skills: ['farm', 'build', 'cook'] },
  nomad: { name: '遊牧の民', icon: '🐐', tail: ['の民', 'の群れ'], note: '家畜と、草を追って移り住む', pace: 40, skills: ['herd', 'herd', 'cook'] },
  hunter: { name: '狩猟の民', icon: '🏹', tail: ['の一族', 'の森'], note: '森で狩りと採集をして暮らす', pace: 36, skills: ['hunt', 'hunt', 'gather'] },
  fisher: { name: '漁の民', icon: '🎣', tail: ['の浜', 'の入り江'], note: '海や湖のそばで、魚をとって暮らす', pace: 32, skills: ['gather', 'cook', 'build'] },
};
export interface Group { id: string; name: string; way: Way; d: Vec3; lat: number; lon: number; tempC: number; rain: number; /** 人の数 */ pop: number; /** 炉で分かっていること（smelt.ts の BOOK の名前） */ knows: string[]; /** 産物。前にあるほど、その土地らしい */ goods: string[]; /** 言葉。近くの人どうしは似ている */ tongue: number; /** 肌の色の濃さ 0〜4 */ skin: number }
/** 1区画の細かさ：面を 128 に分ける（約78 km） */
const M = 128;
const SOUNDS = [...'アイウエオカキクケコサシスソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワ'], BAD = /シネ|シヌ|クソ|バカ|アホ|ブス|デブ|ハゲ|シリ|クサ|キチ|チンコ|マンコ|ウンコ|コロ[スシ]|エタ|ヒニン|チョン|(.)\1/;
/** その言葉での、名前の音 */
export function wordIn(tongue: number, rnd: () => number, min = 2, max = 3): string { const t = mulberry(tongue * 7717 + 13), own = Array.from({ length: 16 }, () => SOUNDS[Math.floor(t() * SOUNDS.length)]); for (let k = 0; ; k++) { const n = min + Math.floor(rnd() * (max - min + 1)); let s = Array.from({ length: n }, () => own[Math.floor(rnd() * own.length)]).join(''); if (rnd() < 0.18) s += 'ン'; else if (rnd() < 0.12) s += 'ー'; if (!BAD.test(s) || k > 40) return BAD.test(s) ? 'ノア' : s; } }

/** その気候で採れる物。前の版の植物・動物・石の名前（ITEMS）をそのまま使う */
export function produce(way: Way, tempC: number, rain: number, found: string[], knows: string[], rnd: () => number): string[] {
  const l: string[] = [...found], pick = (o: string[], n: number) => { const a = [...o]; for (let i = 0; i < n && a.length; i++) l.push(...a.splice(Math.floor(rnd() * a.length), 1)); };
  if (tempC > 21 && rain > 1100) pick(['banana', 'mango', 'palm_fruit', 'coffee_cherry', 'aframomum', 'wild_yam'], 3); else if (tempC > 16 && rain > 350) pick(['fig', 'enset_corm', 'amaranth', 'coffee_cherry'], 2); else if (tempC > 3 && rain > 450) pick(['chestnut', 'walnut', 'hazelnut', 'acorn'], 2); else pick(['hide', 'jerky', 'rock_salt'], 2);
  if (way === 'nomad') pick(['hide', 'jerky', 'rope', 'fur_hood', 'fur_boots'], 2); if (way === 'hunter') pick(['hide', 'jerky', 'bow', 'arrow', 'bone_dagger', 'fur_vest'], 2); if (way === 'fisher') pick(['dried_fish', 'dried_fish', 'rope', 'rod_bone'], 2); if (way === 'village') pick(['thread', 'cloth', 'cord', 'nut_bread', 'jam', 'board'], 2);
  for (const [k, i] of [['ware', 'jar'], ['ware', 'ware'], ['copper', 'copper_bar'], ['bronze', 'bronze_bar'], ['iron', 'iron_bloom'], ['glass', 'glass'], ['lime', 'quicklime'], ['brick', 'brick']]) if (knows.includes(k)) l.push(i);
  return [...new Set(l)].slice(0, 7);
}
const ARTS: Record<Way, string[][]> = { village: [['charcoal', 'ash'], ['brick', 'ware'], ['lime', 'cold'], ['copper', 'roast'], ['tin', 'bronze'], ['iron', 'wrought'], ['glass']], nomad: [['charcoal', 'cold'], ['copper'], ['gold']], hunter: [['charcoal', 'ash'], ['cold']], fisher: [['charcoal', 'lime'], ['ware'], ['copper']] };

export interface Ground { /** その向きの陸か、高さと、川や湖までの距離 [m] */ at(d: Vec3): { land: boolean; height: number; bank: number }; env(d: Vec3): CellEnv; /** 地面から採れる物の名前 */ found(d: Vec3): string[] }
export class Peoples {
  private memo = new Map<string, Group | null>();
  constructor(private G: Ground, private R: number) {}
  gap(a: Vec3, b: Vec3) { return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) * this.R; }
  /** 1つの区画に暮らす人々 */
  cell(f: number, x: number, y: number): Group | null {
    const id = `${f}/${x}/${y}`, m = this.memo.get(id); if (m !== undefined) return m; const g = this.make(id, f, x, y); if (this.memo.size > 4000) this.memo.clear(); this.memo.set(id, g); return g;
  }
  private make(id: string, f: number, x: number, y: number): Group | null {
    const rnd = mulberry((118 + f * 7919) * 73856093 ^ x * 19349663 ^ y * 83492791); const luck = rnd(); let best: { d: Vec3; bank: number } | null = null;
    for (let k = 0; k < 6; k++) { const d = faceToDir(f, -1 + (x + 0.1 + rnd() * 0.8) * 2 / M, -1 + (y + 0.1 + rnd() * 0.8) * 2 / M), s = this.G.at(d); if (s.land && s.height > 3 && s.height < 3800 && s.bank > 15 && (!best || s.bank < best.bank)) best = { d, bank: s.bank }; }
    if (!best) return null; const e = this.G.env(best.d), t = e.tempC, mm = e.precipMm ?? 0; if (e.ice || e.depthM > 0 || t < -14) return null;
    const good = Math.max(0.12, 1 - Math.abs(t - 17) / 30) * (mm > 350 ? 1 : 0.45) * (e.fresh ? 1.25 : 0.9) * (e.elevM > 2600 ? 0.6 : 1); if (luck > good * 0.62) return null;
    const r = rnd(), way: Way = e.coast && r < 0.45 ? 'fisher' : mm < 380 || t < 1 ? (r < 0.8 ? 'nomad' : 'hunter') : mm > 1500 || t < 6 ? (r < 0.6 ? 'hunter' : 'village') : r < 0.62 ? 'village' : r < 0.82 ? 'hunter' : 'nomad';
    const tongue = f * 1000 + (x >> 4) * 8 + (y >> 4), pool = ARTS[way], knows = pool.slice(0, Math.floor(rnd() * (pool.length + 1))).flat(), W = WAYS[way], pos = toGeo(best.d);
    return { id, name: wordIn(tongue, rnd) + W.tail[Math.floor(rnd() * W.tail.length)], way, d: best.d, lat: pos.lat, lon: pos.lon, tempC: t, rain: mm, pop: Math.round((way === 'village' ? 24 : way === 'fisher' ? 16 : 9) * (0.6 + rnd() * 1.6)), knows, goods: produce(way, t, mm, this.G.found(best.d).filter(() => rnd() < 0.6), knows, rnd), tongue, skin: Math.max(0, Math.min(4, Math.round((t + 6) / 8 + (rnd() - 0.5) * 1.6))) };
  }
  /** まわり km の人々。近い順 */
  near(me: Vec3, km: number): { g: Group; km: number }[] {
    const n = Math.min(12, Math.ceil(km / 60) + 1), p = dirToFace(...me), x0 = (p.s + 1) / 2 * M, y0 = (p.t + 1) / 2 * M, out = new Map<string, { g: Group; km: number }>();
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) { const q = dirToFace(...faceToDir(p.f, -1 + (x0 + i) * 2 / M, -1 + (y0 + j) * 2 / M)), g = this.cell(q.f, Math.min(M - 1, Math.floor((q.s + 1) / 2 * M)), Math.min(M - 1, Math.floor((q.t + 1) / 2 * M))); if (!g || out.has(g.id)) continue; const d = this.gap(g.d, me) / 1000; if (d <= km) out.set(g.id, { g, km: d }); }
    return [...out.values()].sort((a, b) => a.km - b.km);
  }
  byId(id: string): Group | null { const m = /^([0-5])\/(\d{1,3})\/(\d{1,3})$/.exec(id); return m && +m[2] < M && +m[3] < M ? this.cell(+m[1], +m[2], +m[3]) : null; }
  /** まっすぐ歩いて行けるか。海が続く所があれば、舟が要る */
  crossing(a: Vec3, b: Vec3): 'foot' | 'boat' { const m = this.gap(a, b), n = Math.max(2, Math.ceil(m / 7000)); let wet = 0; for (let i = 1; i < n; i++) { if (this.G.at(along(a, b, i / n)).land) wet = 0; else if (++wet >= 2) return 'boat'; } return 'foot'; }
}
/** a から b へ、t（0〜1）だけ進んだ所 */
export function along(a: Vec3, b: Vec3, t: number): Vec3 { const c = Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])), w = Math.acos(c); if (w < 1e-9) return b; const s = Math.sin(w), p = Math.sin((1 - t) * w) / s, q = Math.sin(t * w) / s, v: Vec3 = [a[0] * p + b[0] * q, a[1] * p + b[1] * q, a[2] * p + b[2] * q], l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; }
