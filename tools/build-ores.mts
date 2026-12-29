// 補完した鉱床のデータ data/earth/earth-ores.bin を作る。科学計算の結果（earth-data.bin・earth-geo.bin）は読むだけで、変えない。
// 計算済みのプレートの向きと速さから、火山弧・衝突帯・裂け目を決め、そこに大きな鉱床を置く。同じ入力なら、必ず同じ結果になる。
// 使い方: npx vite-node tools/build-ores.mts
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { parseEarth } from '@et/earth/data';
import { faceToDir, type Vec3 } from '@et/sim/cubesphere';
import { presetById } from '@et/sim/planet';
import { Plates, H_BUOY, buoyantThickness } from '@et/sim/tectonics';
import { generateWorld } from '@et/sim/world';
import { parseGeo } from '../src/earth/geo-data';
import { hash } from '../src/terrain/node';
import { BELTS, SYSTEMS, envOf } from '../src/world/ores';

const BASE = 'vendor/earth-terrarium/public/earth/earth-data.bin', GEO = 'data/earth/earth-geo.bin', OUT = 'data/earth/earth-ores.bin';
const un = (b: Buffer) => { const r = gunzipSync(b); return r.buffer.slice(r.byteOffset, r.byteOffset + r.length) as ArrayBuffer; }, gz = readFileSync(BASE), e = parseEarth(un(gz)), g = parseGeo(un(readFileSync(GEO)), e), n = e.cells, G = e.grid, R = e.head.planetRadius;
const w = generateWorld(e.head.seed, presetById('modern')!.params), P = new Plates(w), land = (c: number) => e.f.depth[c] <= 0;
{ let d = 0; for (let c = 0; c < n; c++) if ((w.waterDepth[c] > 0) === land(c)) d++; if (d > n * 0.02) throw new Error(`元の地球と陸の形が違います（${d}セル）`); }

// 1. プレートの境目：近づく速さ [m/年] と、どちらが沈みこむか
type Edge = { d: Vec3; kind: 'arc' | 'coll' | 'rift'; plate: number; s: number }; const edges: Edge[] = [], ctr = (c: number): Vec3 => [G.center[c * 3], G.center[c * 3 + 1], G.center[c * 3 + 2]], buoy = (c: number) => buoyantThickness(w.crustThickness[c], w.continentality[c]);
let near = 0, away = 0;
for (let c = 0; c < n; c++) for (let q = 0; q < 4; q++) {
  const o = G.neighbors[c * 4 + q]; if (o <= c || w.plateId[o] === w.plateId[c]) continue; const a = ctr(c), b = ctr(o), d = a.map((x, i) => x + b[i]) as Vec3, L = Math.hypot(...d); d.forEach((_, i) => d[i] /= L); const v = P.velocity(w.plateId[c], d, 1), u = P.velocity(w.plateId[o], d, 1), t = b.map((x, i) => x - a[i]), T = Math.hypot(...t), close = v.reduce((s, x, i) => s + (x - u[i]) * t[i] / T, 0);
  const ca = buoy(c) >= H_BUOY, cb = buoy(o) >= H_BUOY, s = Math.min(1, Math.abs(close) / 0.05); if (Math.abs(close) < 0.004) continue;
  if (close > 0) { near++; if (ca && cb) edges.push({ d, kind: 'coll', plate: w.plateId[c], s }, { d, kind: 'coll', plate: w.plateId[o], s }); else { const up = ca !== cb ? (ca ? c : o) : (w.crustAge[c] < w.crustAge[o] ? c : o); edges.push({ d, kind: 'arc', plate: w.plateId[up], s }); } }
  else { away++; if (ca || cb) edges.push({ d, kind: 'rift', plate: -1, s: s * (ca && cb ? 1 : 0.6) }); }
}
console.log(`境目：近づく ${near}・離れる ${away}`);
// 2. 境目からの距離で、性質の強さを決める。火山弧は海溝から100〜300 km（Dickinson 1973、EarthByte）
const ramp = (x: number, a: number, b: number) => Math.max(0, Math.min(1, (x - a) / (b - a))), SHAPE = { arc: (k: number) => ramp(k, 40, 110) * (1 - ramp(k, 300, 480)), coll: (k: number) => 1 - ramp(k, 250, 700), rift: (k: number) => 1 - ramp(k, 120, 360) };
const belts = new Uint8Array(n * 5), all: Vec3[] = []; for (let c = 0; c < n; c++) for (let q = 0; q < 4; q++) if (w.plateId[G.neighbors[c * 4 + q]] !== w.plateId[c]) { all.push(ctr(c)); break; }
const hot = Array.from({ length: P.hotspots.length / 3 }, (_, h) => [...P.hotspots.slice(h * 3, h * 3 + 3)] as Vec3), km = (a: Vec3, b: Vec3) => Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) * R / 1000;
for (let c = 0; c < n; c++) {
  if (!land(c)) continue; const d = ctr(c), v = { arc: 0, coll: 0, rift: 0 }; for (const x of edges) { if (d[0] * x.d[0] + d[1] * x.d[1] + d[2] * x.d[2] < 0.993) continue; if (x.plate >= 0 && x.plate !== w.plateId[c]) continue; v[x.kind] = Math.max(v[x.kind], x.s * SHAPE[x.kind](km(d, x.d))); }
  let m = Infinity; for (const x of all) { const t = d[0] * x[0] + d[1] * x[1] + d[2] * x[2]; if (t > 0.95) m = Math.min(m, km(d, x)); } const o = [v.arc, v.coll, v.rift, Math.max(...hot.map(h => 1 - ramp(km(d, h), 200, 700))), ramp(m, 500, 1300) * ramp(e.f.continentality[c], 0.8, 0.95)];
  BELTS.forEach((_, k) => { belts[c * 5 + k] = Math.round(o[k] * 250); });
}
// 3. 大きな鉱床：条件 × 面積 × 数の目安を平均とするポアソン分布。種は場所と種類から
const gauss = (u: number, v: number) => Math.sqrt(-2 * Math.log(Math.max(1e-9, u))) * Math.cos(2 * Math.PI * v), rows: number[][] = [], M = G.N, count = SYSTEMS.map(() => 0), out = SYSTEMS.map(() => 0);
for (let c = 0; c < n; c++) {
  if (!land(c)) continue; const env = envOf(e, g, belts, c), A = w.area[c] / 1e11;
  SYSTEMS.forEach((s, i) => {
    const mean = s.dens * A * s.favor(env); let k = 0, p = Math.exp(-mean), u = hash(c, i, 7001), acc = p; while (u > acc && k < 6) { k++; p *= mean / k; acc += p; }
    for (let j = 0; j < k; j++) {
      const r = (q: number) => hash(c, i * 8 + j, 7100 + q), f = Math.floor(c / (M * M)), y = Math.floor((c - f * M * M) / M), x = c - f * M * M - y * M, sx = Math.floor((0.08 + 0.84 * r(1)) * 65536), sy = Math.floor((0.08 + 0.84 * r(2)) * 65536), d = faceToDir(f, -1 + (x + sx / 65536) * 2 / M, -1 + (y + sy / 65536) * 2 / M) as Vec3; if (G.cellAt(d[0], d[1], d[2]) !== c) throw new Error('セルの外に出ました');
      const seen = r(3) < s.out, z = Math.max(-1.8, Math.min(1.8, gauss(r(4), r(5)))), rich = Math.max(-1.8, Math.min(1.8, gauss(r(6), r(7)))); rows.push([c, i, sx, sy, Math.max(0, Math.min(255, Math.round((Math.log10(s.mt[0]) + s.mt[1] * z + 5) * 25))), seen ? 0 : Math.round(Math.max(1.5, s.down * r(8) ** 2) * 10), 128 + Math.round(rich * 64)]); count[i]++; if (seen) out[i]++;
    }
  });
}
const head = { kind: 'etw/earth-ores', version: 1, seed: e.head.seed, N: M, base: { sha256: createHash('sha256').update(gz).digest('hex') }, made: 'tools/build-ores.mts', note: '補完した鉱床。科学計算の結果ではなく、計算済みのプレート・地殻・気候から推定した物。品位と大きさは世界の鉱床の概数', belts: [...BELTS], systems: SYSTEMS.map(s => s.key), lodes: rows.length };
const hb = Buffer.from(JSON.stringify(head)), pad = (4 - (hb.length + 4) % 4) % 4, len = Buffer.alloc(4), body = Buffer.alloc(rows.length * 11); len.writeUInt32LE(hb.length + pad);
rows.forEach((r, k) => { const o = k * 11; body.writeUInt16LE(r[0], o); body.writeUInt8(r[1], o + 2); body.writeUInt16LE(r[2], o + 3); body.writeUInt16LE(r[3], o + 5); body.writeUInt8(r[4], o + 7); body.writeUInt16LE(r[5], o + 8); body.writeUInt8(r[6], o + 10); });
const bin = gzipSync(Buffer.concat([len, hb, Buffer.alloc(pad, 32), Buffer.from(belts), body]), { level: 9 }); writeFileSync(OUT, bin);
console.log(OUT, (bin.length / 1000).toFixed(0), 'KB・大きな鉱床', rows.length); SYSTEMS.forEach((s, i) => console.log(`${s.name}\t${count[i]}\t地表 ${out[i]}`));
BELTS.forEach((b, k) => { let m = 0, h = 0; for (let c = 0; c < n; c++) if (land(c)) { if (belts[c * 5 + k] > 25) m++; if (belts[c * 5 + k] > 125) h++; } console.log(b, '弱い所も', m, '強い所', h); });
