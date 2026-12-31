// 人と野営地の見た目。形は主人公と同じ公開済みのモデルに、肌・髪・服の色を付ける
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { Vec3 } from '@et/sim/cubesphere';
import { JOB_ICON, CLOTHS, HAIRS, SKINS, topNeed } from '@et/game/people';
import { buildMesh } from '@et/game/structures';
import type { WorldTerrain } from '../terrain/terrain';
import { groundRadius } from '../terrain/node';
import { comb, cross } from '../terrain/vec';
import type { Folk, People } from './people';
import { coarse, fuse, fuseSkin, isShared, wipe, paint, type Fused } from './fuse';
import { quality } from './quality';

interface Body { o: THREE.Group; mixer: THREE.AnimationMixer; acts: Map<string, THREE.AnimationAction>; cur: string; tag: THREE.Sprite; text: string; y: number; /** まだ動きに反映していない時間。遠い人は、まとめて動かす */ lag: number; hand: THREE.Object3D | null; arm: string; tool: THREE.Group | null; /** 背負っている荷物 */ load: THREE.Mesh; /** 押している荷車 */ cart: THREE.Group | null; cartId: string; /** 体の色の決まり */ look: string; /** 近くの体と、遠くの体 */ whole: { m: THREE.SkinnedMesh; g: THREE.BufferGeometry; far: THREE.BufferGeometry } | null; /** 影の置き場所（足元から） */ at: THREE.Matrix4 }
export interface Hero { scene: THREE.Object3D; clips: THREE.AnimationClip[]; scale: number; foot: number }
/** 近い人から描く。旅人は、少し遠くても先に描く */ const rank = (x: { f: Folk; m: number }) => x.m - (x.f.p.role === 'wild' && x.f.key.startsWith('guest') ? 40 : 0);
const SEE = 160, PACK = new THREE.DodecahedronGeometry(0.26), SACK = new THREE.MeshLambertMaterial({ color: '#9a7347', flatShading: true });
/** 運んでいる物の形：丸太は肩に、板は脇に、石や鉱石は背中のかごに */ export type Goods = 'log' | 'board' | 'stone' | 'sack';
const lay = (g: THREE.BufferGeometry) => g.rotateZ(Math.PI / 2).rotateY(0.25), GOODS: Record<Goods, [THREE.BufferGeometry, THREE.MeshLambertMaterial]> = { sack: [PACK, SACK], log: [lay(new THREE.CylinderGeometry(0.13, 0.15, 1.5, 8)), new THREE.MeshLambertMaterial({ color: '#7a5230', flatShading: true })], board: [new THREE.BoxGeometry(1.4, 0.16, 0.26).rotateY(0.2), new THREE.MeshLambertMaterial({ color: '#d3a86e', flatShading: true })], stone: [new THREE.IcosahedronGeometry(0.25), new THREE.MeshLambertMaterial({ color: '#8f929c', flatShading: true })] }, OURS = new Set<THREE.Material>(Object.values(GOODS).map(g => g[1]));
const ONE = new THREE.Vector3(1, 1, 1), SAME = ['position', 'normal', 'skinIndex', 'skinWeight']; /** 遠くの体をまとめるます目 [m]（元の形の大きさで） */ const ROUGH = 0.13;
export class FolkView {
  readonly group = new THREE.Group(); private bodies = new Map<string, Body>(); private camps = new Map<string, { o: THREE.Group; smoke: THREE.Mesh; at: Vec3 }>(); hero: Hero | null = null; /** 頭の上の印と、荷物の量 0〜1 */ mark: ((f: Folk) => { icon: string; load: number; goods?: Goods; cart?: string | null }) | null = null;
  constructor(private T: WorldTerrain, /** 手に持った形にした武器 */ private shape: (id: string) => Promise<THREE.Object3D>) {}
  /** 体を1つの形にまとめた物。色の組み合わせごとに1つ作り、同じ見た目の人で使い回す */
  private whole: Fused | null | undefined; /** 遠くの人の、あらい体 */ private rough: Fused | null = null; private skins = new Map<string, { g: THREE.BufferGeometry; far: THREE.BufferGeometry; n: number }>();
  /** 足元の丸い影。全員分を1回で描く */ private shades = (() => { const m = new THREE.InstancedMesh(new THREE.CircleGeometry(0.4, 12).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#0a1230', transparent: true, opacity: 0.25, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -20, polygonOffsetUnits: -200 }), 40); m.count = 0; m.frustumCulled = false; this.group.add(m); return m; })();
  private skin(key: string, color: (name: string) => THREE.Color) { let s = this.skins.get(key); if (!s) { this.rough ??= coarse(this.whole!, ROUGH); const make = (f: Fused) => { const b = f.mesh.geometry, g = new THREE.BufferGeometry(); for (const k of SAME) g.setAttribute(k, b.attributes[k]); g.setIndex(b.index); g.setAttribute('color', paint(f, color)); g.boundingSphere = b.boundingSphere; return g; }; this.skins.set(key, s = { g: make(this.whole!), far: make(this.rough), n: 0 }); } s.n++; return s; }
  /** 使う人がいなくなった色は、捨てる。形は共用なので、捨てるのは色だけ */
  private bare(key: string) { const s = this.skins.get(key); if (!s || --s.n > 0) return; this.skins.delete(key); for (const g of [s.g, s.far]) { for (const k of SAME) g.deleteAttribute(k); g.setIndex(null); g.dispose(); } }
  /** 渡した武器を、右手に持たせる */
  private hold(b: Body, arm: string) {
    if (b.arm === arm) return; b.arm = arm; if (b.tool) b.o.remove(b.tool); b.tool = null; if (!arm || !b.hand) return; const g = b.tool = new THREE.Group(); b.o.add(g);
    void this.shape(arm).then(m => { if (b.tool === g) g.add(m); }).catch(e => console.warn('武器の形を読めませんでした', e));
  }
  private body(f: Folk): Body {
    const h = this.hero!; if (this.whole === undefined) { const s = cloneSkinned(h.scene), w = this.whole = fuseSkin(s); if (w) h.scene = s; } const m = cloneSkinned(h.scene), o = new THREE.Group(), k = h.scale * (f.p.life?.tall ?? (f.p.sex === 'f' ? 0.96 : 1.02)), L = f.p.look, life = f.p.life; m.scale.setScalar(k); m.position.set(0, h.foot * k, 0); m.rotation.set(0, 0, 0);
    const aged = f.p.age >= 60 ? 2 : f.p.age >= 48 ? 1 : 0, key = `${L.skin % SKINS.length}/${L.hair % HAIRS.length}/${L.cloth % CLOTHS.length}/${aged}`; let whole: Body['whole'] = null; if (this.whole) { const w = m.getObjectByName('Whole') as THREE.SkinnedMesh; w.frustumCulled = false; const S = this.skin(key, n => new THREE.Color().setHex(n === 'Skin' ? SKINS[L.skin % SKINS.length] : n === 'Hair' ? aged === 2 ? 0xd9d6d0 : aged ? 0x8d8780 : HAIRS[L.hair % HAIRS.length] : CLOTHS[L.cloth % CLOTHS.length])); w.geometry = S.g; whole = { m: w, g: S.g, far: S.far }; } else m.traverse(x => { const e = x as THREE.Mesh; if (!e.isMesh) return; e.frustumCulled = false; const c = ((Array.isArray(e.material) ? e.material[0] : e.material) as THREE.MeshStandardMaterial).clone(); if (c.name === 'Skin') c.color.setHex(SKINS[L.skin % SKINS.length]); else if (c.name === 'Hair') c.color.setHex(f.p.age >= 60 ? 0xd9d6d0 : f.p.age >= 48 ? 0x8d8780 : HAIRS[L.hair % HAIRS.length]); else if (c.name === 'Paint') c.color.setHex(CLOTHS[L.cloth % CLOTHS.length]); e.material = c; });
    if (life?.hat) this.dress(m, life.hat, CLOTHS[(L.cloth + 3) % CLOTHS.length]); const tag = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false, fog: false })); tag.position.y = 2.05; const load = new THREE.Mesh(PACK, SACK); load.position.set(0, 0.98, -0.3); load.visible = false; o.add(m, tag, load);
    const mixer = new THREE.AnimationMixer(m); return { o, mixer, acts: new Map(h.clips.map(c => [c.name, mixer.clipAction(c)])), cur: '', tag, text: '', y: 0, lag: 0, hand: m.getObjectByName('RightHand') ?? null, arm: '', tool: null, load, cart: null, cartId: '', look: this.whole ? key : '', whole, at: new THREE.Matrix4() };
  }
  /** 頭の飾り：麦わら・鉢巻・羽根・ずきん・毛皮の帽子。頭の骨に付けるので、動きについていく */
  private dress(m: THREE.Object3D, hat: number, color: number) {
    const head = m.getObjectByName('Head'), hair = m.getObjectByName('HairStyle') ?? m.getObjectByName('HeadBase'); if (!head || (!hair && !this.whole)) return; m.updateMatrixWorld(true); const b = this.whole ? this.crown(m) : new THREE.Box3().setFromObject(hair!), s = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3()), w = Math.max(s.x, s.z) / 2, g = new THREE.Group(), M = (x: number | string) => new THREE.MeshLambertMaterial({ color: x, flatShading: true }), add = (geo: THREE.BufferGeometry, x: number | string, y = 0, z = 0) => { const o = new THREE.Mesh(geo, M(x)); o.position.set(0, y, z); g.add(o); return o; };
    if (hat === 1) { add(new THREE.CylinderGeometry(w * 1.55, w * 1.7, 0.05, 12), '#d9b765', s.y * 0.26); add(new THREE.CylinderGeometry(w * 0.9, w * 1.12, s.y * 0.42, 10), '#e4c67a', s.y * 0.44); }
    else if (hat === 2) add(new THREE.CylinderGeometry(w * 1.04, w * 1.06, s.y * 0.12, 12, 1, true), color === 0xffffff ? '#c8503c' : color, s.y * 0.12).material.side = THREE.DoubleSide;
    else if (hat === 3) { add(new THREE.CylinderGeometry(w * 1.04, w * 1.05, s.y * 0.08, 12, 1, true), '#7a4a2a', s.y * 0.14).material.side = THREE.DoubleSide; for (const [a, x] of [[-0.25, '#f4efe2'], [0.12, '#c8503c']] as const) { const o = add(new THREE.ConeGeometry(0.05, 0.34, 4), x, s.y * 0.5, -w * 0.9); o.scale.z = 0.35; o.rotation.set(-0.35, 0, a); o.position.x = a * 0.4; } }
    else if (hat === 4) add(new THREE.SphereGeometry(w * 1.12, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.52), color === 0xffffff ? '#5b7fb0' : color, s.y * 0.02, -w * 0.08);
    else if (hat === 5) { add(new THREE.CylinderGeometry(w * 1.02, w * 1.12, s.y * 0.34, 9), '#8a6a4a', s.y * 0.36); add(new THREE.CylinderGeometry(w * 1.16, w * 1.16, s.y * 0.14, 9), '#c9ad86', s.y * 0.2); }
    const at = new THREE.Matrix4().makeTranslation(c.x, c.y, c.z); g.applyMatrix4(new THREE.Matrix4().copy(head.matrixWorld).invert().multiply(at)); g.name = 'hat'; fuse(g); head.add(g);
  }
  /** 髪の広がり（まとめた体の中の、髪の部分） */
  private top: THREE.Box3 | null = null;
  private crown(m: THREE.Object3D): THREE.Box3 { const w = this.whole!; if (!this.top) { const p = w.mesh.geometry.attributes.position, k = w.names.indexOf('Hair'), v = new THREE.Vector3(), b = this.top = new THREE.Box3(); w.mesh.updateMatrixWorld(true); w.mesh.skeleton.update(); for (let i = 0; i < p.count; i += 2) if (w.part[i] === k) b.expandByPoint(w.mesh.applyBoneTransform(i, v.fromBufferAttribute(p, i)).applyMatrix4(w.mesh.matrixWorld)); const s = new THREE.Matrix4().copy(w.mesh.parent!.matrixWorld).invert(); b.applyMatrix4(s); } return this.top.clone().applyMatrix4(m.matrixWorld); }
  /** 荷車を、体の前に出す */
  private push(b: Body, id: string) { if (b.cartId === id) return; b.cartId = id; if (b.cart) b.o.remove(b.cart); b.cart = null; if (!id) return; const g = b.cart = new THREE.Group(); b.o.add(g); void this.shape(id).then(m => { if (b.cart === g) { g.add(m); g.position.set(0, 0, 1.15); } }).catch(e => console.warn('荷車の形を読めませんでした', e)); }
  private label(b: Body, text: string) {
    if (b.text === text) return; b.text = text; const c = document.createElement('canvas'), x = c.getContext('2d')!; c.width = 320; c.height = 80; x.font = '700 40px system-ui, sans-serif'; const w = Math.min(310, x.measureText(text).width + 44); x.fillStyle = '#0b1640c0'; x.beginPath(); x.roundRect((320 - w) / 2, 8, w, 64, 32); x.fill(); x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, 160, 42);
    const m = b.tag.material; m.map?.dispose(); m.map = new THREE.CanvasTexture(c); m.map.colorSpace = THREE.SRGBColorSpace; m.needsUpdate = true; b.tag.scale.set(1.8, 0.45, 1);
  }
  private free(b: Body) { this.group.remove(b.o); b.mixer.stopAllAction(); b.mixer.uncacheRoot(b.mixer.getRoot()); if (b.look) this.bare(b.look); b.o.traverse(x => { const s = x as THREE.SkinnedMesh; if (s.isSkinnedMesh) s.skeleton.dispose(); }); b.o.getObjectByName('hat')?.traverse(x => (x as THREE.Mesh).geometry?.dispose()); b.tag.material.map?.dispose(); b.tag.material.dispose(); b.o.traverse(x => { const m = (x as THREE.Mesh).isMesh && (x as THREE.Mesh).material; if (m && !Array.isArray(m) && !OURS.has(m) && !isShared(m)) m.dispose(); }); }
  /** 今描いている人 */ private crew: Folk[] = []; private pick = 0; private most = 0; private count1 = -1; private tagged: Folk[] | null = null;
  /** 今見えている広さ。まだ無ければ、全員を描く */ eye: THREE.Frustum | null = null; private ball = new THREE.Sphere(); private mid = new THREE.Vector3(); private tmp = new THREE.Matrix4();
  /** foot：主人公の足元（原点） */
  update(P: People, foot: Vec3, me: Vec3, dt: number, now: number, clock: number, dark: boolean) {
    const R = this.T.R, V = (v: Vec3) => new THREE.Vector3(...v), gap = (d: Vec3) => Math.hypot(d[0] - me[0], d[1] - me[1], d[2] - me[2]) * R, seen = new Set<string>(), Q = quality.look, eye = this.eye; let shade = 0;
    // だれを描くかは、1秒に6回ほど選び直す
    if (this.pick <= 0 || this.tagged !== P.all || this.count1 !== P.all.length || this.most !== Q.crowd) { this.pick = 0.16; this.most = Q.crowd; const l: { f: Folk; m: number }[] = []; for (const f of P.all) { f.drawn = false; const m = gap(f.d); if (m < SEE) l.push({ f, m }); } this.crew = l.sort((a, b) => rank(a) - rank(b)).slice(0, Q.crowd).map(x => x.f); this.tagged = P.all; this.count1 = P.all.length; } this.pick -= dt;
    if (this.hero) for (const f of this.crew) {
      if (gap(f.d) >= SEE) continue; seen.add(f.key); f.drawn = true; let b = this.bodies.get(f.key); if (!b) { this.bodies.set(f.key, b = this.body(f)); this.group.add(b.o); b.y = groundRadius(this.T, f.d).r; }
      const g = groundRadius(this.T, f.d), swim = g.water !== null && g.water - g.r > 1.1, y = swim ? g.water! - 1 : g.r; b.y = Math.abs(y - b.y) > 3 ? y : b.y + (y - b.y) * Math.min(1, dt * 14);
      b.o.position.copy(V(comb([f.d, b.y], [foot, -1]))); b.o.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(cross(f.d, f.h)), V(f.d), V(f.h)));
      if (Q.shade && !swim && shade < 40 && gap(f.d) < 60) this.shades.setMatrixAt(shade++, b.at.makeTranslation(0, 0.05, 0).premultiply(this.tmp.compose(b.o.position, b.o.quaternion, ONE)));
      // 画面の外の人は、骨の動きも描く用意もしない
      const m0 = gap(f.d), out = !!eye && m0 > 3 && !eye.intersectsSphere(this.ball.set(this.mid.copy(b.o.position).addScaledVector(V(f.d), 1), 1.6)); if (out) { if (b.o.parent) this.group.remove(b.o); b.lag = Math.min(1, b.lag + dt); continue; } if (!b.o.parent) this.group.add(b.o); if (b.whole) { const near = b.whole.m.geometry === b.whole.g, g = m0 < (near ? 19 : 17) ? b.whole.g : b.whole.far; if (g !== b.whole.m.geometry) b.whole.m.geometry = g; }
      const clip = now < f.animUntil && f.anim ? f.anim : swim ? 'Swim' : f.speed > 3.2 ? 'Run' : f.speed > 0.15 ? 'Walk' : f.p.doing === 'sleep' ? 'Sleep' : f.p.role === 'wild' && dark && gap(f.home) < 200 && gap(f.d) > 5 ? 'Sit' : 'Idle';
      if (clip !== b.cur) { const n = b.acts.get(clip), old = b.acts.get(b.cur); if (n) { n.reset(); const once = clip === 'Sleep' || clip === 'Sit'; n.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity); n.clampWhenFinished = once; n.play(); if (old) old.crossFadeTo(n, 0.2, false); } b.cur = clip; }
      b.lag += dt; if (b.lag > (m0 > Q.lively * 2 ? 0.18 : m0 > Q.lively ? 0.09 : 0)) { b.mixer.update(b.lag); b.lag = 0; } this.hold(b, f.tool ?? f.p.arm ?? ''); const M = this.mark?.(f); this.push(b, M?.cart ?? ''); if (b.cart) b.cart.visible = !swim && f.p.doing !== 'sleep'; b.load.visible = !!M?.load && !swim; const G = GOODS[M?.goods ?? 'sack']; b.load.geometry = G[0]; b.load.material = G[1]; b.load.position.set(0, M?.cart ? 0.62 : M?.goods === 'log' ? 1.12 : 0.98, M?.cart ? 1.15 : M?.goods === 'log' || M?.goods === 'board' ? -0.24 : -0.3); b.load.scale.setScalar(M?.load ? 0.6 + 0.4 * M.load : 1); if (b.tool && b.hand) { b.o.updateMatrixWorld(true); b.o.worldToLocal(b.hand.getWorldPosition(b.tool.position)); b.tool.rotation.x = clip === 'Swing' ? 0.9 : clip === 'Run' ? 0.25 : 0.12; b.tool.visible = !swim && f.p.doing !== 'sleep'; } const need = f.p.met ? topNeed(f.p) : null; { const guest = f.p.role === 'wild' && f.key.startsWith('guest'), m = gap(f.d), k = guest ? Math.max(1, m / 16) : 1; b.tag.visible = m < (guest ? 120 : 28); b.tag.material.depthTest = !guest; b.tag.renderOrder = guest ? 6 : 0; b.tag.position.y = 2.05 + (k - 1) * 0.25; this.label(b, b.text); b.tag.scale.set(1.8 * k, 0.45 * k, 1); } this.label(b, `${f.p.met ? f.p.name : f.p.role === 'wild' && f.key.startsWith('guest') ? '旅人' : '？'}${need ? ` ${need.icon}` : ''}${M?.icon ? ` ${M.icon}` : f.p.role === 'resident' && f.p.job ? ` ${JOB_ICON[f.p.job]}` : ''}`);
    }
    this.shades.count = shade; this.shades.visible = shade > 0; if (shade) this.shades.instanceMatrix.needsUpdate = true;
    for (const [k, b] of this.bodies) if (!seen.has(k)) { this.free(b); this.bodies.delete(k); }
    // 野営地：焚き火と、遠くから見える煙
    const camps = P.camps(); for (const [k, c] of this.camps) if (!camps.has(k)) { this.group.remove(c.o); wipe(c.o); this.camps.delete(k); }
    for (const [k, d] of camps) {
      const far = gap(d); let c = this.camps.get(k); if (far > 3500) { if (c) { this.group.remove(c.o); wipe(c.o); this.camps.delete(k); } continue; }
      if (!c) { const o = fuse(buildMesh('campfire')), geo = new THREE.CylinderGeometry(3.2, 0.25, 46, 7, 6, true).translate(0, 23.8, 0), smoke = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: '#eef1f6', transparent: true, opacity: 0.34, depthWrite: false, side: THREE.DoubleSide })); const a = geo.attributes.position; for (let i = 0; i < a.count; i++) { const y = a.getY(i); a.setX(i, a.getX(i) + Math.sin(y * 0.13) * y * 0.05); } o.add(smoke); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), V(d)); this.camps.set(k, c = { o, smoke, at: comb([d, groundRadius(this.T, d).r]) }); this.group.add(o); }
      c.o.position.copy(V(comb([c.at, 1], [foot, -1]))); c.smoke.rotation.y = clock * 0.12; (c.smoke.material as THREE.MeshBasicMaterial).opacity = Math.min(0.34, Math.max(0, (far - 6) / 40)) * (dark ? 0.5 : 1); for (const n of ['flame', 'inner']) { const m = c.o.getObjectByName(n); if (m) m.scale.set(1, 0.85 + Math.sin(clock * 9 + k.length) * 0.15, 1); }
    }
  }
  get count() { return this.bodies.size; }
  dispose() { for (const b of this.bodies.values()) this.free(b); this.bodies.clear(); for (const c of this.camps.values()) wipe(c.o); this.camps.clear(); this.shades.geometry.dispose(); (this.shades.material as THREE.Material).dispose(); this.shades.dispose(); this.whole?.mesh.geometry.dispose(); this.rough?.mesh.geometry.dispose(); }
}
