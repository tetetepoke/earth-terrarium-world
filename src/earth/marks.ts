// 地球の上の印（帰る場所・お気に入り・降りた所）。PlanetView の scene に足すだけで、地球のデータは変えない
import * as THREE from 'three';
import type { PlanetView } from '@et/render/planet-view';
import { toDir, angle, type Dir } from '../world/geo';
import type { Place } from '../world/store';
const mat = (c: number) => new THREE.MeshLambertMaterial({ color: c, flatShading: true });
const WALL = mat(0xfff1d6), ROOF = mat(0xff8a3c), STAR = mat(0xffd34a), POLE = mat(0xffffff), BALL = mat(0x4fe0d0);
const wall = new THREE.BoxGeometry(1, 0.8, 1).translate(0, 0.4, 0), roof = new THREE.ConeGeometry(0.95, 0.75, 4).rotateY(Math.PI / 4).translate(0, 1.17, 0);
const pole = new THREE.CylinderGeometry(0.07, 0.07, 1.2, 5).translate(0, 0.6, 0), star = new THREE.OctahedronGeometry(0.45).translate(0, 1.5, 0), ball = new THREE.IcosahedronGeometry(0.34, 1).translate(0, 1.35, 0);
function label(text: string): THREE.Sprite {
  const c = document.createElement('canvas'), x = c.getContext('2d')!; c.width = 512; c.height = 80; x.font = '700 40px system-ui, sans-serif'; const w = Math.min(506, x.measureText(text).width + 44); x.fillStyle = '#0b1640d0'; x.beginPath(); x.roundRect((512 - w) / 2, 6, w, 68, 34); x.fill(); x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, 256, 42, 470);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; const o = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, depthTest: false, fog: false })); o.renderOrder = 99; o.scale.set(6.4, 1, 1); o.position.y = 1; o.center.set(0.5, -1.1); return o;
}
export class Marks {
  private group = new THREE.Group();
  private list: { p: Place; dir: Dir; o: THREE.Group }[] = [];
  constructor(private view: PlanetView) { view.scene.add(this.group); }
  /** 名前は、帰る場所と、最後に降りた所にだけ出す（重なって読めなくなるため） */
  set(places: Place[]) {
    this.group.traverse(o => { const m = (o as THREE.Sprite).isSprite && (o as THREE.Sprite).material; if (m) { m.map?.dispose(); m.dispose(); } }); this.group.clear(); const last = places.reduce<Place | null>((a, p) => !a || p.updatedAt > a.updatedAt ? p : a, null);
    this.list = places.map(p => {
      const dir = toDir(p.pos), d = new THREE.Vector3(...dir), o = new THREE.Group();
      o.add(...(p.kind === 'home' ? [new THREE.Mesh(wall, WALL), new THREE.Mesh(roof, ROOF)] : p.kind === 'pin' ? [new THREE.Mesh(pole, POLE), new THREE.Mesh(star, STAR)] : [new THREE.Mesh(pole, POLE), new THREE.Mesh(ball, BALL)])); if (p === last || p.kind === 'home') o.add(label(p.name));
      o.position.copy(d).multiplyScalar(this.view.cam.surfaceRadius(dir)); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
      this.group.add(o); return { p, dir, o };
    });
    this.scale(); this.view.showMarker(null);
  }
  /** 画面での大きさをほぼ一定に保つ */
  scale() { const c = this.view.cam.camera.position; for (const { o } of this.list) { o.scale.setScalar(Math.max(0.01, c.distanceTo(o.position) * 0.03)); const t = o.children.find(x => (x as THREE.Sprite).isSprite); if (t) t.visible = c.dot(o.position) > o.position.lengthSq() * 1.03; } } // 名前は雲より手前に出し、地球の裏側では隠す
  /** 押した所のすぐ近くの印。近さは、見えている広さに合わせる */
  near(dir: Dir): Place | null {
    let best: Place | null = null, min = Math.min(0.09, this.view.cam.distance / 1000 * 0.045);
    for (const m of this.list) { const a = angle(m.dir, dir); if (a < min) { min = a; best = m.p; } }
    return best;
  }
}
