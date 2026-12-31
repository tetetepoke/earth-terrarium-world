import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { describe, expect, it, vi } from 'vitest';
import { firstMode, isPhone, lookFor, LOOKS, Pace, STEPS, validOwn } from '../src/adventure/quality';
import { LoadLog } from '../src/adventure/load-log';
import { tidyAll, tidyStart } from '../src/adventure/tidy';
import { settle } from '../src/earth/calm';
import { coarse, coated, fuse, fuseSkin, isShared, paint, wipe } from '../src/adventure/fuse';
import { buildMesh } from '@et/game/structures';

describe('画質と、描く回数', () => {
  it('iPhone は省電力から始める。iPad（パソコンと名乗る物）も同じ', () => {
    expect(isPhone({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X)' })).toBe(true); expect(isPhone({ userAgent: 'Macintosh; Intel', maxTouchPoints: 5 })).toBe(true); expect(isPhone({ userAgent: 'Macintosh; Intel', maxTouchPoints: 0 })).toBe(false); expect(firstMode(true)).toBe('save'); expect(firstMode(false)).toBe('std');
  });
  it('60回・120回の画面でも、上限の回数だけ描く', () => {
    for (const hz of [60, 120]) for (const cap of [30, 60]) { const p = new Pace(cap); let n = 0; for (let i = 0; i < hz * 10; i++) if (p.due1(5000 + i * 1000 / hz + (i % 3) * 0.4)) n++; expect(n).toBeGreaterThan(cap * 10 * 0.97); expect(n).toBeLessThan(cap * 10 * 1.03); }
  });
  it('重いと段を下げ、軽くなっても、すぐには戻さない', () => {
    const p = new Pace(30); let t = 0; const run = (s: number, fps: number, ms: number) => { for (const end = t + s * 1000; t < end; t += 1000 / fps) p.drew(t, ms); };
    run(10, 30, 8); expect(p.step).toBe(0); run(20, 18, 40); expect(p.step).toBe(STEPS); const s = p.step; run(20, 30, 5); expect(p.step).toBe(s); run(900, 30, 5); expect(p.step).toBeLessThan(s); });
  it('止まっていた時間は、重さに数えない', () => { const p = new Pace(30); let t = 0; for (let k = 0; k < 20; k++) { for (let i = 0; i < 40; i++) p.drew(t += 33.3, 5); t += 60000; } expect(p.step).toBe(0); });
  it('段を下げるほど軽くなり、画質の順も守る', () => {
    for (const m of ['save', 'std', 'high'] as const) for (let k = 1; k <= STEPS; k++) { const a = lookFor(m, k - 1, 3), b = lookFor(m, k, 3); for (const x of ['ratio', 'reach', 'tree', 'crowd', 'keep'] as const) expect(b[x]).toBeLessThanOrEqual(a[x]); } expect(LOOKS.save.ratio).toBeLessThan(LOOKS.std.ratio); expect(LOOKS.std.reach).toBeLessThan(LOOKS.high.reach); expect(lookFor('high', 0, 1).ratio).toBe(1);
  });
});
describe('操作していないとき・超省電力・自分で決める所', () => {
  it('操作していない間は回数を下げ、触るとすぐ戻る。下げた回数を「重い」とは数えない', () => {
    const p = new Pace(30); let t = 0, n = 0; const run = (s: number) => { n = 0; for (const e = t + s * 1000; t < e; t += 1000 / 60) if (p.due1(t)) { n++; p.drew(t, 5); } return n; };
    expect(run(10)).toBeGreaterThan(290); p.calm(12); expect(run(10)).toBeLessThan(125); expect(run(60)).toBeGreaterThan(700); expect(p.step).toBe(0); p.calm(0); expect(run(10)).toBeGreaterThan(290);
  });
  it('超省電力は20回・影なし・一番近い距離', () => { const u = lookFor('ultra', 0, 3); expect(u.fps).toBe(20); expect(u.shade).toBe(false); expect(u.reach).toBeLessThan(LOOKS.save.reach); expect(u.ratio).toBe(1); expect(u.idle).toBeLessThan(u.fps); });
  it('自分で変えた所だけが変わる。おかしな値は捨てる', () => { const a = lookFor('save', 0, 3, { fps: 20, shade: false, far: 0.6 }), b = lookFor('save', 0, 3); expect([a.fps, a.shade, a.ratio]).toEqual([20, false, b.ratio]); expect(a.reach).toBeLessThan(b.reach); expect(validOwn({ fps: 999, shade: 'x', far: 1.4, z: 1 })).toEqual({ far: 1.4 }); expect(validOwn(null)).toEqual({}); });
});
describe('動作の記録', () => {
  const box = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }; }, now = () => ({ mode: 'save' as const, ms: 5, step: 0, ratio: 1.25, calls: 150, tris: 1000, geo: 9, tex: 3, folk: 4 });
  it('1分ごとに残り、開き直しても読める。操作なしの割合と、目標に対する割合も出る', () => {
    const b = box(), l = new LoadLog(b); for (let i = 0; i < 40; i++) l.add('walk', 1.5, i < 20 ? 45 : 18, i < 20 ? 30 : 12, 30, now, 1000 + i); expect(l.rows).toHaveLength(1); expect(l.rows[0]).toMatchObject({ view: 'walk', fps: 21, low: 30, hit: 100, calm: 50 }); const m = new LoadLog(b); expect(m.rows).toEqual(l.rows); const t = m.text(['機種：x']); expect(t).toContain('機種：x'); expect(t.split('\n').at(-1)!.split('\t')).toHaveLength(t.split('\n').at(-2)!.split('\t').length); m.clear(); expect(new LoadLog(b).rows).toEqual([]);
  });
  it('こわれた記録と、多すぎる記録は捨てる', () => { const b = box(); b.setItem('etWorld.load.v1', '[{"at":1},null]'); expect(new LoadLog(b).rows).toEqual([]); b.setItem('etWorld.load.v1', '{'); const l = new LoadLog(b); for (let i = 0; i < 300; i++) l.add('globe', 60, 600, 30, 30, now, i); expect(l.rows).toHaveLength(240); expect(l.rows[0].hit).toBe(33); });
});
describe('地球の画面', () => { it('作る地面が残っていなければ、残りの数を0にする（止まっていても描き続けない）', () => { const l = { quality: 1, pending: 2, wanted: new Map<string, unknown>(), sent: 0, dispatch() { this.sent++; } }; settle(l); l.dispatch(); expect([l.pending, l.sent]).toEqual([0, 1]); l.pending = 3; l.wanted.set('a', 1); l.dispatch(); expect(l.pending).toBe(3); }); });
describe('形をまとめる', () => {
  it('建物の部品をまとめても、三角形の数と広がりは同じ', () => {
    for (const k of ['fence', 'shelter', 'farm', 'storage', 'bed', 'campfire'] as const) { const tri = (o: THREE.Object3D) => { let n = 0; o.traverse(x => { const g = (x as THREE.Mesh).geometry; if (g) n += (g.index ? g.index.count : g.attributes.position.count) / 3; }); return n; }, a = buildMesh(k), n = tri(a), box = new THREE.Box3().setFromObject(a, true), b = fuse(buildMesh(k)), box1 = new THREE.Box3().setFromObject(b, true); expect(tri(b)).toBe(n); expect(box.min.distanceTo(box1.min)).toBeLessThan(1e-4); expect(box.max.distanceTo(box1.max)).toBeLessThan(1e-4); expect(b.children.length).toBeLessThanOrEqual(a.children.length); } expect(fuse(buildMesh('fence')).children.length).toBe(1);
  });
  it('共用の材質は捨てず、形は捨てる', () => { const o = fuse(buildMesh('fence')), m = o.children[0] as THREE.Mesh, g = vi.fn(), c = vi.fn(); m.geometry.addEventListener('dispose', g); (m.material as THREE.Material).addEventListener('dispose', c); wipe(o); expect(isShared(m.material as THREE.Material)).toBe(true); expect(g).toHaveBeenCalled(); expect(c).not.toHaveBeenCalled(); });
  it('主人公の体を1つにまとめても、どの動作でも同じ形になる', async () => {
    const f = readFileSync('vendor/earth-terrarium/public/play/atlas/models/HERO_C_primitive.glb'), g = await new GLTFLoader().parseAsync(f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength) as ArrayBuffer, ''), a = clone(g.scene), b = clone(g.scene), w = fuseSkin(b)!; expect(w).not.toBeNull(); expect([...w.names].sort()).toEqual(['Hair', 'Paint', 'Skin']);
    const cloud = (o: THREE.Object3D) => { o.updateMatrixWorld(true); const l: THREE.Vector3[] = []; o.traverse(x => { const m = x as THREE.SkinnedMesh; if (!m.isSkinnedMesh) return; m.skeleton.update(); const p = m.geometry.attributes.position, ix = m.geometry.index; for (let i = 0; i < (ix ? ix.count : p.count); i++) { const j = ix ? ix.getX(i) : i; l.push(m.applyBoneTransform(j, new THREE.Vector3().fromBufferAttribute(p, j)).applyMatrix4(m.matrixWorld)); } }); return l; };
    for (const name of ['Idle', 'Run', 'Swing', 'Sleep']) { const clip = g.animations.find(c => c.name === name)!; for (const o of [a, b]) { const m = new THREE.AnimationMixer(o); m.clipAction(clip).play(); m.setTime(clip.duration * 0.4); } const box = new THREE.Box3().setFromPoints(cloud(a)), box1 = new THREE.Box3().setFromPoints(cloud(b)); expect(box.min.distanceTo(box1.min)).toBeLessThan(0.001); expect(box.max.distanceTo(box1.max)).toBeLessThan(0.001); }
    const red = paint(w, () => new THREE.Color(1, 0, 0)); expect(red.count).toBe(w.part.length); expect(red.getY(0)).toBe(0);
    const o = coarse(w, 0.13), n = w.mesh.geometry, r = o.mesh.geometry, B = (q: THREE.BufferGeometry) => new THREE.Box3().setFromBufferAttribute(q.attributes.position as THREE.BufferAttribute); expect(n.attributes.position.count).toBeLessThan(5000); expect(r.index!.count).toBeLessThan(n.index!.count * 0.6); expect(r.attributes.position.count).toBe(o.part.length); expect(Math.max(...r.index!.array)).toBeLessThan(o.part.length); expect(B(n).max.distanceTo(B(r).max)).toBeLessThan(0.14); expect(B(n).min.distanceTo(B(r).min)).toBeLessThan(0.14);
  });
});
describe('歩く画面の片づけ', () => { it('使い回す材質に残った登録も外す（前の画面をつかみ続けない）。歩いていない間の物には触らない', () => {
  const m = coated(), g = new THREE.BufferGeometry(), other = new THREE.BufferGeometry(), a = vi.fn(), b = vi.fn(), c = vi.fn(); other.addEventListener('dispose', c); tidyStart(); m.addEventListener('dispose', a); g.addEventListener('dispose', b); expect(tidyAll()).toBe(2); expect([a, b, c].map(f => f.mock.calls.length)).toEqual([1, 1, 0]); other.dispose(); expect(tidyAll()).toBe(0);
}); });
