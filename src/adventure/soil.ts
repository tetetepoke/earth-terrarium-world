// 土の水と作物：雨・水路・水やりでしめり、日ざしと暑さで乾く。作物ごとに、ちょうどよい水の量がちがう
// ちょうどよい量は、図鑑の記録にある「育つ土地の年の雨の量」から決める（換算は、このゲームの決まり）
import { foodKcal } from '@et/game/people';
import { CROPS, tempFactor, type Crop } from '@et/game/village';
/** 畑1面で取れる数は、図鑑の「1株のまとまり」の何倍か。育てる日数は図鑑のまま。1倍では1面で1人の1〜2割しか養えず、人の増え方にまったく追いつかなかった */
export const PLOTS = 6;
export const cropYield = (kind: string) => CROPS[kind].yieldN * PLOTS;
/** 1面が、よい土で1日に生む食べ物 [kcal]（次の種を引いた分） */
export const cropKcal = (kind: string) => Math.max(0, cropYield(kind) - CROPS[kind].seedN) * foodKcal(CROPS[kind].seed) / CROPS[kind].days;
/** 作物に合う土の水 0〜1 */
export function likes(kind: string): [number, number] { const p = (CROPS[kind]?.plant as unknown as { habitat?: { precipMm?: [number, number] } } | undefined)?.habitat?.precipMm ?? [500, 2500]; return [Math.min(0.6, 0.18 + p[0] / 3500), Math.min(1, 0.52 + p[1] / 8000)]; }
/** 水やりで、ちょうどよい所まで足す */
export const poured = (kind: string, moist: number) => { const [a, b] = likes(kind); return Math.min(1, Math.max(moist, a + (b - a) * 0.8)); };
/** 土の水による育ちの速さ。ちょうどよいと 1.25 倍、乾くと 0.12 倍まで、水びたしだと 0.5 倍まで下がる */
export function thirst(kind: string, m: number) { const [a, b] = likes(kind); if (m < 0.1) return 0.12; if (m < a) return 0.12 + 1.13 * (m - 0.1) / (a - 0.1); return m <= b ? 1.25 : 1.25 - 0.75 * Math.min(1, (m - b) / Math.max(0.12, 1 - b)); }
export const soilText = (kind: string, m: number) => { const [a, b] = likes(kind); return m < a * 0.6 ? 'dry' : m < a ? 'low' : m <= b ? 'good' : 'wet'; };
/** 1日で乾く量 0〜1 */ export const dryPerDay = (t: number) => 0.2 + 0.022 * Math.max(0, t);
/** irr：水路や川からしみてくる水 0〜1（1 は水びたし） */
export function growIn(c: Crop, min: number, tempC: number, rain: boolean, suit: number, irr = 0) {
  if (min <= 0) return; let m = c.moist + (rain ? min / 25 : 0); const d = min / 1440; m -= d * dryPerDay(tempC); if (m > 0.85) m -= (m - 0.85) * Math.min(1, d * 2.5); if (irr > m) m += (irr - m) * Math.min(1, min / 90); c.moist = Math.max(0, Math.min(1, m));
  const s = suit <= 0 ? 0 : 0.5 + 0.5 * suit; c.growth = Math.min(1, c.growth + min / (CROPS[c.kind].days * 1440) * tempFactor(tempC) * thirst(c.kind, c.moist) * s); if (c.growth > 1 - 1e-6) c.growth = 1;
}
/** 水までの距離 [m] と、地面から水面までの深さ [m] から、しみてくる水 */
export const seep = (m: number, below: number) => m > 9 ? 0 : 0.78 * (1 - Math.max(0, m - 1.5) / 8) * Math.max(0, Math.min(1, 1 - (below - 0.9) / 2.2));
