// 武器の届く距離と強さ、投げた物、解体（画面を使わない）。数値は今までの冒険のまま
import { ITEMS } from '@et/game/data';
import type { SpeciesDef } from '@et/game/catalog';
import type { WorldStore } from '../world/store';
import type { GeoPos } from '../world/geo';
import { use } from './craft';

export const THROW: Record<string, { range: number; damage: number }> = { spear: { range: 18, damage: 30 }, stone: { range: 12, damage: 8 } };
/** ねらえる距離と、ねらい続ける距離 [m] */
export const LOCK = 24, LOCK_KEEP = 34;
export interface Blow { kind: 'melee' | 'throw'; damage: number; label: string }
/** 手に持った物で、その距離の相手に何ができるか */
export function blowFor(held: string | null, d: number): Blow | null {
  const t = held ? ITEMS[held]?.tool : undefined, reach = (t?.reach ?? 0.7) + 0.9, name = held ? ITEMS[held].name : '';
  if (d <= reach && held !== 'stone') return { kind: 'melee', damage: t?.damage ?? 2, label: held === 'spear' ? '🔱 突く' : t ? `${ITEMS[held!].icon} たたく` : '✊ なぐる' };
  const f = held ? THROW[held] : undefined; return f && d <= f.range ? { kind: 'throw', damage: f.damage, label: `${ITEMS[held!].icon} ${name}を投げる` } : null;
}
/** 投げて当たる割合。6 m までは98%、遠いほど下がる。走る相手には少し当たりにくい */
export const hitChance = (d: number, speed: number) => Math.max(0.6, Math.min(0.98, 0.98 - Math.max(0, d - 6) * 0.025)) * (speed > 3 ? 0.85 : 1);
type Store = Pick<WorldStore, 'change'>;
/** 投げる：持ち物から減らし、落ちた場所を記録する。槍は使うたびに傷み、折れたら落ちない */
export async function throwItem(store: Store, item: string, at: GeoPos): Promise<{ ok: boolean; broke: boolean }> {
  let broke = false; const ok = await store.change(h => { if (!(h.items[item] > 0) || !THROW[item]) return false; broke = use(h, item); if (!broke) { h.items[item]--; h.thrown = [...h.thrown, { item, lat: at.lat, lon: at.lon }].slice(-60); } return []; }); return { ok, broke };
}
export const wearOut = async (store: Store, item: string) => { let broke = false; await store.change(h => { broke = use(h, item); return []; }); return broke; };
export async function pickUp(store: Store, t: { item: string; lat: number; lon: number }) {
  return store.change(h => { const i = h.thrown.findIndex(x => x.item === t.item && x.lat === t.lat && x.lon === t.lon); if (i < 0) return false; h.thrown = h.thrown.filter((_, k) => k !== i); h.items[t.item] = (h.items[t.item] ?? 0) + 1; if (!h.held) h.held = t.item; return []; });
}
/** 解体する。刃物が要る。取れた物を返す（刃物が無ければ null） */
export async function butcher(store: Store, sp: SpeciesDef): Promise<{ items: [string, number][]; broke: string | null } | null> {
  const items = Object.entries(sp.yields).filter(([, n]) => n > 0) as [string, number][]; let broke: string | null = null;
  const ok = await store.change(h => { const blade = ['flake', 'stone_axe', 'spear'].find(i => h.items[i] > 0); if (!blade) return false; for (const [i, n] of items) h.items[i] = (h.items[i] ?? 0) + n; broke = use(h, blade, 2) ? blade : null; return []; });
  return ok ? { items, broke } : null;
}
