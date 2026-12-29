import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Vec3 } from '@et/sim/cubesphere';
import { parseEarth } from '@et/earth/data';
import { ITEMS, RECIPES } from '@et/game/data';
import { entryById } from '@et/atlas/entries';
import { parseGeo } from '../src/earth/geo-data';
import { Camp, cookables, foodLike } from '../src/adventure/camp';
import { TOOLS_TO_MAKE, craft } from '../src/adventure/craft';
import { Angler, FISH, FISH_ITEMS, bugIn, fillets, fishAt, fishDef, land, lengthOf, lostNow, roomFor, validFish, weigh, type Bitten, type Near } from '../src/adventure/fish';
import { FishView, waterAt } from '../src/adventure/fish-view';
import { useful } from '../src/adventure/uses';
import { comb } from '../src/terrain/vec';
import { WorldTerrain } from '../src/terrain/terrain';
import { terrainSource } from '../src/terrain/world';
import { makeBackup, parseBackup } from '../src/world/backup';
import { toDir } from '../src/world/geo';
import { goodCells } from '../src/world/places';
import { WorldStore } from '../src/world/store';
import SITES from '../data/sites.json';
beforeEach(() => { (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory(); });
const seeded = (n: number) => () => { n = (n * 1664525 + 1013904223) % 4294967296; return n / 4294967296; };
const cat = fishDef('CL-A030')!, near = (kg: number, def = cat, gap = 0.2): Near[] => [{ key: 'a', def, kg, gap }], CALM = { night: 1, calm: true };
/** 上手な人：沈んだらすぐ合わせ、あばれていないときだけ引く */
function play(kg: number, seed: number, how: 'good' | 'mash' | 'late' | 'idle' = 'good', bone = true) { const a = new Angler('worm', bone, seeded(seed)); let t = 0, wait = 0, sank = 0; const log: Bitten[] = []; while (!a.done && t < 400) { t += 0.05; let e = a.tick(0.05, near(kg), CALM); if (e) log.push(e); if (e === 'sink') sank = t; if (a.phase === 'bite' && how !== 'idle' && t - sank > (how === 'late' ? 1.6 : 0.4)) { e = a.strike(8); if (e) log.push(e); } if (a.phase === 'fight' && (wait -= 0.05) <= 0 && (how === 'mash' || (!a.run && a.pull < 0.8))) { wait = how === 'mash' ? 0.12 : 0.32; e = a.strike(8); if (e) log.push(e); } } return { last: log.at(-1), t, log }; }

describe('魚がすむ所', () => {
  it('川・湖・海で、ちがう魚がすむ。条件は図鑑の気温のまま', () => {
    const ids = (water: 'river' | 'sea' | 'lake', tempC: number, height = 100) => fishAt({ water, tempC, height, depth: 1 }).map(f => f.id); expect(ids('river', 20)).toEqual(['A00123', 'CL-A030']); expect(ids('river', 8)).toEqual(['A00039', 'CL-A030']); expect(ids('sea', 27)).toEqual(expect.arrayContaining(['A00098', 'CL-A010', 'A00051'])); expect(ids('sea', 27)).not.toContain('CL-A030'); expect(ids('sea', 12)).toEqual(expect.arrayContaining(['A00039', 'CL-A015'])); expect(ids('river', 40)).toEqual([]); expect(ids('river', 20, 1400)).toEqual(['CL-A030']); for (const f of FISH) { expect(entryById(f.id)).toBeTruthy(); expect(Object.values(f.likes).some(v => v! > 0.6)).toBe(true); }
  });
  it('大きさはばらつき、長さは重さと合う。小さい魚と毒のある魚は、食べ物にならない', () => { const r = seeded(3), l = Array.from({ length: 400 }, () => weigh(cat, r(), r())).sort((a, b) => a - b); expect(l[0]).toBeLessThan(0.7); expect(l[399]).toBeGreaterThan(3); expect(lengthOf(cat, 1)).toBe(48); expect(fillets(cat, 0.1)).toBe(0); expect(fillets(cat, 2)).toBe(4); expect(fillets(fishDef('CL-A022')!, 2)).toBe(0); });
});
describe('釣りの流れ', () => {
  it('浮きが沈んだときに合わせ、あばれない間に引けば釣れる。小さい魚はすぐ上がる', () => { let ok = 0; for (let s = 1; s <= 40; s++) if (play(2, s).last === 'landed') ok++; expect(ok).toBeGreaterThan(36); expect(play(0.3, 5).log).not.toContain('hooked'); expect(play(0.3, 5).last).toBe('landed'); for (const s of [2, 9]) { const r = play(4, s); expect(r.log).toContain('nibble'); expect(r.t).toBeLessThan(120); } });
  it('合わせないとえさを取られ、遅れても取られ、連打すると糸が切れる', () => { expect(play(2, 1, 'idle').last).toBe('stolen'); expect(play(2, 1, 'late').last).toBe('stolen'); let cut = 0; for (let s = 1; s <= 20; s++) if (play(4, s, 'mash').last === 'snap') cut++; expect(cut).toBeGreaterThan(16); });
  it('早く合わせると逃げる。引かずにいると外れる', () => { const a = new Angler('worm', true, seeded(1)); expect(a.strike(8)).toBe('early'); expect(a.done).toBe(true); const b = new Angler('worm', true, seeded(1)); let e: Bitten | null = null; for (let i = 0; i < 4000 && b.phase !== 'bite'; i++) b.tick(0.05, near(3), CALM); expect(b.strike(8)).toBe('hooked'); for (let i = 0; i < 2000 && !b.done; i++) e = b.tick(0.05, near(3), CALM); expect(['slip', 'snap']).toContain(e); });
  it('好きなえさと、動く時間帯なら、早く食いつく', () => { const mean = (bait: 'worm' | 'hopper', night: number) => { let s = 0; for (let i = 1; i <= 60; i++) { const a = new Angler(bait, true, seeded(i * 7)); let t = 0; while (!a.fish && t < 300) { t += 0.1; a.tick(0.1, near(1, fishDef('A00123')!, 3), { night, calm: true }); } s += t; } return s / 60; }; expect(mean('worm', 1)).toBeLessThan(mean('worm', 0)); expect(mean('worm', 1)).toBeLessThan(20); expect(mean('hopper', 1)).toBeGreaterThan(299); /* 食べない物には来ない */ });
});
describe('道具・料理・記録', () => {
  it('竿は枝・ひも・骨から作れる。どの品にも使い道と手に入れ方がある', async () => { for (const id of FISH_ITEMS) { expect(useful(id), id).toBe(true); expect(ITEMS[id].name).toBeTruthy(); } const s = new WorldStore(); await s.open(); await s.change(h => { Object.assign(h.items, { branch: 2, cord: 2, flake: 1 }); return []; }); expect((await craft(s, TOOLS_TO_MAKE.find(r => r.id === 'rod_wood')!)).ok).toBe(true); expect(s.held).toBe('rod_wood'); expect(new Set([...RECIPES, ...TOOLS_TO_MAKE].map(r => r.id)).size).toBeGreaterThan(20); });
  it('魚は焚き火で料理できる。干物は火が無くても安全', async () => { const l = cookables({ raw_fish: 2, berries: 1, branch: 1, stone: 1, raw_meat: 1 }).map(c => c.dish); for (const d of ['grilled_fish', 'fish_skewer', 'berry_fish', 'land_sea']) expect(l).toContain(d); expect(foodLike('dried_fish')).toBe(true); expect(ITEMS.dried_fish.food!.rawRisk ?? 0).toBe(0); expect(ITEMS.raw_fish.food!.rawRisk).toBeGreaterThan(0.2); const s = new WorldStore(); await s.open(); const c = new Camp(s); expect(c.body.hp).toBe(100); });
  it('えさの虫：石の下と土にミミズ、昼の草にバッタ。乾いた所と寒い所にはいない', () => { const p = { tempC: 20, rain: 900, day: true, wet: false }; expect(bugIn('stone', p, 0.1)).toBe('worm'); expect(bugIn('soil', p, 0.1)).toBe('worm'); expect(bugIn('grass', p, 0.1)).toBe('hopper'); expect(bugIn('grass', { ...p, day: false }, 0.1)).toBe(null); expect(bugIn('stone', { ...p, rain: 100 }, 0.1)).toBe(null); expect(bugIn('soil', { ...p, tempC: -5 }, 0.1)).toBe(null); });
  it('種類ごとに数といちばん重い1匹を残し、開き直しても控えにも残る。釣ると減り、時間がたつと戻る', async () => {
    const s = new WorldStore(); await s.open(); await s.change(h => { expect(land(h, cat, 2, 'river', '1/2/3', 1000, 5)).toEqual({ got: 4, first: true, best: false }); expect(land(h, cat, 1, 'river', '1/2/3', 1001, 6)).toEqual({ got: 2, first: false, best: false }); expect(land(h, cat, 3, 'lake', '9/9/9', 1002, 7).best).toBe(true); return []; });
    const t = new WorldStore(); await t.open(); expect(t.bag.raw_fish).toBe(12); expect(t.fish!.log['CL-A030']).toMatchObject({ n: 3, kg: 3, in: 'lake', at: 7 }); expect(lostNow(t.fish, '1/2/3', 'river', 1001)).toBeCloseTo(2, 1); expect(roomFor(t.fish, '1/2/3', 'river', 1001)).toBe(3); expect(roomFor(t.fish, '1/2/3', 'river', 1001 + 1500)).toBe(5); const wait = (lost: number) => { let m = 0; while (roomFor({ log: {}, taken: { z: [lost, 0] } }, 'z', 'river', m) < 5) m += 10; return m; }; expect(wait(1)).toBeLessThan(400); expect(wait(5)).toBeGreaterThan(wait(1) * 4); expect(roomFor({ log: {}, taken: { z: [5, 0] } }, 'z', 'river', 0)).toBe(0); expect(validFish(t.fish)).toBe(true); expect(validFish({ log: { 'A00123': { n: -1, kg: 1, cm: 1, at: 1, in: 'river' } }, taken: {} })).toBe(false); expect(validFish({ log: { x: 1 }, taken: {} })).toBe(false);
    const x = JSON.stringify(makeBackup([], [], null, new Date(0), t.bagRecord, [])); expect(parseBackup(x).bag!.fish!.log['CL-A030'].n).toBe(3); const old = JSON.parse(x); delete old.bag.fish; expect(parseBackup(JSON.stringify(old)).bag!.fish).toBeUndefined(); await t.change(h => { h.items.stone = 1; return []; }); expect(t.fish!.log['CL-A030'].n).toBe(3);
  });
});
describe('水の中の魚', () => {
  const load = (p: string) => { const b = gunzipSync(readFileSync(p)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer; };
  const e = parseEarth(load('vendor/earth-terrarium/public/earth/earth-data.bin')), g = parseGeo(load('data/earth/earth-geo.bin'), e), T = new WorldTerrain({ ...terrainSource(e, g), rain: e.f.precipMm, temp: e.f.tempC }), cl = (d: Vec3) => { const h = Math.max(0, T.sample(d).height); return { tempC: e.f.tempC[T.grid.cellAt(...T.riverDir(d))] - 0.0065 * h, height: h }; };
  const view = (seed: number, room = () => 4) => new FishView(T, { at: () => [], model: async () => new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 1), new THREE.MeshLambertMaterial()) } as never, cl, room, seeded(seed));
  it('沢・湖・海のテスト地点に、魚がいる。いつも水の中にいて、水面から出ない', () => {
    for (const id of ['stream', 'lake', 'coast', 'river']) { const me = toDir(SITES.sites.find(s => s.id === id)!) as Vec3; let at: Vec3 = me; if (!T.streams) throw new Error(); const v = view(id.length * 7); for (let k = 0; k < 600; k++) v.update(at, 0.05, true, false); if (!v.all.length) { const s = T.streams.shore(me, 300); if (s) at = s; for (let k = 0; k < 600; k++) v.update(at, 0.05, true, false); } expect(v.all.length, id).toBeGreaterThan(0); for (let k = 0; k < 300; k++) { v.update(at, 0.05, true, false); for (const f of v.all) { const w = waterAt(T, f.d); expect(w, `${id} ${f.def.id}`).toBeTruthy(); expect(f.r).toBeLessThan(w!.top + 0.1); expect(f.r).toBeGreaterThan(w!.bed - 0.6); } } }
  }, 120000);
  it('釣りつくした所には出ない。大きな音で散り、えさに寄る', () => { const me = toDir(SITES.sites.find(s => s.id === 'stream')!) as Vec3, none = view(3, () => 0); for (let k = 0; k < 300; k++) none.update(me, 0.05, true, false); expect(none.all.length).toBe(0); const v = view(5); for (let k = 0; k < 600 && v.all.length < 2; k++) v.update(me, 0.05, true, false); const f = v.all[0], from = comb([f.d, 1]); v.scare(from, 3); expect(f.scared).toBeGreaterThan(2); expect(v.near(f.d).some(n => n.key === f.key)).toBe(false); });
  it('暮らしやすい土地の多くで、すめる魚がいる', () => { const l = goodCells(e.cells, c => e.env(c)); let n = 0; for (const c of l) { const d = [0, 1, 2].map(i => T.grid.center[c * 3 + i]) as Vec3, h = Math.max(0, T.plain(d, 400).height); if (fishAt({ water: 'river', tempC: e.f.tempC[c] - 0.0065 * h, height: h, depth: 1 }).length) n++; } expect(n / l.length).toBeGreaterThan(0.8); }, 60000);
});
