import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { parseEarth } from '@et/earth/data';
import type { Vec3 } from '@et/sim/cubesphere';
import { ITEMS } from '@et/game/data';
import { allItems, cellsOf } from '../src/atlas/items';
import { parseGeo } from '../src/earth/geo-data';
import { ELEMS, MATTER } from '../src/world/matter';
import { BELTS, SYSTEMS, dirOf, effort, gradeOf, parseOres } from '../src/world/ores';
import { MAX_LEVEL, SEG, natural, nodeSize } from '../src/terrain/node';
import { terrainOf } from '../src/terrain/world';
import ids from '../data/ids.json';
const BASE = 'vendor/earth-terrarium/public/earth/earth-data.bin', un = (p: string) => { const r = gunzipSync(readFileSync(p)); return r.buffer.slice(r.byteOffset, r.byteOffset + r.length) as ArrayBuffer; };
const e = parseEarth(un(BASE)), g = parseGeo(un('data/earth/earth-geo.bin'), e), O = g.ores = parseOres(un('data/earth/earth-ores.bin'), e, g), land = [...Array(e.cells).keys()].filter(c => e.f.depth[c] <= 0), mid = (c: number) => [...e.grid.center.slice(c * 3, c * 3 + 3)] as Vec3;

describe('補完した鉱床', () => {
  it('科学計算の鉱床は、そのまま。補完した物は別のファイルで、同じ地球から作ったと分かる', () => {
    expect(g.head.deposits).toBe(1557); expect(g.list.length).toBe(1557 * 12); for (let j = 0; j < g.list.length; j += 12) expect(g.list[j + 1]).toBeGreaterThanOrEqual(2); expect(O.head.base.sha256).toBe(createHash('sha256').update(readFileSync(BASE)).digest('hex')); expect(O.head.note).toContain('補完'); expect(readFileSync('data/earth/earth-ores.bin').length).toBeLessThan(100000);
    const b = un('data/earth/earth-ores.bin'); expect(() => parseOres(b.slice(0, b.byteLength - 1), e, g)).toThrow();
  });
  it('頼まれた資源が、全部ある。どの鉱床も陸にあり、量・品位・深さ・掘りにくさを持つ', () => {
    const of = new Set(O.lodes.flatMap(l => l.sys.of)); for (const x of ['Cu', 'Sn', 'Zn', 'Pb', 'Ag', 'Au', 'Fe', 'Ni', 'Cr', '石炭', '石油', '石灰石', '石英', '硫黄', 'Li']) expect(of.has(x), x).toBe(true); expect(g.f.bauxite.some(v => v >= 0.5)).toBe(true);
    for (const l of O.lodes) { const d = dirOf(l); if (e.f.depth[l.cell] > 0 || e.grid.cellAt(d[0], d[1], d[2]) !== l.cell || !(l.mt > 0) || l.top < 0 || l.top > l.sys.down + 1 || effort(l) < 1 || effort(l) > 5) throw new Error(JSON.stringify(l)); for (const v of Object.values(gradeOf(l))) if (!(v > 0 && v <= 100)) throw new Error(`${l.sys.key} ${v}`); }
  });
  it('場所には、地質のわけがある：斑岩銅は火山弧、スズは衝突帯、縞状鉄は古い大陸、赤土は暑くて雨の多い土地', () => {
    const at = (k: string) => O.lodes.filter(l => l.sys.key === k), avg = (l: { cell: number }[], b: typeof BELTS[number]) => l.reduce((a, x) => a + O.belt(x.cell, b), 0) / l.length, all = land.map(cell => ({ cell })); for (const [k, b] of [['porphyry', 'arc'], ['tin', 'coll'], ['bif', 'inner'], ['sulfur', 'arc']] as const) expect(avg(at(k), b), k).toBeGreaterThan(avg(all, b) * 1.4);
    for (const l of at('porphyry')) expect(O.belt(l.cell, 'arc')).toBeGreaterThan(0); for (const l of at('ni_lat')) { expect(O.env(l.cell).tempC).toBeGreaterThan(19); expect(O.env(l.cell).mm).toBeGreaterThan(900); } expect(at('porphyry').length).toBeLessThan(at('vms').length); for (const s of SYSTEMS) { expect(s.ref.length).toBeGreaterThan(3); for (const c of land) { const f = s.favor(O.env(c)); if (!(f >= 0 && f <= 1)) throw new Error(`${s.key} ${f}`); } }
  });
  it('住みやすい土地の多くで、鉄は1.5 km、銅は5 km 以内。無い土地もある', () => {
    const good = land.filter(c => { const v = O.env(c); return v.mm > 250 && v.tempC > 3; }).filter((_, i) => i % 40 === 0), d = (re: RegExp) => good.map(c => O.near(mid(c), 5000).find(x => x.b.top <= 6 && x.b.sys.cap.some(q => re.test(q[0])))?.m ?? Infinity), share = (l: number[], m: number) => l.filter(x => x <= m).length / l.length; expect(share(d(/iron/), 1500)).toBeGreaterThan(0.75); expect(share(d(/copper/), 5000)).toBeGreaterThan(0.6); expect(share(d(/copper/), 5000)).toBeLessThan(1);
  });
  it('同じ場所は、いつ見ても同じ。大きな鉱床のそばで掘ると、その鉱石が出る。外では出ない', () => {
    const l = O.lodes.find(x => x.sys.key === 'porphyry' && x.top === 0)!, d = dirOf(l), n = O.near(d, 200); expect(n[0].b.lode).toBe(l); expect(JSON.stringify(O.near(d, 3000).map(x => x.b.id))).toBe(JSON.stringify(parseOres(un('data/earth/earth-ores.bin'), e, g).near(d, 3000).map(x => x.b.id)));
    const got: Record<string, number> = {}; for (let i = 0; i < 40; i++) for (let j = 0; j < 40; j++) for (let k = 0; k < 16; k++) { const x = O.dig([n[0].b], d, 5000 + i, 7000 + j, (k + 0.5) / 2); if (x) got[x] = (got[x] ?? 0) + 1; } expect(got.copper_ore).toBeGreaterThan(got.native_copper); expect(got.copper_sulfide).toBeGreaterThan(100); const all = Object.values(got).reduce((a, x) => a + x, 0) / 25600; expect(all).toBeGreaterThan(0.1); expect(all).toBeLessThan(0.4); const far: Vec3 = dirOf({ lat: l.lat + 0.01, lon: l.lon }); expect(O.dig([n[0].b], far, 1, 1, 1)).toBeNull();
    const s = O.stones(n[0].b); expect(s.length).toBe(32); for (const x of s) { expect(x.id).toMatch(/^o1:[\d/]+:\d+$/); expect(MATTER[x.item]).toBeTruthy(); } expect(new Set(s.map(x => x.id)).size).toBe(32);
  });
});
describe('鉱脈の見つけ方', () => { it('どの大きな鉱床も、そのかけらの所から必ず見つかる（面の端の、狭います目でも）', () => { for (const q of O.lodes.filter((x, i) => !x.top && (i % 9 === 0 || i === 1429))) { const b = O.near(dirOf(q), 1).find(x => x.b.lode === q)!.b; for (const s of O.stones(b).filter((_, k) => k % 4 === 0)) if (!O.near(s.d, 34).some(x => x.b.lode === q)) throw new Error(`${q.n}`); } }, 30000); });
describe('鉱石・金属・元素の図鑑', () => {
  it('番号はどれも発行ずみで、重ならない。鉱石・金属・合金・元素を分け、説明がある', () => {
    const known = new Map(ids.issued.map(x => [x.id, x.name])), l = allItems(); expect(new Set(l.map(x => x.id)).size).toBe(l.length); for (const m of Object.values(MATTER)) { expect(known.get(m.atlas)).toBe(m.name); expect(m.els.length).toBeGreaterThan(0); } for (const x of ELEMS) expect(known.get(x.id)).toBe(x.name); expect(l.filter(x => x.cat === 'metal').length).toBe(12); expect(l.filter(x => x.cat === 'element').length).toBe(ELEMS.length); expect(MATTER.bronze_bar.kind).toBe('alloy'); expect(MATTER.copper_bar.kind).toBe('metal'); for (const x of l.filter(x => ['metal', 'element'].includes(x.cat))) { expect(x.features.length).toBeGreaterThan(10); expect(x.line).toBeTruthy(); }
  });
  it('鉱石は、ありそうな場所を地球で見られる。どの鉱脈の物も、持ち物として使える', () => { for (const s of SYSTEMS) for (const [i] of [...s.cap, ...s.deep]) { expect(MATTER[i], i).toBeTruthy(); expect(ITEMS[i].atlasId).toBe(MATTER[i].atlas); } const c = cellsOf(MATTER.tin_ore.atlas, g, x => e.f.depth[x] > 0); expect(c.cells.length).toBeGreaterThan(100); expect(c.cells.length).toBeLessThan(3000); expect(cellsOf('M00004', g, x => e.f.depth[x] > 0).cells.length).toBe(0); });
});
describe('地面の高さを覚えておく仕組み', () => {
  it('覚えた高さと、そのつど計算した高さは、まったく同じ。水ぎわでも、水の有無が変わらない', () => {
    const T = terrainOf(e, g).T; let wet = 0, dry = 0; for (let k = 0; k < 24; k++) { const c = land[k * 337 % land.length], o = mid(c); for (let q = 0; q < 24; q++) { const v: Vec3 = [o[0] + Math.sin(q * 1.7 + k) * 2e-5 * q, o[1] + Math.cos(q * 2.3) * 2e-5 * q, o[2] + Math.sin(q * 0.9) * 2e-5 * q], l = Math.hypot(...v), d: Vec3 = [v[0] / l, v[1] / l, v[2] / l]; T.lattice.clear(); const a = natural(T, d), b = natural(T, d); expect(b).toEqual(a); const s = T.sample(d, nodeSize(T.R, MAX_LEVEL) / SEG); expect(a.water).toBe(s.water !== null && s.water > a.r - T.R ? T.R + s.water : null); if (a.water === null) dry++; else wet++; } } expect(dry).toBeGreaterThan(100); expect(dry + wet).toBe(576);
  }, 60000);
});
