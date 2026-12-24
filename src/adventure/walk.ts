// 冒険：地球の好きな場所に主人公が降り立ち、歩く・走る・跳ぶ・泳ぐ。
// 地面は WorldTerrain（地球のデータ）、草木と動物はその場所の気候から決まる。
//
// 位置は地球の中心からの倍精度の値で持ち、描くときは主人公の足元を原点にする。GPU には大きな座標を渡さない（震えの防止）。
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Vec3 } from '@et/sim/cubesphere';
import type { Earth } from '@et/earth/data';
import type { FaunaSource } from '@et/render/ground-fauna';
import { floraAt } from '@et/earth/flora';
import { MOVE, gaitFor } from '@et/game/movement';
import type { EarthGeo } from '../earth/geo-data';
import { WorldTerrain, TERRAIN_VERSION, type TerrainSource } from '../terrain/terrain';
import { ashore, groundRadius } from '../terrain/node';
import { Ground, type Thing } from '../terrain/ground';
import { ITEMS, CATEGORIES } from '@et/game/data';
import type { WorldStore } from '../world/store';
import { Nature, type Got, type Kind } from './nature';
import { TOOLS_TO_MAKE, craft, hold, holdable, left, missing, usable } from './craft';
import { Atlas } from '@et/game/atlas';
import { comb, cross, flat, unit } from '../terrain/vec';
import { toDir, toGeo, type GeoPos } from '../world/geo';
import { $, esc, sheet, hideSheet, toast } from '../shell/ui';
import { Animals } from './animals';
import './walk.css';

export interface Spot extends GeoPos { name?: string; facing?: number }
export const terrainSource = (e: Earth, g: EarthGeo): TerrainSource => ({ N: e.head.N, seed: e.head.seed, planetRadius: e.head.planetRadius, seaLevel: e.head.seaLevel, height: e.f.height, slope: e.f.slope, rock: g.rock, receiver: g.receiver, discharge: e.f.discharge });
// 同じ地球の地形は1度だけ用意する
let made: { e: Earth; T: WorldTerrain; src: TerrainSource } | null = null;
const terrainOf = (e: Earth, g: EarthGeo) => made?.e === e ? made : made = (src => ({ e, src, T: new WorldTerrain(src) }))(terrainSource(e, g));

const TALL = 1.6, HIGH = 5000, PITCH = 0.42, JUMP = 6.6, FALL = 22; // 高さ約1 m、0.6秒
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
export interface WalkHost { store: WorldStore; fauna(): Promise<FaunaSource | null>; met(id: string): void; leave(): void; moved(p: GeoPos): void }

export class Walk {
  readonly T: WorldTerrain; readonly ground: Ground;
  /** 立っている向き（地球の中心から）、カメラの向く方角、主人公の向く方角 */ dir: Vec3; look: Vec3; face: Vec3;
  private pitch = PITCH; private near = 6.5; private dist = 6.5; private high = false; private radius: number; private swim = false;
  /** 地面からの高さと、上向きの速さ（ジャンプ中） */ private air = 0; private rise = 0; private jumping = false;
  private scene = new THREE.Scene(); private cam = new THREE.PerspectiveCamera(58, 1, 0.6, 400000); private gl: THREE.WebGLRenderer;
  private sun = new THREE.DirectionalLight('#fff1d6', 2.3); private sky = new THREE.HemisphereLight('#cfe6ff', '#8a8468', 1.7); private dome: THREE.Mesh; private fog = new THREE.Fog('#c4e0f7', 1000, 60000);
  private hero = new THREE.Group(); private shade: THREE.Mesh; private pin: THREE.Mesh; private mixer: THREE.AnimationMixer | null = null; private acts: Record<string, THREE.AnimationAction> = {}; private act = '';
  private animals: Animals | null = null; private nature: Nature; private target: { t: Thing; k: Kind; pick: boolean; fell: boolean } | null = null; private mark: THREE.Mesh; private busy = 0; private dressed = 0;
  private models = new Atlas('./play/atlas/'); private modelsReady: Promise<unknown> | null = null; private hand: THREE.Object3D | null = null; private tool: { id: string; obj: THREE.Group } | null = null; private falling: { m: THREE.Mesh; at: Vec3; q: THREE.Quaternion; axis: THREE.Vector3; t: number }[] = []; private heroReady = false;
  private keys = new Set<string>(); private stick: { id: number; x: number; y: number; dx: number; dy: number } | null = null; private fingers = new Map<number, { x: number; y: number; sx: number; sy: number }>(); private pad: boolean[] = []; private padRun = false;
  private raf = 0; private last = 0; private frames = 0; private slow = 0; private off: (() => void)[] = []; private started = false; private closed = false; private clock = 0; private saveAt = 0;
  fps = 0;

  constructor(private root: HTMLElement, private earth: Earth, g: EarthGeo, readonly spot: Spot, private host: WalkHost) {
    root.innerHTML = `<canvas aria-label="主人公が見ている景色"></canvas><button class="chip left" data-a="back">地球へ</button><button class="chip" data-a="high">上から見る</button><button class="where" data-a="info"></button><button class="chip bag" data-a="bag">持ち物</button><div class="acts"><button class="act" data-a="fell" hidden></button><button class="act" data-a="act" hidden></button></div><button class="jump" data-a="jump">ジャンプ</button><div class="stick" hidden><i></i></div><p class="tip">左をなぞると歩き、右をなぞると見回せます</p><div class="cover" role="status">降りています…</div>`;
    const t = terrainOf(earth, g); this.T = t.T;
    this.gl = new THREE.WebGLRenderer({ canvas: $<HTMLCanvasElement>('canvas', root), antialias: true, powerPreference: 'high-performance' });
    this.gl.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.ground = new Ground(this.T, t.src, { tempC: earth.f.tempC, precipMm: earth.f.precipMm }, m => { if (!this.started) this.fail(m); });
    const N = this.nature = new Nature(this.T, earth, host.store);
    this.ground.dress = (id, grove, center, shape, r) => { const k = N.kindOf(id, grove, center, shape, r); if (!k) return null; if (N.felled(id)) return { can: false, stump: true }; const can = N.ready(id, k) || N.fellable(id, shape); return !can && shape > 6 && shape !== 9 ? null : { can, leaf: k.plant?.colors.leaf, fruit: N.fruiting(id, k) ? k.plant!.colors.fruit : null }; };
    this.dir = ashore(this.T, toDir(spot)); const north = flat(Math.abs(this.dir[1]) < 0.9999 ? [0, 1, 0] : [0, 0, -1], this.dir), east = cross(north, this.dir), a = (spot.facing ?? 0) * Math.PI / 180;
    this.look = unit(comb([north, Math.cos(a)], [east, Math.sin(a)])); this.face = this.look; this.radius = groundRadius(this.T, this.dir).r;
    this.sun.position.set(...unit(comb([this.dir, 1], [this.look, -0.75], [cross(this.look, this.dir), 0.6]))); // 太陽は、はじめの向きの後ろから
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms: { up: { value: new THREE.Vector3() }, low: { value: new THREE.Color('#c4e0f7') }, top: { value: new THREE.Color('#3f86d8') } }, vertexShader: 'varying vec3 p; void main(){ p=position; gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position*10.,1.); }', fragmentShader: 'uniform vec3 up,low,top; varying vec3 p; void main(){ gl_FragColor=vec4(mix(low,top,smoothstep(0.,.75,dot(normalize(p),up))),1.);\n#include <colorspace_fragment>\n}' }));
    this.dome.frustumCulled = false; this.dome.renderOrder = -1;
    this.shade = new THREE.Mesh(new THREE.CircleGeometry(0.42, 20), new THREE.MeshBasicMaterial({ color: '#0a1230', transparent: true, opacity: 0.28, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -20, polygonOffsetUnits: -200 }));
    this.pin = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.6, 8).rotateX(Math.PI).translate(0, 0.8, 0), new THREE.MeshBasicMaterial({ color: '#ffd34a', depthTest: false, transparent: true, fog: false })); this.pin.renderOrder = 5;
    this.mark = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.22, 4).rotateX(Math.PI), new THREE.MeshBasicMaterial({ color: '#ffd34a' })); this.mark.visible = false;
    this.scene.fog = this.fog; this.scene.add(this.dome, this.sky, this.sun, this.ground.group, this.hero, this.shade, this.pin, this.mark);
    this.controls(); void this.loadHero();
    void host.fauna().then(f => { if (f && !this.closed) { this.animals = new Animals(this.T, f); this.scene.add(this.animals.group); } }).catch(e => console.warn('動物を読めませんでした', e));
    this.raf = requestAnimationFrame(this.loop);
  }
  /** 主人公：探検家C（10の動作つき） */
  private async loadHero() {
    try {
      const g = await new GLTFLoader().loadAsync(new URL('./play/atlas/models/HERO_C_primitive.glb', location.href).href), m = g.scene; if (this.closed) return;
      const b = new THREE.Box3().setFromObject(m), k = TALL / (b.max.y - b.min.y); m.scale.setScalar(k); m.position.y = -b.min.y * k; m.traverse(o => { o.frustumCulled = false; }); this.hero.add(m); this.hand = m.getObjectByName('RightHand') ?? null; this.showTool();
      this.mixer = new THREE.AnimationMixer(m); for (const n of ['Idle', 'Walk', 'Run', 'Swim', 'Jump', 'PickUp', 'Swing']) { const c = g.animations.find(a => a.name === n); if (c) this.acts[n] = this.mixer.clipAction(c); }
      if (this.acts.Jump) { this.acts.Jump.setLoop(THREE.LoopOnce, 1); this.acts.Jump.clampWhenFinished = true; } if (this.acts.PickUp) { this.acts.PickUp.setLoop(THREE.LoopOnce, 1); this.acts.PickUp.clampWhenFinished = true; } this.play('Idle');
    } catch (e) { console.error(e); const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 1), new THREE.MeshLambertMaterial({ color: '#ffa93b' })); m.position.y = 0.8; this.hero.add(m); }
    this.heroReady = true;
  }
  private play(n: string, speed = 1) {
    const a = this.acts[n]; if (!a) return; a.timeScale = speed; if (n === this.act) return;
    const old = this.acts[this.act]; a.reset().play(); if (old) old.crossFadeTo(a, n === 'Jump' || n === 'PickUp' || n === 'Swing' ? 0.08 : 0.2, false); this.act = n;
  }
  private on<K extends keyof WindowEventMap>(t: EventTarget, k: K, f: (e: WindowEventMap[K]) => void) { t.addEventListener(k, f as EventListener); this.off.push(() => t.removeEventListener(k, f as EventListener)); }
  /** 操作は今までの冒険と同じ：左半分＝スティック（倒し具合で歩く・走る）、右半分＝見回す、2本指＝近づく・離れる */
  private controls() {
    const c = $<HTMLCanvasElement>('canvas', this.root), ring = $('.stick', this.root), F = this.fingers, gap = () => { const [a, b] = [...F.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
    this.on(c, 'pointerdown', e => {
      try { c.setPointerCapture(e.pointerId); } catch { /* 指がすでに離れている */ } $('.tip', this.root).classList.add('gone');
      if (e.pointerType !== 'mouse' && e.clientX < innerWidth * 0.45 && !this.stick && !F.size && !this.high) { this.stick = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 }; ring.hidden = false; ring.style.left = `${e.clientX}px`; ring.style.top = `${e.clientY}px`; $('i', ring).style.transform = ''; }
      else if (F.size < 2) F.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY });
    });
    this.on(c, 'pointermove', e => {
      if (this.stick?.id === e.pointerId) { const s = this.stick, x = e.clientX - s.x, y = e.clientY - s.y, k = Math.min(1, 55 / (Math.hypot(x, y) || 1)); s.dx = x * k / 55; s.dy = y * k / 55; $('i', ring).style.transform = `translate(${x * k}px, ${y * k}px)`; return; }
      const f = F.get(e.pointerId); if (!f) return; const old = F.size === 2 ? gap() : 0, dx = e.clientX - f.x, dy = e.clientY - f.y; f.x = e.clientX; f.y = e.clientY;
      if (F.size === 2) this.near = clamp(this.near - (gap() - old) * 0.03, 3, 14); else this.turn(dx * 0.008, dy * 0.005);
    });
    const up = (e: PointerEvent) => {
      if (this.stick?.id === e.pointerId) { if (e.type === 'pointerup' && Math.hypot(e.clientX - this.stick.x, e.clientY - this.stick.y) < 8) this.tap(e.clientX, e.clientY); this.stick = null; ring.hidden = true; }
      const f = F.get(e.pointerId); if (f) { F.delete(e.pointerId); if (e.type === 'pointerup' && Math.hypot(e.clientX - f.sx, e.clientY - f.sy) < 8) this.tap(e.clientX, e.clientY); }
    };
    this.on(c, 'pointerup', up); this.on(c, 'pointercancel', up); this.on(c, 'lostpointercapture', up);
    c.addEventListener('wheel', e => { this.near = clamp(this.near + e.deltaY * 0.01, 3, 14); }, { passive: true });
    this.on(window, 'keydown', e => { if ((e.target as HTMLElement).closest?.('input') || !$('#sheet').hidden) return; this.keys.add(e.code); if (e.code === 'KeyE' && !e.repeat) this.act1(); if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) this.jump(); } }); this.on(window, 'keyup', e => this.keys.delete(e.code)); this.on(window, 'blur', () => this.keys.clear());
    this.on(c as unknown as Window, 'webglcontextlost' as 'blur', e => { e.preventDefault(); this.fail('表示が止まりました。地球へ戻って、もう一度降りてください'); });
    const btn = (a: string, f: () => void) => { $(`[data-a=${a}]`, this.root).onclick = f; };
    btn('back', () => this.host.leave()); btn('info', () => this.info()); btn('bag', () => this.openBag()); btn('high', () => this.setHigh(!this.high));
    $('[data-a=jump]', this.root).addEventListener('pointerdown', e => { e.preventDefault(); this.jump(); });
    $('[data-a=act]', this.root).addEventListener('pointerdown', e => { e.preventDefault(); this.act1(); }); $('[data-a=fell]', this.root).addEventListener('pointerdown', e => { e.preventDefault(); this.act1(true); });
  }
  private tap(x: number, y: number) {
    if (!this.animals || this.high) return; const c = this.gl.domElement, r = new THREE.Raycaster(); r.setFromCamera(new THREE.Vector2(x / c.clientWidth * 2 - 1, 1 - y / c.clientHeight * 2), this.cam); const id = this.animals.pick(r.ray); if (id) this.host.met(id);
  }
  /** 近くの木・草・石から採る。fell：木を切り倒す */
  private act1(fell = false) {
    const g = this.target; if (!g || !this.started || this.busy > 0 || this.jumping || this.swim || this.high || !$('#sheet').hidden || (fell ? !g.fell : !g.pick)) return;
    const at = this.ground.where(g.t), to = comb([at, 1], [this.dir, -this.radius]); if (Math.hypot(...to) > 0.2) this.face = flat(to, this.dir);
    const swing = fell || (g.t.shape < 4 && this.host.store.held === 'stone_axe'), n = fell ? 2 : 1, name = swing ? 'Swing' : 'PickUp', c = this.acts[name]; this.busy = 0.8 * n;
    if (c) { c.setLoop(n > 1 ? THREE.LoopRepeat : THREE.LoopOnce, n); this.act = ''; this.play(name, c.getClip().duration / 0.8); }
    window.setTimeout(() => void this.take(g.t, g.k, unit(at), fell), this.busy * 1000 - 380);
  }
  private async take(t: Thing, k: Kind, pos: Vec3, fell: boolean) {
    if (this.closed) return;
    try {
      const got = fell ? await this.nature.fell(t.id, k, t.shape, t.size, pos) : await this.nature.gather(t.id, k, pos); if (this.closed) return;
      if (fell && got.items.length) this.topple(t); this.ground.redress(); this.target = null; this.showTool(); if (got.items.length) toast(this.told(got));
    } catch (e) { console.error(e); toast('保存できなかったので、採っていません。空き容量を確かめてください'); }
  }
  private told(g: Got) { return `${g.items.map(([i, n]) => `${ITEMS[i].icon}${ITEMS[i].name}×${n}`).join('　')}${g.found.length ? `（新しい発見：${g.found.join('・')}）` : ''}${g.broke ? `　${ITEMS[g.broke].name}が壊れました` : ''}`; }
  /** 切った木が、主人公と反対の側へ倒れる */
  private topple(t: Thing) {
    const m = this.ground.copy(t), up = new THREE.Vector3(...this.dir), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), up).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.size * 40));
    this.falling.push({ m, at: this.ground.where(t), q, axis: new THREE.Vector3(...cross(this.dir, this.face)).normalize(), t: 0 }); this.scene.add(m);
  }
  /** 手に持った道具を見せる */
  private showTool() {
    const id = this.host.store.held; if (id === (this.tool?.id ?? null) || !this.hand) return; if (this.tool) this.hero.remove(this.tool.obj); this.tool = null; if (!id) return;
    const obj = new THREE.Group(), it = ITEMS[id], tool = this.tool = { id, obj }, h = it.holdM ?? 0.3; this.hero.add(obj);
    void (this.modelsReady ??= this.models.load().catch(e => { this.modelsReady = null; console.warn(e); })).then(() => this.models.model(it.atlasId, h)).then(m => { if (this.tool !== tool) return; m.position.y -= h * (id === 'spear' ? 0.35 : id === 'stone_axe' ? 0.15 : 0.3); obj.add(m); }).catch(e => console.warn('道具の形を読めませんでした', e));
  }
  /** 手の届く物を探して、ボタンに出す */
  private look1() {
    const a = $('[data-a=act]', this.root), f = $('[data-a=fell]', this.root), N = this.nature, t = this.busy > 0 || this.jumping || this.swim || this.high ? null : this.ground.reach(comb([this.dir, this.radius])), k = t && N.kindOf(t.id, t.grove, t.center, t.shape, t.r);
    this.target = t && k ? { t, k, pick: N.ready(t.id, k), fell: N.fellable(t.id, t.shape) } : null; const g = this.target, put = (b: HTMLElement, s: string) => { if (b.textContent !== s) b.textContent = s; };
    a.hidden = !g?.pick; f.hidden = !g?.fell; if (g) { put(a, g.fell ? '🪓 枝を切る' : `${g.k.icon} ${g.k.label}`); put(f, `🪵 切り倒す（丸太${N.logs(g.t.shape, g.t.size)}本）`); }
  }
  /** 持ち物と、道具づくり */
  openBag(tab: 'have' | 'make' = 'have') {
    const st = this.host.store, bag = st.bag, l = Object.entries(bag).filter(([i, n]) => n > 0 && ITEMS[i]), kg = l.reduce((a, [i, n]) => a + ITEMS[i].massKg * n, 0), can = TOOLS_TO_MAKE.filter(r => !missing(bag, r).length).length;
    const row = (i: string, sub: string, end: string) => `<li><span>${ITEMS[i].icon}</span><div><b>${esc(ITEMS[i].name)}</b><small>${sub}</small></div>${end}</li>`;
    const have = () => l.length ? CATEGORIES.map(c => { const x = l.filter(([i]) => ITEMS[i].category === c.id); return x.length ? `<h3>${c.name}</h3><ul class="items">${x.map(([i, n]) => { const w = left(st.wear, i); return row(i, `${esc(ITEMS[i].note)}${w === null ? '' : `<br>あと${Math.max(1, Math.round(w * 100))}%使えます`}`, `<b>×${n}</b>${holdable(i) ? `<button data-hold="${i}" aria-pressed="${st.held === i}">${st.held === i ? 'しまう' : '持つ'}</button>` : ''}`); }).join('')}</ul>` : ''; }).join('') + `<p class="fine">全部で ${kg.toFixed(1)} kg。食べる・料理するは、これからつなぎます。</p>` : '<p>まだ何も持っていません。木・草・石に近づくと、採るボタンが出ます。</p>';
    const need = (i: string, n: number, tool = false) => `<i class="${(bag[i] ?? 0) >= n ? 'ok' : 'lack'}">${ITEMS[i].name}${tool ? '（道具）' : ` ${Math.min(bag[i] ?? 0, n)}/${n}`}</i>`;
    const make = () => `<ul class="items">${[...TOOLS_TO_MAKE].sort((a, b) => +!!missing(bag, a).length - +!!missing(bag, b).length || +usable(b.out) - +usable(a.out)).map(r => row(r.out, `${Object.entries(r.need).map(([i, n]) => need(i, n!)).join('')}${(r.tools ?? []).map(i => need(i, 1, true)).join('')}${usable(r.out) ? '' : '<br>使い道は、これからつなぎます'}`, `<button class="go" data-make="${r.id}" ${missing(bag, r).length ? 'disabled' : ''}>作る${r.n > 1 ? `（${r.n}）` : ''}</button>`)).join('')}</ul>`;
    const box = sheet('持ち物', `<div class="two" role="tablist"><button role="tab" data-tab="have" aria-selected="${tab === 'have'}">持っている物</button><button role="tab" data-tab="make" aria-selected="${tab === 'make'}">道具を作る${can ? `（${can}）` : ''}</button></div>${tab === 'have' ? have() : make()}`);
    const again = (t = tab) => { const y = box.scrollTop; this.openBag(t); if (t === tab) $('#sheet .body').scrollTop = y; }, act = (f: () => Promise<unknown>) => async () => { try { await f(); } catch (e) { console.error(e); toast('保存できませんでした。空き容量を確かめてください'); } if (this.closed) return; this.showTool(); this.ground.redress(); if (!$('#sheet').hidden) again(); };
    box.querySelectorAll<HTMLElement>('[data-tab]').forEach(b => b.onclick = () => again(b.dataset.tab as 'have'));
    box.querySelectorAll<HTMLElement>('[data-hold]').forEach(b => b.onclick = act(() => hold(st, st.held === b.dataset.hold ? null : b.dataset.hold!)));
    box.querySelectorAll<HTMLButtonElement>('[data-make]').forEach(b => b.onclick = () => { b.disabled = true; const q = TOOLS_TO_MAKE.find(x => x.id === b.dataset.make)!; void act(async () => { const d = await craft(st, q); if (d.ok) toast(`${ITEMS[q.out].icon}${ITEMS[q.out].name}${q.n > 1 ? `×${q.n}` : ''}を作りました${d.found ? '（新しい発見）' : ''}`); })(); });
  }
  jump() { if (this.busy <= 0 && this.started && !this.air && !this.swim && !this.high && !this.jumping) { this.rise = JUMP; this.jumping = true; } }
  setHigh(h: boolean) { this.high = h; this.pitch = h ? 0.95 : PITCH; $('[data-a=high]', this.root).textContent = h ? '地面に戻る' : '上から見る'; $('[data-a=jump]', this.root).hidden = h; $('[data-a=bag]', this.root).hidden = h; }
  turn(yaw: number, pitch: number) { const r = cross(this.look, this.dir); this.look = unit(comb([this.look, Math.cos(yaw)], [r, Math.sin(yaw)])); this.pitch = clamp(this.pitch + pitch, this.high ? 0.3 : -0.1, 1.2); }
  private fail(m: string) { const c = $('.cover', this.root); c.hidden = false; c.innerHTML = `<p>${esc(m)}</p>`; }
  private input(): [number, number] {
    let x = this.stick?.dx ?? 0, y = -(this.stick?.dy ?? 0); const k = this.keys, any = (...a: string[]) => a.some(c => k.has(c));
    const kx = +any('KeyD', 'ArrowRight') - +any('KeyA', 'ArrowLeft'), ky = +any('KeyW', 'ArrowUp') - +any('KeyS', 'ArrowDown'); if (kx || ky) { const s = 0.7 / Math.hypot(kx, ky); x = kx * s; y = ky * s; }
    // Proコン：左＝移動、右＝見回す、A＝採る、B＝走る、X＝ジャンプ、ZL＝カメラを後ろへ
    const g = navigator.getGamepads?.().find(p => p?.connected); this.padRun = any('ShiftLeft', 'ShiftRight');
    if (g) { const d = (v = 0) => Math.abs(v) < 0.18 ? 0 : (v - Math.sign(v) * 0.18) / 0.82, down = (i: number) => !!g.buttons[i]?.pressed && !this.pad[i]; if (d(g.axes[0]) || d(g.axes[1])) { x = d(g.axes[0]); y = -d(g.axes[1]); } if (d(g.axes[2]) || d(g.axes[3])) this.turn(d(g.axes[2]) * 0.045, d(g.axes[3]) * 0.03); if (down(3)) this.jump(); if (down(1)) this.act1(); if (down(6)) this.look = this.face; this.padRun ||= !!g.buttons[0]?.pressed; this.pad = g.buttons.map(b => b.pressed); }
    const l = Math.hypot(x, y); return l > 1 ? [x / l, y / l] : [x, y];
  }
  /** dt 秒ぶん動く。x・y はカメラから見た右・前（倒し具合 0〜1） */
  step(dt: number, x: number, y: number) {
    if (this.busy > 0) { this.busy -= dt; x = y = 0; }
    const g0 = gaitFor(Math.min(1, Math.hypot(x, y)), true, false, this.swim, this.padRun), T = this.T;
    if (g0.gait !== 'idle') {
      const go = unit(comb([this.look, y], [cross(this.look, this.dir), x])), R = this.radius, move = g0.speed * dt; this.face = flat(comb([this.face, 1], [go, dt * 14]), this.dir);
      if (this.face.some(Number.isNaN)) this.face = go;
      const here = groundRadius(T, this.dir), to = unit(this.ground.push(comb([this.dir, R], [go, move]))), there = groundRadius(T, to);
      // 急な坂は登れない（下りはできる）
      if (this.swim || this.air > 0 || (there.r - here.r) / Math.max(1e-6, move) < 1.3) { this.dir = to; this.look = flat(this.look, to); this.face = flat(this.face, to); }
    }
    const g = groundRadius(T, this.dir), deep = g.water === null ? 0 : g.water - g.r; this.swim = deep > (this.swim ? 0.95 : 1.1) && this.air < 0.3; const r = this.swim ? g.water! - 1.0 : g.r;
    if (this.jumping) { // 跳んでいる間は、地面とは別に高さを決める
      const top = this.radius + this.air + (this.rise - FALL * dt / 2) * dt; this.rise -= FALL * dt; this.radius = r; this.air = Math.max(0, top - r); if (this.rise < 0 && (this.air < 0.02 || this.swim)) { this.air = this.rise = 0; this.jumping = false; }
    } else { const d = r - this.radius; this.radius = Math.abs(d) < 1e-3 ? r : this.radius + d * Math.min(1, dt * 14); }
    const v = g0.speed; if (this.jumping) this.play('Jump', (this.acts.Jump?.getClip().duration ?? 0.6) * FALL / (2 * JUMP)); else if (this.swim) this.play('Swim', v ? 1 : 0.5); else if (this.busy > 0) { /* 採る動きの途中 */ } else if (!v) this.play('Idle'); else if (v > 3.2) this.play('Run', clamp(v / 6 + 0.2, 0.7, 1.4)); else this.play('Walk', clamp(v / 2.1, 0.45, 1.35));
  }
  private loop = (t: number) => {
    this.raf = requestAnimationFrame(this.loop); const dt = Math.min(0.1, (t - this.last) / 1000 || 0.016); this.last = t; if (document.hidden) return;
    if (this.started) { const [x, y] = this.input(), stop = this.high || !$('#sheet').hidden; this.step(dt, stop ? 0 : x, stop ? 0 : y); }
    this.draw(dt); this.fps += (1 / Math.max(dt, 0.001) - this.fps) * 0.05;
    if (this.started && t - this.saveAt > 4000) { this.saveAt = t; this.host.moved(toGeo(this.dir)); }
    // 遅い端末では、画面の細かさを下げる（上げ下げを繰り返さないよう、下げるだけ）
    if (this.started && this.frames > 120) { this.slow = this.fps < 27 ? this.slow + dt : 0; const p = this.gl.getPixelRatio(); if (this.slow > 3 && p > 1) { this.gl.setPixelRatio(Math.max(1, p - 0.5)); this.slow = 0; } }
  };
  private draw(dt: number) {
    const c = this.gl.domElement, w = c.clientWidth, h = c.clientHeight, size = this.gl.getSize(new THREE.Vector2()); if (size.x !== w || size.y !== h) { this.gl.setSize(w, h, false); this.cam.aspect = w / h; this.cam.fov = h > w ? 66 : 54; }
    this.clock += dt; const want = this.high ? HIGH : this.near; this.dist = Math.abs(want - this.dist) < want * 0.002 ? want : Math.exp(Math.log(this.dist) + (Math.log(want) - Math.log(this.dist)) * Math.min(1, dt * 3));
    const up = this.dir, base = comb([up, this.radius]), foot = comb([up, this.radius + this.air]), aim = comb([base, 1], [up, 1.25 + this.air * 0.5]); let eye = comb([aim, 1], [this.look, -Math.cos(this.pitch) * this.dist], [up, Math.sin(this.pitch) * this.dist]);
    const er = Math.hypot(...eye), ed = unit(eye), g = groundRadius(this.T, ed), low = Math.max(g.r, g.water ?? 0) + 0.6 + this.dist * 0.01; if (er < low) eye = comb([ed, low]);
    const alt = Math.max(2, Math.hypot(...eye) - this.T.R), reach = Math.min(260000, Math.sqrt(2 * this.T.R * alt) + 60000);
    this.ground.split = this.dist > 1500 ? 2.6 : 1.6;
    if (this.frames++ % 4 === 0 || !this.started) this.ground.update(eye, base, reach);
    if (!this.started && this.frames > 2 && this.ground.stats.waiting === 0 && this.heroReady) { this.started = true; $('.cover', this.root).hidden = true; setTimeout(() => this.closed || $('.tip', this.root).classList.add('gone'), 9000); }
    this.ground.place(foot, this.dist < 900, this.dist < 60 ? this.dist * 0.92 : 0); if (this.animals) { this.animals.group.visible = this.dist < 900; if (this.started) this.animals.update(foot, this.look, this.clock); }
    const V = (v: Vec3) => new THREE.Vector3(...v), rel = (v: Vec3) => V(comb([v, 1], [foot, -1]));
    this.cam.near = Math.max(0.3, this.dist * 0.05); this.cam.far = reach * 1.3; this.cam.up.set(...up); this.cam.position.copy(rel(eye)); this.cam.lookAt(rel(aim)); this.cam.updateProjectionMatrix();
    this.fog.near = reach * 0.02; this.fog.far = reach * 0.85; this.sky.position.set(...up); (this.dome.material as THREE.ShaderMaterial).uniforms.up.value.set(...up);
    this.hero.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(cross(up, this.face)), V(up), V(this.face))); this.mixer?.update(dt);
    if (this.tool && this.hand) { this.hero.updateMatrixWorld(true); this.hero.worldToLocal(this.hand.getWorldPosition(this.tool.obj.position)); this.tool.obj.rotation.set(this.act === 'Swing' ? 0.9 : this.act === 'Run' ? 0.25 : 0.12, 0, 0); this.tool.obj.visible = !this.swim; }
    for (const f of [...this.falling]) { f.t += dt; const k = Math.min(1, f.t / 1.1); f.m.position.copy(rel(f.at)); f.m.quaternion.setFromAxisAngle(f.axis, k * k * 1.5).multiply(f.q); if (f.t > 1.7) { this.scene.remove(f.m); (f.m.material as THREE.Material).dispose(); this.falling.splice(this.falling.indexOf(f), 1); } }
    this.shade.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), V(up)); this.shade.position.copy(V(up).multiplyScalar(0.06 - this.air)); this.shade.visible = !this.swim && this.dist < 60;
    this.pin.visible = this.dist > 60; this.pin.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), V(up)); this.pin.scale.setScalar(this.dist * 0.035);
    if (this.started && this.frames % 6 === 0) this.look1(); if (this.clock - this.dressed > 60) { this.dressed = this.clock; this.ground.redress(); } // 時間がたつと、また育つ
    const T = this.target; this.mark.visible = !!T && this.dist < 60; if (T) { this.mark.position.copy(rel(this.ground.where(T.t))).addScaledVector(V(up), (T.t.shape < 5 ? 2.5 : T.t.shape === 9 ? 1.45 : 1) + Math.sin(this.clock * 4) * 0.05); this.mark.quaternion.copy(this.pin.quaternion); }
    if (this.frames % 20 === 1) { const t = `${esc(this.place())}<small>高さ ${Math.max(0, Math.round(this.radius - this.T.R)).toLocaleString()} m・${this.temp()}℃</small>`, b = $('.where', this.root); if (b.innerHTML !== t) b.innerHTML = t; }
    this.gl.render(this.scene, this.cam);
  }
  private cell() { return this.T.grid.cellAt(...this.T.riverDir(this.dir)); }
  private env() { const c = this.cell(), h = Math.max(0, this.radius - this.T.R); return { ...this.earth.env(c), tempC: this.earth.f.tempC[c] - 0.0065 * h, elevM: h, depthM: 0 }; }
  private temp() { return Math.round(this.env().tempC); }
  /** 今いる所の呼び名 */
  place() { const s = this.T.sample(this.dir); return s.kind === 'sea' ? '海' : s.kind === 'river' ? '川' : s.bank < 60 ? '川のほとり' : s.height < 4 ? '海岸' : floraAt(this.env())?.name ?? '荒れ地'; }
  /** 科学計算の値と、補った分を分けて見せる */
  info() {
    const s = this.T.sample(this.dir), p = toGeo(this.dir), e = this.env(), m = (x: number) => `${Math.round(x).toLocaleString()} m`, row = (k: string, v: string) => `<dt>${k}</dt><dd>${v}</dd>`;
    sheet(esc(this.place()), `<dl class="data">${row('気温', `${Math.round(e.tempC)}℃`)}${row('雨', `${Math.round(e.precipMm ?? 0).toLocaleString()} mm/年`)}${row('高さ', m(s.height))}${s.bank < Infinity ? row('川まで', s.bank < 0 ? '川の中' : s.bank < 1000 ? m(s.bank) : `${(s.bank / 1000).toFixed(1)} km`) : ''}</dl><details><summary>地形のデータ</summary><dl class="data">${row('地球の計算の標高', m(s.science))}${row('補った起伏', `${s.added >= 0 ? '+' : '−'}${m(Math.abs(s.added))}`)}${row('場所', `${Math.abs(p.lat).toFixed(4)}°${p.lat < 0 ? '南' : '北'}　${Math.abs(p.lon).toFixed(4)}°${p.lon < 0 ? '西' : '東'}`)}${row('地形の版', `${TERRAIN_VERSION}`)}${row('動作', `1秒に${Math.round(this.fps)}回・解像度 ${this.gl.getPixelRatio()}・三角形 ${this.gl.info.render.triangles.toLocaleString()}`)}</dl><p class="fine">地球の計算は約150 km ごとの値です。その間の丘や谷は、傾斜と岩石に合わせて補っています。</p></details>`);
  }
  get stats() { return { ...this.ground.stats, tris: this.gl.info.render.triangles, calls: this.gl.info.render.calls, fps: this.fps, started: this.started, high: this.high, dist: this.dist, swim: this.swim, act: this.act, air: this.air, animals: this.animals?.count ?? 0, height: this.radius - this.T.R }; }
  /** 自動確認用：動く物を止めて、同じ絵になるかを見る */
  freeze() { cancelAnimationFrame(this.raf); this.mixer?.stopAllAction(); this.mixer = null; }
  still() { this.draw(0); return this.gl.domElement.toDataURL('image/png'); }
  close() { this.host.moved(toGeo(this.dir)); this.closed = true; cancelAnimationFrame(this.raf); hideSheet(); this.off.forEach(f => f()); this.ground.dispose(); this.gl.dispose(); this.gl.forceContextLoss(); this.root.innerHTML = ''; }
}
export { MOVE };
