// 観察図鑑の「植物・鉱物・道具」と、冒険図鑑の項目。文章は正本（ゲームの図鑑）と科学エンジンの鉱床から
import { ENTRIES } from '@et/atlas/entries';
import { zukanEntries, type ZCat, type ZEntry } from '@et/game/zukan';
import '@et/game/cooking'; // 料理の栄養を読み込む
import { canonical, issuedName } from '../world/ids';
import { DEPOSIT_IDS, ROCK_IDS } from '../world/minerals';
import type { EarthGeo } from '../earth/geo-data';

export interface Item extends ZEntry { id: string; /** 模型の番号。無ければ未取得 */ model: string | null }
const DEPOSIT_TEXT: Record<string, [string, string]> = {
  M00004: ['沈み込み帯の火山の地下。隆起と侵食で地表に近づく', '銅・モリブデン・金・銀をふくむ'], M00005: ['川が運んだ岩くずがたまる、湖・河口・浅い海', '重い金とすずの粒が、砂の中に集まる'],
  M00006: ['雨の少ない土地の湖や、塩分の高い海', '水が蒸発して、塩や石こうが残る'], M00007: ['暑くて雨の多い低地', '長い時間風化した土に、アルミニウムが残る'], M00008: ['海底の、熱い水がわき出す所', '銅・亜鉛・鉄などの硫化物']
};
const ROCK_TEXT: [string, string][] = [['海の底と、溶岩の流れた所', 'マグマが早く冷えてできる、黒っぽい岩'], ['大陸の土台', '地下や火山で、ゆっくりできる明るい岩'], ['沈み込み帯の火山', '火山の弧をつくる岩'], ['大陸どうしがぶつかった山', '熱と圧力で変わった岩'], ['川の下流・湖・浅い海', '岩くずがたまって固まった岩']];
const ore = (id: string, habitat: string, features: string): Item => ({ id, atlasId: id, model: null, cat: 'mineral', name: issuedName(id)!, habitat, features, uses: '', how: '' });

export function allItems(): Item[] {
  const l: Item[] = zukanEntries().map(e => ({ ...e, id: canonical(e.atlasId), model: e.atlasId })), have = new Set(l.map(e => e.id));
  for (const e of ENTRIES) { const id = canonical(e.id); if (!have.has(id)) { have.add(id); l.push({ id, atlasId: e.id, model: e.food ? null : e.id, cat: e.kind === 'animal' ? 'animal' : 'food', name: e.name, habitat: e.detail?.habitat ?? e.animal?.habitat.text ?? '', features: e.note ?? '', uses: '', how: '' }); } }
  return [...l, ...DEPOSIT_IDS.slice().sort().map(id => ore(id, ...DEPOSIT_TEXT[id])), ...ROCK_IDS.map((id, i) => ore(id, ...ROCK_TEXT[i]))];
}
/** その鉱物がある所。陸の岩石は地面の種類、鉱床は「できた鉱床」と有望度 0.5 以上 */
export function cellsOf(id: string, g: EarthGeo, sea: (c: number) => boolean): { cells: number[]; scores: number[] } {
  const cells: number[] = [], scores: number[] = [], r = ROCK_IDS.indexOf(id), t = DEPOSIT_IDS.indexOf(id), f = ([g.f.copper, null, g.f.placer, g.f.evaporite, g.f.bauxite] as const)[t];
  for (let c = 0; c < g.rock.length; c++) {
    const s = r >= 0 ? (!sea(c) && g.rock[c] === r ? 1 : 0) : t >= 0 ? (g.deposits(c).some(d => d.type === t) ? 1 : f && f[c] >= 0.5 ? f[c] : 0) : 0;
    if (s > 0) { cells.push(c); scores.push(s); }
  }
  return { cells, scores };
}
export type { ZCat };
