// 土の水と作物：雨・水路・水やりでしめり、日ざしと暑さで乾く。作物ごとに、ちょうどよい水の量がちがう
// ちょうどよい量は、図鑑の記録にある「育つ土地の年の雨の量」から決める（換算は、このゲームの決まり）
import { foodKcal } from '@et/game/people';
import { CROPS, tempFactor, type Crop } from '@et/game/village';
/** 畑1面で取れる数は、図鑑の「1株のまとまり」の何倍か。育てる日数は図鑑のまま。1倍では1面で1人の1〜2割しか養えず、人の増え方にまったく追いつかなかった */
export const PLOTS = 6;
export const cropYield = (kind: string) => CROPS[kind].yieldN * PLOTS;
/** 1面が、よい土で1日に生む食べ物 [kcal]（次の種を引いた分） */
export const cropKcal = (kind: string) => Math.max(0, cropYield(kind) - CROPS[kind].seedN) * foodKcal(CROPS[kind].seed) / CROPS[kind].days;
/** 畑1面の広さ [m²]（3 m 四方）。とれる重さは、広さあたりでは実際の畑に近い（docs/PEOPLE.md）。育つ日数だけを、遊べる長さに短くしている */
export const PLOT_M2 = 9;
/** 畑の条件。soil：土のよさ 0.75〜1.15、well：育つ間の水と気候のよさの平均 0〜1、tool：掘る道具のよさ（掘り棒1、石のシャベル2、それ以上の道具はもっと）、skill：畑の腕 0〜1 */
export interface Field { soil?: number; well?: number; tool?: number; skill?: number; m2?: number }
/** 条件をかけ合わせた割合。ふつうの土・よい水・掘り棒で、およそ 1 */
export const fieldRate = (f: Field = {}) => (f.m2 ?? PLOT_M2) / PLOT_M2 * (f.soil ?? 1) * (0.6 + 0.4 * (f.well ?? 1)) * (1 + 0.04 * Math.min(4, f.tool ?? 0)) * (1 + 0.15 * (f.skill ?? 0));
/** 1面の収穫の数 */
export const harvestOf = (kind: string, f: Field = {}) => Math.max(CROPS[kind].seedN, Math.round(cropYield(kind) * fieldRate(f)));
/** その土地で、1面が1日に生む食べ物の見込み [kcal]。水がよく合うときの速さ（1.25倍まで）をならして1.15倍とし、植えかえと収穫を待つ時間もふくむ */
export function plotKcal(kind: string, tempC: number, suit: number, soil = 1): number { const pace = suit <= 0 ? 0 : 1.15 * tempFactor(tempC) * (0.5 + 0.5 * suit); return pace <= 0.02 ? 0 : Math.max(0, harvestOf(kind, { soil, well: 0.85 }) - CROPS[kind].seedN) * foodKcal(CROPS[kind].seed) / (CROPS[kind].days / pace + 0.6); }
/** 作物に合う土の水 0〜1 */
export function likes(kind: string): [number, number] { const p = (CROPS[kind]?.plant as unknown as { habitat?: { precipMm?: [number, number] } } | undefined)?.habitat?.precipMm ?? [500, 2500]; return [Math.min(0.6, 0.18 + p[0] / 3500), Math.min(1, 0.52 + p[1] / 8000)]; }
/** 水やりで、ちょうどよい所まで足す */
export const poured = (kind: string, moist: number) => { const [a, b] = likes(kind); return Math.min(1, Math.max(moist, a + (b - a) * 0.8)); };
/** 土の水による育ちの速さ。ちょうどよいと 1.25 倍、乾くと 0.12 倍まで、水びたしだと 0.5 倍まで下がる */
export function thirst(kind: string, m: number) { const [a, b] = likes(kind); if (m < 0.1) return 0.12; if (m < a) return 0.12 + 1.13 * (m - 0.1) / (a - 0.1); return m <= b ? 1.25 : 1.25 - 0.75 * Math.min(1, (m - b) / Math.max(0.12, 1 - b)); }
export const soilText = (kind: string, m: number) => { const [a, b] = likes(kind); return m < a * 0.6 ? 'dry' : m < a ? 'low' : m <= b ? 'good' : 'wet'; };
/** 1日で乾く量 0〜1 */ export const dryPerDay = (t: number) => 0.2 + 0.022 * Math.max(0, t);
/** irr：水路や川からしみてくる水 0〜1（1 は水びたし） */
export function growIn(c: Crop & { well?: number }, min: number, tempC: number, rain: boolean, suit: number, irr = 0) {
  if (min <= 0) return; let m = c.moist + (rain ? min / 25 : 0); const d = min / 1440; m -= d * dryPerDay(tempC); if (m > 0.85) m -= (m - 0.85) * Math.min(1, d * 2.5); if (irr > m) m += (irr - m) * Math.min(1, min / 90); c.moist = Math.max(0, Math.min(1, m));
  const s = suit <= 0 ? 0 : 0.5 + 0.5 * suit, w = thirst(c.kind, c.moist), old = c.growth; c.growth = Math.min(1, old + min / (CROPS[c.kind].days * 1440) * tempFactor(tempC) * w * s); if (c.growth > 1 - 1e-6) c.growth = 1;
  const well = Math.min(1, w) * (0.7 + 0.3 * suit); if (c.growth > old) c.well = Math.max(0, Math.min(1, ((c.well ?? 1) * old + well * (c.growth - old)) / c.growth)); // 育つ間の水と気候のよさ。取れる数にきく
}
/** 水までの距離 [m] と、地面から水面までの深さ [m] から、しみてくる水 */
export const seep = (m: number, below: number) => m > 9 ? 0 : 0.78 * (1 - Math.max(0, m - 1.5) / 8) * Math.max(0, Math.min(1, 1 - (below - 0.9) / 2.2));
