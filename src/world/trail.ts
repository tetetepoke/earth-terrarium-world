// 行った所の記録（画面を使わない）。降りた所、そこにある物、記録を始める前に行った所の手がかり
import type { House } from '../adventure/camp';
import { angle, toDir, type GeoPos } from './geo';
import type { WorldStore } from './store';
/** これより近ければ、同じ所とみなす [km]。歩いて回れる広さ */
export const SAME_KM = 5, MAX_TRAIL = 60;
export const apartKm = (a: GeoPos, b: GeoPos) => angle(toDir(a), toDir(b)) * 6371;
const NAMES: [House['kind'], string][] = [['cabin', '🏠 丸太の家'], ['shelter', '🛖 小屋'], ['storage', '📦 物置'], ['farm', '🌱 畑'], ['pen', '🐐 囲い'], ['trap', '🪤 わな'], ['workbench', '🪚 作業台'], ['furnace', '🏺 炉'], ['bed', '🛏 寝床']];
/** その場所に残してきた物と、待っている仲間 */
export function whatsAt(store: Pick<WorldStore, 'camp' | 'folk'>, pos: GeoPos): string[] {
  const near = (p: GeoPos) => apartKm(p, pos) < SAME_KM, h = store.camp.houses.filter(near), out = NAMES.filter(([k]) => h.some(x => x.kind === k)).map(([k, n]) => k === 'cabin' && !h.some(x => x.kind === k && x.stage === 25) ? `${n}（作りかけ）` : n);
  const live = store.folk.filter(f => f.p.role === 'resident' && near({ lat: f.homeLat, lon: f.homeLon })).map(f => f.p.name), v = store.camp.village; if (v && near(v)) out.unshift(`🏘 ${v.name}${live.length ? `（${live.slice(0, 3).join('・')}${live.length > 3 ? `ほか${live.length - 3}人` : ''}が暮らす）` : ''}`); const wait = store.folk.filter(f => f.p.role === 'wait' && near(f)).map(f => f.p.name); if (wait.length) out.push(`🤝 ${wait.join('・')}が待っている`); return out;
}
/** 記録を始める前に行った所：建てた物・焚き火・会った人・発見の場所から探す。古い順 */
export function pastPlaces(store: Pick<WorldStore, 'camp' | 'folk' | 'found'>, last: GeoPos | null, now: number): { pos: GeoPos; at: number }[] {
  const at = ({ lat, lon }: GeoPos) => ({ lat, lon }), seen = [...[...store.found.values()].filter(d => d.pos).sort((a, b) => a.firstAt - b.firstAt).map(d => ({ pos: at(d.pos!), at: d.firstAt })), ...[...store.camp.houses, ...store.camp.fires, ...store.folk.filter(f => f.p.met)].map(p => ({ pos: at(p), at: 0 })), ...(last ? [{ pos: at(last), at: now }] : [])], out: { pos: GeoPos; at: number }[] = [];
  for (const s of seen) { const o = out.find(x => apartKm(x.pos, s.pos) < SAME_KM); if (o) o.at = Math.max(o.at, s.at); else out.push({ ...s }); }
  return out.sort((a, b) => a.at - b.at);
}
