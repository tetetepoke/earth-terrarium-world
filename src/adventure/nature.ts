// 採集：どの木・草・石から、何が、いくつ取れるか。取れる物・量・育つ速さは、今までの冒険の植物カタログのまま（画面を使わない）
import type { Vec3 } from '@et/sim/cubesphere';
import type { Earth } from '@et/earth/data';
import { PLANT_CATALOG, plantById, plantSuitability, realmAt, type PlantDef, type PlantForm, type PlantPart } from '@et/game/catalog';
import { ITEMS } from '@et/game/data';
import { DIG, digger, use } from './craft';
import type { WorldTerrain } from '../terrain/terrain';
import { BUSH, DRY, FLINT, HERB, LAPSE, STONE, natural } from '../terrain/node';
import { unit } from '../terrain/vec';
import { toGeo } from '../world/geo';
import type { WorldStore } from '../world/store';

/** 遊びの1日 = 実時間の24分（今までの冒険と同じ、1秒 = 1分）。閉じている間も育つ */
export const DAY_MS = 24 * 60 * 1000;
/** 切り株から、また木に育つまでの日数（今までの冒険と同じ） */
export const FELL_REGROW_DAYS = 40;
export interface Kind { plant: PlantDef | null; label: string; icon: string; parts: PlantPart[]; atlasId: string | null }
const stone = (item: 'stone' | 'flint', label: string): Kind => ({ plant: null, label, icon: ITEMS[item].icon, parts: [{ item, stock: 2, regrow: 0.5, take: 1 }], atlasId: null }); // 雨や霜で、新しい石が少しずつ顔を出す（2日で1つ）。図鑑には、拾った物として記録する
const STONES: Record<number, Kind> = { [STONE]: stone('stone', '石を拾う'), [FLINT]: stone('flint', '青い石を拾う') };
const known = new Map<string, Kind>(), ofPlant = (p: PlantDef): Kind => { let k = known.get(p.gid); if (!k) known.set(p.gid, k = { plant: p, label: p.label, icon: p.icon, parts: p.parts, atlasId: p.id }); return k; };
// 図鑑に種類の無い木（針葉樹など）：広葉樹と同じ量の枝と葉が取れる。図鑑には記録しない
const WOOD: Kind = { ...ofPlant(plantById('broadleaf')!), plant: null, label: '枝・葉を集める', atlasId: null };
const PALM: Kind = { plant: null, label: 'ヤシの葉を集める', icon: '🌴', parts: [{ item: 'leaves', stock: 4, regrow: 1, take: 2 }], atlasId: null };
const FORM: Record<number, PlantForm> = { [BUSH]: 'bush', [HERB]: 'herb', [DRY]: 'grass' };

export interface Got { items: [string, number][]; found: string[]; /** 使い切って壊れた道具 */ broke: string | null }
/** 雨や雪の間は、ぬれていて取れない物 */
export const SOGGY = new Set(['dry_grass']);
/** 土の中の、掘って取る物 */
export const ROOTS = new Set(['wild_yam', 'enset_corm']);
export class Nature {
  /** 今、雨か雪が降っているか */ wet = false;
  private climate = new Map<string, { form: Partial<Record<PlantForm, { p: PlantDef; w: number }[]>>; at: ReturnType<Nature['env']> }>();
  private kinds = new Map<string, Kind | null>();
  constructor(private T: WorldTerrain, private e: Earth, private store: Pick<WorldStore, 'taken' | 'bag' | 'held' | 'change' | 'discover'>, private now: () => number = Date.now) {}
  /** その土地の年の気候 */
  env(center: Vec3) {
    const d = unit(center), w = this.T.riverDir(d), c = this.T.grid.cellAt(...w), h = Math.max(0, natural(this.T, d).r - this.T.R), p = toGeo(d);
    // 生物地理区は、今までの冒険と同じ推定（現実の地球の同じ緯度・経度の区分を代わりに使う）
    return { tempC: this.e.f.tempC[c] - LAPSE * h, precipMm: this.e.f.precipMm[c], elevM: h, realm: realmAt(p.lat, p.lon), forest: 0 };
  }
  private choose(grove: string, center: Vec3, form: PlantForm, r: number): PlantDef | null {
    let g = this.climate.get(grove); if (!g) { if (this.climate.size > 2000) this.climate.clear(); this.climate.set(grove, g = { at: this.env(center), form: {} }); }
    const at = g.at, l = g.form[form] ??= PLANT_CATALOG.filter(p => p.form === form).map(p => ({ p, w: p.abundance * plantSuitability(p, at) })).filter(o => o.w > 0); let t = r * l.reduce((a, o) => a + o.w, 0);
    return l.find(o => (t -= o.w) <= 0)?.p ?? null;
  }
  /** その場所の木・草・石が何か。null：ただの飾り、または、この気候では育たない */
  kindOf(id: string, grove: string, center: Vec3, shape: number, r: number): Kind | null {
    const old = this.kinds.get(id); if (old !== undefined) return old; let k: Kind | null = STONES[shape] ?? null;
    if (FORM[shape]) { const p = this.choose(grove, center, FORM[shape], r); k = p && ofPlant(p); }
    else if (shape === 0) { const fruit = r < 0.08, p = this.choose(grove, center, fruit ? 'fruit_tree' : 'tree', fruit ? r / 0.08 : r); k = p ? ofPlant(p) : WOOD; }
    else if (shape === 1 || shape === 3) k = WOOD;
    else if (shape === 2) { const p = r < 0.5 ? this.choose(grove, center, 'palm', r * 2) : null; k = p ? ofPlant(p) : PALM; }
    if (this.kinds.size > 60000) this.kinds.clear(); this.kinds.set(id, k); return k;
  }
  private days(id: string) { const t = this.store.taken.get(id); return t ? Math.max(0, this.now() - t.updatedAt) / DAY_MS : 0; }
  /** 切り株か。日数がたつと、若木が育って元の木に戻る */
  felled(id: string) { return !!this.store.taken.get(id)?.felled && this.days(id) < FELL_REGROW_DAYS; }
  /** いま残っている量。採ってからの時間で、少しずつ戻る */
  stock(id: string, k: Kind): Record<string, number> {
    const t = this.store.taken.get(id), days = this.days(id), cut = this.felled(id);
    return Object.fromEntries(k.parts.map(p => [p.item, cut ? 0 : !t || t.felled ? p.stock : Math.min(p.stock, (t.stock[p.item] ?? p.stock) + p.regrow * days)]));
  }
  private blade() { return ['flake', 'stone_axe', 'spear'].some(i => (this.store.bag[i] ?? 0) > 0); }
  /** 今の道具で、1つでも取れるか */
  ready(id: string, k: Kind) { const s = this.stock(id, k), b = this.blade(); return k.parts.some(p => (!p.blade || b) && s[p.item] >= 1); }
  /** ぬれていて、今は何も取れない */
  soggy(id: string, k: Kind) { const s = this.stock(id, k), b = this.blade(); return this.wet && !k.parts.some(p => !SOGGY.has(p.item) && (!p.blade || b) && s[p.item] >= 1); }
  /** 実が見えているか（1つ目の部分が実） */
  fruiting(id: string, k: Kind) { return !!k.plant?.colors.fruit && this.stock(id, k)[k.parts[0].item] >= 1; }
  /** 石斧を持っていれば切り倒せる木か */
  fellable(id: string, shape: number) { return shape < 4 && this.store.held === 'stone_axe' && !this.felled(id); }
  /** 採る。石斧を持っていれば枝が多く取れる。使った道具は傷む */
  async gather(id: string, k: Kind, pos: Vec3): Promise<Got> {
    let items: [string, number][] = [], broke: string | null = null;
    await this.store.change(h => {
      items = []; broke = null; const s = this.stock(id, k), b = this.blade(), axe = h.held === 'stone_axe', woody = k.parts.some(p => p.axe);
      for (const p of k.parts) { const n = Math.min(Math.floor(s[p.item]), axe && p.axe ? p.axe : p.take); if (n < 1 || (p.blade && !b) || (this.wet && SOGGY.has(p.item))) continue; s[p.item] -= n; const dig = ROOTS.has(p.item) ? digger(h.items) : null, m = n + (dig ? DIG[dig] : 0); if (dig && use(h, dig)) broke = dig; items.push([p.item, m]); h.items[p.item] = (h.items[p.item] ?? 0) + m; }
      if (!items.length) return false; const cut = items.some(([i]) => k.parts.find(p => p.item === i)!.blade);
      const tool = axe && woody ? 'stone_axe' : cut ? ['flake', 'stone_axe', 'spear'].find(i => h.items[i] > 0)! : null; if (tool && use(h, tool)) broke = tool;
      return [{ id, stock: s }];
    }, this.now());
    return { items, broke, found: items.length ? await this.record(k, items, pos) : [] };
  }
  /** 切り倒した木から取れる丸太の数 */
  logs(shape: number, size: number) { return shape === 2 ? 2 : Math.max(2, Math.min(4, Math.round(1.4 + size * 1.8))); }
  async fell(id: string, k: Kind, shape: number, size: number, pos: Vec3): Promise<Got> {
    let items: [string, number][] = [], broke: string | null = null;
    await this.store.change(h => {
      if (h.held !== 'stone_axe' || this.felled(id)) return false; items = [['log', this.logs(shape, size)], ['branch', 2 + Math.round(size * 2)], ['dry_branch', 2], ['bark', 2]];
      for (const [i, n] of items) h.items[i] = (h.items[i] ?? 0) + n; broke = use(h, 'stone_axe', 3) ? 'stone_axe' : null;
      return [{ id, stock: Object.fromEntries(k.parts.map(p => [p.item, 0])), felled: true }];
    }, this.now());
    return { items, broke, found: items.length ? await this.record(k, items, pos) : [] };
  }
  /** 仲間が切り倒したときの、取れる物と切り株の記録。もう切ってあれば null */
  felling(id: string, k: Kind, shape: number, size: number): { items: [string, number][]; mark: { id: string; stock: Record<string, number>; felled: true } } | null { return this.felled(id) ? null : { items: [['log', this.logs(shape, size)], ['branch', 2 + Math.round(size * 2)], ['dry_branch', 2], ['bark', 2]], mark: { id, stock: Object.fromEntries(k.parts.map(p => [p.item, 0])), felled: true } }; }
  /** 図鑑に残す。前に見つけた物は、増えない */
  async record(k: Kind, items: [string, number][], pos: Vec3) {
    const found: string[] = [], geo = toGeo(pos);
    for (const [a, name] of [...(k.atlasId ? [[k.atlasId, k.plant?.name ?? '']] : []), ...items.map(([i]) => [ITEMS[i].atlasId, ITEMS[i].name])] as [string, string][]) if (await this.store.discover(a, 'got', geo)) { if (name) found.push(name); }
    return found;
  }
}
