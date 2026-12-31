// 丸太の家の形。積んだ本数だけ見せる。1段は、奥・左・右・正面（戸口の両わき）の4本
import { share } from './fuse';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CABIN_LOGS, CABIN_STAGES } from './camp';
import { CABIN_HALF as C, DOOR_HALF as D } from './yard';
const R = 0.17, STEP = 0.33, BARK = ['#7a5232', '#865c39', '#6f4a2c'].map(c => new THREE.Color(c)), CUT = new THREE.Color('#d9b27c');
function log(x: number, y: number, z: number, len: number, along: 'x' | 'z', n: number) {
  const g = new THREE.CylinderGeometry(R, R, len, 8).toNonIndexed(), N = g.attributes.normal, c = new Float32Array(N.count * 3); for (let i = 0; i < N.count; i++) (Math.abs(N.getY(i)) > 0.9 ? CUT : BARK[n % 3]).toArray(c, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); if (along === 'x') g.rotateZ(Math.PI / 2); else g.rotateX(Math.PI / 2); return g.translate(x, y, z);
}
export function cabinMesh(stage: number): THREE.Group {
  const o = new THREE.Group(), l: THREE.BufferGeometry[] = [], L = C * 2 + 0.5, last = CABIN_LOGS / 4 - 1;
  for (let i = 0; i < Math.min(stage, CABIN_LOGS); i++) {
    const c = Math.floor(i / 4), y = R + c * STEP, k = i % 4; if (k === 0) l.push(log(0, y, -C, L, 'x', i)); else if (k < 3) l.push(log(k === 1 ? -C : C, y + STEP / 2, 0, L, 'z', i));
    else if (c === last) l.push(log(0, y, C, L, 'x', i)); else { const w = L / 2 - D; l.push(log(-D - w / 2, y, C, w, 'x', i), log(D + w / 2, y, C, w, 'x', i + 1)); }
  }
  if (stage) { const b = [[0, -C, L, 0.36], [0, C, L, 0.36], [-C, 0, 0.36, L], [C, 0, 0.36, L]].map(([x, z, w, d]) => { const g = new THREE.BoxGeometry(w, 0.8, d).toNonIndexed().translate(x, -0.38, z), c = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < c.length; i += 3) new THREE.Color('#8f8a80').toArray(c, i); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g; }); l.push(...b); } // 石の土台：坂の低い側のすき間をふさぐ
  if (l.length) o.add(new THREE.Mesh(share(mergeGeometries(l), true), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })));
  if (stage >= CABIN_STAGES) { // 草ぶきの切妻屋根と、切妻の壁
    const top = CABIN_LOGS / 4 * STEP + 0.1, rise = 1.15, out = C + 0.55, a = Math.atan2(rise, C), w = out / Math.cos(a) + 0.06, thatch = new THREE.MeshLambertMaterial({ color: '#c9a65a', flatShading: true }), under = new THREE.MeshLambertMaterial({ color: '#a9824a', flatShading: true, side: THREE.DoubleSide });
    for (const s of [-1, 1]) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.16, C * 2 + 1.1), thatch); m.position.set(s * out / 2, top + rise - Math.tan(a) * out / 2 + 0.06, 0); m.rotation.z = -s * a; o.add(m); }
    const t = new THREE.Shape([new THREE.Vector2(-C, 0), new THREE.Vector2(C, 0), new THREE.Vector2(0, rise)]); for (const z of [-C, C]) { const m = new THREE.Mesh(new THREE.ShapeGeometry(t), under); m.position.set(0, top - 0.02, z); o.add(m); }
  }
  return o;
}
