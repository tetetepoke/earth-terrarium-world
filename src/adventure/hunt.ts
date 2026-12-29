// 武器の届く距離と強さ、投げた物、解体（画面を使わない）。数値は今までの冒険のまま
import { ITEMS } from '@et/game/data';
import type { SpeciesDef } from '@et/game/catalog';
import type { WorldStore } from '../world/store';
import type { GeoPos } from '../world/geo';
import { holdable, use } from './craft';
import { bladeIn, trimIn } from './invent';
import { WEAPONS } from './weapons';

export const THROW: Record<string, { range: number; damage: number }> = { spear: { range: 18, damage: 30 }, stone: { range: 12, damage: 8 } };
/** ねらえる距離と、ねらい続ける距離 [m] */
export const LOCK = 24, LOCK_KEEP = 34;
/** 弓などを持つと、もっと遠くからねらえる */
export const lockFor = (held: string | null) => Math.max(LOCK, (held && WEAPONS[held]?.shoot?.range || 0) + 4);
export interface Blow { kind: 'melee' | 'throw' | 'empty'; damage: number; label: string; /** かかる時間 [秒] */ sec: number; /** 飛ばす物と、その速さ [m/秒] */ ammo?: string; speed?: number }
/** 手に持った物で、その距離の相手に何ができるか */
export function blowFor(held: string | null, d: number, bag: Record<string, number> = {}): Blow | null {
  const w = held ? WEAPONS[held] : undefined; if (w && held) {
    const it = ITEMS[held], s = w.shoot, self = s?.ammo === held, has = self || (!!s && (bag[s.ammo] ?? 0) > 0), near = d <= it.tool!.reach + 0.9;
    if (s && has && d <= s.range && !(self && near)) return { kind: 'throw', damage: s.damage, label: `${it.icon} ${it.name}${s.verb}`, sec: w.sec, ammo: s.ammo, speed: s.speed };
    if (near) return { kind: 'melee', damage: it.tool!.damage, label: `${it.icon} ${w.verb}`, sec: w.sec }; return s && !has && d <= s.range ? { kind: 'empty', damage: 0, label: `${it.icon} ${ITEMS[s.ammo].name}がありません`, sec: 0.3 } : null;
  }
  const t = held ? ITEMS[held]?.tool : undefined, reach = (t?.reach ?? 0.7) + 0.9, name = held ? ITEMS[held].name : '';
  if (d <= reach && held !== 'stone') return { kind: 'melee', damage: t?.damage ?? 2, label: held === 'spear' ? '🔱 突く' : t ? `${ITEMS[held!].icon} たたく` : '✊ なぐる', sec: 0.55 };
  const f = held ? THROW[held] : undefined; return f && d <= f.range ? { kind: 'throw', damage: f.damage, label: `${ITEMS[held!].icon} ${name}を投げる`, sec: 0.55, ammo: held!, speed: 22 } : null;
}
/** 投げて当たる割合。6 m までは98%、遠いほど下がる。走る相手には少し当たりにくい */
export const hitChance = (d: number, speed: number) => Math.max(0.6, Math.min(0.98, 0.98 - Math.max(0, d - 6) * 0.025)) * (speed > 3 ? 0.85 : 1);
type Store = Pick<WorldStore, 'change'>;
/** 投げる：持ち物から減らし、落ちた場所を記録する。槍は使うたびに傷み、折れたら落ちない */
export async function throwItem(store: Store, item: string, at: GeoPos, any = false): Promise<{ ok: boolean; broke: boolean }> {
  let broke = false; const ok = await store.change(h => { if (!(h.items[item] > 0) || (!any && !THROW[item])) return false; broke = use(h, item); if (!broke) { h.items[item]--; h.thrown = [...h.thrown, { item, lat: at.lat, lon: at.lon }].slice(-60); } return []; }); return { ok, broke };
}
/** 弓・投石ひも・投槍器で飛ばす：飛ばす物を1つ減らし、道具も1回ぶん傷む。矢や槍が折れなければ、落ちた所に残る。投げた石は残る */
export async function shootItem(store: Store, weapon: string, at: GeoPos): Promise<{ ok: boolean; broke: string | null; lost: boolean }> {
  const s = WEAPONS[weapon]?.shoot; let broke: string | null = null, lost = false; if (!s) return { ok: false, broke, lost }; if (s.ammo === weapon) { const x = await throwItem(store, weapon, at, true); return { ok: x.ok, broke: x.broke ? weapon : null, lost: x.broke }; }
  const ok = await store.change(h => { if (!(h.items[weapon] > 0) || !(h.items[s.ammo] > 0)) return false; lost = use(h, s.ammo); if (!lost) { h.items[s.ammo]--; h.thrown = [...h.thrown, { item: s.ammo, lat: at.lat, lon: at.lon }].slice(-60); } broke = use(h, weapon) ? weapon : null; return []; }); return { ok, broke, lost };
}
export const wearOut = async (store: Store, item: string) => { let broke = false; await store.change(h => { broke = use(h, item); return []; }); return broke; };
export async function pickUp(store: Store, t: { item: string; lat: number; lon: number }) {
  return store.change(h => { const i = h.thrown.findIndex(x => x.item === t.item && x.lat === t.lat && x.lon === t.lon); if (i < 0) return false; h.thrown = h.thrown.filter((_, k) => k !== i); h.items[t.item] = (h.items[t.item] ?? 0) + 1; if (!h.held && (holdable(t.item) || t.item === 'stone')) h.held = t.item; return []; });
}
/** 解体する。刃物が要る。取れた物を返す（刃物が無ければ null） */
export async function butcher(store: Store, sp: SpeciesDef): Promise<{ items: [string, number][]; broke: string | null } | null> {
  let items = Object.entries(sp.yields).filter(([, n]) => n > 0) as [string, number][], broke: string | null = null; const all = items;
  const ok = await store.change(h => { const best = trimIn(h.items), blade = best?.id ?? bladeIn(h.items); if (!blade) return false; items = best ? all.map(([i, n]) => [i, ['raw_meat', 'hide'].includes(i) ? Math.floor(n * (1 + best.trim) + 1e-9) : n]) : all; for (const [i, n] of items) h.items[i] = (h.items[i] ?? 0) + n; broke = use(h, blade, 2) ? blade : null; return []; });
  return ok ? { items, broke } : null;
}
