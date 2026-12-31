// 近くは細かく、遠くは粗く、地面をつなげて並べる（四分木）。形はすべて WorldTerrain から
import { share } from '../adventure/fuse';
import * as THREE from 'three';
import { dirToFace, faceToDir, type Vec3 } from '@et/sim/cubesphere';
import type { TerrainSource, WorldTerrain } from './terrain';
import { BUSH, GRASS, NATURE_VERSION, SMALL_LEVEL, STRIDE, GRASS_LEVEL, MAX_LEVEL, TREE_LEVEL, indices, nodeSize, type Climate, type Grove, type NodeMesh } from './node';
import { FINE, GRID, type Patch } from './edit';
import { comb, cross, unit } from './vec';

const MIN = 6, SPLIT = 1.6, HANDS = Math.max(1, Math.min(3, (globalThis.navigator?.hardwareConcurrency ?? 2) - 1)), FLIGHT = 4 + 3 * HANDS, MANY = 2600;
/** 変えた所を細かく描く距離 [m] */ const FINE_FAR = 75;
const STUMP = 15;
/** 実の形の番号（木の形ごと） */
const FRUIT: Record<number, number> = { [BUSH]: 12, 0: 13, 2: 14 };
/** 木・草・石の1つの見せ方。null なら出さない */
export interface Look { leaf?: string | null; fruit?: string | null; can: boolean; /** 切り株 */ stump?: boolean }
export interface Thing { id: string; grove: string; center: Vec3; shape: number; r: number; /** treeAt からの位置 */ x: number; y: number; z: number; size: number }
interface Tile { land: THREE.Mesh; water: THREE.Mesh | null; center: Vec3; used: number }
type Key = [number, number, number, number];

export class Ground {
  readonly group = new THREE.Group();
  private tiles = new Map<string, Tile>(); private groves = new Map<string, Grove>();
  private mids = new Map<string, Vec3>(); private flight = new Set<string>(); private failed = new Set<string>();
  /** 地面を作る係。頼む物を順に分ける。変えた地面は、全員に知らせる */ private hands: Worker[]; private turn = 0; /** 係から何か届くたびに増える */ private rev = 0; private land: THREE.BufferAttribute; private sea: THREE.BufferAttribute;
  private up = { value: new THREE.Vector3(0, 1, 0) }; private edge: THREE.BufferAttribute;
  /** 細かさ。大きいほど遠くまで細かい */ split = SPLIT;
  private landMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  private waterMat = new THREE.MeshLambertMaterial({ color: '#3f94d8', transparent: true, opacity: 0.82, side: THREE.DoubleSide, forceSinglePass: true });
  private trees: THREE.InstancedMesh[]; private treeAt: Vec3 = [0, 0, 0]; private treeKey = '';
  /** 主人公とカメラの間の木は、すかして見せる [m] */ private cut = { value: 0 };
  /** 幹や岩の場所（ぶつからないように）。[x, y, z, 太さ]、treeAt からの位置 */ private solid: number[] = []; private wood: boolean[] = []; /** 立っている木、全部 */ trunks: Thing[] = []; /** まわりの草木が、全部そろったか */ get grown() { return this.sowing === 0 && this.treeKey !== ''; }
  private shown: Tile[] = []; private tick = 0;
  waiting = 0; /** 木・低木・草を出す距離 [m] と、残しておく地面の枚数 */ private far = { tree: 380, small: 110, grass: 45, keep: 700 };
  setFar(f: { tree: number; small: number; grass: number; keep: number }) { const o = this.far; if (o.tree === f.tree && o.small === f.small && o.grass === f.grass && o.keep === f.keep) return; this.far = { tree: f.tree, small: f.small, grass: f.grass, keep: f.keep }; this.groveAt = null; this.treeKey = ''; this.rev++; }
  /** 採集できる物が何かを決める（Nature） */
  dress: (id: string, grove: string, center: Vec3, shape: number, r: number) => Look | null = () => ({ can: false });
  things: Thing[] = [];
  constructor(readonly T: WorldTerrain, src: TerrainSource, climate: Climate, private onError: (m: string) => void) {
    const ix = indices(); this.land = new THREE.BufferAttribute(ix.land, 1); this.sea = new THREE.BufferAttribute(ix.water, 1);
    // すき間を隠す縁（17×17 の後の頂点）は、まわりの地面と同じ明るさにする
    this.edge = new THREE.BufferAttribute(Uint8Array.from({ length: 17 * 17 + 64 }, (_, i) => i < 289 ? 0 : 1), 1);
    this.landMat.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>\nvColor = pow(vColor, vec3(2.2)); vEdge = edge;').replace('void main() {', 'attribute float edge; varying float vEdge;\nvoid main() {'); s.uniforms.uUp = this.up;
      s.fragmentShader = s.fragmentShader.replace('void main() {', 'uniform vec3 uUp; varying float vEdge;\nvoid main() {').replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nif (vEdge > 0.001) normal = normalize((viewMatrix * vec4(uUp, 0.)).xyz);'); };
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    mat.onBeforeCompile = s => { s.uniforms.uCut = this.cut; s.fragmentShader = s.fragmentShader.replace('void main() {', 'uniform float uCut;\nvoid main() {\nif (vViewPosition.z < uCut && mod(floor(gl_FragCoord.x) + 2. * floor(gl_FragCoord.y), 4.) > 0.5) discard;'); };
    this.trees = treeShapes().map(g => share(g, true)).map(g => { const m = new THREE.InstancedMesh(g, mat, MANY); m.count = 0; m.frustumCulled = false; m.setColorAt(0, new THREE.Color()); this.group.add(m); return m; });
    this.hands = Array.from({ length: HANDS }, () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })); for (const w of this.hands) { w.onerror = e => this.onError(e.message || '地面を作れませんでした');
    w.onmessage = (e: MessageEvent<{ id: string; seq?: number; node?: NodeMesh; grove?: Grove; error?: string }>) => {
      const m = e.data; this.rev++; this.flight.delete(m.id); if ((m.seq ?? 0) < (this.need.get(m.id) ?? 0)) return; // 地面を変える前に頼んだ物は使わない
      if (m.error) { console.error(m.error); this.left.delete(m.id); this.failed.add(m.id); this.onError('地面の一部を作れませんでした'); return; }
      if (this.left.delete(m.id)) { this.fresh.set(m.id, m); return; } // 変えた所は、全部そろってから入れ替える
      if (m.node) this.tiles.set(m.id, this.tile(m.node)); if (m.grove) this.groves.set(m.id, m.grove);
    }; }
    for (const w of this.hands) w.postMessage({ id: 'init', src, climate, edits: T.edit?.all() ?? [] });
  }
  private seq = 0; private need = new Map<string, number>(); private left = new Set<string>(); private fresh = new Map<string, { node?: NodeMesh; grove?: Grove }>();
  /** 変えた地面を描き直す。新しい地面が全部そろうまで、今の地面を出しておくので、穴もちらつきもない。spots：変えた点 [面, 横, たて] */
  patch(edits: Patch[], spots: [number, number, number][]) {
    for (const w of this.hands) w.postMessage({ id: 'edit', edits }); this.seq++; const ids = new Map<string, Key>(), fine = new Set<string>(); this.rev++;
    for (const [f, i, j] of spots) for (let l = FINE; l >= 4; l--) { const s = 16 * 2 ** (FINE - l); let more = false; for (const a of [i - 1, i, i + 1]) for (const b of [j - 1, j, j + 1]) { if (a < 0 || b < 0 || a > GRID || b > GRID) continue; for (const x of new Set([Math.floor(a / s), Math.ceil(a / s) - 1])) for (const y of new Set([Math.floor(b / s), Math.ceil(b / s) - 1])) { const id = `${f}/${l}/${x}/${y}`; if (ids.has(id)) continue; more = true; ids.set(id, [f, l, x, y]); if (l === MAX_LEVEL) fine.add(id); } } if (!more && l < MAX_LEVEL) break; }
    // 前からある1枚と、これから要る細かい1枚を作る。草木は、変えた所の分だけ
    for (const id of fine) { const [f, , x, y] = ids.get(id)!; for (const [l, n] of [[MAX_LEVEL + 1, 2], [FINE, 4]]) for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) { const k: Key = [f, l, x * n + a, y * n + b]; if (this.T.edit!.split(f, l - 1, k[2] >> 1, k[3] >> 1) && !this.T.edit!.split(...k)) ids.set(k.join('/'), k); } }
    for (const [id, k] of ids) { this.mids.delete(id); this.need.set(id, this.seq); this.failed.delete(id); const l = k[1]; if (this.tiles.has(id) || this.fresh.has(id) || (l > MAX_LEVEL && this.T.edit!.split(k[0], l - 1, k[2] >> 1, k[3] >> 1) && !this.T.edit!.split(...k))) this.ask(id, { node: k }); if (l >= TREE_LEVEL && l <= GRASS_LEVEL) { const g = `g${id}`; this.need.set(g, this.seq); if (this.groves.has(g) || this.fresh.has(g)) this.ask(g, { grove: k }); } }
    if (this.need.size > 6000) for (const [id, n] of this.need) if (n < this.seq - 40 && !this.flight.has(id)) this.need.delete(id);
  }
  private send(m: object) { this.hands[this.turn = (this.turn + 1) % HANDS].postMessage(m); }
  private ask(id: string, m: object) { this.left.add(id); this.flight.add(id); this.send({ id, seq: this.seq, ...m }); }
  /** 変えた地面の用意ができたら、まとめて入れ替える */
  private swap() {
    if (this.left.size || !this.fresh.size) return; const old: Tile[] = [];
    for (const [id, m] of this.fresh) { if (m.node) { const t = this.tiles.get(id); if (t) old.push(t); this.tiles.set(id, this.tile(m.node)); } if (m.grove) { this.groves.set(id, m.grove); this.treeKey = ''; } } this.fresh.clear(); this.worn.push(...old);
  }
  private worn: Tile[] = [];
  /** 変えた地面を、いま作っているところか */ get editing() { return this.left.size > 0; }
  private tile(n: NodeMesh): Tile {
    const g = new THREE.BufferGeometry(); g.setIndex(this.land); g.setAttribute('position', new THREE.BufferAttribute(n.pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(n.col, 3, true)); g.setAttribute('edge', this.edge); g.computeBoundingSphere();
    let water: THREE.Mesh | null = null;
    // 水面は平らなので、法線はどこも「上」
    if (n.water) { const w = new THREE.BufferGeometry(), l = Math.hypot(...n.center), nor = new Float32Array(n.water.length); for (let i = 0; i < nor.length; i++) nor[i] = n.center[i % 3] / l; w.setIndex(this.sea); w.setAttribute('position', new THREE.BufferAttribute(n.water, 3)); w.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); w.computeBoundingSphere(); water = new THREE.Mesh(w, this.waterMat); water.renderOrder = 1; }
    return { land: new THREE.Mesh(g, this.landMat), water, center: n.center, used: this.tick };
  }
  private mid(id: string, [f, l, x, y]: Key): Vec3 {
    let m = this.mids.get(id); if (!m) { const s = 2 / 2 ** l, d = faceToDir(f, -1 + (x + 0.5) * s, -1 + (y + 0.5) * s), r = this.T.R + Math.max(0, this.T.sample(d, nodeSize(this.T.R, l) / 16).height); this.mids.set(id, m = [d[0] * r, d[1] * r, d[2] * r]); }
    return m;
  }
  /** eye：カメラの位置、foot：主人公の位置（地球の中心から [m]）。reach：見える距離 */
  private seen = { eye: [0, 0, 0] as Vec3, foot: [0, 0, 0] as Vec3, reach: 0, split: 0, rev: -1 };
  update(eye: Vec3, foot: Vec3, reach: number) {
    // 立ち止まっていて、新しい地面も草木も届いていなければ、今の並びのまま
    const o = this.seen, far = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); if (o.rev === this.rev && o.reach === reach && o.split === this.split && this.treeKey && !this.fresh.size && !this.worn.length && far(o.eye, eye) < 0.4 && far(o.foot, foot) < 0.4) return; this.seen = { eye: [...eye], foot: [...foot], reach, split: this.split, rev: this.rev };
    this.tick++; this.swap(); const want: { id: string; k: Key; p: number }[] = [], draw: Tile[] = [], R = this.T.R;
    const ready = (id: string) => this.tiles.get(id);
    const kids = ([f, l, x, y]: Key): Key[] => [[f, l + 1, x * 2, y * 2], [f, l + 1, x * 2 + 1, y * 2], [f, l + 1, x * 2, y * 2 + 1], [f, l + 1, x * 2 + 1, y * 2 + 1]];
    const visit = (k: Key): Tile[] | null => { // null：まだ出せない
      const id = k.join('/'), l = k[1], size = nodeSize(R, l), m = this.mid(id, k), d = Math.hypot(m[0] - eye[0], m[1] - eye[1], m[2] - eye[2]);
      if (d - size * 0.8 > reach) return [];
      const t = ready(id); if (t) t.used = this.tick;
      if (l < MIN || (l < MAX_LEVEL && d < size * this.split) || (l >= MAX_LEVEL && d < FINE_FAR && this.T.edit?.split(...k))) {
        const a = kids(k).map(visit); if (a.every(x => x)) return (a as Tile[][]).flat();
        if (t) return [t]; return l < MIN ? a.flatMap(x => x ?? []) : null;
      }
      if (t) return [t];
      want.push({ id, k, p: d / size });
      const a = l < FINE ? kids(k).map(c => this.cached(c, 2)) : [null]; return a.every(x => x) ? (a as Tile[][]).flat() : null;
    };
    for (let f = 0; f < 6; f++) draw.push(...(visit([f, 0, 0, 0]) ?? []));
    this.show(draw); for (const t of this.worn.splice(0)) this.drop(t);
    want.sort((a, b) => a.p - b.p); this.waiting = want.length;
    for (const w of want) { if (this.flight.size >= FLIGHT) break; if (this.flight.has(w.id) || this.failed.has(w.id)) continue; this.flight.add(w.id); this.send({ id: w.id, seq: this.seq, node: w.k }); }
    this.grove(foot);
    const KEEP = Math.max(this.far.keep, this.shown.length + 80); if (this.tiles.size > KEEP) for (const [id, t] of [...this.tiles].sort((a, b) => a[1].used - b[1].used).slice(0, this.tiles.size - KEEP + 60)) if (t.used < this.tick) { this.drop(t); this.tiles.delete(id); }
    if (this.mids.size > 20000) this.mids.clear();
  }
  /** 細かい地面が残っていれば、粗い地面ができるまで代わりに出す */
  private cached(k: Key, deep: number): Tile[] | null {
    const t = this.tiles.get(k.join('/')); if (t) { t.used = this.tick; return [t]; } if (!deep || k[1] >= FINE) return null;
    const [f, l, x, y] = k, o: Tile[] = []; for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const a = this.cached([f, l + 1, x * 2 + i, y * 2 + j], deep - 1); if (!a) return null; o.push(...a); } return o;
  }
  private show(l: Tile[]) {
    const s = new Set(l); for (const t of this.shown) if (!s.has(t)) { this.group.remove(t.land); if (t.water) this.group.remove(t.water); }
    for (const t of l) if (!t.land.parent) { this.group.add(t.land); if (t.water) this.group.add(t.water); }
    this.shown = l;
  }
  private groveAt: Vec3 | null = null; private groveN = -1;
  private grove(foot: Vec3) {
    // 歩いた分が少なく、新しい草木も届いていなければ、前のまま
    if (this.treeKey && this.groveAt && !this.sowing && this.groves.size === this.groveN && Math.hypot(foot[0] - this.groveAt[0], foot[1] - this.groveAt[1], foot[2] - this.groveAt[2]) < 1.5) return; this.groveAt = [...foot]; this.groveN = this.groves.size;
    const up = unit(foot), E = unit(cross(Math.abs(up[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], up)), N = cross(up, E), need = new Map<string, Key>();
    for (const [level, far] of [[GRASS_LEVEL, this.far.grass], [SMALL_LEVEL, this.far.small], [TREE_LEVEL, this.far.tree]]) {
      const M = 2 ** level, st = nodeSize(this.T.R, level) * 0.5, n = Math.ceil(far / st), cells = Array.from({ length: (2 * n + 1) ** 2 }, (_, k) => [(k % (2 * n + 1)) - n, Math.floor(k / (2 * n + 1)) - n]).sort((a, b) => a[0] ** 2 + a[1] ** 2 - b[0] ** 2 - b[1] ** 2);
      for (const [i, j] of cells) { const x = i * st, y = j * st; if (x * x + y * y > far * far) break; const p = dirToFace(...comb([foot, 1], [E, x], [N, y])), k: Key = [p.f, level, Math.min(M - 1, Math.floor((p.s + 1) / 2 * M)), Math.min(M - 1, Math.floor((p.t + 1) / 2 * M))]; need.set(`g${k.join('/')}`, k); }
    }
    for (const [id, k] of need) if (!this.groves.has(id) && !this.flight.has(id) && !this.failed.has(id) && this.flight.size < FLIGHT + 4) { this.flight.add(id); this.send({ id, seq: this.seq, grove: k }); }
    this.sowing = [...need.keys()].filter(k => !this.groves.has(k)).length;
    const have = [...need.keys()].filter(k => this.groves.has(k)), key = have.join(); if (key === this.treeKey) return; this.treeKey = key; this.treeAt = [...foot]; this.solid = []; this.wood = []; this.things = []; this.trunks = [];
    const count = this.trees.map(() => 0), m = new THREE.Matrix4(), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...up)), p = new THREE.Vector3(), s = new THREE.Vector3(), turn = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), color = new THREE.Color();
    for (const id of have) { const { center: c, list: t } = this.groves.get(id)!; for (let i = 0; i < t.length; i += STRIDE) {
      const kind = t[i + 4], k = t[i + 3], num = t[i + 6]; if (count[kind] >= MANY) continue; let look: Look | null = null;
      p.set(c[0] - foot[0] + t[i], c[1] - foot[1] + t[i + 1], c[2] - foot[2] + t[i + 2]); if (this.bare?.([p.x + foot[0], p.y + foot[1], p.z + foot[2]])) continue; color.setHex(t[i + 5]);
      if (num >= 0) { const node = `n${NATURE_VERSION}:${id.slice(1)}:${num}`; look = this.dress(node, id, c, kind, t[i + 7]); if (!look) continue; if (look.can) this.things.push({ id: node, grove: id, center: c, shape: kind, r: t[i + 7], x: p.x, y: p.y, z: p.z, size: k }); if (kind > GRASS && look.leaf) color.set(look.leaf); }
      turn.setFromAxisAngle(Y, k * 40).premultiply(q); m.compose(p, turn, s.setScalar(k)); if (look?.stump) { if (count[STUMP] < MANY) { this.trees[STUMP].setMatrixAt(count[STUMP], m); this.trees[STUMP].setColorAt(count[STUMP]++, color.set('#ffffff')); } continue; }
      this.trees[kind].setMatrixAt(count[kind], m); this.trees[kind].setColorAt(count[kind]++, color);
      const f = look?.fruit ? FRUIT[kind] : 0; if (f && count[f] < MANY) { this.trees[f].setMatrixAt(count[f], m); this.trees[f].setColorAt(count[f]++, color.set(look!.fruit!)); }
      if (kind < 4 && num >= 0) this.trunks.push({ id: `n${NATURE_VERSION}:${id.slice(1)}:${num}`, grove: id, center: c, shape: kind, r: t[i + 7], x: p.x, y: p.y, z: p.z, size: k }); if (kind < 5) { this.solid.push(p.x, p.y, p.z, 0.25 * k); this.wood.push(true); } else if (kind === 6 && k > 0.55) { this.solid.push(p.x, p.y, p.z, 0.75 * k); this.wood.push(false); }
    } }
    this.trees.forEach((t, i) => { t.count = count[i]; t.instanceMatrix.needsUpdate = true; t.instanceColor!.needsUpdate = true; });
    if (this.groves.size > Math.min(500, this.far.keep)) for (const id of this.groves.keys()) if (!need.has(id)) this.groves.delete(id);
  }
  /** 倒れる木を見せるための、同じ形の1本 */
  copy(t: Thing) { const m = new THREE.Mesh(this.trees[t.shape].geometry, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })); m.scale.setScalar(t.size); return m; }
  /** 草木を出さない所（建物の床） */ bare: ((p: Vec3) => boolean) | null = null;
  private sowing = 0;
  /** 採ったあと、見た目を作り直す */
  redress() { this.treeKey = ''; }
  /** 手の届く所にある、いちばん近い物。foot：主人公の位置 */
  reach(foot: Vec3, far = 2.2): Thing | null {
    let best: Thing | null = null, bd = far; for (const t of this.things) { const d = Math.hypot(t.x + this.treeAt[0] - foot[0], t.y + this.treeAt[1] - foot[1], t.z + this.treeAt[2] - foot[2]) - (t.shape < 5 ? 0.25 * t.size : 0); if (d < bd) { bd = d; best = t; } } return best;
  }
  /** その場所の近くに、木や大きな岩があるか */
  crowded(p: Vec3, r: number) { const a = this.solid; for (let i = 0; i < a.length; i += 4) if (Math.hypot(a[i] + this.treeAt[0] - p[0], a[i + 1] + this.treeAt[1] - p[1], a[i + 2] + this.treeAt[2] - p[2]) < r + a[i + 3]) return true; return false; }
  /** 立っている木の数。inside：その場所が中か */
  standing(inside: (p: Vec3) => boolean): number { let n = 0; const a = this.solid; for (let i = 0; i < a.length; i += 4) if (this.wood[i / 4] && inside([a[i] + this.treeAt[0], a[i + 1] + this.treeAt[1], a[i + 2] + this.treeAt[2]])) n++; return n; }
  where(t: Thing): Vec3 { return [t.x + this.treeAt[0], t.y + this.treeAt[1], t.z + this.treeAt[2]]; }
  /** 木や岩にめり込まないよう、外へ押し出した位置を返す */
  push(foot: Vec3, body = 0.3): Vec3 {
    const up = unit(foot), a = this.solid, o: Vec3 = [foot[0] - this.treeAt[0], foot[1] - this.treeAt[1], foot[2] - this.treeAt[2]]; let hit = false;
    for (let i = 0; i < a.length; i += 4) { const x = o[0] - a[i], y = o[1] - a[i + 1], z = o[2] - a[i + 2], w = a[i + 3] + body; if (x * x + y * y + z * z > w * w + 4) continue; const u = x * up[0] + y * up[1] + z * up[2], X = x - u * up[0], Y = y - u * up[1], Z = z - u * up[2], l = Math.hypot(X, Y, Z); if (l >= w || l < 1e-6) continue; const k = (w - l) / l; o[0] += X * k; o[1] += Y * k; o[2] += Z * k; hit = true; }
    return hit ? comb([this.treeAt, 1], [o, 1]) : foot;
  }
  /** 主人公を原点にして置き直す（大きな座標で形が震えないように） */
  place(origin: Vec3, trees: boolean, cut: number) {
    this.cut.value = cut;
    this.up.value.set(...origin).normalize();
    for (const t of this.shown) { t.land.position.set(t.center[0] - origin[0], t.center[1] - origin[1], t.center[2] - origin[2]); t.water?.position.copy(t.land.position); }
    for (const t of this.trees) { t.visible = trees && t.count > 0; t.position.set(this.treeAt[0] - origin[0], this.treeAt[1] - origin[1], this.treeAt[2] - origin[2]); }
  }
  get stats() { return { shown: this.shown.length, kept: this.tiles.size, waiting: this.waiting + this.sowing, trees: this.trees.reduce((a, t) => a + t.count, 0) }; }
  private drop(t: Tile) { t.land.geometry.setIndex(null); t.land.geometry.deleteAttribute('edge'); t.land.geometry.dispose(); if (t.water) { t.water.geometry.setIndex(null); t.water.geometry.dispose(); } }
  dispose() { for (const w of this.hands) w.terminate(); for (const t of this.tiles.values()) this.drop(t); this.tiles.clear(); for (const t of this.trees) { t.geometry.dispose(); (t.material as THREE.Material).dispose(); t.dispose(); } this.landMat.dispose(); this.waterMat.dispose(); }
}

/** 草：葉5枚。上向きの面として照らし、裏側も見えるように両面を作る */
function tuft() {
  const v: number[] = []; for (let i = 0; i < 5; i++) { const a = i * 1.26, x = Math.cos(a), z = Math.sin(a), A = [-z * 0.2, 0, x * 0.2], B = [z * 0.2, 0, -x * 0.2], C = [x * 0.6, 1 - (i % 2) * 0.3, z * 0.6]; v.push(...A, ...B, ...C, ...B, ...A, ...C); }
  const g = new THREE.BufferGeometry(), n = v.length / 3; g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from({ length: n * 3 }, (_, i) => i % 3 === 1 ? 1 : 0), 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(new Array(n * 3).fill(1), 3)); return g;
}
/** 木の形（広葉樹・針葉樹・ヤシ・アカシア・サボテン）。1本 30〜50 三角形 */
function treeShapes(): THREE.BufferGeometry[] {
  const part = (g: THREE.BufferGeometry, color: string, y: number, sy = 1, x = 0, z = 0) => { g.scale(1, sy, 1); g.translate(x, y, z); const n = g.index ? g.toNonIndexed() : g, c = new THREE.Color(color), a = new Float32Array(n.attributes.position.count * 3); for (let i = 0; i < a.length; i += 3) { a[i] = c.r; a[i + 1] = c.g; a[i + 2] = c.b; } n.setAttribute('color', new THREE.BufferAttribute(a, 3)); return n; };
  const join = (...l: THREE.BufferGeometry[]) => { const o = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'color']) { const a = l.map(g => g.attributes[k].array as Float32Array), t = new Float32Array(a.reduce((s, x) => s + x.length, 0)); let p = 0; for (const x of a) { t.set(x, p); p += x.length; } o.setAttribute(k, new THREE.BufferAttribute(t, 3)); } return o; };
  const cyl = (a: number, b: number, h: number, n = 5) => new THREE.CylinderGeometry(a, b, h, n, 1, true), ball = (r: number) => new THREE.IcosahedronGeometry(r, 0), cone = (r: number, h: number, n = 6) => new THREE.ConeGeometry(r, h, n, 1, true);
  const dots = (r: number, at: number[][]) => join(...at.map(([x, y, z]) => part(new THREE.OctahedronGeometry(r, 0), '#ffffff', y, 1, x, z)));
  const leaf = (a: number) => { const g = new THREE.ConeGeometry(0.42, 2.8, 3, 1, true); g.translate(0, 1.4, 0); g.rotateZ(-1.85); g.rotateY(a); return part(g, '#4c9b45', 6.2); };
  return [
    join(part(cyl(0.16, 0.26, 2.6), '#7a5638', 1.2), part(ball(1.75), '#4f9d4a', 4), part(ball(1.1), '#63b056', 5.1, 1, 0.7, 0.3)),
    join(part(cyl(0.14, 0.24, 1.8), '#6b4a34', 0.8), part(cone(1.7, 3), '#2f7350', 2.9), part(cone(1.25, 2.6), '#388059', 4.5), part(cone(0.8, 2.1), '#428c62', 6)),
    join(part(cyl(0.13, 0.22, 6.4), '#8d6b47', 3.1), ...[0, 1, 2, 3, 4, 5].map(i => leaf(i * Math.PI / 3))),
    join(part(cyl(0.15, 0.24, 3.6), '#7d5a3c', 1.7), part(ball(2.3), '#7ea445', 4, 0.35), part(ball(1.4), '#8eb350', 4.7, 0.35, 0.8, 0.2)),
    join(part(cyl(0.3, 0.34, 3, 6), '#4f8f57', 1.4), part(cone(0.3, 0.3), '#4f8f57', 3.05), part(cyl(0.18, 0.18, 1.1, 5), '#5b9c61', 2.1, 1, 0.62), part(cyl(0.17, 0.17, 0.9, 5), '#5b9c61', 1.7, 1, -0.6)),
    tuft(), part(ball(1), '#ffffff', 0.25, 0.62),
    part(ball(1), '#ffffff', 0.45, 0.7), part(new THREE.OctahedronGeometry(1, 0), '#ffffff', 0.5, 0.8),
    join(part(ball(0.62), '#ffffff', 0.55, 0.85), part(ball(0.42), '#e4ead8', 0.45, 0.85, 0.5, 0.15), part(ball(0.4), '#e4ead8', 0.4, 0.85, -0.42, -0.25)),
    join(tuft(), part(ball(0.2), '#ffffff', 0.95), part(ball(0.15), '#e4ead8', 0.7, 1, 0.3, 0.1)), join(tuft(), tuft().rotateY(0.6).scale(0.7, 1.25, 0.7)),
    dots(0.09, [[0.35, 0.95, 0.35], [-0.3, 0.9, 0.4], [0.75, 0.75, 0.35], [0.1, 1.08, -0.2], [-0.7, 0.6, -0.1], [0.2, 0.6, 0.62], [0.45, 0.8, -0.45], [-0.35, 0.8, -0.5]]),
    dots(0.17, [[1.2, 3.4, 0.9], [-1.1, 3.3, 1], [0.2, 3, 1.55], [1.5, 4.2, -0.5], [-1.5, 4.1, -0.4], [0.3, 3.1, -1.5], [-0.6, 4.6, 1.3], [1, 5.6, 0.9]]),
    dots(0.2, [[0.4, 5.8, 0.1], [-0.3, 5.7, 0.3], [0.05, 5.5, -0.4], [0.25, 5.45, 0.35], [-0.35, 5.5, -0.15]]),
    join(part(cyl(0.24, 0.3, 0.45, 7), '#7a5638', 0.15), part(new THREE.CircleGeometry(0.24, 7).rotateX(-Math.PI / 2), '#e2bd86', 0.375))
  ];
}
