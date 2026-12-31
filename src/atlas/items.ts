// 観察図鑑の「植物・鉱物・道具」と、冒険図鑑の項目。文章は正本（ゲームの図鑑）と科学エンジンの鉱床から
import { ENTRIES } from '@et/atlas/entries';
import { zukanEntries, type ZCat, type ZEntry } from '@et/game/zukan';
import '@et/game/cooking'; // 料理の栄養を読み込む
import { canonical, issuedName, provisional } from '../world/ids';
import { DEPOSIT_IDS, ROCK_IDS } from '../world/minerals';
import type { EarthGeo } from '../earth/geo-data';
import { ITEMS } from '@et/game/data';
import { FURNACE_TOOLS } from '../adventure/metals';
import { WARES } from '../adventure/goods';
import { MORE_PARTS, PARTS, PART_USE } from '../adventure/parts';
import { ELEMS, KIND_NAME, MATTER } from '../world/matter';
import { SYSTEMS } from '../world/ores';

/** 図鑑の分類。金属・合金と元素を、鉱石と分ける */ export type Cat = ZCat | 'metal' | 'element';
export interface Item extends Omit<ZEntry, 'cat'> { cat: Cat; id: string; /** 化学式など、見出しの下の1行 */ line?: string; /** 模型のかわりの絵文字 */ icon?: string; /** 模型の番号。無ければ未取得 */ model: string | null }
const DEPOSIT_TEXT: Record<string, [string, string]> = {
  M00004: ['沈み込み帯の火山の地下。隆起と侵食で地表に近づく', '銅・モリブデン・金・銀をふくむ'], M00005: ['川が運んだ岩くずがたまる、湖・河口・浅い海', '重い金とすずの粒が、砂の中に集まる'],
  M00006: ['雨の少ない土地の湖や、塩分の高い海', '水が蒸発して、塩や石こうが残る'], M00007: ['暑くて雨の多い低地', '長い時間風化した土に、アルミニウムが残る'], M00008: ['海底の、熱い水がわき出す所', '銅・亜鉛・鉄などの硫化物']
};
const ROCK_TEXT: [string, string][] = [['海の底と、溶岩の流れた所', 'マグマが早く冷えてできる、黒っぽい岩'], ['大陸の土台', '地下や火山で、ゆっくりできる明るい岩'], ['沈み込み帯の火山', '火山の弧をつくる岩'], ['大陸どうしがぶつかった山', '熱と圧力で変わった岩'], ['川の下流・湖・浅い海', '岩くずがたまって固まった岩']];
const ore = (id: string, habitat: string, features: string): Item => ({ id, atlasId: id, model: null, cat: 'mineral', name: issuedName(id)!, habitat, features, uses: '', how: '' });

export function allItems(): Item[] {
  const own = new Set(['', ...DEPOSIT_IDS, ...ROCK_IDS, ...Object.values(MATTER).map(m => m.atlas), ...[...FURNACE_TOOLS, ...PARTS, ...MORE_PARTS, ...WARES].map(i => ITEMS[i].atlasId)]), l: Item[] = zukanEntries().filter(e => !own.has(e.atlasId)).map(e => ({ ...e, id: canonical(e.atlasId), model: e.atlasId })), beasts = new Set(ENTRIES.filter(e => e.kind === 'animal').map(e => canonical(e.id)));
  for (let i = l.length - 1; i >= 0; i--) if (l[i].cat !== 'animal' && beasts.has(l[i].id)) l.splice(i, 1); // えさのバッタなどは、動物の方で出す
  const have = new Set(l.map(e => e.id));
  for (const e of ENTRIES) { const id = canonical(e.id); if (!have.has(id)) { have.add(id); l.push({ id, atlasId: e.id, model: e.food ? null : e.id, cat: e.kind === 'animal' ? 'animal' : 'food', name: e.name, habitat: e.detail?.habitat ?? e.animal?.habitat.text ?? '', features: e.note ?? '', uses: '', how: '' }); } }
  const matter = Object.entries(MATTER).map(([k, m]): Item => ({ id: m.atlas, atlasId: m.atlas, model: null, cat: m.kind === 'ore' ? 'mineral' : m.kind === 'made' ? 'craft' : 'metal', name: m.name, icon: m.icon, line: `${KIND_NAME[m.kind]}・${m.formula}`, habitat: m.kind === 'ore' ? [...new Set(SYSTEMS.filter(s => [...s.cap, ...s.deep].some(x => x[0] === k)).map(s => `${s.name}（${s.why}）`))].join('。') || m.source : m.source, features: `${m.note}。ふくむ元素：${m.els.map(s => ELEMS.find(e => e.sym === s)?.name ?? s).join('・')}`, uses: m.use, how: '' }));
  const tools = [...FURNACE_TOOLS, ...PARTS, ...MORE_PARTS, ...WARES].map((i): Item => ({ id: ITEMS[i].atlasId, atlasId: ITEMS[i].atlasId, model: null, cat: 'craft', name: ITEMS[i].name, icon: ITEMS[i].icon, habitat: ITEMS[i].source ?? '', features: ITEMS[i].note, uses: PART_USE[i] ?? (WARES.includes(i) ? '工房で作る・使う' : '炉のそばの金属づくり'), how: '' }));
  const elements = ELEMS.map((e): Item => ({ id: e.id, atlasId: e.id, model: null, cat: 'element', name: e.name, icon: e.sym, line: `元素・${e.sym}・原子番号 ${e.z}`, habitat: Object.values(MATTER).filter(m => m.kind === 'ore' && m.els.includes(e.sym)).map(m => m.name).join('・'), features: `${e.note}。とける温度：${e.melt}`, uses: Object.values(MATTER).filter(m => (m.kind === 'metal' || m.kind === 'alloy') && m.els.includes(e.sym)).map(m => m.name).join('・'), how: '' }));
  const all = [...l, ...matter, ...tools, ...elements, ...DEPOSIT_IDS.slice().sort().map(id => ore(id, ...DEPOSIT_TEXT[id])), ...ROCK_IDS.map((id, i) => ore(id, ...ROCK_TEXT[i]))];
  return all.map(e => provisional(e.id) ? { ...e, line: [e.line, '番号は暫定（図鑑と照合中）'].filter(Boolean).join('・') } : e);
}
/** その鉱物がある所。陸の岩石は地面の種類、鉱床は「できた鉱床」と有望度 0.5 以上 */
export function cellsOf(id: string, g: EarthGeo, sea: (c: number) => boolean): { cells: number[]; scores: number[] } {
  const cells: number[] = [], scores: number[] = [], it = Object.entries(MATTER).find(([, m]) => m.atlas === id)?.[0], from = it ? SYSTEMS.map((s, i) => ({ s, i })).filter(({ s }) => [...s.cap, ...s.deep].some(x => x[0] === it)) : [];
  if (from.length && g.ores) { const o = g.ores; for (let c = 0; c < g.rock.length; c++) { if (sea(c)) continue; const n = o.inCell(c).some(l => from.some(f => f.s === l.sys)) ? 1 : 0, s = n || Math.max(...from.map(f => o.favor(c, f.i))); if (s >= 0.5) { cells.push(c); scores.push(s); } } return { cells, scores }; }
  const r = ROCK_IDS.indexOf(id), t = DEPOSIT_IDS.indexOf(id), f = ([g.f.copper, null, g.f.placer, g.f.evaporite, g.f.bauxite] as const)[t];
  for (let c = 0; c < g.rock.length; c++) {
    const s = r >= 0 ? (!sea(c) && g.rock[c] === r ? 1 : 0) : t >= 0 ? (g.deposits(c).some(d => d.type === t) ? 1 : f && f[c] >= 0.5 ? f[c] : 0) : 0;
    if (s > 0) { cells.push(c); scores.push(s); }
  }
  return { cells, scores };
}
export type { ZCat };
