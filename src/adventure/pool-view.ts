// 水路や池の水面と、水ぎわの草。形と流れは terrain/pools.ts。動いている間だけ、1秒に3回まで作り直す
import * as THREE from 'three';
import type { Vec3 } from '@et/sim/cubesphere';
import { hash } from '../terrain/node';
import type { Pools } from '../terrain/pools';
import type { WorldTerrain } from '../terrain/terrain';
import { comb } from '../terrain/vec';
import { reed } from './stream-view';
const REEDS = 260;
/** 流れて見える水の材質。vel：流れの速さと、面の上の位置。info：深さと、落ちているか */
export function flowMaterial(time: { value: number }): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({ color: '#ffffff', transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
  mat.onBeforeCompile = s => {
      s.uniforms.uT = time; s.vertexShader = s.vertexShader.replace('void main() {', 'attribute vec4 vel; attribute vec2 info; varying highp vec4 vVel; varying vec2 vInfo;\nvoid main() {\nvVel = vel; vInfo = info;');
      s.fragmentShader = s.fragmentShader.replace('void main() {', `uniform highp float uT; varying highp vec4 vVel; varying vec2 vInfo;
highp float h2(highp vec2 p) { p = fract(p * vec2(0.1031, 0.1137)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 17.0); }
float n2(highp vec2 p) { highp vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h2(i), h2(i + vec2(1., 0.)), f.x), mix(h2(i + vec2(0., 1.)), h2(i + vec2(1., 1.)), f.x), f.y); }
void main() {`).replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;').replace('#include <color_fragment>', `float sp = length(vVel.xy), a1 = fract(uT * 0.45), a2 = fract(uT * 0.45 + 0.5); highp vec2 q = vVel.zw + vec2(uT * 0.05, uT * 0.03);
float w = mix(n2((q - vVel.xy * a1 / 0.45) * 1.5), n2((q - vVel.xy * a2 / 0.45) * 1.5 + 17.3), abs(a1 * 2. - 1.)) * 0.62 + mix(n2((q - vVel.xy * a1 / 0.45) * 3.4), n2((q - vVel.xy * a2 / 0.45) * 3.4 + 5.1), abs(a1 * 2. - 1.)) * 0.38;
float d = clamp(vInfo.x / 1.4, 0., 1.), fast = clamp(sp * 0.9, 0., 1.); vec3 col = mix(vec3(0.30, 0.66, 0.74), vec3(0.03, 0.27, 0.52), smoothstep(0.02, 0.8, d)); col += (floor(w * 5.) / 5. - 0.45) * vec3(0.10, 0.16, 0.18);
float white = clamp(smoothstep(0.66, 0.72, w) * (0.10 + 0.55 * fast) + vInfo.y * smoothstep(0.30, 0.55, w), 0., 0.95); diffuseColor.rgb = mix(col, vec3(0.94, 0.98, 1.), white); diffuseColor.a = mix(mix(0.56, 0.86, smoothstep(0., 0.6, d)), 0.96, white);`);
    };
  return mat;
}
export class PoolView {
  readonly group = new THREE.Group(); private at: Vec3 = [0, 0, 0]; private rev = -1; private wait = 0; private mesh: THREE.Mesh | null = null; private time = { value: 0 }; private mat: THREE.MeshLambertMaterial; private reeds: THREE.InstancedMesh;
  constructor(private T: WorldTerrain, private P: Pools) {
    this.mat = flowMaterial(this.time);
    this.reeds = new THREE.InstancedMesh(reed(), new THREE.MeshLambertMaterial({ color: '#ffffff', side: THREE.DoubleSide, flatShading: true }), REEDS); this.reeds.count = 0; this.reeds.frustumCulled = false; this.reeds.setColorAt(0, new THREE.Color()); this.group.add(this.reeds);
  }
  update(foot: Vec3, dt: number, seen: boolean) {
    this.time.value = (this.time.value + dt) % 4096; this.wait -= dt; if (this.P.rev !== this.rev && this.wait <= 0) { this.wait = 0.35; this.rev = this.P.rev; this.build(foot); } this.group.visible = seen && !!this.mesh; if (this.mesh) this.group.position.set(...comb([this.at, 1], [foot, -1]));
  }
  private build(foot: Vec3) {
    const m = this.P.mesh(comb([foot, 1 / this.T.R])); if (this.mesh) { this.group.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh = null; } this.at = comb([foot, 1]); if (!m || !m.ix.length) return;
    const g = new THREE.BufferGeometry(); for (const [n, a, k] of [['position', m.pos, 3], ['normal', m.nor, 3], ['vel', m.vel, 4], ['info', m.info, 2]] as const) g.setAttribute(n, new THREE.Float32BufferAttribute(a, k)); g.setIndex(m.pos.length / 3 > 65000 ? new THREE.Uint32BufferAttribute(m.ix, 1) : new THREE.Uint16BufferAttribute(m.ix, 1)); this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 1; this.group.add(this.mesh); this.grass();
  }
  /** 浅くて流れのゆるい水ぎわに、葦が生える。落ち着いてから */
  private grass() {
    let n = 0; if (!this.P.calm && !this.reeds.count) return; const M = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), C = new THREE.Color(), R = this.T.R, tone = ['#6f9a44', '#87ab4e', '#5c8a45', '#a8a858'];
    this.P.each((c, k) => { if (n >= REEDS || c.depth > 0.4 || c.speed > 0.5) return; const v = hash(c.d[0] * 9e4, c.d[1] * 9e4, c.d[2] * 9e4); if (v > 0.16) return; const s = 0.6 + 4 * v; up.setFromUnitVectors(Y, new THREE.Vector3(...c.d)); q.setFromAxisAngle(Y, k).premultiply(up); M.compose(new THREE.Vector3(...comb([c.d, R + c.level - c.depth - 0.05], [this.at, -1])), q, new THREE.Vector3(s, s * 1.1, s)); this.reeds.setMatrixAt(n, M); this.reeds.setColorAt(n++, C.set(tone[k % 4])); });
    this.reeds.count = n; this.reeds.instanceMatrix.needsUpdate = true; if (this.reeds.instanceColor) this.reeds.instanceColor.needsUpdate = true;
  }
  dispose() { this.mesh?.geometry.dispose(); this.mat.dispose(); this.reeds.geometry.dispose(); (this.reeds.material as THREE.Material).dispose(); this.reeds.dispose(); }
}
