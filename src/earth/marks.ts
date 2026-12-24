// 地球の上の印（帰る場所・お気に入り）。PlanetView の scene に足すだけで、地球のデータは変えない
import * as THREE from 'three';
import type { PlanetView } from '@et/render/planet-view';
import { toDir, angle, type Dir } from '../world/geo';
import type { Place } from '../world/store';
const mat = (c: number) => new THREE.MeshLambertMaterial({ color: c, flatShading: true });
const WALL = mat(0xfff1d6), ROOF = mat(0xff8a3c), STAR = mat(0xffd34a), POLE = mat(0xffffff);
const wall = new THREE.BoxGeometry(1, 0.8, 1).translate(0, 0.4, 0), roof = new THREE.ConeGeometry(0.95, 0.75, 4).rotateY(Math.PI / 4).translate(0, 1.17, 0);
const pole = new THREE.CylinderGeometry(0.07, 0.07, 1.2, 5).translate(0, 0.6, 0), star = new THREE.OctahedronGeometry(0.45).translate(0, 1.5, 0);
export class Marks {
  private group = new THREE.Group();
  private list: { p: Place; dir: Dir; o: THREE.Group }[] = [];
  constructor(private view: PlanetView) { view.scene.add(this.group); }
  set(places: Place[]) {
    this.group.clear();
    this.list = places.map(p => {
      const dir = toDir(p.pos), d = new THREE.Vector3(...dir), o = new THREE.Group();
      o.add(...(p.kind === 'home' ? [new THREE.Mesh(wall, WALL), new THREE.Mesh(roof, ROOF)] : [new THREE.Mesh(pole, POLE), new THREE.Mesh(star, STAR)]));
      o.position.copy(d).multiplyScalar(this.view.cam.surfaceRadius(dir)); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
      this.group.add(o); return { p, dir, o };
    });
    this.scale(); this.view.showMarker(null);
  }
  /** 画面での大きさをほぼ一定に保つ */
  scale() { const c = this.view.cam.camera.position; for (const { o } of this.list) o.scale.setScalar(Math.max(0.01, c.distanceTo(o.position) * 0.03)); }
  /** 押した所のすぐ近くの印。近さは、見えている広さに合わせる */
  near(dir: Dir): Place | null {
    let best: Place | null = null, min = Math.min(0.09, this.view.cam.distance / 1000 * 0.045);
    for (const m of this.list) { const a = angle(m.dir, dir); if (a < min) { min = a; best = m.p; } }
    return best;
  }
}
