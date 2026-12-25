import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Blend } from '../src/adventure/blend';
/** 動きごとに、決まった傾きになる人形 */
const doll = () => {
  const o = new THREE.Object3D(), b = new THREE.Object3D(); b.name = 'Hips'; o.add(b); const mixer = new THREE.AnimationMixer(o), tilt: Record<string, number> = { Idle: 0, Walk: 0.1, Sleep: -Math.PI / 2, PickUp: 0.8 }, acts: Record<string, THREE.AnimationAction> = {};
  for (const [n, a] of Object.entries(tilt)) { const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), a).toArray(); acts[n] = mixer.clipAction(new THREE.AnimationClip(n, 1, [new THREE.QuaternionKeyframeTrack('Hips.quaternion', [0, 1], [...q, ...q])])); }
  acts.Sleep.setLoop(THREE.LoopOnce, 1); acts.PickUp.setLoop(THREE.LoopOnce, 1); const blend = new Blend(acts); return { blend, run: (sec: number) => { for (let t = 0; t < sec; t += 1 / 60) { blend.step(1 / 60); mixer.update(1 / 60); } }, tilt: () => 2 * Math.atan2(b.quaternion.x, b.quaternion.w) };
};
describe('動きの切り替え', () => {
  it('眠って起きると、まっすぐ立つ（寝た姿勢が残らない）', () => { const d = doll(); d.blend.play('Idle'); d.run(1); d.blend.play('Sleep'); d.run(5); expect(d.tilt()).toBeCloseTo(-Math.PI / 2, 3); d.blend.play('Idle'); d.run(0.5); expect(d.tilt()).toBeCloseTo(0, 5); expect(d.blend.weights).toEqual({ Idle: 1 }); });
  it('途中で何度も切り替えても、最後の動きだけになる。重みの合計はいつも1', () => { const d = doll(); d.blend.play('Idle'); for (const n of ['Walk', 'PickUp', 'PickUp', 'Sleep', 'Idle', 'Sleep', 'PickUp', 'Walk']) { d.blend.play(n, 1, 0.2, true); d.run(0.07); expect(Object.values(d.blend.weights).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 6); } d.run(1); expect(d.blend.weights).toEqual({ Walk: 1 }); expect(d.tilt()).toBeCloseTo(0.1, 4); });
  it('1回だけの動きは、終わっても最後の姿勢で待つ', () => { const d = doll(); d.blend.play('Idle'); d.blend.play('PickUp'); d.run(3); expect(d.tilt()).toBeCloseTo(0.8, 4); });
});
