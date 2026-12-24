// 地球データ v2 の追加分（地質・鉱床・川の向き・塩分・火山）を作る。
// 正本の科学エンジンを、earth-data.bin（版1）と同じ手順で動かし、結果だけを取り出す。
// 版1の全項目と1つでも違えば中止するので、2つのファイルは必ず同じ地球を表す。
// 使い方: npx vite-node tools/build-earth-geo.mts
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { generateWorld } from '@et/sim/world';
import { presetById } from '@et/sim/planet';
import { Simulation, SPEEDS } from '@et/sim/simulation';
import { ENGINE_VERSION, SCIENCE_VERSION } from '@et/sim/version';
import { YEAR } from '@et/sim/constants';
import { resourceField, RESOURCE_KEYS } from '@et/sim/resources';
import { DEPOSIT_TYPES } from '@et/sim/minerals';
import { ROCK_NAMES } from '@et/sim/tectonics';
import { parseEarth } from '@et/earth/data';

const BASE = 'vendor/earth-terrarium/public/earth/earth-data.bin', OUT = 'data/earth/earth-geo.bin', YEARS = 8, GEO = 30;
const gz = readFileSync(BASE), raw = gunzipSync(gz), base = parseEarth(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length) as ArrayBuffer);
const w = generateWorld(base.head.seed, presetById('modern')!.params), sim = new Simulation(w), n = w.grid.cellCount;
const yr = SPEEDS.find(s => s.id === 'year')!, kyr = SPEEDS.find(s => s.id === 'kyr')!;
for (let y = 0; y < YEARS; y++) sim.advance(YEAR, yr.dt);
for (let k = 0; k < GEO; k++) sim.advance(kyr.dt, kyr.dt, Infinity, true);
const take = (f: (c: number) => number, unit: number) => Float32Array.from({ length: n }, (_, c) => Math.round(f(c) / unit) * unit);
const same: Record<string, Float32Array> = {
  height: take(c => w.surfaceHeight[c], 0.5), depth: take(c => w.waterDepth[c] > 0 ? Math.max(0.5, w.waterDepth[c]) : 0, 0.5), slope: take(c => w.slope[c], 0.0005), thickness: take(c => w.crustThickness[c], 100),
  continentality: take(c => w.continentality[c], 0.01), tempC: take(c => w.surfaceTemperature[c] - 273.15, 0.1), precipMm: take(c => w.precipMean[c] * YEAR, 1), cloud: take(c => w.cloud[c], 0.02),
  seaIce: take(c => w.seaIce[c], 0.05), snow: take(c => w.snow[c], 1), glacier: take(c => w.glacier[c], 1), lake: take(c => w.lake[c], 1), discharge: take(c => w.discharge[c], 1), soil: take(c => w.soilWater[c], 1)
};
let bad = 0; for (const [k, a] of Object.entries(same)) { let d = 0; for (let c = 0; c < n; c++) if (a[c] !== (base.f as Record<string, Float32Array>)[k][c]) d++; if (d) { console.error(`${k}：${d} セルが版1と違います`); bad++; } }
if (bad || w.seaLevel !== base.head.seaLevel) { console.error('版1と同じ地球になりませんでした。書き出しを中止します'); process.exit(1); }
console.log('版1の14項目 × 24,576セルと完全に一致');

const list = sim.minerals.depositList(), res = resourceField(w);
const f32: Record<string, Float32Array> = {
  sediment: take(c => Math.max(0, w.sediment[c]), 1), salinity: take(c => w.waterDepth[c] > 0 ? w.salinity[c] : 0, 0.1), volcanism: take(c => w.volcanism[c], 0.01), seismicity: take(c => w.seismicity[c], 0.01),
  ...Object.fromEntries(RESOURCE_KEYS.map((k, q) => [k, take(c => res[c * 4 + q], 0.01)]))
};
const receiver = Int32Array.from(sim.hydrology.receiver, (r, c) => w.waterDepth[c] > 0 ? -1 : r), rock = Uint8Array.from(w.rockType);
const head = {
  kind: 'etw/earth-geo', version: 2, seed: base.head.seed, N: w.grid.N, base: { file: 'earth-data.bin', version: 1, sha256: createHash('sha256').update(gz).digest('hex') },
  engine: ENGINE_VERSION, science: SCIENCE_VERSION, simYears: Math.round(w.simTime), source: execFileSync('git', ['-C', 'vendor/earth-terrarium', 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), made: 'tools/build-earth-geo.mts',
  units: { receiver: '流れる先のセル。-1 海、-2 出口のない盆地', rock: 'rocks の番号', sediment: 'm', salinity: 'psu', volcanism: '0〜1', seismicity: '0〜1', copper: '有望度 0〜1', placer: '有望度 0〜1', evaporite: '有望度 0〜1', bauxite: '有望度 0〜1', deposits: '[セル, 種類, できた時刻 年, 最後に加わった時刻 年, 深さ m, 厚さ m, 金属の量 kg × 6]' },
  rocks: ROCK_NAMES, depositTypes: DEPOSIT_TYPES.map(d => ({ key: d.key, name: d.name, els: d.els })), deposits: list.length / 12,
  missing: { season: 'not_computed', coal: 'not_computed', oil: 'not_computed', bandedIron: 'not_computed' }, fields: Object.keys(f32)
};
const hb = Buffer.from(JSON.stringify(head)), pad = (4 - (hb.length + 4) % 4) % 4, len = Buffer.alloc(4); len.writeUInt32LE(hb.length + pad);
const out = gzipSync(Buffer.concat([len, hb, Buffer.alloc(pad, 32), Buffer.from(receiver.buffer), ...Object.values(f32).map(a => Buffer.from(a.buffer)), Buffer.from(list.buffer), Buffer.from(rock.buffer)]), { level: 9 });
writeFileSync(OUT, out);
const by = DEPOSIT_TYPES.map((d, t) => { let k = 0; for (let j = 0; j < list.length; j += 12) if (list[j + 1] === t) k++; return `${d.name} ${k}`; });
console.log(OUT, (out.length / 1e6).toFixed(2), 'MB・鉱床', head.deposits, by.join('、'));
