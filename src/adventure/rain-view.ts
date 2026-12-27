// 雨と雪の見た目。主人公のまわりだけに降らせる。屋根の下では、頭の上に降らせない
import * as THREE from 'three';
import type { Sky } from './sky';
const N = 640, W = 13, H = 13;
const flake = () => { const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d')!; x.fillStyle = '#fff'; x.beginPath(); x.arc(16, 16, 14, 0, 7); x.fill(); return new THREE.CanvasTexture(c); };
export class RainView {
  readonly group = new THREE.Group(); private p = new Float32Array(N * 3); private lines: THREE.LineSegments; private flakes: THREE.Points;
  constructor() {
    for (let i = 0; i < N; i++) { this.p[i * 3] = (Math.random() - 0.5) * W * 2; this.p[i * 3 + 1] = Math.random() * H; this.p[i * 3 + 2] = (Math.random() - 0.5) * W * 2; }
    this.lines = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 6), 3)), new THREE.LineBasicMaterial({ color: '#dcecff', transparent: true, opacity: 0.5, depthWrite: false, fog: false }));
    this.flakes = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3)), new THREE.PointsMaterial({ color: '#ffffff', size: 0.09, map: flake(), transparent: true, opacity: 0.9, depthWrite: false, fog: false }));
    this.lines.frustumCulled = this.flakes.frustumCulled = false; this.group.add(this.lines, this.flakes); this.group.visible = false;
  }
  update(sky: Sky, up: THREE.Vector3, dt: number, now: number, roof: boolean, cam: THREE.Vector3) {
    this.group.visible = sky !== 'clear'; if (!this.group.visible) return; this.group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), up); const eye = cam.clone().applyQuaternion(this.group.quaternion.clone().invert()), rain = sky === 'rain', p = this.p, a = (rain ? this.lines : this.flakes).geometry.attributes.position as THREE.BufferAttribute; this.lines.visible = rain; this.flakes.visible = !rain;
    for (let i = 0; i < N; i++) {
      const j = i * 3; p[j + 1] -= dt * (rain ? 13 + i % 5 : 1.2 + i % 3 * 0.3); if (p[j + 1] < -3) { p[j + 1] += H + 3; p[j] = (Math.random() - 0.5) * W * 2; p[j + 2] = (Math.random() - 0.5) * W * 2; }
      const x = p[j] + (rain ? 0 : Math.sin(now * 0.8 + i) * 0.4), y = (roof && Math.hypot(p[j], p[j + 2]) < 2.4) || Math.hypot(p[j] - eye.x, p[j + 1] - eye.y, p[j + 2] - eye.z) < 3 ? -99 : p[j + 1], z = p[j + 2]; if (rain) { a.setXYZ(i * 2, x, y, z); a.setXYZ(i * 2 + 1, x + 0.03, y + 0.42, z); } else a.setXYZ(i, x, y, z);
    }
    a.needsUpdate = true;
  }
  dispose() { for (const o of [this.lines, this.flakes]) { o.geometry.dispose(); (o.material as THREE.PointsMaterial).map?.dispose(); (o.material as THREE.Material).dispose(); } }
}
