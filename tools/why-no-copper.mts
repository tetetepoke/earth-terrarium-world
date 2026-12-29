// 今の地球に銅の鉱床が無い理由を確かめる。科学エンジンの写しを動かすだけで、結果のファイルは書かない。
// 使い方: npx vite-node tools/why-no-copper.mts [進める百万年]
import { generateWorld } from '@et/sim/world';
import { presetById } from '@et/sim/planet';
import { Simulation, SPEEDS } from '@et/sim/simulation';
import { YEAR } from '@et/sim/constants';
import { DEPOSIT_TYPES } from '@et/sim/minerals';
import { ROCK_NAMES, DT_TECT } from '@et/sim/tectonics';

const MYR = Number(process.argv[2] ?? 20), w = generateWorld('TERRARIUM-1', presetById('modern')!.params), sim = new Simulation(w), n = w.grid.cellCount, sp = (id: string) => SPEEDS.find(s => s.id === id)!;
const show = (t: string) => { const l = sim.minerals.depositList(), k = DEPOSIT_TYPES.map(() => 0), land = DEPOSIT_TYPES.map(() => 0); let cu = 0; for (let j = 0; j < l.length; j += 12) { k[l[j + 1]]++; if (w.waterDepth[l[j]] <= 0) { land[l[j + 1]]++; if (l[j + 1] < 2) cu += l[j + 6]; } }
  const rocks = ROCK_NAMES.map(() => 0); for (let c = 0; c < n; c++) if (w.waterDepth[c] <= 0) rocks[w.rockType[c]]++;
  console.log(`${t}｜プレートの計算 ${sim.plates.budget.steps}回｜斑岩銅 ${k[0]}(陸 ${land[0]})・海底熱水 ${k[1]}(陸 ${land[1]})・陸の銅 ${(cu / 1e9).toFixed(1)}百万t｜陸の岩石 ${rocks.join('/')}`); };
for (let y = 0; y < 8; y++) sim.advance(YEAR, sp('year').dt);
for (let k = 0; k < 30; k++) sim.advance(sp('kyr').dt, sp('kyr').dt, Infinity, true);
console.log(`プレートの計算は ${DT_TECT / 1e6} 百万年に1回`); show(`今の地球(${Math.round(w.simTime)}年)`);
for (let k = 1; k <= MYR * 4; k++) { sim.advance(sp('myr').dt, sp('myr').dt, Infinity, true); if (k % 4 === 0 && [1, 2, 5, 10, 20, 50].includes(k / 4)) show(`${k / 4}百万年 進めた写し`); }
