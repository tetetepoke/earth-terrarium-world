// 土のよさ：地面の下の重なり（strata.ts）から。土の層が厚いほどよく、砂は水も養分も流れやすい。川のそばは、運ばれてきた土で少しよい（このゲームの決まりで、科学の値ではない）
import { dirToFace, type Vec3 } from '@et/sim/cubesphere';
import { MAX_LEVEL, type Climate } from '../terrain/node';
import { strataAt } from '../terrain/strata';
import type { WorldTerrain } from '../terrain/terrain';
import { plantSuitability } from '@et/game/catalog';
import { CROPS } from '@et/game/village';
/** その畑で、作物が育つか 0〜1。野生の生えている地域（大陸）は問わない：種は人が運べるので、気候さえ合えば育つ。水路や川からしみる水があれば、雨の少なさを補う。at：その場所の年の気候 */
export function cropSuit(kind: string, at: { tempC: number; precipMm: number; elevM: number; realm: string; forest: number }, wet = 0): number {
  const p = CROPS[kind]?.plant, h = (p as unknown as { habitat?: { precipMm?: [number, number]; realms?: string[] } } | undefined)?.habitat; if (!p) return 0; const mm = h?.precipMm, rain = wet > 0.25 && mm && at.precipMm < mm[0] ? Math.min((mm[0] + mm[1]) / 2, at.precipMm + wet * 2500) : at.precipMm; return plantSuitability(p, { ...at, precipMm: rain, realm: h?.realms?.includes(at.realm) ? at.realm : h?.realms?.[0] ?? at.realm } as Parameters<typeof plantSuitability>[1]);
}
/** 0.75（砂地）〜 1.15（厚い土） */
export function fertility(T: WorldTerrain, cl: Climate, d: Vec3): number {
  const p = dirToFace(...d), M = 2 ** MAX_LEVEL, c = (v: number) => Math.max(0, Math.min(M - 1, Math.floor((v + 1) / 2 * M))), [layer, deep] = strataAt(T, cl, p.f, c(p.s), c(p.t)).layers[0], base = layer === 'soil' ? 0.82 + 0.28 * Math.min(1, deep / 1.1) : layer === 'sand' ? 0.75 : 0.8;
  return Math.round(Math.min(1.15, base + (T.sample(d).bank < 120 ? 0.05 : 0)) * 100) / 100;
}
export const soilName = (v: number) => v >= 1.05 ? 'よく肥えた土' : v >= 0.92 ? 'ふつうの土' : v >= 0.82 ? 'うすい土' : '砂まじりの土';
