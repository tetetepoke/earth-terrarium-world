// 細かい部品を1つの形にまとめて、描く命令を減らす。見た目は変えない
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
const MATS = new Map<string, THREE.MeshLambertMaterial>();
/** 色を頂点に持たせた形で使う、共用の材質 */
export function coated(double = false, flat = true) { const k = `${double}${flat}`; let m = MATS.get(k); if (!m) MATS.set(k, m = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: flat, side: double ? THREE.DoubleSide : THREE.FrontSide })); return m; }
export const isShared = (m: THREE.Material) => [...MATS.values()].includes(m as THREE.MeshLambertMaterial);
const plain = (o: THREE.Object3D): o is THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial> => { const m = o as THREE.Mesh, a = m.material as THREE.MeshLambertMaterial; return m.isMesh && !(m as THREE.InstancedMesh).isInstancedMesh && !(m as THREE.SkinnedMesh).isSkinnedMesh && !o.name && !o.children.length && o.visible && !Array.isArray(m.material) && a.isMeshLambertMaterial && !a.transparent && !a.map && a.opacity === 1; };
/** o のすぐ下の部品をまとめる。名前の付いた部品（動く所・火）と、透ける物は、そのまま残す。子のグループの中も、グループごとにまとめる */
export function fuse<T extends THREE.Object3D>(o: T, skip: (m: THREE.Object3D) => boolean = () => false): T {
  for (const c of [...o.children]) if (!(c as THREE.Mesh).isMesh && c.children.length) fuse(c, skip); const by = new Map<string, THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>[]>(); for (const c of o.children) if (plain(c) && !skip(c)) { const k = `${c.material.side === THREE.DoubleSide}|${c.material.flatShading}`; by.set(k, [...by.get(k) ?? [], c]); }
  for (const [k, l] of by) {
    if (l.length < 2) continue; const gs = l.map(m => { m.updateMatrix(); const s = m.geometry, g = s.index ? s.toNonIndexed() : s.clone(), n = g.attributes.position.count, had = m.material.vertexColors ? g.attributes.color as THREE.BufferAttribute | undefined : undefined, a = new Float32Array(n * 3), c = m.material.color; for (let i = 0; i < n; i++) { a[i * 3] = c.r * (had ? had.getX(i) : 1); a[i * 3 + 1] = c.g * (had ? had.getY(i) : 1); a[i * 3 + 2] = c.b * (had ? had.getZ(i) : 1); } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); if (!g.attributes.normal) g.computeVertexNormals(); for (const n of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(n)) g.deleteAttribute(n); g.morphAttributes = {}; return g.applyMatrix4(m.matrix); });
    const [d, f] = k.split('|'), g = mergeGeometries(gs); for (const x of gs) x.dispose(); if (!g) continue; g.computeBoundingSphere(); for (const m of l) { o.remove(m); m.geometry.dispose(); } o.add(new THREE.Mesh(g, coated(d === 'true', f === 'true')));
  } return o;
}

/** 体の部品ごとの骨付きの形を、1つにまとめる。色は、あとから1人ずつ塗る */
export interface Fused { mesh: THREE.SkinnedMesh; /** 頂点ごとの、材質の名前の番号 */ part: Uint8Array; names: string[]; /** 元の色（頂点の色を含む） */ base: Float32Array }
export function fuseSkin(root: THREE.Object3D): Fused | null {
  root.updateMatrixWorld(true); const l: THREE.SkinnedMesh[] = []; root.traverse(o => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) l.push(o as THREE.SkinnedMesh); }); if (!l.length) return null; const bones: THREE.Bone[] = [], at = new Map<THREE.Bone, number>(), inv: THREE.Matrix4[] = [], names: string[] = [], gs: THREE.BufferGeometry[] = [], part: number[] = [], base: number[] = [];
  for (const m of l) {
    const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone(), S = m.skeleton, W = g.attributes.skinWeight, J = g.attributes.skinIndex, n = g.attributes.position.count, mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial; let X: THREE.Matrix4 | null = null;
    // 部品ごとに、もとの置き場所がちがう。骨の基準（1つ目に決めた物）に合わせて、頂点を動かしておく
    for (const [j, b] of S.bones.entries()) { const k = at.get(b), M = new THREE.Matrix4().multiplyMatrices(S.boneInverses[j], m.bindMatrix); if (k === undefined) { at.set(b, bones.length); bones.push(b); inv.push(X ? M.clone().multiply(X.clone().invert()) : M.clone()); X ??= new THREE.Matrix4(); } else { const Y = inv[k].clone().invert().multiply(M); if (!X) X = Y; else if (X.elements.some((e, i) => Math.abs(e - Y.elements[i]) > 1e-3)) return null; } }
    if (X) g.applyMatrix4(X); let c = names.indexOf(mat.name); if (c < 0) c = names.push(mat.name) - 1; const had = g.attributes.color as THREE.BufferAttribute | undefined, ix = new Uint16Array(n * 4), w = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { part.push(c); base.push(had ? had.getX(i) : 1, had ? had.getY(i) : 1, had ? had.getZ(i) : 1); for (let q = 0; q < 4; q++) { ix[i * 4 + q] = at.get(S.bones[J.getComponent(i, q)]) ?? 0; w[i * 4 + q] = W.getComponent(i, q); } }
    g.setAttribute('skinIndex', new THREE.BufferAttribute(ix, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(w, 4)); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'skinIndex', 'skinWeight'].includes(k)) g.deleteAttribute(k); g.morphAttributes = {}; gs.push(g);
  }
  const g = mergeGeometries(gs); if (!g) return null; for (const x of gs) x.dispose(); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity); const mesh = new THREE.SkinnedMesh(g, coated(true, false)); mesh.frustumCulled = false; mesh.name = 'Whole'; for (const m of l) m.removeFromParent(); root.add(mesh); mesh.updateMatrixWorld(true); mesh.bind(new THREE.Skeleton(bones, inv), new THREE.Matrix4()); return { mesh, part: Uint8Array.from(part), names, base: Float32Array.from(base) };
}
/** 頂点の色：材質の名前ごとの色を、元の色にかける */
export function paint(f: Fused, color: (name: string) => THREE.Color): THREE.BufferAttribute { const c = f.names.map(color), a = new Uint16Array(f.part.length * 3); for (let i = 0; i < f.part.length; i++) { const k = c[f.part[i]]; a[i * 3] = Math.min(1, k.r * f.base[i * 3]) * 65535; a[i * 3 + 1] = Math.min(1, k.g * f.base[i * 3 + 1]) * 65535; a[i * 3 + 2] = Math.min(1, k.b * f.base[i * 3 + 2]) * 65535; } return new THREE.BufferAttribute(a, 3, true); }
/** もう使わない物を捨てる。共用の材質と、使い回す形（userData.keep）は残す */
export function wipe(o: THREE.Object3D) { o.traverse(x => { const m = x as THREE.Mesh; if (!m.isMesh && !(x as THREE.Points).isPoints) return; if (!m.geometry.userData.keep) m.geometry.dispose(); for (const a of Array.isArray(m.material) ? m.material : [m.material]) if (!isShared(a) && !a.userData.keep) a.dispose(); }); }
