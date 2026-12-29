import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { beforeEach, describe, expect, it } from 'vitest';
import { parseEarth } from '@et/earth/data';
import { floraAt } from '@et/earth/flora';
import { ALL_SPECIES, PLANT_CATALOG, plantById } from '@et/game/catalog';
import { ITEMS } from '@et/game/data';
import { parseGeo } from '../src/earth/geo-data';
import { Camp, FIRE_RECIPE, FUEL, HOUSES, HOUSE_KINDS, ROOF } from '../src/adventure/camp';
import { TOOLS_TO_MAKE, howToGet } from '../src/adventure/craft';
import { Nature, type Kind } from '../src/adventure/nature';
import { seek } from '../src/adventure/seek';
import { ORES } from '../src/adventure/dig-tools';
import { noteOf, useText, useful } from '../src/adventure/uses';
import { gentle } from '../src/terrain/node';
import { terrainOf } from '../src/terrain/world';
import { goodCells } from '../src/world/places';
import { AIRS, BEATS, FUELS, smelt } from '../src/adventure/smelt';
import { anvilIn, hammerIn } from '../src/adventure/forge-tools';
import { MATTER } from '../src/world/matter';
import { SYSTEMS } from '../src/world/ores';
import { WorldStore } from '../src/world/store';
import type { Vec3 } from '@et/sim/cubesphere';
const load = (p: string) => { const b = gunzipSync(readFileSync(p)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer; };
const e = parseEarth(load('vendor/earth-terrarium/public/earth/earth-data.bin')), T = terrainOf(e, parseGeo(load('data/earth/earth-geo.bin'), e)).T, cl = { tempC: e.f.tempC, precipMm: e.f.precipMm };
const open = async () => { const s = new WorldStore(); await s.open(); return s; }, give = (s: WorldStore, x: Record<string, number>) => s.change(h => { Object.assign(h.items, x); return []; });
beforeEach(() => { (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory(); });
const wild = new Set(['stone', 'flint', 'log', 'soil', 'sand', 'clay', 'iron_sand', ...SYSTEMS.flatMap(s => [...s.cap, ...s.deep].map(x => x[0])), ...Object.values(ORES).map(o => o.item), ...PLANT_CATALOG.flatMap(p => p.parts.map(q => q.item)), ...ALL_SPECIES.flatMap(s => Object.keys(s.yields))]);

/** 炉と金床でできる物も、今ある物と道具だけから順に作ってみる */
const MIXES: Record<string, number>[] = [{ log: 1 }, { clay: 2 }, { sand: 4, ash: 1 }, { limestone: 1 }, { coal: 2 }, { copper_ore: 2 }, { copper_sulfide: 2 }, { tin_ore: 2 }, { copper_bar: 6, tin_bar: 1 }, { lead_ore: 3 }, { lead_bar: 4 }, { gold_ore: 2 }, { copper_bar: 3, zinc_ore: 2, charcoal: 1 }, { iron_ore: 2 }, { bog_iron: 2 }, { iron_ore: 2, charcoal: 3 }, { iron_bar: 2, charcoal: 1 }];
function forge(got: Set<string>) {
  const pool = Object.fromEntries([...got].map(i => [i, 9])); for (const m of MIXES) if (Object.keys(m).every(i => got.has(i))) for (const fuel of Object.keys(FUELS)) if (got.has(fuel)) for (const air of [0, 1, 2, 3] as const) if (!AIRS[air].item || got.has(AIRS[air].item!)) for (const vent of ['open', 'shut'] as const) for (const pot of got.has('crucible') ? [false, true] : [false]) for (const brick of got.has('brick') ? [false, true] : [false]) { const r = smelt(m, { fuel, n: 4, air, vent, pot, brick }); if (r.key) Object.keys(r.out).forEach(i => got.add(i)); }
  if (hammerIn(pool) && anvilIn(pool)) for (const b of BEATS) if ([b.from, ...Object.keys(b.need)].every(i => got.has(i))) got.add(b.to);
}
const grow = (from: Iterable<string>) => { const got = new Set<string>(from); for (let n = -1; n !== got.size;) { n = got.size; for (const r of TOOLS_TO_MAKE) if ([...Object.keys(r.need), ...(r.tools ?? [])].every(i => got.has(i))) got.add(r.out); if (got.has('rod_wood')) got.add('raw_fish'); if (got.has('bark_container')) got.add('water_bark'); forge(got); } return got; };
describe('材料と道具の点検', () => {
  it('時代の順番は決まっていない：銅もスズも無い土地でも、沼鉄鉱から鋼まで進める。鉄が無くても青銅ができる', () => {
    const no = (re: RegExp) => [...wild].filter(i => !re.test(i)), iron = grow(no(/copper|tin_|placer|zinc|lead|silver|gold|coal|iron_ore|iron_sand/)); expect(iron.has('hard_steel')).toBe(true); expect(iron.has('copper_bar')).toBe(false); expect(iron.has('bronze_bar')).toBe(false); const bronze = grow(no(/iron|coal/)); expect(bronze.has('bronze_bar')).toBe(true); expect(bronze.has('iron_bar')).toBe(false); expect(grow(no(/copper|iron|placer|zinc|lead|silver|gold|tin_|coal/)).has('glass')).toBe(true);
  });
  it('炉と金床でできる物は、どれも本当に作れる', () => { const got = grow(wild); for (const [i, m] of Object.entries(MATTER)) if (m.kind !== 'ore') expect(got.has(i), i).toBe(true); });
  it('作る物・建てる物の材料と道具は、すべて手に入る', () => {
    const got = grow(wild);
    for (const r of TOOLS_TO_MAKE) expect(got.has(r.out), r.id).toBe(true); for (const i of [...HOUSE_KINDS.flatMap(k => [...Object.keys(HOUSES[k].recipe.need), ...(HOUSES[k].recipe.tools ?? [])]), ...Object.keys(ROOF), ...Object.keys(FIRE_RECIPE.need)]) expect(got.has(i), i).toBe(true);
  });
  it('作れる物・拾える物は、すべて使い道があり、足りない材料は、すべて手に入れ方が出る', () => {
    for (const i of new Set([...TOOLS_TO_MAKE.map(r => r.out), ...wild])) expect(useful(i), i).toBe(true);
    for (const r of [...TOOLS_TO_MAKE, ...HOUSE_KINDS.map(k => HOUSES[k].recipe), FIRE_RECIPE]) for (const i of [...Object.keys(r.need), ...(r.tools ?? [])]) expect(howToGet({}, { need: { [i]: 1 } }), `${r.id}:${i}`).toContain('：');
    expect(useText('bone')).toContain('骨の短剣'); expect(noteOf('bone')).not.toContain('将来'); expect(useText('dig_stick')).toContain('1つ多く');
  });
  it('どの気候でも、歩いて行ける所に、枝・枯れ枝・樹皮・石・枯れ草がある', async () => {
    const N = new Nature(T, e, await open()), n: Record<string, number> = {}; for (const c of goodCells(e.cells, c => e.env(c)).filter((_, i) => i % 19 === 4)) { const d = [0, 1, 2].map(i => T.grid.center[c * 3 + i]) as Vec3; if (gentle(T, d) < 0.4) continue; const k = floraAt(e.env(c))!.name; n[k] = (n[k] ?? 0) + 1; for (const i of ['branch', 'dry_branch', 'bark', 'stone', 'flint', 'dry_grass', 'leaves']) expect(seek(T, cl, N, d, i)?.m ?? 999, `${k} ${i}`).toBeLessThan(200); }
    expect(n['熱帯の森']).toBeGreaterThan(2);
  }, 120000);
  it('掘る道具があると、根が多く取れる。道具は少しずつ傷む', async () => {
    const p = plantById('yam')!, k: Kind = { plant: p, label: '', icon: '', parts: p.parts, atlasId: null }, get = async (x: Record<string, number>) => { (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory(); const s = await open(); await give(s, x); const g = await new Nature(T, e, s).gather('n1:0/17/1/1:3', k, [0, 1, 0]); return [g.items[0][1], s.bag.wild_yam, s.wear[Object.keys(x)[0]] ?? 0, s.taken.get('n1:0/17/1/1:3')!.stock.wild_yam]; };
    expect(await get({})).toEqual([1, 1, 0, 1]); expect(await get({ dig_stick: 1 })).toEqual([2, 2, 1, 1]); expect(await get({ stone_shovel: 1 })).toEqual([3, 3, 1, 1]); expect(ITEMS.dig_stick.durability).toBeGreaterThan(5);
  });
  it('短い丸太は、焚き火にくべられる。火が大きいときは、枯れ枝を先に使う', async () => {
    const s = await open(), c = new Camp(s, () => 0); await give(s, { ...FIRE_RECIPE.need, hand_drill: 1, log_short: 2, dry_branch: 7 }); await c.build({ lat: 0, lon: 0 }); const f = () => c.fires[0]; await c.ignite(f().id); for (let k = 0; k < 7; k++) await c.tick(10, "rest", { tempC: 20 } as never, false); const a = f().fuel; expect(a).toBeLessThan(60);
    const had = s.bag.dry_branch; expect(await c.feed(f().id)).toBe(true); expect(s.bag.log_short).toBe(1); expect(f().fuel).toBeCloseTo(a + FUEL.log_short, 0); expect(await c.feed(f().id)).toBe(true); expect(s.bag.dry_branch).toBe(had - 1); expect(s.bag.log_short).toBe(1);
  });
});
