import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { ITEMS } from '@et/game/data';
import { GOODS } from '../src/adventure/goods';
import { doable, makeable, nextFor, type Place } from '../src/adventure/planner';
import { SAW } from '../src/adventure/parts';
import { MAX_BITS, WorkView, craftOf } from '../src/adventure/work-view';
const ALL: Place = { furnace: true, brick: true, wind: false, st: ['workbench', 'anvil', 'potter', 'loom', 'stove', 'mason'] };
describe('工房の仕事を、仲間に頼む', () => {
  it('どの品も、設備と材料がそろえば作れる', () => { for (const g of GOODS) { expect(makeable(g.out), g.out).toBe(true); const have = { ...g.need, ...Object.fromEntries((g.tools ?? []).map(t => [t, 1])) }, s = nextFor(g.out, 1, have, ALL); expect('need' in s, `${g.out} ${JSON.stringify(s)}`).toBe(true); if ('need' in s) { expect(doable(s, have)).toBe(true); expect(s.out[g.out]).toBe(g.n); } } });
  it('設備が無ければ、何を置けばよいかを言う', () => { const s = nextFor('cloth', 1, { thread: 9 }, { ...ALL, st: [] }); expect(s.do).toBe('lack'); if (s.do === 'lack') { expect(s.text).toContain('織機'); expect(s.item).toBe('st:loom'); } });
  it('先にいる物から順に作る：布は糸から、食器は生地を焼く。水の入れ物はもどる', () => { expect(nextFor('cloth', 1, { fiber: 20 }, ALL)).toMatchObject({ do: 'make', item: 'thread', st: 'loom' }); expect(nextFor('ware', 4, { raw_ware: 4, dry_branch: 20 }, ALL)).toMatchObject({ do: 'smelt', item: 'ware' }); const s = nextFor('raw_ware', 2, { clay: 3, water_bark: 2 }, ALL); expect('need' in s && s.out.bark_container).toBe(1); expect(nextFor('beam', 2, { log: 3, [SAW]: 1 }, ALL)).toMatchObject({ saw: true, st: 'workbench' }); expect(ITEMS.beam).toBeTruthy(); });
});
describe('働く姿', () => {
  it('仕事ごとの手つき', () => { expect(craftOf({ do: 'beat', item: 'iron_bar' }, undefined, false)).toBe('clang'); expect(craftOf({ do: 'make', item: 'beam' }, 'workbench', true)).toBe('saw'); expect(craftOf({ do: 'make', item: 'raw_jar' }, 'potter', false)).toBe('potter'); expect(craftOf({ do: 'smelt', item: 'brick' }, undefined, false)).toBe('kiln'); });
  it('粒は決まった数をこえず、消えていく。設備の動く所が動く', () => {
    const v = new WorkView(() => 0.5), at: [number, number, number] = [0, 6371000, 0], o = new THREE.Group(), m = new THREE.Object3D(); m.name = 'move'; o.add(m); const rel = (p: number[]) => new THREE.Vector3(p[0] - at[0], p[1] - at[1], p[2] - at[2]), w = Array.from({ length: 30 }, (_, i) => ({ key: `k${i}`, craft: 'clang' as const, at, house: null })); let t = 0; for (; t < 5; t += 0.05) { v.update(0.05, t, [...w, { key: 'p', craft: 'potter', at, house: 1 }, { key: 'q', craft: 'stove', at, house: 2 }], [{ id: 2, at }], () => o, rel as never, 600, 1); expect(v.count).toBeLessThanOrEqual(MAX_BITS); } expect(m.rotation.y).toBeGreaterThan(1); expect(v.count).toBeGreaterThan(5); for (let i = 0; i < 500; i++, t += 0.05) v.update(0.05, t, [], [{ id: 2, at }], () => null, rel as never, 600, 1); expect(v.count).toBe(0); expect(v.points.visible).toBe(false); v.dispose();
  });
});
