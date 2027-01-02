// 冒険：地球の好きな場所に主人公が降り立ち、歩く・走る・跳ぶ・泳ぐ。
// 地面は WorldTerrain（地球のデータ）、草木と動物はその場所の気候から決まる。
//
// 位置は地球の中心からの倍精度の値で持ち、描くときは主人公の足元を原点にする。GPU には大きな座標を渡さない（震えの防止）。
import { caravan } from './trade-ui';
import { leadsFor, legOf, seen, sideOf, veinAt } from './far';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { Vec3 } from '@et/sim/cubesphere';
import type { Earth } from '@et/earth/data';
import type { FaunaSource } from '@et/render/ground-fauna';
import { floraAt } from '@et/earth/flora';
import { MOVE, gaitFor } from '@et/game/movement';
import type { EarthGeo } from '../earth/geo-data';
import { WorldTerrain, TERRAIN_VERSION, type TerrainSource } from '../terrain/terrain';
import { faceToDir } from '@et/sim/cubesphere';
import { gentle, DRY, FLINT, GRASS, HERB, MAX_LEVEL, STONE, ashore, groundRadius } from '../terrain/node';
import { terrainOf } from '../terrain/world';
import { Ground, type Thing } from '../terrain/ground';
import { ITEMS, CATEGORIES, type Recipe } from '@et/game/data';
import { FURNACE_TOOLS } from './metals';
import { landKey, type WorldStore } from '../world/store';
import { DAY_MS, Nature, type Got, type Kind } from './nature';
import { GearRig } from '@et/game/gear';
import { guard, warmth, wear, wearSlot, BENCH_BOX, BENCH_NEAR, MANY, craftAtBench, pooled, TOOLS_TO_MAKE, suited, craft, hold, holdable, left, missing, recipeName, howToGet } from './craft';
import { Atlas } from '@et/game/atlas';
import { buildMesh } from '@et/game/structures';
import { CROPS, cropStage } from '@et/game/village';
import { cropMesh } from '@et/game/structures';
import { cabinMesh } from './cabin-view';
import { Blend } from './blend';
import { RAIN_COOL, Weather, type Sky } from './sky';
import { RainView } from './rain-view';
import { CAPTURE_LASSO_M, MAX_LED, PEN, TRAP_R, catchable, fodderDays, fodderOf, herdText, spOf, tameLabel } from './keep';
import { KeepView, penMesh } from './keep-view';
import { DEFAULT_VILLAGE_NAME, VILLAGE_R } from '@et/game/village';
import { Peoples } from '../world/peoples';
import { Guests, isGuest, type Town } from './guests';
import { GuestDesk } from './guest-ui';
import { quality } from './quality';
import { tidyAll, tidyStart } from './tidy';
import { loads } from './load-log';
import { qualityPanel, wireQuality, type Live } from './quality-ui';
import { fuse, fuseSkin, paint, wipe } from './fuse';
import { SEE_WORK, WorkView, type Craft as Toil, type Worker } from './work-view';
import { findsAt } from '../world/minerals';
import { FREE_ROOM, GATHER_R, MAX_RESIDENTS, VillageWork, WORKS, lootText, type Loot, type Spring, type Work } from './village';
import { skillOf } from '@et/game/people';
import { once, retry } from './hero';
import { noteOf, useText } from './uses';
import { seek, toSeek, type Spot as Sought } from './seek';
import { frameOf, Yard, cabinText, type Fold } from './yard';
import { isWater, CABIN_LOGS, CABIN_STAGES, HOUSE_KINDS, ROOF, HOUSES, isPen, roomOf, dayWarmth, hourAt, sunDir, type House, type HouseKind, Camp, FIRE_RECIPE, MAX_FUEL, SLOTS, WAYS, cookProblem, cookables, cookables1, resultOf, type Fire } from './camp';
import { comb, cross, dot, flat, unit } from '../terrain/vec';
import { toDir, toGeo, type GeoPos } from '../world/geo';
import { $, esc, sheet, hideSheet, toast } from '../shell/ui';
import { padState } from '../shell/pad';
import { FlowUi } from './flow-ui';
import { RiverDesk, canHtml } from './river-ui';
import { RiverView } from './river-view';
import { RiverWorks } from './river-works';
import { TimeFlow } from './time-flow';
import { foodKcal, greeting, moodIcon, topNeed, traitIcons, trustLabel } from '@et/game/people';
import { People, tipFor, type Folk, type Task } from './people';
import { type Goods, FolkView } from './folk-view';
import { Animals, SHADE_MAT, type One } from './animals';
import { strike, type Beast } from './beasts';
import { LOCK_KEEP, blowFor, butcher, hitChance, lockFor, pickUp, shootItem, throwItem, wearOut } from './hunt';
import { Edits, healed } from '../terrain/edit';
import { Earthworks } from './dig-view';
import { CARRY, weigh, Foreman, KINDS, cartOf, loadOf, type Order, type Tree } from './orders';
import { OrderDesk } from './order-ui';
import { AwayLife, chase } from './away';
import { StreamView } from './stream-view';
import { Soundscape, type Around as Heard } from '../sound/soundscape';
import { BUSES, LEVELS, type Bus } from '../sound/mixer';
import * as Voice from '../sound/voices';
import { bugIn, isFishItem, roomFor } from './fish';
import { FishView } from './fish-view';
import { Fishing } from './fishing';
import { Waterworks } from './waterworks';
import { likes, soilText, thirst, harvestOf } from './soil';
import { cropSuit, fertility, soilName } from './field';
import { Wild } from './wild';
import { clock as world } from '../world/clock';
import { LocalMap, OrderView } from './order-view';
import { frameAt } from './dig';
import { MATTER } from '../world/matter';
import { ORES, isEarthItem } from './dig-tools';
import { OreView, type Gem } from './ore-view';
import { ROCK_SHORT } from '../world/minerals';
import { WEAPONS, givable, isNew, nextWeapon, styleOf } from './weapons';
import { weaponShape } from './weapon-view';
import { bladeIn, chopOf, inventedIn, isInvented, read, LENGTHS, STUFF, type Design } from './invent';
import { builtShape, furnaceMesh, toolShape } from './invent-view';
import { PART_RECIPES, deeperBy, isBuilt, readBuild, type Build } from './parts';
import { Inventing } from './invent-ui';
import { LIMITS } from './dig';
import { WHEELS, WHEEL_D, blownBy, network, runAll, type Net } from './machines';
import { measure, siteFor } from './mill-site';
import { Siting, facing, type Site } from './siting';
import { AXIS, millMesh, postMesh, rodTo, turn, wheelMesh } from './mill-view';
import { Workshop } from './karakuri-ui';
import { Mills } from './mill-ui';
import { Steward } from './steward';
import { Sites } from './scout';
import { HallDesk } from './hall-ui';
import { hallMesh, stationMesh } from './hall-view';
import { STATIONS } from './goods';
import { stepsOf, type Plan } from './hall';
import './walk.css';

export interface Spot extends GeoPos { name?: string; facing?: number }
/** 沢ができる前に作った物の場所。そのまわりの地面と水は変えない（1度だけ調べて、記録に残す） */
function madeBefore(s: WorldStore): [number, number][] { const c = s.camp, o: [number, number][] = [...c.houses, ...c.fires, ...(c.village ? [c.village] : []), ...s.orders].map(p => [p.lat, p.lon]); for (const l of s.land.keys()) { const [f, x, y] = l.slice(3).split('/').map(Number), M = 2 ** MAX_LEVEL, g = toGeo(faceToDir(f, -1 + (x + 0.5) * 2 / M, -1 + (y + 0.5) * 2 / M)); o.push([g.lat, g.lon]); } for (const f of s.folk) if (f.p.role !== 'wild') o.push([f.homeLat, f.homeLon]); return [...new Map(o.map(p => [p.map(v => v.toFixed(5)).join(), p])).values()].slice(0, 400); }
/** 湖を入れる前に建てた家が湖の中になるときは、そこを島として残す */
function islands(t: { T: WorldTerrain; src: TerrainSource }, at: Vec3[]) { t.T.keep = []; t.T.keep = t.src.keep = at.filter(d => t.T.sample(d).kind === 'lake'); t.T.lattice.clear(); }
const GREY = new THREE.Color(), RAIN_LOW = new THREE.Color('#aebccb'), RAIN_TOP = new THREE.Color('#7f91a8');
const NOON_LOW = new THREE.Color('#c4e0f7'), NOON_TOP = new THREE.Color('#3f86d8'), NOON_SKY = new THREE.Color('#cfe6ff'), DUSK = new THREE.Color('#f3a06c');
const TALL = 1.6, HIGH = 5000, PITCH = 0.42, JUMP = 6.6, FALL = 22; // 高さ約1 m、0.6秒
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
export interface WalkHost { store: WorldStore; fauna(): Promise<FaunaSource | null>; met(id: string): void; leave(): void; moved(p: GeoPos): void; /** 世界地図に今いる所を描く */ map(c: HTMLCanvasElement, here: GeoPos): void; /** 行った所の一覧 */ trail(here: GeoPos): void }

/** 主人公：探検家C。土地を移っても、同じ物を使い回す */
const readHero = once(() => retry(() => new GLTFLoader().loadAsync(new URL('./play/atlas/models/HERO_C_primitive.glb', location.href).href)));
/** 地球の計算を待つ間に、主人公の形を先に受け取っておく */ export const warmUp = () => void readHero().catch(() => {});
/** 仲間が持ったときの戦い方の説明 */
const armText = (i: string) => { const s = styleOf(i); return s.close ? `相手に近づいて戦う：強さ${Math.round(s.power[0])}〜${Math.round(s.power[1])}` : `${s.range} m まで離れて戦う：強さ${Math.round(s.power[0])}〜${Math.round(s.power[1])}。狩りの仕事にも使う`; };
/** 運んでいる物のうち、いちばん重い物の形 */
const goodsOf = (bag: readonly (readonly [string, number])[]): Goods => { const l = bag.filter(([i]) => weigh(i) > 0).sort((a, b) => weigh(b[0]) * b[1] - weigh(a[0]) * a[1])[0]?.[0]; return !l ? 'sack' : l === 'log' || l === 'log_short' ? 'log' : l === 'board' ? 'board' : weigh(l) === 1 ? 'stone' : 'sack'; };
/** まとめて描く建物 */ const ROWS = new Set<HouseKind>(['fence', 'shelter', 'storage', 'bed', 'workbench']);
/** 小屋の枝：元の形は外へ開いているので、屋根に沿わせる */ const lean = (o: THREE.Object3D) => { for (const c of o.children.slice(1, 10)) c.rotation.set(-c.rotation.x, 0, -c.rotation.z); };
export class Walk {
  private stand: THREE.Mesh | null = null;
  readonly T: WorldTerrain; readonly ground: Ground;
  /** 立っている向き（地球の中心から）、カメラの向く方角、主人公の向く方角 */ dir: Vec3; look: Vec3; face: Vec3;
  private pitch = PITCH; private near = 6.5; private dist = 6.5; private high = false; private radius: number; private swim = false;
  /** 地面からの高さと、上向きの速さ（ジャンプ中） */ private air = 0; private rise = 0; private jumping = false;
  private scene = new THREE.Scene(); private cam = new THREE.PerspectiveCamera(58, 1, 0.6, 400000); private gl: THREE.WebGLRenderer;
  private sun = new THREE.DirectionalLight('#fff1d6', 2.3); private sky = new THREE.HemisphereLight('#cfe6ff', '#8a8468', 1.7); private dome: THREE.Mesh; private fog = new THREE.Fog('#c4e0f7', 1000, 60000);
  private hero = new THREE.Group(); private shade: THREE.Mesh; private pin: THREE.Mesh; private mixer: THREE.AnimationMixer | null = null; private acts: Record<string, THREE.AnimationAction> = {}; private blend = new Blend(this.acts);
  private animals: Animals | null = null; private nature: Nature; private target: { t: Thing; k: Kind; pick: boolean; fell: boolean } | null = null; private mark: THREE.Mesh; private busy = 0; private dressed = 0;
  private models = new Atlas('./play/atlas/'); private modelsReady: Promise<unknown> | null = null; private hand: THREE.Object3D | null = null; private tool: { id: string; obj: THREE.Group } | null = null; private falling: { m: THREE.Mesh; at: Vec3; q: THREE.Quaternion; axis: THREE.Vector3; t: number }[] = []; private heroReady = false;
  readonly works: Earthworks; readonly foreman: Foreman; readonly desk: OrderDesk; private marks: OrderView; private shores = new Map<string, Vec3 | null>();
  readonly weather: Weather; sky2: Sky = 'clear'; private gloom = 0; private rain = new RainView();
  pets: KeepView | null = null; private fold: House | null = null; private snare: House | null = null; private rope: (One & { b: Beast }) | null = null; private keptAt = -99;
  yard!: Yard; hamlet!: VillageWork; private prey = new Map<string, string>(); readonly away: AwayLife; private wild: Wild; private siting: Siting; private pale = false; /** 住民のお知らせは、1分に1回まで */ private toldAt = 0; private beds = ''; private plot: House | null = null; private box: House | null = null; private site: House | null = null; private grewAt = -9;
  readonly camp: Camp; /** 体力 0〜100 */ get hp() { return this.camp.body.hp; } set hp(v: number) { this.camp.body.hp = v; }
  readonly lodes: OreView; private gem: Gem | null = null; readonly idea: Inventing; private oven: House | null = null; private engine: House | null = null; readonly mills: Mills; readonly shopfloor: Workshop; readonly steward: Steward; readonly sites: Sites; readonly halls: HallDesk; private post: House | null = null; private hallNow: House | null = null; private net: Net | null = null; private rods = new Map<number, { m: THREE.Mesh; a: Vec3; b: Vec3 }>(); private wheelR = new Map<number, number>(); private ranAt = 0;
  private hearth: Fire | null = null; private hearths = new Map<number, { obj: THREE.Group; at: Vec3 }>(); private glow = new THREE.PointLight('#ff9a3c', 0, 14, 1.6); private told1 = new Set<string>();
  readonly people: People; readonly guests: Guests; private hosting: GuestDesk; private readonly labor = new WorkView(); /** 主人公の手仕事 */ private handy: { craft: Toil; desk: number | null; until: number } | null = null; private crowd: FolkView; private mate: Folk | null = null;
  private asleep = false; private rig: GearRig | null = null; private built = new Map<number, { obj: THREE.Group; at: Vec3; look: string; /** 柵：まとめて描くので、自分の形は持たない */ row?: boolean }>(); private stars: THREE.Points; private light = 1;
  private hurtAt = -99; private crouch = false; private foe: (One & { b: Beast }) | null = null; private carcass: (One & { b: Beast }) | null = null; private near2: { item: string; lat: number; lon: number } | null = null; private flying: { obj: THREE.Object3D; from: Vec3; to: Vec3; t: number; dur: number; done: () => void }[] = []; private lying = new Map<string, { obj: THREE.Group; at: Vec3 }>(); private down = false; /** 降りた・目を覚ました時刻。10秒は襲われない */ private wokeAt = 0;
  private keys = new Set<string>(); private stick: { id: number; x: number; y: number; dx: number; dy: number } | null = null; private fingers = new Map<number, { x: number; y: number; sx: number; sy: number }>(); private padRun = false;
  readonly waters: Waterworks; readonly fishing: Fishing; private moved = 0; private lean = 0; readonly streams: StreamView; readonly sound = new Soundscape(); private heard: Heard | null = null; private heardAt = -9; private stood: Vec3 | null = null; private wasIn = false; private coastAt = -99; private coast: { sea: { at: Vec3 } | null; lake: { at: Vec3 }[] } = { sea: null, lake: [] };
  /** 人工河川 */ readonly rivers: RiverWorks; private riverView: RiverView; readonly riverDesk: RiverDesk; private poolAt = -99; private poolOld = false;
  /** 時間の操作 */ flow!: TimeFlow; private times!: FlowUi; private blank = false;
  private raf = 0; private last = 0; private frames = 0; private off: (() => void)[] = []; started = false; private closed = false; private clock = 0; private saveAt = 0;
  fps = 0; /** 画質（計測と確認用） */ readonly quality = quality;

  constructor(private root: HTMLElement, private earth: Earth, g: EarthGeo, readonly spot: Spot, private host: WalkHost) {
    root.innerHTML = `<canvas aria-label="主人公が見ている景色"></canvas><button class="chip left" data-a="back">地球へ</button><button class="chip" data-a="high">上から見る</button><p class="chip padonly" data-key="＋">メニュー</p><p class="chip padonly low" data-key="B">地面に戻る</p><button class="where" data-a="info" data-key="−"></button><button class="chip bag" data-a="bag">持ち物</button><button class="chip town" data-a="town" hidden>集落</button><button class="chip time" data-a="time">⏱ 時間</button><div class="acts"><button class="act hit" data-a="hit" data-key="Y" hidden></button><button class="act" data-a="cut" hidden></button><button class="act" data-a="pick" hidden></button><button class="act" data-a="lasso" hidden></button><button class="act" data-a="pen" hidden></button><button class="act" data-a="trap" hidden></button><button class="act" data-a="chat" hidden></button><button class="act" data-a="farm" hidden></button><button class="act" data-a="store" hidden></button><button class="act" data-a="bench" hidden></button><button class="act" data-a="kiln" hidden></button><button class="act" data-a="mill" hidden></button><button class="act" data-a="stack" hidden></button><button class="act" data-a="station" hidden></button><button class="act" data-a="hall" hidden></button><button class="act" data-a="hallstop" hidden></button><button class="act" data-a="hallback" hidden></button><button class="act" data-a="hallturn" hidden></button><button class="act" data-a="hallput" hidden></button><button class="act" data-a="cook" hidden></button><button class="act" data-a="fire" hidden></button><button class="act" data-a="fill" hidden></button><button class="act" data-a="drink" hidden></button><button class="act" data-a="sleep" hidden></button><div class="trio"><button class="act" data-a="digend" hidden></button><button class="act" data-a="canal" hidden></button><button class="act" data-a="level" hidden></button><button class="act" data-a="pile" hidden></button><button class="act" data-a="dig" hidden></button></div><button class="act" data-a="bait" hidden></button><button class="act" data-a="reel" hidden></button><button class="act" data-a="cast" hidden></button><button class="act" data-a="strike" hidden></button><button class="act" data-a="fell" hidden></button><button class="act" data-a="act" hidden></button></div><button class="swap" data-a="swap" data-key="◀▶" hidden></button><button class="jump" data-a="jump" data-key="X">ジャンプ</button><button class="sneak" data-a="sneak" data-key="L" aria-pressed="false">しゃがむ</button><div class="vitals"><div role="img" class="hp"><span>❤️</span><div><i></i></div></div><div role="img" class="food"><span>🍖</span><div><i></i></div></div><div role="img" class="water"><span>💧</span><div><i></i></div></div><div role="img" class="tired" hidden><span>😪</span><div><i></i></div></div><p class="temp" hidden></p></div><div class="foe" hidden><b></b><div><i></i></div></div><div class="reel" role="status" hidden><b></b><div><i></i></div></div><div class="pain"></div><div class="dream" hidden><b></b><button class="go" data-a="wake" data-key="A">起きる</button></div><div class="stick" hidden><i></i></div><div class="seek" hidden><div><b></b><p><i aria-hidden="true">⬆️</i><span></span></p></div><button data-a="unseek" aria-label="探すのをやめる">×</button></div><div class="jobbar" role="status" hidden><div><b></b><p><i></i></p></div><button data-a="jobstop">やめる</button></div><p class="tip">左をなぞると歩き、右をなぞると見回せます</p><div class="cover" role="status">降りています…</div>`;
    const t = terrainOf(earth, g), old = host.store.camp; this.T = t.T; const E = this.T.edit = new Edits([...host.store.land.values()].map(l => ({ key: landKey(l), cells: l.cells, old: l.old, heal: healed(((host.store.camp.clock?.hold ?? world.now() + (host.store.camp.clock?.skew ?? 0)) - l.updatedAt) / DAY_MS) }))); islands(t, [...old.houses, ...(old.village ? [old.village] : [])].map(p => toDir(p) as Vec3)); const stay = host.store.stay ?? madeBefore(host.store); if (!host.store.stay) void host.store.change(h => { h.stay = stay; return []; }).catch(this.oops); t.src.hold = stay.map(([lat, lon]) => toDir({ lat, lon }) as Vec3); this.T.streams?.setHold(t.src.hold); this.streams = new StreamView(this.T);
    tidyStart(); this.gl = new THREE.WebGLRenderer({ canvas: $<HTMLCanvasElement>('canvas', root), antialias: true, powerPreference: 'high-performance' });
    this.gl.setPixelRatio(quality.look.ratio);
    this.ground = new Ground(this.T, t.src, { tempC: earth.f.tempC, precipMm: earth.f.precipMm }, m => { if (!this.started) this.fail(m); });
    this.camp = new Camp(host.store); this.yard = new Yard(() => this.camp.houses, this.T.R); this.works = new Earthworks({ T: this.T, E, scene: this.scene, ground: this.ground, camp: this.camp, store: host.store, yard: this.yard, climate: { tempC: earth.f.tempC, precipMm: earth.f.precipMm }, geo: g, root, me: () => ({ dir: this.dir, look: this.look, face: this.face, radius: this.radius }), free: () => this.free() && !this.jumping, act: (sec, tool) => this.toil(sec, tool), changed: () => { this.showTool(); this.arms(); for (const [k, v] of this.lying) { this.scene.remove(v.obj); this.lying.delete(k); } this.layThrown(); }, closed: () => this.closed, oops: this.oops, moved: l => { this.waters.changed(this.dir, l); this.shores.clear(); this.lodes.stale(); }, route: (end, w) => this.waters.route(end, w), rivers: () => this.riverDesk.open() }); this.scene.add(this.glow);
    const dryC = (d: Vec3) => earth.f.tempC[this.cellOf(d)] - 0.0065 * Math.max(0, this.T.sample(d).height);
    this.rivers = new RiverWorks({ T: this.T, D: this.works.D, store: host.store, camp: this.camp, sky: { tempC: dryC, mm: d => earth.f.precipMm[this.cellOf(d)] }, commit: (w, live) => this.works.commit(() => [], w, (_, __, l) => live?.(l)), say: t => this.tell(t), oops: this.oops, changed: () => { this.poolOld = true; this.shores.clear(); } }); this.riverView = new RiverView(this.T, this.rivers.R); this.scene.add(this.riverView.group);
    this.waters = new Waterworks({ river: d => this.rivers.moisture(d), T: this.T, E, D: this.works.D, store: host.store, camp: this.camp, now: () => this.camp.now(), tempC: () => this.env().tempC, raining: () => this.sky2 === 'rain', climate: d => { const h = Math.max(0, this.T.sample(d).height); return { tempC: earth.f.tempC[this.cellOf(d)] - 0.0065 * h, height: h }; }, oops: this.oops }); this.scene.add(this.waters.view.group);
    const N = this.nature = new Nature(this.T, earth, host.store, () => this.camp.now());
    this.ground.dress = (id, grove, center, shape, r) => { const k = N.kindOf(id, grove, center, shape, r); if (!k) return null; if (N.felled(id)) return { can: false, stump: true }; const can = N.ready(id, k) || N.fellable(id, shape); return !can && shape > 6 && shape !== 9 ? null : { can, leaf: k.plant?.colors.leaf, fruit: N.fruiting(id, k) ? k.plant!.colors.fruit : null }; };
    this.dir = ashore(this.T, toDir(spot)); const north = flat(Math.abs(this.dir[1]) < 0.9999 ? [0, 1, 0] : [0, 0, -1], this.dir), east = cross(north, this.dir), a = (spot.facing ?? 0) * Math.PI / 180;
    this.camp.begin(toGeo(this.dir).lon);
    this.look = unit(comb([north, Math.cos(a)], [east, Math.sin(a)])); this.face = this.look; this.radius = groundRadius(this.T, this.dir).r;
    // 星：地球のまわりの決まった向き。夜だけ見える
    const sp = new Float32Array(500 * 3); for (let k = 0; k < 500; k++) { const y = 2 * ((k * 0.618034) % 1) - 1, a = k * 2.39996 + Math.sin(k * 12.9) * 0.7, q = Math.sqrt(1 - y * y); sp[k * 3] = Math.cos(a) * q; sp[k * 3 + 1] = y; sp[k * 3 + 2] = Math.sin(a) * q; }
    this.stars = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(sp, 3)), new THREE.PointsMaterial({ color: '#ffffff', size: 2.2, sizeAttenuation: false, transparent: true, depthWrite: false, fog: false })); this.stars.frustumCulled = false; this.stars.renderOrder = -0.5;
    this.fishing = new Fishing({ T: this.T, store: host.store, root, sound: this.sound, me: () => ({ dir: this.dir, look: this.look, radius: this.radius }), free: () => this.free(), crouch: () => this.crouch, night: () => clamp(0.5 - this.sunUp() * 4, 0, 1), min: () => this.fishMin(), clock: () => this.clock, swing: (sec, to) => { this.face = flat(comb([to, 1], [this.dir, -1]), this.dir); this.swing(sec); }, showTool: () => this.showTool(), oops: e => this.oops(e), closed: () => this.closed }); this.fishing.sting = (n, who) => this.hurt(n, `${who}のとげ`);
    this.lodes = new OreView(this.T, () => g.ores, N); this.scene.add(this.lodes.group);
    this.hamlet = new VillageWork(this.camp, this.nature, this.T.R);
    this.weather = new Weather(earth.f.precipMm, earth.head.seed); this.sky2 = this.skyNow(); this.gloom = this.sky2 === 'clear' ? 0 : 1;
    this.people = new People(this.T, host.store, Math.random, d => earth.f.tempC[this.cellOf(d)] - 0.0065 * Math.max(0, this.T.sample(d).height)); this.people.route = (a, b, stop) => this.yard.route(a, b, stop); this.crowd = new FolkView(this.T, id => isBuilt(id) ? this.shape(id) : this.gripped(id)); this.crowd.mark = f => { if (isGuest(f.key) && f.p.role === 'wild') { const t = this.guests?.trip(f); return { icon: t?.wish && f.p.life?.aim === 'home' ? '💭' : '🎒', load: t?.state === 'here' ? 0 : 0.6 }; } const o = this.foreman.held(f); return { icon: o ? KINDS[o.kind].icon : '', load: o ? Math.min(1, Math.max(loadOf(f.p) / CARRY, o.kind === 'run' ? f.p.bag.reduce((a, [i, n]) => a + (['food', 'dish'].includes(ITEMS[i]?.category) ? n / 30 : 0), 0) : 0)) : 0, goods: goodsOf(f.p.bag), cart: o ? cartOf(f.p) : null }; };
    this.foreman = new Foreman({ river: this.rivers, food: () => this.hamlet.days(this.people.residents.length), seeds: i => this.hamlet.seeds(i), D: this.works.D, R: this.T.R, houses: () => this.camp.houses, nature: N, clock: () => this.away?.clock ?? this.clock, now: () => this.camp.now(), trees: (inside, at) => this.treesIn(inside, at), fruit: d => this.fruitNear(d), water: d => this.waterNear(d), banks: d => this.waters.banks(d), worms: d => { const c = this.cellOf(d), t = earth.f.tempC[c] - 0.0065 * Math.max(0, this.T.sample(d).height); return earth.f.precipMm[c] >= 300 && t > 2 && t < 34; }, commit: (m, w, l) => this.works.commit(m, w, l), snap: () => this.people.snap(), folk: () => this.people.all, orders: () => host.store.orders, say: t => this.tell(t), discover: (id, at) => host.store.discover(id, 'got', at), toppled: t => { if (this.closed) return; if (this.away.busy) { this.pale = true; return; } const x = this.ground.trunks.find(q => q.id === t.id); if (x && this.apart(t.at, this.dir) < 200) this.topple(x); this.ground.redress(); }, picked: () => { if (this.away.busy) this.pale = true; else if (!this.closed) this.ground.redress(); }, freed: f => this.unhire(f), oops: this.oops,
      group: id => this.guests?.group(id) ?? null, leads: () => host.store.leads, leg: (c, leg, reach) => legOf(this.T, c, leg, reach), seen: (c, way, who) => seen(g.ores, this.T.R, c, way, this.camp.now(), who), vein: (i, d, not) => veinAt(this.works.D, g.ores, host.store.leads, i, d, not, (q, r) => this.camp.houses.some(h => this.apart(toDir(h) as Vec3, q) < r + HOUSES[h.kind].w / 2 + 1)), gem: (i, d) => { const x = MATTER[i]?.kind === 'ore' ? this.lodes.seek(d, i, 130) : null; return x ? { id: x.gem.id, item: i, k: x.gem.kind, at: x.gem.d } : null; },
      place: f => ({ furnace: true, brick: !!f.stage, wind: blownBy(this.camp.houses, f, this.T.R) }), hall: { owed: h => this.camp.owed(h), upTo: h => this.camp.upTo(h), rise: (l, id) => this.camp.rise(l, id) }, flow: d => this.sites.flow(d), site: o => { const f = this.foreman?.frame(o) ?? null, d = toDir(o) as Vec3; if (o.item === 'waterwheel') return this.camp.houses.some(h => h.kind === 'waterwheel' && this.apart(toDir(h) as Vec3, d) < 3) ? 'ほかの水車に近すぎます' : this.sites.flow(d) ? null : '流れのある水がありません'; return this.siteProblem(o.item as HouseKind, d, f ? comb([f.z, -1]) : this.look, true, true); }, learned: (_, out) => { for (const i of Object.keys(out)) if (ITEMS[i]?.atlasId) void host.store.discover(ITEMS[i].atlasId, 'made', null).then(n => { if (n) this.tell(`新しい発見：${ITEMS[i].name}`); }).catch(this.oops); } });
    this.wild = new Wild(this.T, { tempC: earth.f.tempC, precipMm: earth.f.precipMm }, N); this.siting = new Siting({ T: this.T, camp: this.camp, yard: this.yard, wild: this.wild, nature: N, center: () => this.center() });
    this.away = new AwayLife({ manage: () => this.steward.tick(), R: this.T.R, store: host.store, camp: this.camp, people: this.people, foreman: this.foreman, hamlet: this.hamlet, nature: N, me: () => this.dir, clock: () => this.clock, around: (d, r) => this.wild.around(d, r), settled: async () => { await this.works.settled(); await host.store.settled(); }, suit: (o, k) => this.suit(o, k).suit, wet: () => this.wetTown(), site: (k, who) => { const s = this.findSite(k, who); if (s) this.siting.hold(s.d, who); return s; }, game: d => this.animals && this.animals.census(d, 200).map(x => x.sp).filter(q => q.huntable && q.temperament === 'shy' && q.massKg >= 1 && q.massKg <= 300), rain: (d, min) => this.weather.wet(this.cellOf(d), min), tend: () => { this.grow(); if (this.animals) for (const t of this.camp.keepAll(h => this.animals!.census(this.yard.frame(h).d, TRAP_R), true).trap) { this.animals.take(t.w.key); this.away.note(`🪤 わなに${t.w.sp.name}がかかりました`); } }, ready: () => !!this.animals || this.clock > 15, shown: () => { this.pale = true; }, told: q => { if (this.closed) return; if (q.report?.offline && this.free()) this.desk.report(q); else toast('📜 留守の間の報告があります（「集落」で見られます）'); }, oops: this.oops });
    { const memo = new Map<string, number>(), L = { tempC: earth.f.tempC, precipMm: earth.f.precipMm }; this.camp.soil = o => { const k = `${o.lat},${o.lon}`; let v = memo.get(k); if (v === undefined) { if (memo.size > 400) memo.clear(); memo.set(k, v = fertility(this.T, L, toDir(o) as Vec3)); } return v; }; }
    this.camp.R = this.T.R; this.halls = new HallDesk({ store: host.store, machine: d => this.shopfloor.show(d), hire: id => this.desk.hire(id), order: i => this.desk.ask(null, 'make', i), busy: id => this.foreman.active.some(o => o.item === 'hall' && o.from === id), camp: this.camp, scene: this.scene, bag: () => host.store.bag, free: () => this.free(), closed: () => this.closed, changed: () => { this.showTool(); this.arms(); this.ground.redress(); }, oops: this.oops, act: (n, s, craft, desk) => new Promise(ok => { this.handy = craft ? { craft: craft as Toil, desk: desk ?? null, until: this.clock + s } : null; this.pose(n, s); setTimeout(ok, s * 1000); }), basis: (d, rot) => { const f = frameOf({ ...toGeo(d), rot }); return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(...f.x), new THREE.Vector3(...f.d), new THREE.Vector3(...f.z))); },
      spot: (w, d, turn) => { const at = unit(comb([this.dir, 1], [this.look, (Math.hypot(w, d) / 2 + 1.6) / this.T.R])), rot = this.facing(at, this.look) + turn, g = this.hallSite(at, rot, w, d); return { d: at, r: g.r, at: toGeo(at), rot: ((rot % 360) + 360) % 360, why: g.why, slope: g.slope }; },
      level: async (w, d, turn) => { const at = unit(comb([this.dir, 1], [this.look, (Math.hypot(w, d) / 2 + 1.6) / this.T.R])), rot = this.facing(at, this.look) + turn, f = frameOf({ ...toGeo(at), rot }); await this.works.foundation('hall', at, comb([f.z, -1]), { w, d }); const g = this.hallSite(at, rot, w, d); return g.why ?? (g.rise > 0.35 ? '坂をならすには、土が足りません。掘り棒かシャベルを持って「⛰️ 整地」で、広く平らにしてください' : null); },
      boxes: o => this.camp.houses.filter(b => b.kind === 'storage' && this.apart(this.yard.frame(b).d, this.yard.frame(o).d) < BENCH_BOX), pool: o => pooled(host.store.bag, this.camp.houses.filter(b => b.kind === 'storage' && this.apart(this.yard.frame(b).d, this.yard.frame(o).d) < BENCH_BOX)), craft: async (g, ids, n) => (await craftAtBench(this.camp, host.store, g as unknown as Recipe, ids, n)).n, missing: (have, need, tools) => missing(have, { need, tools } as unknown as Recipe) as string[], toolName: t => ITEMS[t].name });
    this.sites = new Sites({ T: this.T, houses: () => this.camp.houses, center: () => this.center(), problem: (k, at, face) => this.siteProblem(k, at, face, true, true), rot: (at, face) => this.facing(at, face), now: () => this.camp.now(), land: () => host.store.land.size });
    this.steward = new Steward({ store: host.store, foreman: this.foreman, hamlet: this.hamlet, people: this.people, now: () => this.camp.now(), grove: d => this.grove(d), suit: (h, k) => this.suit(h, k).suit, field: (h, k) => { const c = this.center() ?? this.dir, o = h ?? { lat: toGeo(c).lat, lon: toGeo(c).lon } as House; return { ...this.suit(o, k), soil: this.camp.soil(o) }; }, wild: () => { const c = this.center(), o = new Set<string>(); if (c) for (const s of this.springs(GATHER_R, c)) for (const q of s.k.parts) o.add(q.item); return o; }, shore: () => { const c = this.center(); return c && this.waterNear(c); }, wet: () => this.wetTown(), sites: { furnace: () => { const s = this.findSite('furnace'); return s && { ...s.at, rot: s.rot }; }, bench: () => { const s = this.findSite('workbench'); return s && { ...s.at, rot: s.rot }; }, cabin: () => { const s = this.findSite('cabin'); return s && { ...s.at, rot: s.rot }; }, wheel: () => this.sites.wheel(), mill: m => this.sites.mill(m), cogs: (o, m) => this.sites.cogs(o, m) }, oops: this.oops });
    const FIND: Record<string, string[]> = { M00004: ['copper_ore', 'copper_sulfide'], M00005: ['placer_ore'], M00006: ['rock_salt'], M00007: ['bauxite'], M00008: ['iron_ore'] };
    this.guests = new Guests({ moist: d => earth.f.precipMm[this.cellOf(d)] > 200, R: this.T.R, store: host.store, people: this.people, peoples: new Peoples({ at: d => { const s = this.T.plain(d, 900, false); return { land: s.kind !== 'sea' && s.kind !== 'lake' && s.height > 0, height: s.height, bank: s.bank }; }, env: d => { const c = this.cellOf(d), v = earth.env(c); return { ...v, tempC: earth.f.tempC[c] - 0.0065 * Math.max(0, this.T.plain(d, 900, false).height) }; }, found: d => findsAt(g, this.cellOf(d)).filter(x => x.how !== 'deep').flatMap(x => FIND[x.id] ?? []) }, this.T.R), center: () => this.center(), me: () => this.flow?.mode === 'skip' ? comb([this.dir, -1]) : this.dir, now: () => this.camp.now(), day: () => this.today(), town: () => this.townNow(), beds: () => this.freeBeds(),
      spot: i => { const c = this.center() ?? this.dir, f = this.hamlet.fire(), o = f ? toDir(f) as Vec3 : c, n = flat([0.3, 1, 0.2], o), a = i * 2.4 + 0.7, r = f ? 2.7 : 4.5; return unit(comb([o, 1], [n, Math.cos(a) * r / this.T.R], [cross(n, o), Math.sin(a) * r / this.T.R])); }, stand: d => { const q = groundRadius(this.T, d); return q.water === null && q.slope < 0.6 && this.yard.push(d, 0.3, false) === d; }, tell: t => { if (this.flow?.mode === 'skip') { if (!t.includes('来ています')) this.flow.note(t); } else this.tell(t); }, meal: () => this.hamlet.meal(), joined: f => { f.p.auto = true; this.beds = ''; this.housing(); void this.people.save(true).catch(this.oops); }, oops: this.oops });
    this.hosting = new GuestDesk({ G: this.guests, T: this.T, bag: () => host.store.bag, keep: () => [host.store.held ?? '', ...Object.values(host.store.gear)], center: () => this.center(), town: () => this.townNow(), mates: () => this.people.mates.length < 4, closed: () => this.closed, free: () => this.free(), food: f => this.openTalk('', true, f), talk: (f, say) => this.openTalk(say, false, f), chat: async f => await this.people.talk(f, this.today()) ? tipFor(f.p, this.today()) : '今日はもう、たくさん話したね。また明日', work: f => this.pickWork(f), back: () => this.openTown(), me: () => this.dir, lead: f => this.lead(f), caravan: id => { const g = this.guests.group(id), c = this.center(); if (!g || !c) return; caravan({ foreman: this.foreman, houses: () => this.camp.houses, crew: () => this.desk.crew(), partner: i => host.store.partners.find(p => p.id === i), now: () => this.camp.now(), km: x => this.guests.km(x.d, c), side: x => this.guests.side(c, x.d), foot: x => this.guests.foot(x.d, c), assign: async (f, id, i) => { const o = this.foreman.list.find(x => x.id === id); if (o) await this.hire(f, o, i); }, closed: () => this.closed, back: () => this.hosting.open(), oops: this.oops }, g); }, changed: () => { this.showTool(); this.arms(); this.beds = ''; this.housing(); }, oops: this.oops });
    this.riverDesk = new RiverDesk({ T: this.T, W: this.rivers, foreman: this.foreman, houses: () => this.camp.houses, me: () => ({ dir: this.dir, look: this.look }), center: () => { const c = this.center(); return c && this.apart(c, this.dir) < 2500 ? c : null; }, crew: () => this.desk.crew(), bag: () => host.store.bag, free: () => this.free() || this.watching(), closed: () => this.closed, oops: this.oops, town: () => this.openTown(), assign: async (f, id, i) => { const o = this.foreman.list.find(x => x.id === id); if (o) await this.hire(f, o, i); }, dig: (p, done) => this.works.river(p, done),
      ghost: (d, at) => { this.riverView.plan(d, comb([this.dir, this.radius])); this.works.view = d && at ? { at, r: groundRadius(this.T, at).r, size: 26 } : null; } });
    this.desk = new OrderDesk({ rivers: () => this.riverDesk.open(), leads: () => host.store.leads, leadOf: i => { const c = this.center() ?? this.dir, q = leadsFor(host.store.leads, i, c, this.T.R)[0]; return q ? { ...q, side: sideOf(c, toDir(q.x) as Vec3) } : null; }, leat: () => void this.riverDesk.plan('wheel').catch(this.oops), guests: this.hosting, steward: this.steward, site: (k, at, face) => this.siteProblem(k, at, face, true, true), wheel: d => { let b: ReturnType<typeof measure> = null; for (const r of [0, 1.5, 3, 4.5, 6]) for (let k = 0; k < (r ? 12 : 1); k++) { const n = flat(this.look, d), e = cross(n, d), a = k * Math.PI / 6, p = measure(this.T, unit(comb([d, 1], [n, Math.cos(a) * r / this.T.R], [e, Math.sin(a) * r / this.T.R]))); if (p && p.watts > (b?.watts ?? 0) * 1.03) b = p; } return b && { ...toGeo(b.at), rot: this.facing(b.at, comb([b.dir, -1])), at: b.at, watts: b.watts, rpm: b.rpm, part: this.rivers.part(b.at), name: WHEELS[b.kind].name }; }, hall: (at, rot, w, d) => { const s = this.hallSite(at, rot, w, d, true); return s.why ?? (s.rise > 0.35 ? '坂が急です。先に「整地」を頼んで、平らにしましょう' : null); }, away: this.away, T: this.T, ground: this.ground, store: host.store, camp: this.camp, people: this.people, foreman: this.foreman, works: this.works, hamlet: this.hamlet, me: () => ({ dir: this.dir, look: this.look }), free: () => this.free() || this.watching(), closed: () => this.closed, clock: () => this.clock, oops: this.oops, changed: () => { this.showTool(); this.arms(); }, assign: (f, o, i) => this.hire(f, o, i), talk: f => this.openTalk('', false, f), pickWork: f => this.pickWork(f), housing: () => this.housing(), rot: (at, face) => this.facing(at, comb([face, -1])), follow: f => this.unhire(f), route: (end, w) => this.waters.route(end, w) }); this.idea = new Inventing({ store: host.store, camp: this.camp, free: () => this.free(), closed: () => this.closed, boxes: () => this.storesNear(), furnace: () => this.near3('furnace', 3.2), wind: o => blownBy(this.camp.houses, o, this.T.R), draw: (c, d) => this.sketch(c, d), act: async (n, sec) => { const o = this.near3('furnace', 3.2); if (o) { this.handy = { craft: n === 'Swing' ? 'clang' : 'kiln', desk: o.id, until: this.clock + sec }; if (n !== 'Swing') this.labor.hot.set(o.id, this.clock + 20); } this.pose(n, sec); await this.wait(sec); this.busy = 0; }, changed: () => { this.showTool(); this.arms(); this.deeper(); }, oops: this.oops }); this.shopfloor = new Workshop({ store: host.store, camp: this.camp, R: this.T.R, bag: () => host.store.bag, free: () => this.free(), closed: () => this.closed, changed: () => { this.showTool(); this.arms(); this.net = null; }, oops: this.oops }); this.mills = new Mills({ part: h => this.rivers.part(toDir(h) as Vec3), leat: () => void this.riverDesk.plan('wheel').catch(this.oops), workshop: id => this.shopfloor.begin(id), camp: this.camp, R: this.T.R, bag: () => host.store.bag, free: () => this.free(), closed: () => this.closed, changed: () => { this.showTool(); this.arms(); this.net = null; }, oops: this.oops }); this.deeper(); this.marks = new OrderView(this.T, this.foreman); this.people.around(this.dir); this.people.first(this.dir, this.look); this.people.gather(this.dir, this.look);
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { up: { value: new THREE.Vector3() }, low: { value: new THREE.Color('#c4e0f7') }, top: { value: new THREE.Color('#3f86d8') } }, vertexShader: 'varying vec3 p; void main(){ p=position; gl_Position=(projectionMatrix*vec4(mat3(viewMatrix)*position*10.,1.)).xyww; }', fragmentShader: 'uniform vec3 up,low,top; varying vec3 p; void main(){ gl_FragColor=vec4(mix(low,top,smoothstep(0.,.75,dot(normalize(p),up))),1.);\n#include <colorspace_fragment>\n}' }));
    this.dome.frustumCulled = false; this.dome.renderOrder = 50; // 地面や木を描いたあとに、空いている所だけを塗る
    this.shade = new THREE.Mesh(new THREE.CircleGeometry(0.42, 20), new THREE.MeshBasicMaterial({ color: '#0a1230', transparent: true, opacity: 0.28, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -20, polygonOffsetUnits: -200 }));
    this.pin = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.6, 8).rotateX(Math.PI).translate(0, 0.8, 0), new THREE.MeshBasicMaterial({ color: '#ffd34a', depthTest: false, transparent: true, fog: false })); this.pin.renderOrder = 5;
    this.mark = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.22, 4).rotateX(Math.PI), new THREE.MeshBasicMaterial({ color: '#ffd34a' })); this.mark.visible = false;
    this.scene.fog = this.fog; this.scene.add(this.labor.points, this.streams.group, this.rain.group, this.crowd.group, this.dome, this.stars, this.sky, this.sun, this.ground.group, this.marks.group, this.hero, this.shade, this.pin, this.mark, this.beam);
    for (const k of ['pointerup', 'touchend', 'click', 'keydown'] as const) this.on(window, k, () => { if (!this.closed) this.sound.mix.wake(); }); const quiet = () => { const c = this.sound.mix.c as AudioContext | null; if (document.hidden) void c?.suspend?.().catch(() => {}); else this.sound.mix.wake(); }; document.addEventListener('visibilitychange', quiet); this.off.push(() => document.removeEventListener('visibilitychange', quiet));
    this.timing(); this.controls(); void this.loadHero();
    void host.fauna().then(f => { if (f && !this.closed) { this.animals = new Animals(this.T, f); this.animals.max = quality.look.beasts; this.scene.add(this.animals.group); this.pets = new KeepView(this.T, this.yard, f); this.scene.add(this.pets.group); this.fishing.view = new FishView(this.T, f, d => { const h = Math.max(0, this.T.sample(d).height); return { tempC: this.earth.f.tempC[this.cellOf(d)] - 0.0065 * h, height: h }; }, (z, w) => roomFor(host.store.fish, z, w, this.fishMin())); this.scene.add(this.fishing.view.group); } }).catch(e => console.warn('動物を読めませんでした', e));
    this.off.push(quality.on(() => this.looks())); this.looks(); { const hit = () => { this.touched = performance.now(); quality.pace.calm(0); }; hit(); for (const k of ['pointerdown', 'pointermove', 'touchstart', 'keydown', 'wheel'] as const) this.on(window, k as 'keydown', hit); } quality.pace.seen = (s, n, rate) => { if (this.started) loads.add('walk', s, n, rate, quality.pace.cap, () => ({ mode: quality.mode, ms: Math.round(quality.pace.busy * 10) / 10, step: quality.pace.step, ratio: this.gl.getPixelRatio(), calls: this.gl.info.render.calls, tris: this.gl.info.render.triangles, geo: this.gl.info.memory.geometries, tex: this.gl.info.memory.textures, folk: this.people.all.length })); }; this.off.push(() => { quality.pace.seen = null; quality.pace.calm(0); }); const back = () => { this.last = performance.now(); quality.pace.rest(); this.still0 = 0; }; this.on(document, 'visibilitychange' as 'focus', back); this.on(window, 'pageshow', back);
    this.raf = requestAnimationFrame(this.loop);
  }
  /** 画質の設定を、それぞれの描く係に伝える */
  private looks() { const Q = quality.look; this.ground.setFar(Q); this.streams.setFar(Q); if (this.animals) this.animals.max = Q.beasts; SHADE_MAT.visible = Q.shade; this.still0 = 0; }
  /** 画面（持ち物など）を開いてから、描いた回数。景色が落ち着いたら、描くのを止める */ private still0 = 0;
  /** 主人公：探検家C（10の動作つき） */
  private async loadHero() {
    try {
      const g = await readHero(), m = cloneSkinned(g.scene); if (this.closed) return; if (this.stand) { this.hero.remove(this.stand); this.stand = null; }
      const b = new THREE.Box3().setFromObject(m), k = TALL / (b.max.y - b.min.y); this.crowd.hero = { scene: cloneSkinned(m), clips: g.animations, scale: k, foot: -b.min.y }; { const tone = new Map<string, THREE.Color>(); m.traverse(o => { const c = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (c?.color) tone.set(c.name, c.color); }); const w = fuseSkin(m); if (w) w.mesh.geometry.setAttribute('color', paint(w, n => tone.get(n)!)); } m.scale.setScalar(k); m.position.y = -b.min.y * k; m.traverse(o => { o.frustumCulled = false; }); this.hero.add(m); this.hand = m.getObjectByName('RightHand') ?? null; this.showTool(); m.userData.animations = g.animations; this.rig = new GearRig(this.hero, m); this.dressUp();
      this.mixer = new THREE.AnimationMixer(m); for (const n of ['Idle', 'Walk', 'Run', 'Swim', 'Jump', 'PickUp', 'Swing', 'Sleep', 'Sit']) { const c = g.animations.find(a => a.name === n); if (c) this.acts[n] = this.mixer.clipAction(c); }
      if (this.acts.Jump) { this.acts.Jump.setLoop(THREE.LoopOnce, 1); this.acts.Jump.clampWhenFinished = true; } if (this.acts.PickUp) { this.acts.PickUp.setLoop(THREE.LoopOnce, 1); this.acts.PickUp.clampWhenFinished = true; } this.play('Idle');
    } catch (e) { console.error(e); const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 1), new THREE.MeshLambertMaterial({ color: '#ffa93b' })); m.position.y = 0.8; if (!this.closed && !this.stand) { this.stand = m; this.hero.add(m); toast('主人公の姿を読み込めません。通信が戻ると、自動で直ります'); } if (!this.closed) window.setTimeout(() => { if (!this.closed) void this.loadHero(); }, 5000); } // 仮の姿のまま遊べる。読めたら入れ替える
    this.heroReady = true;
  }
  private play(n: string, speed = 1, again = false) { this.blend.play(n, speed, n === 'Jump' || n === 'PickUp' || n === 'Swing' ? 0.08 : 0.2, again); }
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
    this.on(window, 'keydown', e => { if ((e.target as HTMLElement).closest?.('input') || !$('#sheet').hidden) return; this.keys.add(e.code); if (e.code === 'KeyE' && !e.repeat) this.main(); if (e.code === 'KeyF' && !e.repeat) this.attack(); if (e.code === 'KeyC' && !e.repeat) this.sneak(); if (e.code === 'KeyQ' && !e.repeat) this.swap(); if (e.code === 'KeyG' && !e.repeat) this.works.dig(); if (e.code === 'KeyH' && !e.repeat) this.works.fill(); if (e.code === 'KeyI' && !e.repeat) this.openBag(); if (e.code === 'KeyM' && !e.repeat) this.info(); if (e.code === 'KeyT' && !e.repeat) this.openTime(); if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) this.jump(); } }); this.on(window, 'keyup', e => this.keys.delete(e.code)); this.on(window, 'blur', () => this.keys.clear());
    this.on(c as unknown as Window, 'webglcontextlost' as 'blur', e => { e.preventDefault(); this.fail('表示が止まりました。地球へ戻って、もう一度降りてください'); });
    const btn = (a: string, f: () => void) => { $(`[data-a=${a}]`, this.root).onclick = f; };
    btn('back', () => this.host.leave()); btn('info', () => this.info()); btn('bag', () => this.openBag()); btn('town', () => this.openTown()); btn('time', () => this.openTime()); btn('high', () => this.setHigh(!this.high));
    $('[data-a=jump]', this.root).addEventListener('pointerdown', e => { e.preventDefault(); this.jump(); });
    $('[data-a=act]', this.root).addEventListener('pointerdown', e => { e.preventDefault(); this.act1(); }); $('[data-a=fell]', this.root).addEventListener('pointerdown', e => { e.preventDefault(); this.act1(true); });
    // 押している間は、続けて掘る（コントローラーは1回ずつ）
    for (const k of ['dig', 'pile'] as const) $(`[data-a=${k}]`, this.root).addEventListener('pointerdown', e => { e.preventDefault(); if (k === 'dig') this.works.dig(); else this.works.fill(); if (e.isTrusted) this.works.press(k); }); for (const k of ['pointerup', 'pointercancel', 'blur'] as const) this.on(window, k, () => this.works.press(null));
    for (const [a, f] of [['hit', () => this.attack()], ['cut', () => this.cut()], ['pick', () => this.pick()], ['sneak', () => this.sneak()], ['lasso', () => this.lasso()], ['pen', () => this.atPen()], ['trap', () => this.atTrap()], ['chat', () => this.openTalk()], ['farm', () => this.tendFarm()], ['store', () => this.openStore()], ['bench', () => this.openBag('make')], ['kiln', () => this.idea.kiln()], ['mill', () => this.atMill()], ['stack', () => this.stack()], ['station', () => this.post && this.halls.station(this.post)], ['hall', () => this.hallNow && void this.halls.work(this.hallNow).catch(this.oops)], ['hallput', () => void this.halls.fix().catch(this.oops)], ['hallturn', () => this.halls.rotate()], ['hallback', () => this.halls.back()], ['hallstop', () => this.halls.stop()], ['cook', () => this.openCook()], ['fire', () => void this.tend()], ['fill', () => void this.water(true)], ['drink', () => void this.water(false)], ['sleep', () => this.sleep()], ['cast', () => this.fishing.cast()], ['strike', () => this.fishing.strike()], ['reel', () => this.fishing.stop('しかけを上げました')], ['bait', () => this.fishing.swapBait()], ['wake', () => this.wake('')], ['unseek', () => this.unseek()], ['swap', () => this.swap()], ['level', () => this.works.openLevel()], ['canal', () => this.works.openCanal()], ['digend', () => this.works.end()], ['jobstop', () => this.works.halt()]] as [string, () => void][]) $(`[data-a=${a}]`, this.root).addEventListener('pointerdown', e => { e.preventDefault(); f(); });
  }
  /** 掘る・埋める動き */
  // ---------- 音 ----------
  /** 足もとは何か */
  private footing = (at: Vec3): Voice.Floor => {
    const d = unit(at), g = groundRadius(this.T, d), s = this.T.sample(d); if (g.water !== null && g.water - g.r > 0.06) return 'water'; if (this.yard.home(d)) return 'wood'; const c = this.T.riverDir(d), k = this.T.grid.cellAt(...c), t = this.earth.f.tempC[k] - 0.0065 * Math.max(0, s.height), mm = this.earth.f.precipMm[k];
    return t < -4 || this.sky2 === 'snow' ? 'snow' : g.slope > 0.55 ? 'rock' : s.bank < 2.5 || s.height < 3.5 || mm < 200 ? 'sand' : this.sky2 === 'rain' || (this.T.edit?.at(d)?.touched && s.bank < 60) ? 'mud' : 'grass';
  };
  /** 海と大きな湖の、いちばん近い水ぎわ */
  private shores2() { const R = this.T.R, n = flat([0.3, 1, 0.2], this.dir), e = cross(n, this.dir), o: typeof this.coast = { sea: null, lake: [] }; if (this.T.sample(this.dir).height < 90) out: for (const r of [3, 12, 30, 65, 120, 210, 340]) for (let k = 0; k < 16; k++) { const a = k * Math.PI / 8, d = unit(comb([this.dir, 1], [n, Math.cos(a) * r / R], [e, Math.sin(a) * r / R])); if (this.T.plain(d, 8).kind === 'sea') { o.sea = { at: comb([d, R]) }; break out; } } if (this.T.sample(this.dir).by === 'lake' && this.T.sample(this.dir).bank < 120) for (const r of [4, 20, 50, 100]) { for (let k = 0; k < 12 && !o.lake.length; k++) { const a = k * Math.PI / 6, d = unit(comb([this.dir, 1], [n, Math.cos(a) * r / R], [e, Math.sin(a) * r / R])), s = this.T.sample(d); if (s.kind === 'lake') o.lake.push({ at: comb([d, R + (s.water ?? 0)]) }); } if (o.lake.length) break; } this.coast = o; }
  private hearIn = 0;
  private hear(dt: number) {
    const R = this.T.R, me = comb([this.dir, this.radius + 1.3]), S = this.sound; if (this.started && !this.high) {
      if (this.stood) { const m = this.apart(this.stood, this.dir); if (m > 0.004 && m < 3 && !this.air) S.walk(m, this.footing(this.dir), m / Math.max(dt, 0.001) > 3.2, this.crouch, this.swim); } this.stood = this.dir; const wet = this.wade > 0.3; if (wet && !this.wasIn) S.fx(Voice.splash, 'splash', { gain: 0.7, k: Math.min(1, this.wade) }); this.wasIn = wet;
    }
    if (this.clock - this.coastAt > 3) { this.coastAt = this.clock; this.shores2(); }
    if (!this.heard || this.clock - this.heardAt > 0.35) {
      this.heardAt = this.clock; const near = (p: Vec3, r: number) => Math.hypot(...comb([p, 1], [me, -1])) < r, N = this.streams.near, lift = (d: Vec3, h: number) => comb([d, R + h]), G = this.ground, w = this.T.riverDir(this.dir), c = this.T.grid.cellAt(...w), s = this.T.sample(this.dir);
      this.heard = { me, look: this.look, up: this.dir, hour: this.hour(), sky: this.sky2, inside: this.indoors(), tempC: this.env().tempC, height: s.height, rain: this.earth.f.precipMm[c], asleep: this.asleep, streams: N.pieces.filter(p => !p.fall).map(p => ({ at: lift(unit(comb([p.a, 1], [p.b, 1])), p.za), power: 0.35 + p.speed * 0.28 })).filter(x => near(x.at, 95)).concat(this.waters.heard.flow.filter(x => near(x.at, 60)), this.rivers.heard(me, 70).flow), falls: this.waters.heard.fall.filter(x => near(x.at, 90)).concat(this.rivers.heard(me, 90).fall).concat(N.pieces.filter(p => p.fall).map(p => ({ at: lift(p.b, p.zb + 1), power: 0.5 + Math.min(0.8, (p.za - p.zb) / 12) })).filter(x => near(x.at, 280))), still: [...this.waters.heard.still.map(at => ({ at })), ...N.ponds.map(p => ({ at: lift(p.d, p.z) })).filter(x => near(x.at, 110)), ...this.coast.lake], sea: this.coast.sea,
        trees: this.dist < 60 ? G.trunks.map(t => G.where(t)).filter(p => near(p, 60)).slice(0, 60) : [], fires: this.camp.fires.filter(f => f.lit).map(f => { const d = toDir(f) as Vec3; return comb([d, groundRadius(this.T, d).r]); }), animals: this.animals?.creatures().filter(o => near(o.at, 80)) ?? [], fauna: this.animals?.local(this.dir) ?? [], folk: [], floor: this.footing };
    }
    const h = this.heard; h.me = me; h.look = this.look; h.up = this.dir; h.folk = this.people.all.map(f => ({ key: f.key, at: comb([f.d, this.radius]), moving: f.speed > 0.2, act: this.clock < f.animUntil ? f.anim : '', craft: f.craft, tool: f.tool ?? f.p.arm })).filter(f => Math.hypot(...comb([f.at, 1], [me, -1])) < 45); if (this.handy && this.handy.until > this.clock) h.folk.push({ key: 'me', at: me, moving: false, act: 'on', tool: undefined, craft: this.handy.craft }); h.engines = this.engines(me); S.update(dt, h, this.camp.clock.min);
  }
  private toil(sec: number, tool: string) {
    if (tool !== 'stone_pick') this.bug('soil');
    this.sound.fx(tool === 'stone_pick' ? Voice.crack : Voice.dig, 'dig', { delay: sec * 0.42 });
    const name = tool === 'hand' ? 'PickUp' : 'Swing', c = this.acts[name]; this.busy = sec; if (c) { c.setLoop(THREE.LoopOnce, 1); this.play(name, c.getClip().duration / sec, true); }
  }
  openTown() { this.desk.town(); }
  private tap(x: number, y: number) {
    if (this.high || this.fishing.active) return; const c = this.gl.domElement, r = new THREE.Raycaster(); r.setFromCamera(new THREE.Vector2(x / c.clientWidth * 2 - 1, 1 - y / c.clientHeight * 2), this.cam); for (const f of this.free() ? this.people.all.filter(q => Math.hypot(...comb([q.d, 1], [this.dir, -1])) * this.T.R < 5) : []) { const p = new THREE.Vector3(...comb([f.d, groundRadius(this.T, f.d).r + 0.8], [comb([this.dir, this.radius + this.air]), -1])); if (r.ray.distanceToPoint(p) < 0.6) return this.openTalk('', false, f); } if (this.fishing.aim) { const w = this.waterHit(r.ray); if (w) return this.fishing.cast(w); } const id = this.animals?.pick(r.ray); if (id) this.host.met(id);
  }
  /** 押した向きの先にある水面 */
  private waterHit(ray: THREE.Ray): Vec3 | null { const foot = comb([this.dir, this.radius + this.air]), at = (t: number): Vec3 => [foot[0] + ray.origin.x + ray.direction.x * t, foot[1] + ray.origin.y + ray.direction.y * t, foot[2] + ray.origin.z + ray.direction.z * t]; for (let t = 1; t < 45; t += 0.3) { const p = at(t), h = Math.hypot(...p), d = unit(p), g = groundRadius(this.T, d); if (h > Math.max(g.r, g.water ?? 0)) continue; return g.water !== null && g.water > g.r + 0.15 ? comb([d, g.water]) : null; } return null; }
  /** えさの虫を見つける */
  private bug(what: 'stone' | 'grass' | 'soil') { const b = bugIn(what, { tempC: this.dryTemp(), rain: this.earth.f.precipMm[this.cell()], day: this.sunUp() > 0, wet: this.sky2 !== 'clear' }, Math.random()); if (b) void this.host.store.change(h => { h.items[b] = (h.items[b] ?? 0) + 1; return []; }).then(async () => { const n = await this.host.store.discover(ITEMS[b].atlasId, 'got', toGeo(this.dir)); if (!this.closed && (what === 'soil' || n)) toast(`${ITEMS[b].icon}${ITEMS[b].name}を見つけました。釣りのえさになります`); }).catch(this.oops); return b; }
  // ---------- 戦う ----------
  sneak(on = !this.crouch) { this.crouch = on && !this.swim; const b = $('[data-a=sneak]', this.root); b.setAttribute('aria-pressed', String(this.crouch)); b.textContent = this.crouch ? '立つ' : 'しゃがむ'; }
  /** いちばん手前のボタン：解体 → 拾う → 採る */
  private main() { if (this.fishing.active) this.fishing.strike(); else if (this.carcass) this.cut(); else if (this.near2) this.pick(); else if (this.fishing.aim) this.fishing.cast(); else if (this.mate && !this.target?.pick) this.openTalk(); else if (this.plot) this.tendFarm(); else if (this.box) this.openStore(); else if (this.oven) this.idea.kiln(); else if (this.engine) this.atMill(); else if (this.site) this.stack(); else if (this.target?.pick) this.act1(); else if (this.hearth) { if (this.hearth.lit) this.openCook(); else void this.tend(); } else if (this.shore() !== null) void this.water(false); }
  private fishMin() { return Math.max(0, this.camp.now() / 1000); }
  /** 時間を止めている・早送りしている（見るだけの）間 */
  private watching() { return this.started && !this.down && (this.flow.mode === 'pause' || this.flow.mode === 'fast'); }
  private free() { return this.started && this.flow.mode === 'play' && !this.fishing.active && !this.down && this.busy <= 0 && !this.asleep && !this.swim && !this.high && $('#sheet').hidden; }
  private gapTo(o: One & { b: Beast }) { return Math.max(0, Math.hypot(...comb([o.b.d, 1], [this.dir, -1])) * this.T.R - o.b.body); }
  /** ねらう相手・獲物・落ちている槍を探す */
  private aim1() {
    const l = (this.animals?.beasts ?? []) as (One & { b: Beast })[], alive = l.filter(o => o.b.mood !== 'dead'), ok = !this.high && !this.swim && !this.down && !this.asleep;
    if (!ok || (this.foe && (!alive.includes(this.foe) || this.gapTo(this.foe) > Math.max(LOCK_KEEP, lockFor(this.host.store.held) + 8)))) this.foe = null;
    const score = (o: One & { b: Beast }) => { const to = comb([o.b.d, 1], [this.dir, -1]); return this.gapTo(o) * (o.b.mood === 'charge' ? 0.3 : 1) * (1.6 - 0.6 * dot(unit(flat(to, this.dir)), this.look)); };
    if (ok) { const best = alive.filter(o => this.gapTo(o) < lockFor(this.host.store.held)).sort((a, b) => score(a) - score(b))[0]; if (best && (!this.foe || score(best) < score(this.foe) * 0.7)) this.foe = best; }
    this.carcass = ok ? l.filter(o => o.b.mood === 'dead' && this.gapTo(o) < 2.2)[0] ?? null : null;
    const here = comb([this.dir, this.T.R]); this.near2 = ok ? this.host.store.thrown.find(t => Math.hypot(...comb([toDir(t), this.T.R], [here, -1])) < 2.6) ?? null : null;
    const put = (a: string, s: string | null) => { const b = $(`[data-a=${a}]`, this.root); b.hidden = !s; if (s && b.textContent !== s) b.textContent = s; }, blow = this.foe && this.busy <= 0 ? blowFor(this.host.store.held, this.gapTo(this.foe), this.host.store.bag) : null, blade = !!bladeIn(this.host.store.bag);
    const hs = ok ? this.camp.fires.map(f => ({ f, d: Math.hypot(...comb([toDir(f), 1], [this.dir, -1])) * this.T.R })).filter(x => x.d < 3).sort((a, b) => a.d - b.d)[0]?.f ?? null : null; this.hearth = hs; const idle = this.busy <= 0, shore = ok && idle && this.shore() !== null, bag = this.host.store.bag;
    const bedded = ok && idle && (this.near3('bed', 1.6) ? '🛏️ 眠る' : this.near3('shelter', 1.8) ? '💤 小屋で眠る' : this.yard.home(this.dir) ? '💤 家で眠る' : this.camp.body.fatigue > 70 && !this.foe ? '💤 地面で眠る' : null); put('sleep', bedded || null);
    this.mate = ok ? this.people.near(this.dir, this.face) : null; put('chat', this.mate && idle && this.foe?.b.mood !== 'charge' ? `💬 ${this.mate.p.met ? `${this.mate.p.name}と話す` : '話しかける'}` : null);
    this.yard1(ok, put); this.keep1(ok, put, alive); this.works.buttons(put, ok && this.foe?.b.mood !== 'charge');
    put('cook', hs?.lit && idle ? '🍖 料理する' : null); put('fire', !hs || !idle ? null : !hs.lit ? '🔥 火をおこす' : (bag.dry_branch > 0 || bag.log_short > 0) && hs.fuel < MAX_FUEL ? `🪵 くべる（あと${hs.fuel < 60 ? `${Math.ceil(hs.fuel)}秒` : `${Math.round(hs.fuel / 60)}分`}）` : null);
    put('drink', shore && this.camp.body.water < 2.8 ? '💧 水を飲む' : null); put('fill', shore && bag.bark_container > 0 ? '🥣 入れ物に水をくむ' : null);
    put('hit', blow?.label ?? null); put('cut', this.carcass && this.busy <= 0 ? blade ? `🔪 ${this.carcass.b.sp.name}を解体する` : '🔪 解体には石の刃がいります' : null); put('pick', this.near2 && this.busy <= 0 ? `${ITEMS[this.near2.item].icon} ${ITEMS[this.near2.item].name}を拾う` : null); this.fishing.buttons(put, ok && this.foe?.b.mood !== 'charge');
  }
  // ---------- 人と仲間 ----------
  private today() { return Math.floor(this.camp.clock.min / 1440); }
  /** 燃えている焚き火と、ほかの人の野営地 */
  private hearthsAt() { return [...this.camp.fires.filter(f => f.lit).map(f => toDir(f) as Vec3), ...this.people.camps().values()].map(d => Math.hypot(...comb([d, 1], [this.dir, -1])) * this.T.R); }
  /** 人を動かし、手伝ってくれたことを知らせる */
  private folk(dt: number) {
    const f = this.foe, hot = f && f.b.mood !== 'dead' && (f.b.mood === 'charge' || f.b.hp < f.b.sp.hp) ? f : null, G = this.ground;
    this.people.step(dt, this.asleep ? dt * 30 : dt, this.clock, { me: this.dir, day: this.today(), hour: this.hour(), asleep: this.asleep, foe: hot && { d: hot.b.d, name: hot.b.sp.name, hit: n => { this.hitFoe(hot, n); return (hot.b.mood as string) === 'dead'; } } }, {
      find: from => {
        const l = G.things.filter(t => t !== this.target?.t && Math.hypot(...comb([G.where(t), 1], [from, -this.radius])) < 14).map(t => ({ t, k: this.nature.kindOf(t.id, t.grove, t.center, t.shape, t.r) })).filter(x => x.k && this.nature.ready(x.t.id, x.k) && !this.nature.soggy(x.t.id, x.k)), x = l[Math.floor(Math.random() * l.length)]; if (!x) return null; const at = unit(G.where(x.t));
        return { at, take: async () => { if (this.closed) return null; const g = await this.nature.gather(x.t.id, x.k!, at); if (this.closed) return null; G.redress(); return g.items.length ? g.items.map(([i, n]) => `${ITEMS[i].name}×${n}`).join('・') : null; } };
      },
      hearth: () => { const o = this.hamlet.fire(); return o && toDir(o) as Vec3; }, duty: f => !!this.foreman.of(f), needs: f => this.foreman.needs(f), work: f => this.foreman.of(f) ? this.foreman.next(f) : this.workFor(f),
    }, p => this.solid(p, false)); this.friendShots(); this.villageTick();
    for (const e of this.people.events.splice(0)) toast(e);
    if (this.frames % 120 === 7) {
      this.people.around(this.dir); void this.people.save().catch(this.oops);
      if (!this.told1.has('smoke') && this.clock > 11 && !this.people.all.some(q => q.p.met) && [...this.people.camps().values()].some(h => Math.hypot(...comb([h, 1], [this.dir, -1])) * this.T.R < 1500)) { this.told1.add('smoke'); toast('煙が見えます。だれかの野営地のようです'); }
    }
    for (const q of this.people.mates) { const k = `hungry${q.key}`; if (q.p.kcal > 700) this.told1.delete(k); else if (!this.told1.has(k)) { this.told1.add(k); toast(`${q.p.name}がおなかをすかせています。話して食べ物をあげましょう`); } }
  }
  openTalk(say = '', food = false, f = this.mate) {
    if (!f || ($('#sheet').hidden && !this.free())) return; const day = this.today(), p = f.p, bag = this.host.store.bag, line = say || greeting(p, day), name = p.met ? p.name : 'はじめて会う人';
    if (!p.met) void this.people.meet(f, day).catch(this.oops); if (this.trail2 === f.key) this.unseek(); if (!food && isGuest(f.key) && p.role === 'wild' && this.guests.trip(f)) return this.hosting.talk(f, say); const need = topNeed(p), foods = Object.entries(bag).filter(([i, n]) => n > 0 && foodKcal(i) > 0).sort((a, b) => foodKcal(b[0]) - foodKcal(a[0])), back = '<button class="btn wide" data-t="back">もどる</button>';
    const live = p.role === 'follow' || p.role === 'wait' ? `<button class="btn wide" data-t="live">🏘 村に住んでもらう</button>` : p.role === 'resident' ? '<button class="btn wide" data-t="live">仕事を変える</button><button class="btn wide" data-t="village">🏘 村のようす</button>' : '';
    const role = p.role === 'wild' ? '<button class="btn wide" data-t="invite">仲間に誘う</button>' : p.role === 'follow' ? '<button class="btn wide" data-t="wait">ここで待っていてもらう</button>' : '<button class="btn wide" data-t="follow">いっしょに行く</button>';
    const main = `<p class="say">「${esc(line)}」</p><div class="bond"><span>${moodIcon(p)} ${p.role === 'wild' ? trustLabel(p.trust) : p.role === 'follow' ? '仲間' : p.role === 'resident' ? `村の住民${p.job ? `・${WORKS.find(w => w.id === p.job)?.name ?? ''}` : ''}` : '仲間（待っている）'}</span><div role="img" aria-label="信頼 ${Math.round(p.trust)}"><i style="width:${Math.round(p.trust)}%"></i></div></div><p class="fine">${traitIcons(p.traits).join('　')}${need ? `<br>${need.icon} ${need.text}` : ''}</p><button class="go wide" data-t="talk">話す</button><button class="btn wide" data-t="food">食べ物をあげる</button>${p.role === 'wild' ? '' : `<button class="btn wide" data-t="arm">${p.arm ? `${ITEMS[p.arm].icon} 武器を替える（今は${esc(ITEMS[p.arm].name)}）` : '🏹 武器をわたす'}</button>`}${role}${live}${p.role === 'wild' ? '' : '<button class="btn wide" data-t="order">📋 作業を頼む</button><button class="btn wide" data-t="one">👤 ようす・持ち物・道具</button>'}`;
    const give = `<p>何をあげますか。おなかがすいているほど喜びます。</p>${foods.length ? `<ul class="items">${foods.map(([i, n]) => `<li><span>${ITEMS[i].icon}</span><div><b>${esc(ITEMS[i].name)}</b><small>持っている数 ${n}</small></div><button class="go" data-g="${i}">あげる</button></li>`).join('')}</ul>` : '<p>あげられる食べ物がありません。</p>'}${back}`;
    const box = sheet(esc(name), food ? give : main), on = (k: string, g: () => void) => { const b = box.querySelector<HTMLElement>(`[data-t=${k}]`); if (b) b.onclick = g; };
    const act = (g: () => Promise<string>) => { box.querySelectorAll('button').forEach(b => { b.disabled = true; }); void g().then(m => { if (!this.closed && !$('#sheet').hidden) this.openTalk(m, false, f); }).catch(e => { this.oops(e); if (!this.closed) hideSheet(); }).finally(() => box.querySelectorAll('button').forEach(b => { b.disabled = false; })); };
    on('talk', () => act(async () => await this.people.talk(f, day) ? tipFor(f.p, day) : '今日はもう、たくさん話したね。また明日')); on('food', () => this.openTalk(say, true, f)); on('back', () => this.openTalk(say, false, f)); on('arm', () => this.openArm(f));
    on('live', () => this.askLive(f)); on('village', () => this.openVillage()); on('order', () => this.desk.ask(f)); on('one', () => this.desk.one(f));
    on('invite', () => act(async () => { const x = await this.people.invite(f, day); if (x.ok) { toast(`${f.p.name}が仲間になりました`); return 'うん、いっしょに行こう！'; } return x.why; }));
    on('wait', () => act(async () => { await this.people.role(f, 'wait'); return 'わかった。ここで待ってるね'; })); on('follow', () => act(async () => { if (this.foreman.held(f)) await this.foreman.release(f); f.p.back = false; f.tool = undefined; return await this.people.role(f, 'follow') ? 'よし、行こう！' : 'いっしょに歩けるのは4人までだね'; }));
    box.querySelectorAll<HTMLElement>('[data-g]').forEach(b => b.onclick = () => act(async () => { const i = b.dataset.g!, d = await this.people.give(f, i, day); if (d !== null) this.guests.fed(f); return d === null ? 'あれ、もう無いみたい' : d > 5 ? `${ITEMS[i].name}だ！ すごくうれしい、ありがとう` : d ? 'ありがとう。助かるよ' : 'ありがとう。でも今日はもう十分だよ'; }));
  }
  /** 仲間に武器を渡す・返してもらう */
  private openArm(f: Folk) {
    const bag = this.host.store.bag, l = givable(bag), p = f.p, row = (i: string, sub: string, b: string) => `<li><span>${ITEMS[i].icon}</span><div><b>${esc(ITEMS[i].name)}</b><small>${sub}</small></div>${b}</li>`;
    const box = sheet(`${esc(p.name)}の武器`, `${p.arm ? `<h3>今の武器</h3><ul class="items">${row(p.arm, armText(p.arm), '<button data-arm="">返してもらう</button>')}</ul>` : `<p>今は、自分の石槍を投げて戦います。武器をわたすと、戦い方が変わります。</p>`}<h3>わたせる武器</h3>${l.length ? `<ul class="items">${l.map(i => row(i, `${armText(i)}<br>持っている数 ${bag[i]}`, `<button class="go" data-arm="${i}">わたす</button>`)).join('')}</ul>` : '<p>持っている武器がありません。「持ち物」の「作る」で作れます。</p>'}<p class="fine">矢や石は自分で用意してくれます。わたした武器は、こわれません。</p><button class="btn wide" data-back>もどる</button>`);
    $('[data-back]', box).onclick = () => this.openTalk('', false, f);
    box.querySelectorAll<HTMLButtonElement>('[data-arm]').forEach(b => b.onclick = () => { const i = b.dataset.arm || null; box.querySelectorAll('button').forEach(x => { x.disabled = true; }); void this.people.arm(f, i).then(ok => { if (this.closed) return; this.showTool(); this.arms(); if (!$('#sheet').hidden) this.openTalk(!ok ? 'あれ、もう無いみたい' : !i ? 'わかった。返すね' : styleOf(i).close ? `${ITEMS[i].name}だね。近くで戦うよ` : `${ITEMS[i].name}だ！ これなら遠くからねらえるよ`, false, f); }).catch(e => { this.oops(e); if (!this.closed) hideSheet(); }); });
  }
  // ---------- 仲間への指示 ----------
  /** 範囲の、立っている木。遠くてまだ読めていなければ null */
  private treesIn(inside: (d: Vec3) => boolean, at: Vec3): Tree[] | null { if (this.away.busy || this.apart(at, this.dir) > 200) return this.wild.around(at, 40).flatMap(p => p.k && p.shape < 4 && inside(p.at) && !this.nature.felled(p.id) ? [{ id: p.id, k: p.k, shape: p.shape, size: p.size, at: p.at }] : []); const G = this.ground; if (!G.grown) return null; return G.trunks.map(t => ({ t, at: unit(G.where(t)) })).filter(x => inside(x.at) && !this.nature.felled(x.t.id)).flatMap(({ t, at }) => { const k = this.nature.kindOf(t.id, t.grove, t.center, t.shape, t.r); return k ? [{ id: t.id, k, shape: t.shape, size: t.size, at }] : []; }); }
  /** 知らせる。留守の計算の間は、報告に入れる */
  private tell(t: string) { if (this.away.busy) this.away.note(t); else if (!this.closed) toast(t); }
  private fruitNear(d: Vec3) { const l = (this.away.busy || this.apart(d, this.dir) > 60 ? this.wild.around(d, 60).filter((p): p is typeof p & Spring => !!p.k) : this.springs(60, comb([d, this.radius]))).filter(s => { const n = this.nature.stock(s.id, s.k); return s.k.parts.some(p => !p.blade && foodKcal(p.item) > 0 && !ITEMS[p.item].food?.rawRisk && n[p.item] >= 1); }).sort((a, b) => this.apart(a.at, d) - this.apart(b.at, d)); return l[0] ?? null; }
  /** 歩いて行ける、いちばん近い川か湖の水ぎわ。40 m ごとに覚えておく */
  private waterNear(d: Vec3): Vec3 | null { const l = [this.openWater(d), this.rivers.list.length ? this.rivers.shore(d, 450) : null, this.wellNear(d, 450)].filter((x): x is Vec3 => !!x); return l.length < 2 ? l[0] ?? null : l.sort((a, b) => this.apart(a, d) - this.apart(b, d))[0]; }
  private openWater(d: Vec3): Vec3 | null { const p = this.T.pools?.nearest(d, 40), n = this.natural(d); return p && p.m > 0.5 && (!n || p.m < this.apart(n, d)) ? unit(comb([p.at, 1], [flat(comb([d, 1], [p.at, -1], [this.look, 1e-12]), p.at), 0.9 / this.T.R])) : n; }
  /** 井戸 */
  private wellNear(d: Vec3, r: number): Vec3 | null { let b: Vec3 | null = null; for (const h of this.camp.houses) if (h.kind === 'well') { const q = toDir(h) as Vec3, g = this.apart(q, d); if (g < r) { r = g; b = q; } } return b; }
  private natural(d: Vec3): Vec3 | null {
    const key = d.map(x => Math.round(x * this.T.R / 40)).join(); let o = this.shores.get(key); if (o !== undefined) return o; o = null; const n = flat([0.3, 1, 0.2], d), e = cross(n, d), at = (r: number, a: number) => unit(comb([d, 1], [n, Math.cos(a) * r / this.T.R], [e, Math.sin(a) * r / this.T.R])), wet = (q: Vec3) => { const k = this.T.sample(q).kind; return k === 'river' || k === 'lake'; };
    if (this.T.streams) { o = this.T.streams.shore(d, 450); if (o) { this.shores.set(key, o); return o; } } if (this.T.sample(d).bank < 700) out: for (let r = 4; r < 450; r += Math.max(5, r * 0.06)) for (let k = 0; k < 28; k++) { const a = k / 28 * Math.PI * 2; if (!wet(at(r, a))) continue; let lo = Math.max(0, r * 0.9 - 6), hi = r; for (let i = 0; i < 9; i++) { const m = (lo + hi) / 2; if (wet(at(m, a))) hi = m; else lo = m; } o = at(Math.max(0, lo - 0.4), a); break out; } this.shores.set(key, o); return o;
  }
  /** 作業に就く。ついて来ていた仲間は、現場に残る */
  private async hire(f: Folk, o: Order, i: number) {
    const back = f.p.role === 'follow' || !!f.p.back; f.task = null; f.throwAt = 0; if (f.p.role !== 'resident') { const b = this.foreman.box(o.box), c = b ? toDir(b) as Vec3 : this.foreman.heap(o), n = flat([0.3, 1, 0.2], c), a = i * 1.9 + 0.6; await this.people.role(f, 'wait'); f.p.back = back; f.home = unit(comb([c, 1], [n, Math.cos(a) * 3.2 / this.T.R], [cross(n, c), Math.sin(a) * 3.2 / this.T.R])); }
  }
  /** 作業が終わった。ついて来ていた仲間は、近くにいればまた歩き出す */
  private unhire(f: Folk) { f.task = null; f.tool = undefined; if (!f.p.back) return; f.p.back = false; if (this.apart(f.d, this.dir) < 65 && this.people.mates.length < 4) void this.people.role(f, 'follow').catch(this.oops); else { f.home = f.d; this.tell(`${f.p.name}は、現場で待っています`); } }
  // ---------- 村と仕事 ----------
  /** 村のまわりの、採れる草木と石 */
/** まわりの草木。描いている範囲は画質で変わるので、それには頼らず、地形から調べる（結果は覚えておく） */
  private springs(r: number, from: Vec3): Spring[] { const skip = this.target?.t?.id; return this.wild.around(unit(from), r).filter((p): p is typeof p & Spring => !!p.k && p.id !== skip); }
  private center() { const v = this.camp.village; return v ? toDir(v) as Vec3 : null; }
  private apart(a: Vec3, b: Vec3) { return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) * this.T.R; }
  /** 水をくめる川や湖が、村から歩いて行けるか */
  private wetTown() { const c = this.center(); return !!c && (!!this.wellNear(c, 400) || (this.rivers.list.length > 0 && !!this.rivers.shore(c, 400)) || this.T.sample(c).bank < 400 || !!this.T.streams?.shore(c, 400)); }
  /** 物置まで運んで、しまう */
  private carry(f: Folk, put: (box: number) => Promise<Loot | true | null>): Task | null {
    const b = this.hamlet.box(f.d); if (!b) return null; const at = this.yard.frame(b).d; return { at: () => at, stop: 1.3, speed: 1.7, until: this.clock + 120, reach: () => { f.task = null; f.throwAt = this.clock + 2; f.anim = 'PickUp'; f.animUntil = this.clock + 1.1; void put(b.id).then(g => { if (Array.isArray(g) && !this.closed && this.apart(f.d, this.dir) < 40 && this.clock > this.toldAt) { this.toldAt = this.clock + 60; toast(`${f.p.name}が、${lootText(g)}を物置に入れました`); } if (Array.isArray(g) && !this.closed) for (const [i] of g) if (ITEMS[i]?.atlasId) void this.host.store.discover(ITEMS[i].atlasId, 'got', toGeo(f.d)).then(n => { if (n && !this.closed) toast(`${f.p.name}が、${ITEMS[i].name}を見つけました（新しい発見）`); }).catch(e => console.error(e)); }).catch(e => console.error(e)); } };
  }
  private workFor(f: Folk): Task | null {
    const c = this.center(), T = this.hamlet, p = f.p; if (!c || !T.box()) return null; const go = (at: Vec3, stop: number, anim: string, sec: number, next: () => Task | null): Task => ({ at: () => at, stop, speed: 1.9, until: this.clock + 120, reach: () => { f.anim = anim; f.animUntil = this.clock + sec; f.task = next(); } });
    if (p.job === 'gather') { const l = this.springs(GATHER_R, c).filter(s => T.open(s, f.key) && T.worth(s, p)).sort((a, b) => this.apart(a.at, f.d) - this.apart(b.at, f.d)), aim = T.aim(Math.random()), w1 = T.wish ? l.filter(aim) : [], w = w1.length || !T.wish ? w1 : l.filter(x => T.wished(x)), near = (w.length ? w : l).slice(0, 6), s = near[Math.floor(Math.random() * near.length)]; if (T.wish && !w1.length) T.gone(); if (!s) T.rest('gather', 30); if (!s) return null; const ok = !T.wish ? () => true : w1.length ? aim : (x: Spring) => T.wished(x), way = T.round(s, p, f.key, l, ok), step = (i: number): Task | null => i < way.length ? go(way[i].at, 1.1, 'PickUp', 1.6, () => step(i + 1)) : this.carry(f, b => T.gather(p, way, b)); return step(0); }
    if (p.job === 'farm') { const j = T.farmJob((o, k) => this.suit(o, k).suit, this.wetTown(), f.key, f.d); if (!j) return null; T.hold(`plot:${j.farm.id}`, f.key); const at = this.yard.frame(j.farm).d, b = T.box(at)!; return j.act === 'reap' ? go(at, 1.2, 'PickUp', 1.8, () => this.carry(f, x => T.farm(p, j, x))) : go(at, 1.2, 'PickUp', 1.8, () => { void T.farm(p, j, b.id).then(ok => { if (ok && !this.closed && this.apart(f.d, this.dir) < 40) toast(`${p.name}が、${j.act === 'water' ? '畑に水をやりました' : `${CROPS[j.seed!].name}を植えました`}`); }).catch(e => console.error(e)); return null; }); }
    if (p.job === 'herd') { const h = T.penJob(); return h ? go(this.yard.frame(h).d, h.pen ? 1.3 : PEN.r + 0.7, 'PickUp', 1.6, () => this.carry(f, b => T.herd(p, h.id, b))) : null; }
    if (p.job === 'cook') { const h = T.dish() && T.fire(); return h ? go(toDir(h) as Vec3, 1.4, 'Sit', 1.5 + T.batch(p) * 1.5, () => this.carry(f, b => T.cook(p, b))) : null; }
    if (p.job === 'build') return this.buildFor(f, go);
    return p.job === 'hunt' ? this.huntFor(f, c) : null;
  }
  /** 建築：場所を決めて歩いて行き、物置の材料で建てる */
  private buildFor(f: Folk, go: (at: Vec3, stop: number, anim: string, sec: number, next: () => Task | null) => Task): Task | null {
    const T = this.hamlet, p = f.p, j = T.buildJob(this.people.residents.length, f.key), near = () => !this.closed && this.apart(f.d, this.dir) < 60; if (!j) return null; const b = T.box(f.d)!, fail = (e: unknown) => console.error(e);
    if (j.act === 'hearth') { const s = this.findSite('bed', f.key), id = `hearth:${f.key}`; if (!s) { T.rest('hearth', 1440); return null; } this.siting.hold(s.d, f.key); T.hold(id, f.key); return go(this.yard.frame(b).d, 1.3, 'PickUp', 1.1, () => go(s.d, 1.2, 'PickUp', 3, () => { void T.kindle(p, s.at, b.id).then(ok => { T.drop(id); if (ok && near()) toast(`🔥 ${p.name}が、焚き火を作りました`); }).catch(fail); return null; })); }
    if (j.act === 'cord') return go(this.yard.frame(b).d, 1.3, 'PickUp', 1.6, () => { void T.cord(p, b.id).catch(fail); return null; });
    if (j.act === 'stack') return go(this.yard.frame(j.cabin).d, 2.5, 'PickUp', 1.2, () => { f.throwAt = this.clock + 3; void T.stack(p, j.cabin.id, b.id).then(x => { if (x === 'done' && near()) toast(`🔨 ${p.name}が、丸太の家を建て終わりました`); }).catch(fail); return null; });
    const s = this.findSite(j.kind, f.key), id = `${j.kind}:${f.key}`; if (!s) { T.rest(j.kind, 1440); f.throwAt = this.clock + 3; return null; } this.siting.hold(s.d, f.key); T.hold(id, f.key); // 場所が無いときは、しばらく探さない
    return go(s.d, 2.2, 'PickUp', 3, () => { const face = flat(comb([s.d, 1], [this.center()!, -1]), s.d); const q = T.buildJob(this.people.residents.length, f.key); if (this.siteProblem(j.kind, s.d, face) || q?.act !== 'raise' || q.kind !== j.kind) { T.drop(id); return null; } void this.works.foundation(j.kind, s.d, face).then(() => T.raise(p, j.kind, s.at, s.rot, b.id)).then(ok => { T.drop(id); if (ok && near()) toast(j.kind === 'farm' ? `🌱 ${p.name}が、畑を作りました` : `🔨 ${p.name}が、${HOUSES[j.kind].name}を建てました`); }).catch(fail); return null; });
  }
  // ---------- 動物の飼育 ----------
  /** そばの囲い・わな・捕まえられる動物を探して、ボタンに出す。囲いとわなの時間も進める */
  private keep1(ok: boolean, put: (a: string, s: string | null) => void, alive: (One & { b: Beast })[]) {
    if (this.clock - this.keptAt > 4 && this.animals && !this.away.catching) { this.keptAt = this.clock; this.keepNews(); }
    const idle = ok && this.busy <= 0, cord = (this.host.store.bag.cord ?? 0) > 0, led = this.camp.led, L = this.rope = idle && led.length < MAX_LED ? alive.filter(o => this.gapTo(o) < CAPTURE_LASSO_M && catchable(o.b, this.clock, this.crouch)).sort((a, b) => this.gapTo(a) - this.gapTo(b))[0] ?? null : null; put('lasso', L ? cord ? `➰ ${L.b.sp.name}を捕まえる` : '➰ 捕まえるには、ひもがいります' : null);
    const p = this.fold = idle && this.foe?.b.mood !== 'charge' ? this.near3('pen', PEN.r + 1.4) ?? this.fenced() : null, room = p ? roomOf(p) - (p.herd?.length ?? 0) : 0; if (p || !idle || !led.length) this.ring = null; else if (this.frames % 18 === 0) { this.ring = this.closed1(); if (!this.ring && this.near3('fence', 1.6) && !this.told1.has('ring')) { this.told1.add('ring'); toast('柵をすき間なくつないで閉じると、中で動物を飼えます'); } } // ボタンは6こまごとに見るので、18はその倍数
    put('pen', !p ? this.ring ? '🐐 柵の中で飼う' : null : led.length && room ? '🐐 囲いに入れる' : (p.items?.egg ?? 0) > 0 ? `🥚 卵を集める（${p.items!.egg}個）` : '🐐 囲いのようす');
    this.snare = idle ? this.near3('trap', 2) : null; if (this.snare && !this.snare.caught) this.snare = null; put('trap', this.snare ? `🪤 ${spOf({ sp: this.snare.caught! }).name}を連れて行く` : null);
  }
  private keepNews() {
    const e = this.camp.keepAll(h => this.animals!.census(this.yard.frame(h).d, TRAP_R)); for (const t of e.trap) { this.animals!.take(t.w.key); toast(`🪤 わなに${t.w.sp.name}がかかりました`); }
    const all = e.pen.flatMap(x => x.news), of = (k: string) => [...new Set(all.filter(n => n.type === k).map(n => n.sp.name))].join('・'), eggs = all.filter(n => n.type === 'egg').length, say = of('escaped') ? `囲いのえさが無く、${of('escaped')}が逃げてしまいました` : of('hungry') ? `囲いの${of('hungry')}が、おなかをすかせています。えさを入れてください` : of('born') ? `囲いで${of('born')}の子が生まれました` : eggs ? `囲いで、卵が${eggs}個産まれました` : ''; if (say) toast(say);
  }
  private lasso() {
    const o = this.rope; if (!o || !this.free()) return; if (!(this.host.store.bag.cord > 0)) return toast('ひもがありません。繊維・樹皮・枯れ草から作れます'); this.face = flat(comb([o.b.d, 1], [this.dir, -1], [this.face, 1e-9]), this.dir); this.pose('PickUp', 1.1);
    void this.camp.capture(o.b.sp.id).then(ok => { if (!ok || this.closed) return; this.animals?.take(o.key); if (this.foe === o) this.foe = null; toast(`${o.b.sp.name}を捕まえました。${this.camp.houses.some(h => isPen(h)) ? '囲いや、閉じた柵に連れて行きましょう' : '囲いを作るか、柵でぐるりと囲んで、中で飼いましょう'}`); void this.host.store.discover(o.b.sp.atlasId, 'seen', toGeo(o.b.d)).catch(e => console.error(e)); }).catch(this.oops);
  }
  private atTrap() { const t = this.snare; if (!t || !this.free()) return; const n = spOf({ sp: t.caught! }).name; if (this.camp.led.length >= MAX_LED) return toast(`連れて歩けるのは${MAX_LED}頭までです`); this.pose('PickUp', 1.1); void this.camp.fromTrap(t.id).then(ok => { if (ok && !this.closed) toast(`${n}を連れて歩きます。囲いに入れましょう`); }).catch(this.oops); }
  /** そばにある、もう動物を飼っている柵。閉じていなければ使えない */
  private fenced(): House | null { return this.camp.houses.find(h => { if (!h.pen || this.apart(toDir(h.pen) as Vec3, this.dir) > 16) return false; const o = this.yard.fold(h.pen); return !!o && this.yard.toFold(o, this.dir) < 1.6; }) ?? null; }
  private ring: Fold | null = null;
  /** 今いる所か、すぐ前が、閉じた柵の中か */
  private closed1(): Fold | null { if (!this.near3('fence', 8)) return null; for (const m of [0, 1.2, 2, 2.8]) { const o = this.yard.fold(toGeo(unit(comb([this.dir, 1], [this.face, m / this.T.R])))); if (o && o.walls.some(i => this.camp.houses.some(h => h.id === i && h.kind === 'fence' && !h.pen))) return o; } return null; }
  /** 閉じた柵の中で飼いはじめる */
  private startPen(o: Fold) {
    const id = Math.min(...o.walls.filter(i => this.camp.houses.some(h => h.id === i && h.kind === 'fence' && !h.pen))), at = toGeo(this.yard.middle(o)); this.ring = null; this.pose('PickUp', 0.9);
    void this.camp.usePen(id, { ...at, room: o.room }).then(async ok => { const n = ok ? await this.camp.intoPen(id) : 0; if (!n || this.closed) return; toast('柵の中に入れました。えさを入れてあげましょう'); this.openPen(this.camp.houses.find(h => h.id === id)!); }).catch(this.oops);
  }
  private atPen() {
    const p = this.fold, o = this.ring; if (!this.free()) return; const led = this.camp.led; if (!p) { if (o && led.length) this.startPen(o); return; }
    if (led.length && (p.herd?.length ?? 0) < roomOf(p)) { this.pose('PickUp', 0.9); void this.camp.intoPen(p.id).then(n => { if (n && !this.closed) { toast('囲いに入れました。えさを入れてあげましょう'); this.openPen(p); } }).catch(this.oops); return; }
    if ((p.items?.egg ?? 0) > 0) { this.pose('PickUp', 0.9); void this.camp.eggs(p.id).then(n => { if (n && !this.closed) { toast(`🥚 卵を${n}個集めました`); void this.host.store.discover(ITEMS.egg.atlasId, 'got', { lat: p.lat, lon: p.lon }).catch(e => console.error(e)); } }).catch(this.oops); return; }
    this.openPen(p);
  }
  private openPen(p0: House) {
    const p = this.camp.houses.find(h => h.id === p0.id); if (!p) return hideSheet(); const l = p.herd ?? [], bag = this.host.store.bag, d = fodderDays(p), eat = fodderOf(p), have = eat.filter(i => bag[i] > 0), blade = !!bladeIn(bag), inside = Object.entries(p.items ?? {}).filter(([i]) => i !== 'egg');
    const box = sheet(p.pen ? '柵の中の動物' : '囲い', `${l.length ? `<p class="lead">${esc(herdText(l))}（${l.length}/${roomOf(p)}頭）<br>えさ：${d >= 1 ? `約${d < 10 ? d.toFixed(1) : Math.round(d)}日分` : '足りません。3日続くと逃げてしまいます'}${inside.length ? `（${inside.map(([i, n]) => `${ITEMS[i].name}×${n}`).join('・')}）` : ''}</p><h3>えさを入れる</h3>${have.length ? `<div class="pair wrap">${have.slice(0, 6).map(i => `<button data-f="${i}">${ITEMS[i].icon} ${esc(ITEMS[i].name)}×${Math.min(10, bag[i])}</button>`).join('')}</div>` : `<p>食べるのは、${eat.slice(0, 4).map(i => ITEMS[i].name).join('・')}などです。集めて来ましょう。</p>`}<h3>動物</h3><ul class="spots">${l.map((k, i) => `<li><i>${i + 1}</i><div><b>${esc(spOf(k).name)}</b><small>${tameLabel(k.tame)}${k.gen > 1 ? `・${k.gen}代目` : ''}${k.hunger ? `・えさ無し${k.hunger}日` : ''}</small></div><button data-out="${k.id}">連れ出す</button>${l.length > 1 && blade ? `<button data-cut="${k.id}">解体</button>` : ''}</li>`).join('')}</ul><p class="fine">えさを食べるほど人になれます。同じ種類が2頭いると、子が生まれます。鳥は卵を産みます。アプリを閉じている間は、入れてあるえさの分だけ日が進み、逃げません。</p>` : '<p>まだ動物がいません。しゃがんでそっと近づくか、弱らせて、ひもで捕まえます。わなでも捕まえられます。</p>'}${this.camp.led.length ? `<h3>連れている動物</h3><ul class="spots">${this.camp.led.map((k, i) => `<li><i>${i + 1}</i><div><b>${esc(spOf(k).name)}</b></div><button data-go="${k.id}">野に放す</button></li>`).join('')}</ul>` : ''}`);
    const act = (sel: string, f: (b: HTMLButtonElement) => Promise<string | null>) => box.querySelectorAll<HTMLButtonElement>(sel).forEach(b => b.onclick = () => { box.querySelectorAll('button').forEach(x => { x.disabled = true; }); void f(b).then(m => { if (m) toast(m); }).catch(this.oops).then(() => { if (!this.closed && !$('#sheet').hidden) this.openPen(p0); }); });
    act('[data-f]', async b => { const i = b.dataset.f!, n = await this.camp.fodder(p.id, i); return n ? `${ITEMS[i].name}を${n}個入れました` : null; }); act('[data-out]', async b => await this.camp.outOfPen(p.id, +b.dataset.out!) ? '連れて歩きます' : `連れて歩けるのは${MAX_LED}頭までです`); act('[data-go]', async b => await this.camp.letGo(+b.dataset.go!) ? '野に放しました' : null);
    box.querySelectorAll<HTMLButtonElement>('[data-cut]').forEach(b => { b.onclick = () => { b.textContent = '本当に？'; b.classList.add('sure'); b.onclick = () => { b.disabled = true; void this.camp.slaughter(p.id, +b.dataset.cut!).then(g => { if (g) { toast(`${lootText(g.items)}を手に入れました`); this.showTool(); } if (!this.closed && !$('#sheet').hidden) this.openPen(p0); }).catch(this.oops); }; }; });
  }
  /** 村から300 m 以内の、おとなしい動物を狩る。10 m まで近づいて石槍を投げる */
  private huntFor(f: Folk, c: Vec3): Task | null {
    const taken = new Set([...this.prey].filter(([k]) => k !== f.key).map(([, v]) => v)), o = this.animals?.beasts.filter(o => o !== this.foe && !taken.has(o.key) && o.b.mood !== 'dead' && o.b.sp.huntable && o.b.sp.temperament === 'shy' && o.b.sp.massKg >= 1 && o.b.sp.massKg <= 300 && this.apart(o.b.d, c) < 300).sort((a, b) => this.apart(a.b.d, f.d) - this.apart(b.b.d, f.d))[0]; if (!o) return this.prowl(f, c); this.prey.set(f.key, o.key); let next = 0;
    const alive = () => !o.dead, cut: Task = { at: () => alive() ? o.b.d : null, stop: 1.4, speed: 2.6, until: this.clock + 90, reach: () => { if (!alive()) { f.task = null; return; } f.anim = 'PickUp'; f.animUntil = this.clock + 1.8; this.animals?.remove(o); if (this.carcass === o) this.carcass = null; this.prey.delete(f.key); const loot = (Object.entries(o.b.sp.yields) as Loot).filter(([, n]) => n > 0); f.task = this.carry(f, b => this.hamlet.bring(loot, b)); void this.host.store.discover(o.b.sp.atlasId, 'got', toGeo(o.b.d)).catch(e => console.error(e)); } };
    const S = styleOf(f.p.arm && !styleOf(f.p.arm).close ? f.p.arm : this.hamlet.bow()?.id), far = Math.max(10, S.range * 0.6); // 離れてねらえる武器なら、気づかれにくい
    return { at: () => alive() ? o.b.d : null, stop: far, speed: 3, until: this.clock + 100, reach: () => {
      if (o.b.mood === 'dead') { f.task = cut; return; } f.h = flat(comb([o.b.d, 1], [f.d, -1], [f.h, 1e-12]), f.d); if (this.clock < next) return; next = this.clock + 3; f.anim = 'Swing'; f.animUntil = this.clock + 0.8; const s = skillOf(f.p, 'hunt'); f.p.skill = { ...f.p.skill, hunt: Math.min(1, s + 0.004) };
      const hit = Math.random() < chase(S.aim, f.p.traits.brave, s, this.people.residents.filter(x => x !== f && x.p.job === 'hunt' && x.p.doing !== 'sleep').length); this.people.shots.push({ item: S.flies!, from: f.d, to: o.b.d, speed: S.speed, hit });
      if (hit && strike(o.b, 40 + Math.random() * 30, this.clock, f.d)) { f.task = cut; if (this.apart(f.d, this.dir) < 60) toast(`${f.p.name}が、${o.b.sp.name}をしとめました`); }
    } };
  }
  /** 近くに獲物が見えないとき、村の外へ狩りに行き、とれたら物置へ持って帰る */
  private prowl(f: Folk, c: Vec3): Task | null {
    const b = this.hamlet.box(f.d); if (!b) return null; const box = this.yard.frame(b).d; let s: ReturnType<AwayLife['prowl']> = null; for (let i = 0; i < 6; i++) { s = this.away.prowl(f, c, box, b.id); if (!s) break; if (groundRadius(this.T, s.way[0]).water === null && gentle(this.T, s.way[0]) > 0.6) break; s = null; } if (!s) { if (!this.hamlet.resting('hunt')) this.hamlet.rest('hunt', 30); return null; }
    const q = s, home: Task = { at: () => box, stop: 1.3, speed: 1.9, until: this.clock + 200, reach: () => { f.task = null; f.throwAt = this.clock + 2; f.anim = 'PickUp'; f.animUntil = this.clock + 1.1; void q.end().catch(e => console.error(e)); } }; let till = 0;
    return { at: () => q.way[0], stop: 6, speed: 2.4, until: this.clock + 260, reach: () => { if (!till) till = this.clock + q.sec; if (this.clock < till) { if (this.clock > f.animUntil) { f.anim = 'Swing'; f.animUntil = this.clock + 0.8; } return; } f.task = home; } };
  }
  /** 寝る所を割り当てる。留守の間の暮らしは away.ts */
  private housing() {
    const l = this.people.residents, beds = this.hamlet.beds(), key = `${l.map(f => f.key).join()}|${beds.map(b => b.id).join()}`;
    if (key !== this.beds) { this.beds = key; l.forEach((f, i) => { const b = beds[i]; f.p.bedId = b?.id; if (b) f.home = toDir(b.at) as Vec3; }); }
  }
  /** 空いている寝床：住民と、泊まっている旅人の分を引く */
  private freeBeds() { const l = this.hamlet.beds().map(b => ({ id: b.id, at: toDir(b.at) as Vec3 })), used = this.people.residents.length + (this.guests?.trips.reduce((a, t) => a + (t.bed === undefined ? 0 : t.keys.length), 0) ?? 0); return l.slice(used); }
  /** 旅人から見た、集落のようす */
  private townNow(): Town {
    const V = this.hamlet, l = this.people.residents, H = V.houses(), n = (...k: HouseKind[]) => H.filter(h => k.includes(h.kind)).length, c = this.center() ?? this.dir, fire = V.fire(), done = H.filter(h => (h.kind === 'cabin' && h.stage === 25) || h.kind === 'hall' || h.kind === 'shelter').length;
    return { pop: 1 + l.length + this.people.mates.length, food: V.days(l.length), beds: this.freeBeds().length, jobs: { gather: true, hunt: true, farm: n('farm') > 0, herd: H.some(h => h.kind === 'fence' && !!h.pen) || n('pen') > 0, cook: !!fire || n('stove') > 0, build: n('workbench', 'hall', 'mill') > 0 }, shops: n('farm', 'pen', 'furnace', 'workbench', 'mill', 'hall', 'anvil', 'potter', 'loom', 'stove', 'mason') + H.filter(h => h.kind === 'fence' && !!h.pen).length, safe: (fire?.lit ? 0.35 : 0.1) + Math.min(0.4, done * 0.14) + Math.min(0.2, n('fence') * 0.02) + (l.some(f => f.p.arm) ? 0.15 : 0), tech: this.host.store.craft.known.length + (n('waterwheel') ? 1 : 0) + (n('mill') ? 1 : 0), tempC: this.earth.f.tempC[this.cellOf(c)] - 0.0065 * Math.max(0, this.T.sample(c).height), room: l.length < MAX_RESIDENTS, big: l.length >= FREE_ROOM, call: this.steward.goals.on && this.steward.calling };
  }
  /** 近くで動いている機械（音に使う） */
  private engines(me: Vec3) { const n = this.net; return n ? this.camp.houses.flatMap(h => { const r = h.kind === 'mill' ? n.run.get(h.id) : null, at = r && r.pace > 0 ? comb([toDir(h) as Vec3, this.radius]) : null; return at && Math.hypot(...comb([at, 1], [me, -1])) < SEE_WORK ? [{ id: h.id, at, kind: String(h.mach ?? ''), k: Math.min(1, r!.pace) }] : []; }) : []; }
  /** 働く人の手もとの粒と、設備の動き。近くだけ */
  private labors(rel: (v: Vec3) => THREE.Vector3, dt: number) {
    if (this.dist > 60) { this.labor.points.visible = false; return; } const R = this.T.R, me = comb([this.dir, this.radius]), close = (p: Vec3) => Math.hypot(...comb([p, 1], [me, -1])) < SEE_WORK, desk = (id: number | null | undefined, d: Vec3): Vec3 => { const b = id == null ? null : this.built.get(id); return b ? comb([unit(b.at), Math.hypot(...b.at)]) : comb([unit(comb([d, 1], [this.face, 0.6 / R])), groundRadius(this.T, d).r]); };
    const l: Worker[] = this.people.all.filter(f => f.craft && this.clock < f.animUntil && !f.away).map(f => ({ key: f.key, craft: f.craft!, house: f.desk ?? null, at: f.desk != null && f.craft !== 'knock' ? desk(f.desk, f.d) : comb([unit(comb([f.d, 1], [f.h, 0.6 / R])), groundRadius(this.T, f.d).r]) })).filter(w => close(w.at)); if (this.handy && this.handy.until > this.clock) l.push({ key: 'me', craft: this.handy.craft, house: this.handy.desk, at: desk(this.handy.desk, this.dir) });
    for (const e of this.engines(me)) if (e.kind === 'saw' || e.kind === 'grind') { const b = this.built.get(e.id); if (b) l.push({ key: `e${e.id}`, craft: e.kind, house: null, at: b.at }); }
    const tops = this.camp.houses.filter(h => h.kind === 'furnace' || h.kind === 'stove').flatMap(h => { const b = this.built.get(h.id); if (!b || !close(b.at)) return []; const up = unit(b.at), F = this.yard.frame(h); return [{ id: h.id, at: h.kind === 'stove' ? comb([b.at, 1], [up, 1.6], [F.x, 0.26], [F.z, -0.2]) : comb([b.at, 1], [up, 1.5]) }]; });
    this.labor.update(dt, this.clock, l, tops, id => this.built.get(id)?.obj ?? null, rel, this.gl.domElement.height / 2 / Math.tan(this.cam.fov * Math.PI / 360), this.light);
  }
  // ---------- 時間の操作 ----------
  private timing() {
    this.flow = new TimeFlow({ camp: this.camp, away: this.away, people: this.people, hamlet: this.hamlet, env: () => this.around(), rain: f => this.rainOn(f), hour: () => this.hour(), home: () => { const c = this.center(); return !!c && this.apart(c, this.dir) < GATHER_R; }, water: () => { const w = this.waterNear(this.dir); return !!w && this.apart(w, this.dir) < 150; }, foe: () => this.threat(), guests: () => this.guests.trips.filter(t => t.state === 'here').map(t => t.id),
      tend: () => { this.grow(); const o: string[] = []; if (this.animals) for (const t of this.camp.keepAll(h => this.animals!.census(this.yard.frame(h).d, TRAP_R), true).trap) { this.animals.take(t.w.key); o.push(`🪤 わなに${t.w.sp.name}がかかりました`); } return o; }, hourly: () => { this.guests.tick(); this.housing(); this.steward.enlist(); }, clock: m => { this.clock += m; }, flush: () => this.host.store.flush(), changed: w => this.times?.changed(w), oops: this.oops });
    this.times = new FlowUi({ flow: this.flow, root: this.root, village: () => this.camp.village?.name ?? null, why: () => this.flowWhy(), time: () => this.time(), day: () => Math.max(0, Math.floor((this.camp.real() - (this.camp.village?.founded ?? this.camp.real())) / DAY_MS)) + 1, pop: () => this.people.residents.length, food: () => this.hamlet.days(this.people.residents.length), closed: () => this.closed, oops: this.oops, tips: () => [...this.steward.say.values()].filter(t => t.startsWith('⚠️')).slice(0, 3),
      report: () => { const s = this.away.reports.find(r => r.id === 'v' && !r.report.read); return s ? () => this.desk.report(s) : null; }, still: on => { this.blank = on; this.last = performance.now(); if (on) { void (this.sound.mix.c as AudioContext | null)?.suspend?.().catch(() => {}); } else { this.sound.mix.wake(); this.beds = ''; this.ground.redress(); quality.pace.rest(); } } });
    this.on(document as never, 'visibilitychange' as never, (() => { if (document.hidden && this.flow.moving) this.flow.play('画面を閉じたので、止めました'); }) as never);
  }
  openTime() { if (($('#sheet').hidden && !this.started) || this.down || this.asleep || this.flow.mode === 'skip') return; this.times.open(); }
  /** 早送りできないわけ */
  private flowWhy(): string | null { return this.flow.mode !== 'play' && this.flow.mode !== 'pause' ? null : this.swim ? '泳いでいる間は、早送りできません' : this.fishing.active ? '釣りをやめてから、選んでください' : this.works.view || this.halls.placing ? '工事の画面を閉じてから、選んでください' : this.away.catching ? '留守の間の計算が終わるまで、待ってください' : !this.animals && this.clock < 15 ? 'まわりの準備が終わるまで、待ってください' : this.camp.body.kcal < 150 || this.camp.body.water < 0.3 ? '先に、食べ物や水をとってください' : this.camp.body.temp < 35.4 && !this.flow.snug() ? '体が冷えています。火のそばか、屋根の下で暖まってください' : this.threat() ? `${this.threat()}が近くにいます。離れてから選んでください` : null; }
  /** 40 m までの、危ない動物 */
  private threat(): string | null { for (const o of this.animals?.beasts ?? []) { const b = o.b!; if (b.mood !== 'dead' && (b.mood === 'charge' || b.stalking || b.sp.temperament !== 'shy') && this.gapTo(o as One & { b: Beast }) < 40) return b.sp.name; } return null; }
  /** 早送りの間の姿：夜は眠り、昼は座って休む */
  private rest() { const n = this.flow.sleeping ? 'Sleep' : 'Sit', c = this.acts[n]; if (!c || this.blend.act === n) return; c.setLoop(THREE.LoopOnce, 1); c.clampWhenFinished = true; this.play(n); }
  private villageTick() {
    if (this.frames % 40 === 3 && (!this.away.catching || this.away.flowing) && !this.away.busy) this.guests.tick();
    const c = this.center(); if (!c || this.frames % 60 !== 11) return; this.housing(); this.steward.enlist(); if (!this.away.catching && this.steward.goals.on) void this.steward.tick(); else if (!this.steward.goals.on && this.foreman.active.some(o => o.auto)) void this.steward.tick();
  }
  /** 切ってよい木がまとまっている所。建物のすぐそばは切らない */
  private grove(from: Vec3): Pick<Order, 'lat' | 'lon' | 'rot' | 'w' | 'h'> | null { const l = this.wild.around(from, 160).filter(p => p.k && p.shape < 4 && !this.nature.felled(p.id) && this.apart(p.at, from) > 16 && !this.camp.houses.some(h => this.apart(toDir(h) as Vec3, p.at) < 9)).sort((a, b) => this.apart(a.at, from) - this.apart(b.at, from)).slice(0, 40); let best: Vec3 | null = null, n = 0; for (const p of l) { const k = l.filter(q => this.apart(q.at, p.at) < 7).length - this.apart(p.at, from) / 60; if (k > n) { n = k; best = p.at; } } return best && { ...toGeo(best), rot: 0, w: 7, h: 7 }; }
  /** 村に住んでもらう。村が無ければ、名前を付けてつくる */
  private askLive(f: Folk) {
    const v = this.camp.village, c = this.center(), near = this.near3('storage', VILLAGE_R), l = this.people.residents, here = c && this.apart(c, this.dir) < VILLAGE_R + 15; const back = (m: string) => this.openTalk(m, false, f);
    if (v && l.length && !here) return back(`${v.name}に戻ってから、頼んでね`); if (f.p.role !== 'resident' && l.length >= MAX_RESIDENTS) return back(`村に住めるのは${MAX_RESIDENTS}人までだね`); if (f.p.role !== 'resident' && l.length >= FREE_ROOM && this.freeBeds().length < 1) return back('空いている寝床が無いね。寝床か小屋を増やしてから、また誘ってね');
    if (!here && !near) return back('物置のある所なら、住めるよ。取った物をしまえるからね'); if (here && v) return this.pickWork(f);
    const box = sheet('村をつくる', `<p>この物置のまわりを、村にします。${v ? `今の「${esc(v.name)}」は、ここに移ります。` : ''}</p><form class="rename"><label>村の名前<input maxlength="16" value="${esc(v?.name ?? DEFAULT_VILLAGE_NAME)}" enterkeyhint="done"></label><button class="go">決める</button></form>`);
    $<HTMLFormElement>('form', box).onsubmit = e => { e.preventDefault(); const name = $<HTMLInputElement>('input', box).value; void this.camp.found(name, { lat: near!.lat, lon: near!.lon }).then(ok => { if (this.closed) return; if (!ok) return toast('名前を入れてください'); toast(`${this.camp.village!.name}ができました`); this.beds = ''; this.pickWork(f); }).catch(this.oops); };
  }
  private pickWork(f: Folk) {
    const row = (id: string, icon: string, name: string, note: string, on: boolean) => `<li><span>${icon}</span><div><b>${name}</b><small>${note}</small></div><button class="go" data-w="${id}" ${on ? 'disabled' : ''}>${on ? '今の仕事' : '頼む'}</button></li>`, live = f.p.role === 'resident';
    const box = sheet(`${esc(f.p.name)}の仕事`, `<ul class="items">${WORKS.map(w => row(w.id, w.icon, f.p.life?.best === w.id ? `${w.name} ⭐得意` : w.name, w.note, live && !f.p.auto && f.p.job === w.id)).join('')}${row('auto', '🧠', 'おまかせ', '備蓄の目標を見て、足りない物の仕事を自分で選ぶ', live && !!f.p.auto)}${row('', '🏡', 'のんびり', '決まった仕事をせず、村で暮らす', live && !f.p.auto && !f.p.job)}</ul>`);
    box.querySelectorAll<HTMLButtonElement>('[data-w]').forEach(b => b.onclick = () => { b.disabled = true; const c = this.center()!, i = this.people.residents.length, a = i * 2.4, n = flat([0.3, 1, 0.2], c), home = live ? null : unit(comb([c, 1], [n, Math.cos(a) * 4 / this.T.R], [cross(n, c), Math.sin(a) * 4 / this.T.R])); const auto = b.dataset.w === 'auto'; f.p.auto = auto || undefined; if (!auto) delete f.p.auto; if (auto) delete f.p.own; else f.p.own = true; void this.people.role(f, 'resident', (auto ? null : b.dataset.w || null) as Work | null, home).then(() => { if (auto && !this.steward.goals.on) void this.steward.set(g => { g.on = true; }).catch(this.oops); if (this.closed) return; this.beds = ''; this.housing(); f.throwAt = 0; f.helpAt = 0; const w = WORKS.find(x => x.id === f.p.job); this.openTalk(auto ? 'まかせて。足りない物を見て、働くね' : w ? `わかった、${w.name}をするよ` : 'じゃあ、村でのんびり暮らすね', false, f); }).catch(this.oops); });
  }
  openVillage() { this.desk.town('folk'); }
  // ---------- 服・寝床・小屋・昼と夜 ----------
  private dressUp() { this.rig?.sync(this.host.store.gear as Parameters<GearRig['sync']>[0]); }
  private hour() { return hourAt(this.camp.clock.min, toGeo(this.dir).lon); }
  /** 太陽の高さ −1〜1 */
  private sunUp() { return dot(sunDir(this.camp.clock.min) as Vec3, this.dir); }
  private near3(kind: HouseKind, r: number): House | null { return this.yard.near(kind, this.dir, r); }
  /** 小屋か、屋根のある家の中 */
  private indoors() { return !!this.near3('shelter', 1.8) || !!this.yard.home(this.dir); }
  /** 木・岩・建物にめり込まない位置。跳んでいる間は、柵を越えられる */
  private solid(p: Vec3, fences: boolean): Vec3 { const q = this.ground.push(p), r = Math.hypot(...q), d = unit(q), e = this.yard.push(d, 0.3, fences); return e === d ? q : comb([e, r]); }
  private around() { const heat = Math.max(0, ...this.hearthsAt().map(d => 1 - d / 6)); return { airC: this.env().tempC, fireHeat: heat, bed: !!this.near3('bed', 1.6), shelter: this.indoors(), wet: this.swim || (this.sky2 === 'rain' && !this.indoors()), clothing: warmth(this.host.store.gear) }; }
  /** そこに建てられない理由。建てられるなら null。face：建てる人が向いている方 */
  private siteProblem(kind: HouseKind, at: Vec3, face: Vec3, far = false, ours = false): string | null {
    if (!ours && this.atWork(at, 2)) return groundRadius(this.T, at).water !== null ? '水の上には建てられません' : '仲間が作業しています。終わってから建ててください'; const h = HOUSES[kind]; if (kind !== 'waterwheel' && kind !== 'trap') { const v = this.T.rivers?.nearest(at, 9, true); if (v && v.m < v.reach.r.w + 1.5 + Math.max(h.w, h.d) / 2) return '川の中には建てられません'; } if (kind === 'well') { const t = Math.max(0, this.T.sample(at).height - this.rivers.planner.table(at)); if (t > 8) return `地下水が約${Math.ceil(t)} m と深く、ここでは井戸を掘れません（8 m まで）`; }
    return this.siting.problem(kind, at, face, far ? undefined : () => this.ground.crowded(comb([at, groundRadius(this.T, at).r]), kind === 'fence' ? 0.4 : Math.max(h.w, h.d) / 2));
  }
  /** 設計した建物を置けるか。slope：少しならせば置ける坂 */
  private hallSite(at: Vec3, rot: number, w: number, d: number, far = false): { r: number; why: string | null; slope: boolean; rise: number } {
    const R = this.T.R, f = frameOf({ ...toGeo(at), rot }), g = groundRadius(this.T, at), bad = (why: string) => ({ r: g.r, why, slope: false, rise: 0 }), nx = Math.ceil(w / 1.6), nz = Math.ceil(d / 1.6); let lo = Infinity, hi = -Infinity; for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) { const q = groundRadius(this.T, unit(comb([at, 1], [f.x, (i / nx - 0.5) * w / R], [f.z, (j / nz - 0.5) * d / R]))); if (q.water !== null) return bad('水の上には建てられません'); lo = Math.min(lo, q.r); hi = Math.max(hi, q.r); }
    if (this.atWork(at, Math.max(w, d) / 2 + 1)) return bad('仲間が作業しています'); if (this.yard.rect(at, rot, w, d) || this.camp.fires.some(q => this.apart(toDir(q) as Vec3, at) < Math.min(w, d) / 2 + 1)) return bad('ほかの物に近すぎます'); const wide = Math.max(w, d) / 2 + 0.2; if (far ? this.wild.crowded(this.wild.around(this.center() ?? at, VILLAGE_R + 45), at, wide, i => this.nature.felled(i)) : this.ground.crowded(comb([at, g.r]), wide)) return bad('木や岩が近すぎます'); if (hi - lo > 1.6) return bad('坂が急です。先に整地しましょう'); return { r: hi, why: null, slope: hi - lo > 0.12, rise: hi - lo };
  }
  /** 掘ったり、ならしたりしている最中の範囲か */
  private atWork(d: Vec3, pad: number) { return this.foreman.active.some(o => ['level', 'dig', 'fill', 'canal', 'mine'].includes(o.kind) && this.apart(toDir(o) as Vec3, d) < 40 && this.foreman.inside(o, d, pad)); }
  /** 正面を、face の反対（建てる人の側）に向けたときの角度 */
  private facing(at: Vec3, face: Vec3) { return facing(at, face); }
  /** 村の中で、建てられる所を内側から探す。入り口は村の中心を向く */
  /** 村の中で、仲間が建てる所。who：建てに行く人 */
  private findSite(kind: HouseKind, who = ''): Site | null { return this.siting.find(kind, d => this.apart(d, this.dir) > 3 && !this.atWork(d, 2), who); }
  /** 水車を、向いている方の水辺でいちばん力の出る所に建てる */
  private buildWheel() {
    const h = HOUSES.waterwheel; if (this.swim) return toast('岸に上がって、水の方を向いてください'); const w = siteFor(this.T, this.dir, this.face); if (!w) return toast('流れのある水がありません。湖と同じ高さの水路では回りません。「集落」→「人工河川」で、水車を回せる川を計画できます'); if (this.camp.houses.some(o => o.kind === 'waterwheel' && this.apart(toDir(o) as Vec3, w.at) < 3)) return toast('ほかの水車に近すぎます'); if (missing(this.host.store.bag, h.recipe).length) return toast('材料が足りません');
    // 建てる前に、予想の力と、動かせる機械を見せる
    const box = sheet('水車を建てる', `<dl class="facts tri"><div><dt>種類</dt><dd>${WHEELS[w.kind].name}</dd></div><div><dt>予想の力</dt><dd>約${w.watts} W</dd></div><div><dt>落差</dt><dd>${w.head.toFixed(1)} m</dd></div><div><dt>回転</dt><dd>${w.rpm}回/分</dd></div></dl><h3>この力で動かせる機械</h3><p class="can">${canHtml(w.watts, w.rpm, this.rivers.part(w.at))}</p>${w.watts < 80 ? '<p class="warn">⚠️ 流れが弱い所です。落差のある所のほうが、力が出ます</p><button class="btn wide" data-leat>🏞 水車を回せる川を計画する</button>' : ''}<button class="go wide" data-build>ここに建てる</button>`);
    box.querySelector<HTMLButtonElement>('[data-leat]')?.addEventListener('click', () => void this.riverDesk.plan('wheel').catch(this.oops)); const go = $<HTMLButtonElement>('[data-build]', box); go.onclick = () => { go.disabled = true; this.raiseWheel(w); };
  }
  private raiseWheel(w: NonNullable<ReturnType<typeof siteFor>>) {
    hideSheet(); this.pose('PickUp', 1.8); void this.camp.raise('waterwheel', toGeo(w.at), this.facing(w.at, comb([w.dir, -1])), { watts: w.watts, rpm: w.rpm, head: Math.round(w.head * 100) / 100, flow: Math.round(w.speed * 100) / 100 }).then(ok => { if (!this.closed) toast(ok ? `🎡 ${WHEELS[w.kind].name}を建てました。力は約${w.watts} W です` : '材料が足りません'); }).catch(this.oops);
  }
  private atMill() { const o = this.engine; if (!o) return; if (o.kind === 'mill') this.mills.open(o.id); else this.mills.wheel(o); }
  /** 近くの水車の流れを測り直し、機械を今の時刻まで進める。離れている水車は、最後に測った力のまま */
  private runMills() {
    const l = this.camp.houses; if (!l.some(h => h.kind === 'waterwheel')) return; for (const h of l) if (h.kind === 'waterwheel') { const d = toDir(h) as Vec3; if (this.apart(d, this.dir) > 22 || this.away.catching) continue; if (this.rivers.owns(h)) { const o = this.rivers.R.mill(d); this.wheelR.set(h.id, o ? this.T.R + o.low : groundRadius(this.T, d).r); continue; } const m = measure(this.T, d), g = groundRadius(this.T, d); this.wheelR.set(h.id, m ? m.low : g.water ?? g.r); const w = m?.watts ?? 0; if (Math.abs(w - (h.watts ?? 0)) > Math.max(3, (h.watts ?? 0) * 0.04)) { h.watts = w; h.rpm = m?.rpm ?? 0; h.head = Math.round((m?.head ?? 0) * 100) / 100; h.flow = Math.round((m?.speed ?? 0) * 100) / 100; } }
    const made = runAll(l, this.camp.now(), this.T.R); this.net = network(l, this.T.R); if (made && !this.away.catching && this.clock - this.ranAt > 10) { this.ranAt = this.clock; void this.camp.save().catch(this.oops); }
  }
  /** 水車・機械を回し、つながった物の間に軸を渡す */
  private spin(rel: (v: Vec3) => THREE.Vector3) {
    const n = this.net; if (!n) { if (this.rods.size) { for (const x of this.rods.values()) this.scene.remove(x.m); this.rods.clear(); } if (this.camp.houses.some(h => h.kind === 'waterwheel')) this.net = network(this.camp.houses, this.T.R); return; }
    const by = new Map(this.camp.houses.map(h => [h.id, h])), end = (h: House): Vec3 => { const d = this.yard.frame(h).d; return comb([d, h.kind === 'waterwheel' ? this.axleR(h) : groundRadius(this.T, d).r + AXIS]); }; for (const [i, x] of this.rods) if (!n.from.has(i) || !by.has(i) || !by.has(n.from.get(i)!)) { this.scene.remove(x.m); this.rods.delete(i); }
    for (const h of this.camp.houses) { const o = this.built.get(h.id); if (o && o.obj.visible && (h.kind === 'waterwheel' || h.kind === 'mill') && this.apart(this.yard.frame(h).d, this.dir) < 90) turn(o.obj, h, n, this.clock); }
    for (const [i, j] of n.from) { const a = by.get(i), b = by.get(j); if (!a || !b) continue; let x = this.rods.get(i); if (!x || this.frames % 90 === 0) { const p = end(a), q = end(b), m = rodTo(x?.m ?? null, new THREE.Vector3(...comb([q, 1], [p, -1]))); if (!x) this.scene.add(m); this.rods.set(i, x = { m, a: p, b: q }); } x.m.position.copy(rel(comb([x.a, 0.5], [x.b, 0.5]))); x.m.visible = x.m.position.length() < 300; }
  }
  /** 水車の軸の高さ。羽根の先が、下流の水に少しつかる */
  private axleR(h: House) { let r = this.wheelR.get(h.id); if (r === undefined) { const d = toDir(h) as Vec3, m = measure(this.T, d), g = groundRadius(this.T, d); this.wheelR.set(h.id, r = m ? m.low : g.water ?? g.r); } return r + WHEEL_D / 2 - 0.28; }
  private build(kind: HouseKind) {
    if (kind === 'waterwheel') return this.buildWheel();
    const h = HOUSES[kind], R = this.T.R, far = kind === 'fence' ? 1.1 : Math.max(h.w, h.d) / 2 + (kind === 'bed' ? 0.7 : 1), side = cross(this.face, this.dir), at0 = unit(comb([this.dir, 1], [this.face, far / R])), at = kind === 'fence' ? this.yard.snap(at0, side) : at0, no = this.swim ? '水の上には建てられません' : this.siteProblem(kind, at, this.face); if (no) return toast(no);
    const rot = this.facing(at, this.face), geo = toGeo(at);
    const said: Record<HouseKind, string> = { hall: '', well: '井戸を掘りました。そばに立つと、水を飲んだり、くんだりできます', anvil: '金床を置きました。炉のそばなら、金属をたたけます', potter: 'ろくろを置きました。粘土で形を作れます', loom: '織機を置きました。糸と布を作れます', stove: 'かまどを作りました。料理と保存食を作れます', mason: '石切り台を置きました。切り石を作れます', bed: '寝床を作りました。上に乗ると眠れます', shelter: '小屋を建てました。中に入ると暖かく、眠れます', storage: '物置を作りました。近づくと、物をしまえます', fence: '柵を立てました。続けて立てると、端がつながります', farm: '畑を作りました。近づくと、種や実を植えられます', pen: '囲いを作りました。捕まえた動物を連れて来て、入れましょう', trap: 'わなをしかけました。動物がかかると知らせます', furnace: '炉を作りました。近づくと、物を焼けます', waterwheel: '', shaft: '中継の軸を立てました。7 m 以内の水車や機械と、つながります', mill: '機械小屋を建てました。近づいて、中に置く機械を選びます', workbench: '作業台を作りました。そばで作ると、近くの物置の材料も使えます', cabin: `家の場所を決めました。近くで丸太を積みます（全部で${CABIN_LOGS}本）` };
    hideSheet(); this.pose('PickUp', kind === 'fence' ? 0.8 : 1.4); const face = this.face, fits = !missing(this.host.store.bag, h.recipe).length; void (fits ? this.works.foundation(kind, at, face) : Promise.resolve(false)).then(() => this.camp.raise(kind, geo, rot)).then(async ok => { if (this.closed) return; if (!ok) return toast(this.camp.houses.length >= 200 ? '建てられる数がいっぱいです' : '材料が足りません'); if (kind === 'shelter' && !this.host.store.home) { await this.host.store.add(geo, 'わが家'); toast('小屋を建てました。ここが「帰る場所」になります'); } else toast(said[kind]); }).catch(this.oops);
  }
  // ---------- 畑・物置・丸太の家 ----------
  /** 発明と炉で使える物置：作業台か炉のまわり */
  private storesNear(): House[] { const c = this.near3('furnace', 3.2) ?? this.near3('workbench', BENCH_NEAR); return c ? this.camp.houses.filter(b => (b.kind === 'storage' || b.kind === 'anvil') && this.apart(this.yard.frame(b).d, this.yard.frame(c).d) < BENCH_BOX) : []; }
  /** 進んだ道具ができたら、もっと深く掘れる */
  private deeper() { const own = [this.host.store.bag, ...this.camp.houses.map(b => b.items ?? {}), ...this.people.all.map(f => Object.fromEntries(f.p.bag))].flatMap(inventedIn).map(i => read(i)!).filter(d => d.head === 'm' || d.head === 'v' || d.back === 'm' || d.back === 'v').map(d => STUFF[d.head === 'm' || d.head === 'v' ? d.stuff : d.backStuff].era); const L = LIMITS[own.includes('iron') ? 'iron' : own.includes('bronze') ? 'bronze' : 'stone'], up = deeperBy(Object.assign({}, ...this.camp.houses.map(b => b.items ?? {}), this.host.store.bag)); this.works.D.limit = { ...L, dig: Math.min(20, L.dig + up) }; }
  /** その土地で育つか。水路から水がしみる畑は、雨が少なくても育つ */
  private suit(o: House, kind: string) { const at = this.nature.env(comb([toDir(o) as Vec3, this.radius])); return { tempC: at.tempC, suit: cropSuit(kind, at, o.wet) }; }
  /** そばの畑・物置・作りかけの家を探して、ボタンに出す */
  private yard1(ok: boolean, put: (a: string, s: string | null) => void) {
    if (this.clock - this.grewAt > 2 && !this.away.catching) { this.grewAt = this.clock; this.grow(); }
    const h = ok && this.busy <= 0 && this.foe?.b.mood !== 'charge', c = (this.plot = h ? this.near3('farm', 2.6) : null)?.crop, k = c && CROPS[c.kind]; this.box = h ? this.near3('storage', 1.9) : null; const site = h ? this.near3('cabin', 3.6) : null; this.site = site && (site.stage ?? 0) < CABIN_STAGES ? site : null;
    put('farm', !this.plot ? null : !c || !k ? '🌱 畑に植える' : c.growth >= 1 ? `${k.icon} ${k.name}を収穫する` : c.moist < likes(c.kind)[0] && this.host.store.bag.water_bark > 0 ? '💧 畑に水をやる' : `${k.icon} 畑のようす`); put('store', this.box ? '📦 物置を開く' : null); put('bench', h && this.near3('workbench', 2) ? '🪚 作業台で作る' : null); this.oven = h ? this.near3('furnace', 2.2) : null; put('kiln', this.oven ? '🏺 炉で焼く' : null); this.engine = h ? this.near3('mill', 2) ?? this.near3('waterwheel', 3) : null; put('mill', this.engine ? this.engine.kind === 'mill' ? '⚙️ 機械を見る' : '🎡 水車を見る' : null); put('stack', this.site ? cabinText(this.site.stage ?? 0) : null);
    this.post = h ? STATIONS.filter(k => k !== 'anvil').map(k => this.near3(k, 1.9)).find(x => x) ?? null : null; put('station', this.post ? `${HOUSES[this.post.kind].icon} ${HOUSES[this.post.kind].name}で作る` : null); this.hallNow = h && !this.halls.placing ? this.camp.houses.find(o => { if (o.kind !== 'hall') return false; const l = this.yard.local(o, this.dir, 10); return !!l && Math.abs(l[0]) < o.plan!.w / 2 + 1.5 && Math.abs(l[1]) < o.plan!.d / 2 + 1.5; }) ?? null : null; put('hall', this.hallNow ? this.halls.label(this.hallNow) : null); this.halls.buttons(put, ok && this.busy <= 0);
  }
  private grow() { this.rivers.tick(); this.runMills(); this.camp.grow((o, k) => this.suit(o, k), (o, min, t) => this.weather.at(this.cellOf(toDir(o) as Vec3), min, t) === 'rain'); }
  private stack() {
    const o = this.site; if (!o || !this.free()) return; const s = o.stage ?? 0, bag = this.host.store.bag;
    if (s < CABIN_LOGS ? !(bag.log > 0) : Object.entries(ROOF).some(([i, n]) => (bag[i] ?? 0) < n!)) return toast(s < CABIN_LOGS ? `丸太がいります（あと${CABIN_LOGS - s}本）。石斧で木を切り倒すと手に入ります` : `屋根には、${Object.entries(ROOF).map(([i, n]) => `${ITEMS[i].name}${n}`).join('と')}がいります`);
    this.pose('PickUp', s < CABIN_LOGS ? 0.45 : 1.4); void this.camp.stack(o.id).then(async ok => { if (!ok || this.closed) return; if (s + 1 === CABIN_LOGS) toast('丸太を積み終わりました。次は屋根です'); else if (s + 1 >= CABIN_STAGES) { if (!this.host.store.home) { await this.host.store.add({ lat: o.lat, lon: o.lon }, 'わが家'); toast('丸太の家ができました。ここが「帰る場所」になります'); } else toast('丸太の家ができました。中は暖かく、動物も入れません'); } }).catch(this.oops);
  }
  private tendFarm() {
    const o = this.plot; if (!o || !this.free()) return; const c = o.crop;
    if (c && c.growth >= 1) { this.pose('PickUp', 1.1); void this.camp.harvest(o.id).then(g => { if (g && !this.closed) { toast(`${ITEMS[g.item].icon} ${ITEMS[g.item].name}×${g.n}を収穫しました`); void this.host.store.discover(ITEMS[g.item].atlasId, 'got', { lat: o.lat, lon: o.lon }).catch(e => console.error(e)); } }).catch(this.oops); return; }
    if (c && c.moist < likes(c.kind)[0] && this.host.store.bag.water_bark > 0) { this.pose('PickUp', 0.9); void this.camp.water(o.id).then(ok => { if (ok && !this.closed) toast('畑に水をやりました'); }).catch(this.oops); return; }
    this.openFarm(o);
  }
  private openFarm(o: House) {
    const c = o.crop, bag = this.host.store.bag, soil = this.camp.soil(o);
    if (c) { const k = CROPS[c.kind], pc = Math.floor(c.growth * 100), [lo, hi] = likes(c.kind), soil = soilText(c.kind, c.moist), fast = Math.round(thirst(c.kind, c.moist) * 100), irr = (o.wet ?? 0) > 0.15; sheet(esc(k.name), `<div class="bond"><span>${cropStage(c)}</span><div role="img" aria-label="育ち ${pc}%"><i class="leafy" style="width:${pc}%"></i></div><span>${pc}%</span></div><div class="bond"><span>💧 土の水</span><div role="img" aria-label="土の水 ${Math.round(c.moist * 100)}%"><i class="fit" style="left:${lo * 100}%;width:${(hi - lo) * 100}%"></i><i class="wet" style="width:${Math.round(c.moist * 100)}%"></i></div><span>${{ dry: '乾いている', low: '少なめ', good: 'ちょうどよい', wet: '多すぎ' }[soil]}</span></div><p>育つ速さは、ふつうの${fast}%です。${soil === 'dry' || soil === 'low' ? irr ? '水路の水がしみるまで、少し待ちましょう。' : '水をやるか、水路を近く（9 m まで）に引くと、早く育ちます。' : soil === 'wet' ? '水が多すぎます。水路を少し離すか、入口をうめましょう。' : ''}</p><p class="fine">${irr ? '🌊 水路や川から、水がしみてきています。水やりはほとんどいりません。' : '緑の印が、この作物にちょうどよい水の量です。'}</p><p class="fine">ふつうの速さなら、約${k.days}日（遊ぶ時間で約${k.days * 24}分）で約${harvestOf(c.kind, { soil: this.camp.soil(o), well: c.well })}個実ります。ここは${soilName(this.camp.soil(o))}です。水と気候が合うほど、多く取れます。閉じている間も育ちます。</p>`); return; }
    const l = Object.entries(CROPS).map(([id, k]) => ({ id, k, s: this.suit(o, id).suit, have: bag[k.seed] ?? 0 })).filter(x => x.s > 0).sort((a, b) => +(b.have >= b.k.seedN) - +(a.have >= a.k.seedN) || b.s - a.s);
    const box = sheet('畑に植える', l.length ? `<p>この土地の気候で育つ物です。ここは${soilName(soil)}です。</p><ul class="items">${l.map(({ id, k, s, have }) => `<li><span>${k.icon}</span><div><b>${esc(k.name)}</b><small><i class="${have >= k.seedN ? 'ok' : 'lack'}">${ITEMS[k.seed].name} ${Math.min(have, k.seedN)}/${k.seedN}</i>${have < k.seedN ? `<br>👉 ${esc(k.plant.name)}から取れます` : ''}<br>約${k.days}日で約${harvestOf(id, { soil, well: 0.7 + 0.3 * s })}個・${s > 0.6 ? 'よく育つ' : 'ゆっくり育つ'}</small></div><button class="go" data-sow="${id}" ${have < k.seedN ? 'disabled' : ''}>植える</button></li>`).join('')}</ul>` : '<p>この土地の気候では、今ある作物は育ちません。もっと暖かい所や、雨の多い所で試してください。</p>');
    box.querySelectorAll<HTMLButtonElement>('[data-sow]').forEach(b => b.onclick = () => { b.disabled = true; const id = b.dataset.sow!; void this.camp.plant(o.id, id, this.suit(o, id).suit).then(ok => { if (this.closed) return; hideSheet(); if (ok) { this.pose('PickUp', 1.2); toast(`${CROPS[id].name}を植えました。水をやると早く育ちます`); } }).catch(this.oops); });
  }
  private openStore(out = false, o = this.box) {
    if (!o || ($('#sheet').hidden && !this.free())) return; const cur = () => this.camp.houses.find(p => p.id === o.id), box0 = cur(); if (!box0) return hideSheet(); const l = Object.entries(out ? box0.items ?? {} : this.host.store.bag).filter(([i, n]) => n > 0 && ITEMS[i]), verb = out ? '出す' : 'しまう';
    const box = sheet('物置', `<div class="two" role="tablist"><button role="tab" data-o="0" aria-selected="${!out}">しまう</button><button role="tab" data-o="1" aria-selected="${out}">出す（${Object.keys(box0.items ?? {}).length}）</button></div>${l.length ? `<ul class="items">${l.map(([i, n]) => `<li><span>${ITEMS[i].icon}</span><div><b>${esc(ITEMS[i].name)}</b><small>${out ? '物置に' : '手もとに'} ${n}</small></div>${n > 1 ? `<button data-mv="${i}" data-n="1">1つ</button>` : ''}<button class="go" data-mv="${i}" data-n="${n}">${n > 1 ? '全部' : verb}</button></li>`).join('')}</ul>` : `<p>${out ? '物置は空です。' : 'しまえる物を持っていません。'}</p>`}`);
    const again = (t: boolean) => { const y = $('#sheet .body').scrollTop; this.openStore(t, o); if (t === out) $('#sheet .body').scrollTop = y; }; box.querySelectorAll<HTMLElement>('[data-o]').forEach(b => b.onclick = () => again(b.dataset.o === '1'));
    box.querySelectorAll<HTMLButtonElement>('[data-mv]').forEach(b => b.onclick = () => { box.querySelectorAll<HTMLButtonElement>('[data-mv]').forEach(x => { x.disabled = true; }); void this.camp.stow(o.id, b.dataset.mv!, (out ? -1 : 1) * +b.dataset.n!).catch(this.oops).then(() => { if (this.closed || $('#sheet').hidden) return; this.showTool(); this.dressUp(); this.ground.redress(); again(out); }); });
  }
  private plans = new Map<number, { p: Plan; n: number }>(); private planN = 0;
  private sleepWhy(): string | null { return this.camp.body.fatigue < 15 && this.sunUp() > -0.05 ? 'まだ眠くありません。疲れるか、夜になると眠れます' : null; }
  private sleep() {
    if (!this.free()) return; const w = this.sleepWhy(); if (w) return toast(w); const bed = this.near3('bed', 1.6); if (bed) { this.dir = toDir(bed); const n = flat(Math.abs(this.dir[1]) < 0.9999 ? [0, 1, 0] : [0, 0, -1], this.dir), a = bed.rot * Math.PI / 180; this.face = unit(comb([n, Math.cos(a)], [cross(n, this.dir), Math.sin(a)])); this.look = flat(this.look, this.dir); }
    this.sneak(false); this.asleep = true; this.stick = null; $('.stick', this.root).hidden = true; const c = this.acts.Sleep; if (c) { c.setLoop(THREE.LoopOnce, 1); c.clampWhenFinished = true; this.play('Sleep'); } this.root.classList.add('sleeping'); $('.dream', this.root).hidden = false;
  }
  wake(why: string) { if (!this.asleep) return; this.asleep = false; this.root.classList.remove('sleeping'); $('.dream', this.root).hidden = true; this.play('Idle'); this.ground.redress(); this.hurtAt = Math.min(this.hurtAt, this.clock); if (why) toast(why); void this.camp.save().catch(this.oops); }
  /** 眠っている間：時間が30倍で進む */
  private dream() {
    const b = this.camp.body, t = `眠っています　${this.time()}`, e = $('.dream b', this.root); if (e.textContent !== t) e.textContent = t;
    if (b.fatigue <= 2 && this.sunUp() > -0.05) this.wake('よく眠れました'); else if (b.temp < 35.2) this.wake('寒くて目が覚めました。火や服で暖まりましょう'); else if (b.water < 0.2 || b.kcal < 50) this.wake('のどのかわきと空腹で、目が覚めました');
  }
  private time() { const h = this.hour(); return `${Math.floor(h)}:${String(Math.floor(h % 1 * 60)).padStart(2, '0')}`; }
  /** 寝床と小屋を地面に出す。中に入ったら、屋根をすかす */
  /** 建物の床の高さ：中の地面のいちばん高い所 */
  private floorR(p: House) { const f = this.yard.frame(p), { w, d } = p.plan!; let m = 0; for (let i = 0; i <= 6; i++) for (let j = 0; j <= 6; j++) m = Math.max(m, groundRadius(this.T, unit(comb([f.d, 1], [f.x, (i / 6 - 0.5) * w / this.T.R], [f.z, (j / 6 - 0.5) * d / this.T.R]))).r); return m - 0.03; }
  private halls0 = '';
  private town(rel: (v: Vec3) => THREE.Vector3) {
    if (this.frames % 20 === 0) { const l = this.camp.houses.filter(h => h.kind === 'hall' && h.plan && this.apart(this.yard.frame(h).d, this.dir) < 60), key = l.map(h => h.id).join(); if (key !== this.halls0) { this.halls0 = key; this.ground.bare = l.length ? p => { const d = unit(p); return l.some(h => { const q = this.yard.local(h, d, 8); return !!q && Math.abs(q[0]) < h.plan!.w / 2 + 0.1 && Math.abs(q[1]) < h.plan!.d / 2 + 0.1; }); } : null; this.ground.redress(); } }
    const sort = this.frames % 6 === 2 || this.built.size !== this.camp.houses.length || this.homes !== this.camp.houses; this.homes = this.camp.houses; if (sort) { const ids = new Set(this.camp.houses.map(p => p.id)); for (const [id, h] of this.built) if (!ids.has(id)) { this.scene.remove(h.obj); if (h.row) this.rowAt = null; else wipe(h.obj); this.built.delete(id); } } const far0 = quality.look.build; if (sort) { const id = this.near3('shelter', 3.2)?.id ?? -1; if (id !== this.within) { const old = this.within; this.within = id; for (const x of [old, id]) { const h = this.built.get(x); if (h) { this.scene.remove(h.obj); if (!h.row) wipe(h.obj); this.built.delete(x); this.rowAt = null; } } } }
    for (const p of this.camp.houses) {
      // 形が変わったかは、1秒に5回だけ確かめる。ふだんは、置き直すだけ
      { const h = this.built.get(p.id); if (h && !sort) { if (!h.row) this.site3(p, h, rel, far0); continue; } }
      const look = p.kind === 'hall' ? `${p.stage}${p.plan === this.plans.get(p.id)?.p ? '' : (this.plans.set(p.id, { p: p.plan!, n: ++this.planN }), '')}${this.plans.get(p.id)!.n}${(p.stage ?? 0) < stepsOf(p.plan!) ? Object.values(p.items ?? {}).join() : ''}` : p.kind === 'cabin' || p.kind === 'furnace' ? `${p.stage}` : p.kind === 'mill' ? `${p.mach}${p.cogs}${p.fine}${p.kara ? JSON.stringify(p.kara) : ''}` : p.crop ? `${p.crop.kind}${Math.floor(p.crop.growth * 10)}` : ''; let h = this.built.get(p.id); if (h && h.look !== look) { this.scene.remove(h.obj); if (!h.row) wipe(h.obj); this.built.delete(p.id); h = undefined; }
      if (!h) {
        const f = this.yard.frame(p), R = this.T.R, high = (x: number, z: number) => { const d = unit(comb([f.d, 1], [f.x, x / R], [f.z, z / R])); return comb([d, groundRadius(this.T, d).r]); }, obj = ROWS.has(p.kind) && p.id !== this.within ? new THREE.Group() : p.kind === 'cabin' ? cabinMesh(p.stage ?? 0) : p.kind === 'furnace' ? furnaceMesh(!!p.stage) : p.kind === 'pen' ? penMesh() : p.kind === 'waterwheel' ? wheelMesh() : p.kind === 'shaft' ? postMesh() : p.kind === 'mill' ? millMesh(p) : p.kind === 'hall' ? hallMesh(p) : p.kind === 'anvil' || p.kind === 'potter' || p.kind === 'loom' || p.kind === 'stove' || p.kind === 'mason' || p.kind === 'well' ? stationMesh(p.kind) : buildMesh(p.kind); if (p.kind === 'shelter') lean(obj);
        let X = f.x, Y = f.d, Z = f.z; if (p.kind === 'farm' || p.kind === 'fence' || p.kind === 'pen') { const w = p.kind === 'pen' ? 3 : 1; X = unit(comb([high(w, 0), 1], [high(-w, 0), -1])); Y = unit(cross(unit(comb([high(0, w), 1], [high(0, -w), -1])), X)); Z = cross(X, Y); } // 畑と柵は、坂に沿わせる
        if (p.crop) obj.add(cropMesh(p.crop.kind, p.crop.growth));
        const row = ROWS.has(p.kind) && p.id !== this.within; obj.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(...X), new THREE.Vector3(...Y), new THREE.Vector3(...Z))); if (p.kind !== 'cabin' && p.kind !== 'hall' && !row) { const first = obj.children[0]; fuse(obj, m => p.kind === 'shelter' && m === first); } this.built.set(p.id, h = { obj, at: comb([f.d, p.kind === 'waterwheel' ? this.axleR(p) : p.kind === 'hall' ? this.floorR(p) : groundRadius(this.T, f.d).r]), look, row }); if (row) this.rowAt = null; else this.scene.add(obj);
      }
      if (!h.row) this.site3(p, h, rel, far0);
    }
    this.fences(rel, far0);
  }
  /** 同じ形で数の多い物（柵・小屋・寝床・物置・作業台）は、近くの分をまとめて、種類ごとに1回で描く。中にいる小屋だけは、屋根を透かすので別に描く */
  private rows: THREE.InstancedMesh[] = []; private rowAt: Vec3 | null = null; private rowFar = 0; private molds = new Map<HouseKind, THREE.Mesh[]>(); private within = -1;
  private mold(k: HouseKind) { let l = this.molds.get(k); if (!l) { const o = buildMesh(k as 'fence'); if (k === 'shelter') lean(o); this.molds.set(k, l = fuse(o).children.filter((m): m is THREE.Mesh => (m as THREE.Mesh).isMesh)); for (const m of l) m.updateMatrix(); } return l; }
  private fences(rel: (v: Vec3) => THREE.Vector3, far0: number) {
    const me = comb([this.dir, this.radius]), gap = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    if (!this.rowAt || this.rowFar !== far0 || gap(me, this.rowAt) > 40) {
      this.rowAt = me; this.rowFar = far0; for (const r of this.rows) { this.scene.remove(r); r.dispose(); } this.rows = []; const by = new Map<HouseKind, { obj: THREE.Object3D; at: Vec3 }[]>(), M = new THREE.Matrix4(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
      for (const p of this.camp.houses) { const h = this.built.get(p.id); if (h?.row && gap(h.at, me) < far0 + 40) { const l = by.get(p.kind); if (l) l.push(h); else by.set(p.kind, [h]); } }
      for (const [k, l] of by) for (const m of this.mold(k)) { const r = new THREE.InstancedMesh(m.geometry, m.material, l.length); l.forEach((h, i) => r.setMatrixAt(i, M.compose(v.set(h.at[0] - me[0], h.at[1] - me[1], h.at[2] - me[2]), h.obj.quaternion, one).multiply(m.matrix))); r.computeBoundingSphere(); this.rows.push(r); this.scene.add(r); }
    }
    if (this.rows.length) { const at = rel(this.rowAt), on = this.dist < 900; for (const r of this.rows) { r.position.copy(at); r.visible = on; } }
  }
  private homes: House[] | null = null;
  /** 1つの建物を置き、中が見えるように透かす */
  private site3(p: House, h: { obj: THREE.Object3D; at: Vec3 }, rel: (v: Vec3) => THREE.Vector3, far0: number) {
    {
      if (p.kind === 'waterwheel' && this.frames % 30 === 0) h.at = comb([this.yard.frame(p).d, this.axleR(p)]);
      const q = rel(h.at), far = q.length(); h.obj.position.copy(q); const show = far < far0 && this.dist < 900; if (show !== !!h.obj.parent) { if (show) this.scene.add(h.obj); else this.scene.remove(h.obj); } if (!show) return; const clear = (m: THREE.MeshLambertMaterial, o: number) => { if (m.opacity !== o) { m.transparent = o < 1; m.opacity = o; m.depthWrite = o === 1; m.needsUpdate = true; } };
      if (p.kind === 'hall') { const l = this.yard.local(p, this.dir, 9), inn = !!l && Math.abs(l[0]) < p.plan!.w / 2 + 0.2 && Math.abs(l[1]) < p.plan!.d / 2 + 0.2; h.obj.children.forEach(c => clear((c as THREE.Mesh).material as THREE.MeshLambertMaterial, inn && c.name !== 'floor' ? c.name === 'roof' ? 0.05 : 0.32 : 1)); } else if (p.kind === 'shelter') clear((h.obj.children[0] as THREE.Mesh).material as THREE.MeshLambertMaterial, far < 2.6 ? 0.22 : 1); else if (p.kind === 'cabin') { const inn = this.yard.home(this.dir)?.id === p.id; h.obj.children.forEach((c, i) => clear((c as THREE.Mesh).material as THREE.MeshLambertMaterial, inn ? i ? 0.12 : 0.3 : 1)); }
    }
  }
  /** 太陽の向きで、空と光の色を変える。夜は月明かりで、まわりが見える明るさにする */
  private daylight(up: Vec3) {
    const sd = sunDir(this.camp.clock.min) as Vec3, s = dot(sd, up), day = clamp(s * 3 + 0.3, 0, 1), dusk = Math.max(0, 1 - Math.abs(s - 0.03) / 0.22), u = (this.dome.material as THREE.ShaderMaterial).uniforms, low = u.low.value as THREE.Color, top = u.top.value as THREE.Color; this.light = day;
    low.set('#1c2a52').lerp(NOON_LOW, day).lerp(DUSK, dusk * 0.6); top.set('#080f2c').lerp(NOON_TOP, day); const g = this.gloom; low.lerp(GREY.set('#1a2140').lerp(RAIN_LOW, day), g * 0.85); top.lerp(GREY.set('#0c1230').lerp(RAIN_TOP, day), g * 0.85); this.fog.color.copy(low);
    const moon = s < -0.05; this.sun.position.set(...(moon ? unit(comb([sd, -1], [up, 0.5])) : unit(comb([sd, 1], [up, 0.12])))); this.sun.color.set(moon ? '#a9c0ff' : '#fff1d6').lerp(DUSK, moon ? 0 : dusk * 0.5); this.sun.intensity = (moon ? 0.95 : 0.5 + 1.8 * day) * (1 - 0.6 * g); this.sky.intensity = (1.15 + 0.55 * day) * (1 - 0.12 * g); this.sky.color.set('#8fa6e8').lerp(NOON_SKY, day); if (this.sound.flash > 0) { this.sky.intensity += this.sound.flash * 3.2; low.lerp(GREY.set('#e8efff'), this.sound.flash * 0.7); top.lerp(GREY.set('#c8d6ff'), this.sound.flash * 0.7); } // 稲光
    const m = this.stars.material as THREE.PointsMaterial; m.opacity = clamp(1 - day * 2.2, 0, 1) * (1 - g); this.stars.visible = m.opacity > 0.02;
  }
  // ---------- 焚き火・料理・食べる ----------
  /** 川や湖の水に手が届くか */
  private shore(): number | null { if (this.high || this.down) return null; const w = this.T.pools?.nearest(this.dir, 1.8); if (w) return w.m; if (this.wellNear(this.dir, 1.9)) return 1; const v = this.T.rivers?.nearest(this.dir, 9); if (v && v.m < v.reach.r.w + Math.max(0, v.level - v.bed) / 1.1 + 1.8) return Math.max(0, v.m - v.reach.r.w); const s = this.T.sample(this.dir); return s.kind === 'river' || s.kind === 'lake' || s.bank < 2.6 ? s.bank : null; }
  private pose(name: string, sec: number) { this.busy = sec; const c = this.acts[name]; if (c) { c.setLoop(THREE.LoopOnce, 1); c.clampWhenFinished = true; this.play(name, c.getClip().duration / sec, true); } }
  private wait(sec: number) { return new Promise<void>(r => window.setTimeout(r, sec * 1000)); }
  private oops = (e: unknown) => { console.error(e); toast('保存できませんでした。空き容量を確かめてください'); };
  private buildFire() {
    const at = unit(comb([this.dir, 1], [this.face, 1.3 / this.T.R], [cross(this.face, this.dir), 1.3 / this.T.R])), g = groundRadius(this.T, at), R = this.T.R, near = this.camp.fires.some(f => Math.hypot(...comb([toDir(f), 1], [at, -1])) * R < 2.2);
    if (this.atWork(at, 2)) return toast('仲間が作業しています。終わってから作ってください'); if (this.swim || g.water !== null || g.slope > 0.45 || near) { toast(near ? 'もう近くに焚き火があります' : '平らな地面で作ってください'); return; }
    hideSheet(); this.pose('PickUp', 1); void this.camp.build(toGeo(at)).then(ok => { if (!this.closed) toast(ok ? '焚き火を作りました。火きり棒で火をつけます' : '材料が足りないか、焚き火が多すぎます'); }, this.oops);
  }
  /** 火をおこす。燃えていれば、たきぎをくべる */
  private async tend() {
    const f = this.hearth; if (!f || !this.free()) return;
    try {
      if (f.lit) { this.pose('PickUp', 0.6); const i = this.camp.fuelOf(f.id, this.host.store.bag); if (await this.camp.feed(f.id)) toast(`${ITEMS[i!].name}をくべました`); else toast('枯れ枝か、短い丸太がいります'); return; }
      if (!(this.host.store.bag.hand_drill > 0)) { toast('火きり棒がいります。「持ち物」の「作る」で作れます'); return; }
      this.swing(1.2); await this.wait(1.1); if (this.closed || this.down) return; const x = await this.camp.ignite(f.id, this.rainOn(f)); if (this.closed) return; this.showTool();
      toast({ lit: '火がつきました。料理ができます', smoke: this.rainOn(f) ? '雨で火種がしけって、つきません。小屋のそばの焚き火なら、つきやすくなります' : '煙だけでした。もう一度ためしてください', no_grass: '枯れ草が1つ、いります', no_drill: '火きり棒がいります' }[x]);
    } catch (e) { this.oops(e); }
  }
  private async water(fill: boolean) {
    if (!this.free() || this.shore() === null) return; this.pose('Eat', 1);
    try { if (fill) { if (await this.camp.fill()) toast('入れ物に水をくみました'); } else toast(await this.camp.drink() === 'sick' ? '水を飲んで、おなかをこわしました' : '水を飲みました'); } catch (e) { this.oops(e); }
  }
  private wearText(id: string) { const w = ITEMS[id].wear!; return [w.insulation ? `暖かさ+${Math.round(w.insulation * 100)}` : '', w.defense ? `けがを${w.defense * 6}%へらす` : ''].filter(Boolean).join('・'); }
  private foodText(id: string) { const f = this.camp.foodOf(id); return f ? `${f.kcal ? `${Math.round(f.kcal)} kcal` : ''}${f.kcal >= 50 ? `・体力+${Math.round(f.kcal * 0.06)}` : ''}${f.water >= 0.05 ? `${f.kcal ? '・' : ''}水分+${f.water.toFixed(1)} L` : ''}${f.rawRisk ? '<br>生のままだと、おなかをこわすことがあります' : ''}` : ''; }
  private mix: string[] = []; private way = 0;
  /** 料理：作れる物から選ぶか、自由に組み合わせる */
  openCook(free = false) {
    if ($('#sheet').hidden && !this.free()) return; if (!this.hearth?.lit) return; const bag = this.host.store.bag, list = cookables(bag), raw = cookables1(bag), n = (i: string) => this.mix.filter(x => x === i).length; this.mix = this.mix.filter((i, k) => (bag[i] ?? 0) > this.mix.slice(0, k).filter(x => x === i).length);
    const way = WAYS[this.way], res = this.mix.length ? resultOf(this.mix, way) : null, bad = cookProblem(bag, this.mix, way), kcal = (d: { ingredients: string[]; way: typeof way }) => Math.round(resultOf(d.ingredients, d.way)!.food.kcal);
    const wet = bag.water_bark > 0 ? `<button class="btn wide" data-boil>🫖 水をわかす（${bag.water_bark}）</button>` : '', easy = wet + (list.length ? `<ul class="items">${list.map((c, k) => `<li><span>${ITEMS[c.dish].icon}</span><div><b>${esc(ITEMS[c.dish].name)}</b><small>${Object.entries(Object.fromEntries(c.ingredients.map(i => [i, c.ingredients.filter(x => x === i).length]))).map(([i, q]) => `${ITEMS[i].name}${q > 1 ? `×${q}` : ''}`).join('・')}・${c.way.name}<br>${kcal(c)} kcal・体力+${Math.round(kcal(c) * 0.06)}</small></div><button class="go" data-c="${k}">作る</button></li>`).join('')}</ul>` : '<p>焼ける食材がありません。動物を解体するか、木の実や芋を集めてください。</p>');
    const own = `<h3>食材（${SLOTS}つまで）</h3>${raw.length ? `<ul class="items">${raw.map(i => `<li><span>${ITEMS[i].icon}</span><div><b>${esc(ITEMS[i].name)}</b><small>持っている数 ${bag[i]}</small></div><button data-less="${i}" ${n(i) ? '' : 'disabled'} aria-label="${esc(ITEMS[i].name)}を減らす">−</button><b>${n(i)}</b><button data-more="${i}" ${this.mix.length < SLOTS && n(i) < bag[i] ? '' : 'disabled'} aria-label="${esc(ITEMS[i].name)}を増やす">＋</button></li>`).join('')}</ul>` : '<p>焼ける食材がありません。</p>'}<h3>焼き方</h3><div class="ways">${WAYS.map((m, k) => `<button data-way="${k}" aria-pressed="${k === this.way}">${m.icon} ${m.name}</button>`).join('')}</div><p class="fine">${way.note}${res && !bad ? `<br><b>${ITEMS[res.dish].name}：${res.food.kcal} kcal・体力+${Math.round(res.food.kcal * 0.06)}</b>` : '<br>食材を選ぶと、できる料理が出ます'}</p><button class="go wide" data-own ${bad ? 'disabled' : ''}>${bad ?? '作る'}</button>`;
    const box = sheet('料理する', `<div class="two" role="tablist"><button role="tab" data-t="0" aria-selected="${!free}">作れる料理</button><button role="tab" data-t="1" aria-selected="${free}">組み合わせる</button></div>${free ? own : easy}`), all = (q: string, f: (b: HTMLElement) => void) => box.querySelectorAll<HTMLElement>(q).forEach(b => b.onclick = () => f(b));
    const again = (t = free) => { const y = $('#sheet .body').scrollTop; this.openCook(t); if (t === free) $('#sheet .body').scrollTop = y; };
    all('[data-boil]', () => { hideSheet(); this.pose('Sit', 1.8); void this.camp.boil().then(n => { if (n && !this.closed) toast(`🫖 わかした水が${n}つできました。安心して飲めます`); }).catch(this.oops); });
    all('[data-t]', b => again(b.dataset.t === '1')); all('[data-c]', b => void this.cook(list[+b.dataset.c!].ingredients, list[+b.dataset.c!].way)); all('[data-less]', b => { this.mix.splice(this.mix.indexOf(b.dataset.less!), 1); again(); }); all('[data-more]', b => { this.mix.push(b.dataset.more!); again(); }); all('[data-way]', b => { this.way = +b.dataset.way!; again(); }); all('[data-own]', () => { const m = this.mix; this.mix = []; void this.cook(m, way); });
  }
  private async cook(ing: string[], way: (typeof WAYS)[number]) {
    hideSheet(); if (this.busy > 0 || this.down) return; const f = this.hearth; if (f) { const to = comb([toDir(f), 1], [this.dir, -1]); if (Math.hypot(...to) * this.T.R > 0.2) this.face = flat(to, this.dir); } this.pose('Sit', 2.4); this.sound.fx(Voice.sizzle, 'cook', { k: 2.4 }); await this.wait(2.3); if (this.closed || this.down) return;
    try { const d = await this.camp.cook(ing, way); if (this.closed) return; toast(d ? `${ITEMS[d.dish].icon}${ITEMS[d.dish].name}ができました${d.found ? '（新しい発見）' : ''}。「持ち物」から食べられます` : '材料が足りませんでした'); } catch (e) { this.oops(e); }
  }
  /** 焚き火を地面に出し、いちばん近い火で照らす */
  private hearth3(rel: (v: Vec3) => THREE.Vector3) {
    for (const [id, h] of this.hearths) if (!this.camp.fires.some(f => f.id === id)) { this.scene.remove(h.obj); wipe(h.obj); this.hearths.delete(id); }
    let best = 60, light: THREE.Vector3 | null = null; for (const f of this.camp.fires) {
      let h = this.hearths.get(f.id); if (!h) { const d = toDir(f), obj = fuse(buildMesh('campfire')); obj.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...d)); this.hearths.set(f.id, h = { obj, at: comb([d, groundRadius(this.T, d).r]) }); this.scene.add(obj); }
      const p = rel(h.at), far = p.length(); h.obj.position.copy(p); h.obj.visible = far < 400 && this.dist < 60; for (const n of ['flame', 'inner']) { const m = h.obj.getObjectByName(n); if (m) { m.visible = f.lit; m.scale.set(1, 0.85 + Math.sin(this.clock * 9 + f.id) * 0.15, 1); } } if (f.lit && far < best) { best = far; light = p; }
    }
    this.glow.intensity = light ? 7 + Math.sin(this.clock * 11) * 0.8 : 0; if (light) this.glow.position.copy(light).addScaledVector(new THREE.Vector3(...this.dir), 1);
  }
  /** 仲間が飛ばした矢などを、画面に出す */
  private friendShots() {
    for (const s of this.people.shots.splice(0)) {
      const m = this.apart(s.from, s.to); if (this.apart(s.from, this.dir) > 80 || this.flying.length > 12) continue; const at = (d: Vec3, h: number) => comb([d, groundRadius(this.T, d).r + h]), side = cross(s.to, flat(comb([s.to, 1], [s.from, -1], [this.look, 1e-12]), s.to)), to = s.hit ? s.to : unit(comb([s.to, 1], [side, 1.4 / this.T.R]));
      const obj = new THREE.Group(); this.scene.add(obj); void this.shape(s.item).then(x => obj.add(x)).catch(e => console.warn(e)); this.flying.push({ obj, from: at(s.from, 1.3), to: at(to, s.hit ? 0.6 : 0.1), t: 0, dur: Math.max(0.12, m / s.speed), done: () => {} });
    }
  }
  private swing(sec: number) { this.sound.fx(Voice.whoosh, 'swing', { delay: sec * 0.25 }); const c = this.acts.Swing; this.busy = sec; if (c) { c.setLoop(THREE.LoopOnce, 1); this.play('Swing', c.getClip().duration / sec, true); } }
  attack() {
    const o = this.foe, held = this.host.store.held, blow = o && blowFor(held, this.gapTo(o), this.host.store.bag); if (!this.free()) return; if (blow?.kind === 'empty') return toast(`${blow.label.replace(/^\S+ /, '')}。「作る」で用意しましょう`); if (!o || !blow) { this.swing(0.55); return; } // 届く相手がいなくても、空振りはできる
    const to = comb([o.b.d, 1], [this.dir, -1]); if (Math.hypot(...to) * this.T.R > 0.05) this.face = flat(to, this.dir); this.swing(blow.sec); const calm = this.crouch && (o.b.mood === 'graze' || o.b.mood === 'wander') && !o.b.stalking ? WEAPONS[held ?? '']?.sneak ?? 1 : 1, oops = (e: unknown) => { console.error(e); toast('保存できませんでした。空き容量を確かめてください'); };
    if (blow.kind === 'melee') { window.setTimeout(() => { if (this.closed || this.down || this.gapTo(o) > 3.4) return; this.hitFoe(o, blow.damage * calm); if (calm > 1) toast('🗡️ 気づかれずに、急所を突きました'); if (held && ITEMS[held].durability) wearOut(this.host.store, held).then(b => { if (b && !this.closed) { toast(`${ITEMS[held].name}が壊れました`); this.showTool(); } }, oops); }, blow.sec * 470); return; }
    // 投げる：相手の動きを先読みする
    const d = this.gapTo(o), dur = Math.max(0.12, d / blow.speed!), hit = Math.random() < hitChance(d, o.b.speed), R = this.T.R, lead = unit(comb([o.b.d, 1], [o.b.h, o.b.speed * dur / R])); let land = unit(comb([lead, 1], [this.face, (hit ? 0.8 : 2.8) / R], [cross(this.face, this.dir), (hit ? 0 : Math.random() - 0.5) * 2 / R]));
    if (this.T.sample(land).kind !== 'land') land = ashore(this.T, ['sea', 'lake'].includes(this.T.sample(land).kind) ? this.dir : land); const geo = toGeo(land), g = groundRadius(this.T, land).r, from = comb([this.dir, this.radius + 1.3], [this.face, 0.4]), aim = hit ? comb([lead, groundRadius(this.T, lead).r + o.high * 0.5]) : comb([land, g + 0.1]);
    const item = blow.ammo!, gone = (x: string) => toast(`${ITEMS[x].name}が${x === 'sling' ? '切れ' : '折れ'}ました`);
    (WEAPONS[held!] ? shootItem(this.host.store, held!, geo) : throwItem(this.host.store, held!, geo).then(x => ({ ok: x.ok, broke: x.broke ? held! : null, lost: x.broke }))).then(x => {
      if (this.closed || !x.ok) return; if (x.broke) gone(x.broke); if (x.broke === item) { this.showTool(); return; }
      const obj = new THREE.Group(); this.scene.add(obj); void this.shape(item).then(m => obj.add(m)); this.showTool(); this.flying.push({ obj, from, to: aim, t: 0, dur, done: () => { if (hit) this.hitFoe(o, blow.damage); else toast('外れました'); this.layThrown(); } });
    }, oops);
  }
  private hitFoe(o: One & { b: Beast }, damage: number) {
    const was = o.b.mood; if (was === 'dead') return; const dead = strike(o.b, damage, this.clock, this.dir);
    if (dead) { this.foe = null; toast(`${o.b.sp.name}をしとめました。近づいて解体できます`); void this.host.store.discover(o.b.sp.atlasId, 'seen', toGeo(o.b.d)).catch(e => console.error(e)); }
  }
  private cut() {
    const o = this.carcass; if (!o || !this.free()) return; this.swing(1);
    window.setTimeout(() => void butcher(this.host.store, o.b.sp).then(async g => {
      if (this.closed) return; if (!g) { toast('石の刃を作ると、解体できます'); return; } this.animals?.remove(o); this.carcass = null; const found: string[] = []; for (const [i] of g.items) if (await this.host.store.discover(ITEMS[i].atlasId, 'got', toGeo(o.b.d))) found.push(ITEMS[i].name); toast(this.told({ ...g, found })); this.showTool();
    }).catch(e => { console.error(e); toast('保存できませんでした。空き容量を確かめてください'); }), 800);
  }
  private pick() { const t = this.near2; if (!t || !this.free()) return; this.near2 = null; this.busy = 0.5; const c = this.acts.PickUp; if (c) { c.setLoop(THREE.LoopOnce, 1); this.play('PickUp', c.getClip().duration / 0.5, true); } void pickUp(this.host.store, t).then(ok => { if (ok && !this.closed) { this.layThrown(); this.showTool(); toast(`${ITEMS[t.item].icon}${ITEMS[t.item].name}を拾いました`); } }).catch(e => console.error(e)); }
  private async shape(id: string): Promise<THREE.Object3D> { const own = read(id), built = readBuild(id); if (built) return builtShape(built); if (own) return toolShape(own); if (isNew(id) || isEarthItem(id) || isFishItem(id)) { const m = weaponShape(id); m.scale.setScalar(ITEMS[id].holdM!); return m; } await (this.modelsReady ??= this.models.load().catch(e => { this.modelsReady = null; console.warn(e); })); return this.models.model(ITEMS[id].atlasId, ITEMS[id].holdM ?? 0.3); }
  /** 投げて落ちている物を、地面に出す */
  private layThrown() {
    const flying = this.flying.length > 0, want = new Map(this.host.store.thrown.map(t => [`${t.item}/${t.lat}/${t.lon}`, t])); for (const [k, v] of this.lying) if (!want.has(k)) { this.scene.remove(v.obj); this.lying.delete(k); } if (flying) return;
    for (const [k, t] of want) if (!this.lying.has(k)) { const d = toDir(t), obj = new THREE.Group(); this.lying.set(k, { obj, at: comb([d, groundRadius(this.T, d).r]) }); this.scene.add(obj); obj.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...d)); void this.shape(t.item).then(m => { if (t.item === 'spear') m.rotation.x = 0.7; if (t.item === 'arrow') { m.rotation.x = Math.PI - 0.5; m.position.y = 0.62; } if (t.item === 'throw_stick' || isInvented(t.item)) { m.rotation.x = Math.PI / 2; m.position.y = 0.04; } obj.add(m); }).catch(e => console.warn(e)); }
  }
  /** 動物を動かし、起きたことを受け止める */
  private fight(dt: number, running: boolean, moving: boolean) {
    this.works.tick(dt); const byFire = this.hearthsAt().some(d => d < 5.4); // 燃えている火のそばには、動物が近づかない
    for (const { o, e } of this.animals?.live(dt, this.clock, { dir: this.dir, crouch: this.crouch, running, night: this.sunUp() < -0.05, safe: byFire || this.indoors() || this.down || this.swim || this.high || this.clock - this.wokeAt < 10, air: this.air }, d => this.yard.blocked(d), d => { const w = this.waterNear(d); return w && this.apart(w, d) < 60 ? w : null; }) ?? []) {
      const n = o.b!.sp.name; if (e.type === 'warn') toast(`${n}が怒っています。離れないと襲ってきます`); else if (e.type === 'stalk') toast(`${n}が、こちらをねらっています`); else if (e.type === 'attack') this.hurt(e.damage, n);
    }
    if (!this.down) {
      this.lookUp(); for (const _ of this.camp.tick(dt, this.asleep ? 'sleep' : this.swim || running ? 'run' : this.crouch ? 'crouch' : moving ? 'walk' : this.busy > 0 ? 'work' : 'rest', this.around(), this.clock - this.hurtAt > 8, f => this.rainOn(f))) toast(_.fuel ? '雨で、焚き火が消えました' : '焚き火が燃えつきました。枯れ草があれば、またおこせます');
      const b = this.camp.body, once = (k: string, on: boolean, m: string) => { if (!on) this.told1.delete(k); else if (!this.told1.has(k)) { this.told1.add(k); toast(m); } };
      once('cold', b.temp < 35.7, '体が冷えてきました。火のそばか、服や小屋で暖まりましょう'); once('hot', b.temp > 38.8, '体が熱くなっています。水を飲んで休みましょう'); once('tired', b.fatigue > 75, '疲れてきました。眠ると元気になります');
      if (this.asleep) this.dream();
      once('kcal', b.kcal < 500, 'おなかがすいてきました。何か食べましょう'); once('water', b.water < 0.7, 'のどがかわきました。川や湖の水、果物で水分をとりましょう'); if (b.hp <= 0) this.faint(b.water <= 0 ? '水が足りず、倒れました。' : b.kcal <= 0 ? 'おなかがすいて、倒れました。' : b.temp < 35 ? '体が冷えきって、倒れました。' : b.temp > 39.5 ? '暑さで倒れました。' : b.fatigue >= 100 ? '疲れきって、倒れました。' : 'おなかをこわして、倒れました。');
    }
    this.vitals();
  }
  private vitals() {
    const b = this.camp.body; for (const [c, name, v] of [['hp', '体力', b.hp / 100], ['food', 'おなか', b.kcal / 2500], ['water', '水分', b.water / 3], ['tired', '疲れ', b.fatigue / 100]] as [string, string, number][]) { const e = $(`.vitals .${c}`, this.root), i = $('i', e), w = `${Math.ceil(v * 100)}%`; if (i.style.width !== w) { i.style.width = w; e.setAttribute('aria-label', `${name} ${w}`); e.classList.toggle('low', c === 'tired' ? v > 0.85 : v < (c === 'hp' ? 0.35 : 0.22)); } if (c === 'tired') e.hidden = v < 0.5; } $('.vitals', this.root).classList.toggle('sick', b.sick > 0); const tp = $('.temp', this.root), cold = b.temp < 36, hot = b.temp > 38.3; tp.hidden = !cold && !hot; const tt = `${cold ? '🥶' : '🥵'} ${b.temp.toFixed(1)}℃`; if (tp.textContent !== tt) tp.textContent = tt;
  }
  hurt(n: number, by: string) {
    this.fishing.stop();
    if (this.flow.mode === 'fast') this.flow.play(`${by}に襲われました`); n *= 1 - guard(this.host.store.gear); if (this.asleep) this.wake(`${by}に襲われて、目が覚めました`);
    this.works.halt(`${by}に襲われて、作業を止めました`); this.hp = Math.max(0, this.hp - n); this.hurtAt = this.clock; const p = $('.pain', this.root); p.classList.remove('on'); void p.offsetWidth; p.classList.add('on'); this.vitals(); if (this.hp <= 0) this.faint(`${by}にやられました。`);
  }
  private faint(why: string) {
    if (this.down) return; this.wake(''); this.works.halt(why); this.down = true; this.sneak(false); this.stick = null; $('.stick', this.root).hidden = true; if (this.acts.Sleep) { this.acts.Sleep.setLoop(THREE.LoopOnce, 1); this.acts.Sleep.clampWhenFinished = true; this.play('Sleep'); }
    const home = this.host.store.home; window.setTimeout(() => { if (this.closed) return; const c = $('.cover', this.root); c.hidden = false; c.classList.add('fainted'); c.innerHTML = `<div><h2>気を失いました</h2><p>${esc(why)}持ち物はそのままです。</p><button class="go">${home ? `${esc(home.name)}で目を覚ます` : 'はじめの場所で目を覚ます'}</button></div>`; $('button', c).onclick = () => this.revive(home ? home.pos : this.spot); }, 1300);
  }
  private revive(p: GeoPos) {
    const c = $('.cover', this.root); c.classList.remove('fainted'); c.textContent = '目を覚ましています…'; this.animals?.calm(); this.foe = this.carcass = null; this.dir = ashore(this.T, toDir(p)); this.look = flat(this.look, this.dir); this.face = this.look; this.radius = groundRadius(this.T, this.dir).r; this.air = this.rise = 0; this.jumping = false; void this.camp.recover().catch(this.oops); this.vitals(); this.hurtAt = -99; this.busy = 0; this.down = false; this.started = false; this.frames = 0; this.wokeAt = this.clock; this.people.around(this.dir); this.people.gather(this.dir, this.look);
  }
  /** 相手の名前と体力を、頭の上に出す */
  private label(rel: (v: Vec3) => THREE.Vector3) {
    const f = $('.foe', this.root), o = this.foe; if (!o?.obj) { f.hidden = true; return; } const p = rel(o.at).addScaledVector(new THREE.Vector3(...o.b.d), o.high + 0.35).project(this.cam), c = this.gl.domElement; f.hidden = p.z > 1 || Math.abs(p.x) > 1.05 || Math.abs(p.y) > 1.05; if (f.hidden) return;
    f.style.transform = `translate(${((p.x + 1) / 2 * c.clientWidth).toFixed(1)}px, ${Math.max(70, (1 - p.y) / 2 * c.clientHeight).toFixed(1)}px) translate(-50%, -100%)`; const n = $('b', f), m = o.b.mood === 'charge' || o.b.mood === 'alert' && o.b.warned >= 0; if (n.textContent !== o.b.sp.name) n.textContent = o.b.sp.name; f.classList.toggle('angry', m); $('div', f).hidden = o.b.hp >= o.b.sp.hp && !m; $('i', f).style.width = `${Math.ceil(o.b.hp / o.b.sp.hp * 100)}%`;
  }
  /** 近くの木・草・石から採る。fell：木を切り倒す */
  private act1(fell = false) {
    if (!fell && this.gem) return this.pickGem(this.gem); const g = this.target; if (!g || !this.started || this.down || this.asleep || this.busy > 0 || this.jumping || this.swim || this.high || !$('#sheet').hidden || (fell ? !g.fell : !g.pick)) return;
    if (!fell && this.nature.soggy(g.t.id, g.k)) return toast('雨や雪でぬれていて、枯れ草は使えません。やむまで待ちましょう');
    const at = this.ground.where(g.t), to = comb([at, 1], [this.dir, -this.radius]); if (Math.hypot(...to) > 0.2) this.face = flat(to, this.dir);
    const chop = chopOf(this.host.store.held), swing = fell || (g.t.shape < 4 && chop > 0), n = fell ? 2 / Math.max(1, chop) : 1, name = swing ? 'Swing' : 'PickUp', c = this.acts[name]; this.busy = 0.8 * n; if (swing) for (let i = 0; i < n; i++) this.sound.fx(Voice.chop, 'chop', { delay: 0.38 + i * 0.8 }); else this.sound.fx(g.t.shape === 7 || g.t.shape === 8 ? Voice.crack : Voice.rustle, 'gather', { delay: 0.3, gain: g.t.shape === 7 || g.t.shape === 8 ? 0.4 : 0.8 });
    if (c) { c.setLoop(n > 1 ? THREE.LoopRepeat : THREE.LoopOnce, n); this.play(name, c.getClip().duration / 0.8, true); }
    window.setTimeout(() => void this.take(g.t, g.k, unit(at), fell), this.busy * 1000 - 380);
  }
  /** 鉱石のかけらを拾う */
  private pickGem(g: Gem) {
    if (!this.started || this.down || this.asleep || this.busy > 0 || this.jumping || this.swim || this.high || !$('#sheet').hidden) return; const to = comb([g.at, 1], [this.dir, -this.radius]); if (Math.hypot(...to) > 0.2) this.face = flat(to, this.dir); this.pose('PickUp', 0.8); this.sound.fx(Voice.crack, 'gather', { delay: 0.3, gain: 0.4 });
    window.setTimeout(() => { if (this.closed) return; void this.nature.gather(g.id, g.kind, g.d).then(got => { if (this.closed) return; this.gem = null; this.lodes.stale(); if (got.items.length) toast(this.told(got)); }).catch(this.oops); }, 420);
  }
  private async take(t: Thing, k: Kind, pos: Vec3, fell: boolean) {
    if (this.closed) return;
    try {
      const got = fell ? await this.nature.fell(t.id, k, t.shape, t.size, pos) : await this.nature.gather(t.id, k, pos); if (this.closed) return;
      if (fell && got.items.length) this.topple(t); this.ground.redress(); this.target = null; this.showTool(); const b = got.items.length && !fell ? t.shape === STONE || t.shape === FLINT ? this.bug('stone') : t.shape === GRASS || t.shape === HERB || t.shape === DRY ? this.bug('grass') : null : null; if (got.items.length) toast(this.told(got) + (b ? `　${ITEMS[b].icon}${ITEMS[b].name}もいました` : ''));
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
    const obj = new THREE.Group(), tool = this.tool = { id, obj }; this.hero.add(obj);
    void this.gripped(id).then(m => { if (this.tool === tool) obj.add(m); }).catch(e => console.warn('道具の形を読めませんでした', e));
  }
  /** 手に持つ高さに合わせた、道具の形 */
  private async gripped(id: string): Promise<THREE.Object3D> {
    const own = read(id); if (own) { const m = await this.shape(id), L = LENGTHS[own.len].m; m.position.set(-0.04, -(own.len ? L * 0.28 : 0.09), 0.09); return m; } const m = await this.shape(id), h = ITEMS[id].holdM ?? 0.3; m.position.y -= h * ({ spear: 0.35, stone_axe: 0.15, bow: 0.5, sling: 1, club: 0.12, hammer: 0.2, bone_dagger: 0.15, atlatl: 0.15, throw_stick: 0.1, stone_pick: 0.2, rod_wood: 0.12, rod_bone: 0.12 }[id] ?? 0.3); if (isNew(id) || isEarthItem(id) || isFishItem(id)) { m.position.z += id === 'bow' ? 0.04 - 0.17 * h : 0.09; m.position.x -= 0.04; } return m;
  }
  /** 武器を持ちかえる。d：1で次、−1で前 */
  swap(d = 1) {
    if (this.busy > 0 || this.asleep || this.down) return; const st = this.host.store, to = nextWeapon(st.bag, st.held, d); if (to === st.held) return toast('ほかの武器は、まだありません。「作る」で作れます');
    void hold(st, to).then(() => { if (this.closed) return; this.showTool(); this.arms(); toast(to ? `${ITEMS[to].icon} ${ITEMS[to].name}を持ちました` : '✊ 素手になりました'); }).catch(this.oops);
  }
  /** 今持っている武器と、のこりの矢など */
  private arms() {
    const st = this.host.store, h = st.held, a = h ? WEAPONS[h]?.shoot?.ammo : undefined, b = $('[data-a=swap]', this.root), t = `${h ? ITEMS[h].icon : '✊'}|${a && a !== h ? st.bag[a] ?? 0 : ''}`; b.hidden = this.high || nextWeapon(st.bag, h, 1) === h;
    if (b.dataset.t !== t) { b.dataset.t = t; const [i, n] = t.split('|'); b.innerHTML = `${i}${n === '' ? '' : `<small>${n}</small>`}`; b.setAttribute('aria-label', `武器を持ちかえる。今は${h ? ITEMS[h].name : '素手'}`); }
  }
  /** 手の届く物を探して、ボタンに出す */
  private look1() {
    const a = $('[data-a=act]', this.root), f = $('[data-a=fell]', this.root), N = this.nature, t = this.asleep || this.busy > 0 || this.jumping || this.swim || this.high ? null : this.ground.reach(comb([this.dir, this.radius])), k = t && N.kindOf(t.id, t.grove, t.center, t.shape, t.r);
    this.target = t && k ? { t, k, pick: N.ready(t.id, k), fell: N.fellable(t.id, t.shape) } : null; const g = this.target, put = (b: HTMLElement, s: string) => { if (b.textContent !== s) b.textContent = s; };
    this.gem = this.asleep || this.busy > 0 || this.jumping || this.swim || this.high ? null : this.lodes.reach(comb([this.dir, this.radius])); if (this.gem) { a.hidden = false; f.hidden = !g?.fell; put(a, `${this.gem.kind.icon} ${this.gem.kind.label}`); if (g) put(f, `🪵 切り倒す（丸太${N.logs(g.t.shape, g.t.size)}本）`); return; }
    a.hidden = !g?.pick; f.hidden = !g?.fell; if (g) { put(a, g.fell ? '🪓 枝を切る' : `${g.k.icon} ${g.k.label}`); put(f, `🪵 切り倒す（丸太${N.logs(g.t.shape, g.t.size)}本）`); }
  }
  /** 道具の絵：地上の絵と同じ描き手で小さく描き、写し取る */
  private sketch(c: HTMLCanvasElement, d: Design | Build) {
    const S = new THREE.Scene(), g = 'head' in d ? toolShape(d) : builtShape(d), b = new THREE.Box3().setFromObject(g), m = b.getCenter(new THREE.Vector3()), z = b.getSize(new THREE.Vector3()), W = c.width, H = c.height, h = Math.max(z.y * 0.62, z.z * 0.62 * H / W + 0.05, 0.3) * 1.15, cam = new THREE.OrthographicCamera(-h * W / H, h * W / H, h, -h, 0.01, 20); g.position.sub(m); const t = new THREE.Group(); t.add(g); t.rotation.set(0.12, 0, z.y > z.z * 1.2 ? 0 : 0); const turn = new THREE.Group(); turn.add(t); turn.rotation.y = -1.05; S.add(turn, new THREE.HemisphereLight('#ffffff', '#6a7090', 2)); const sun = new THREE.DirectionalLight('#fff1d6', 2.4); sun.position.set(2, 3, 4); S.add(sun); S.background = new THREE.Color('#0b1640'); cam.position.set(0, 0, 8);
    const G = this.gl, size = G.getDrawingBufferSize(new THREE.Vector2()), p = G.getPixelRatio(), w = Math.min(W, size.x), k = Math.min(H, size.y); G.setViewport(0, 0, w / p, k / p); G.setScissor(0, 0, w / p, k / p); G.setScissorTest(true); G.render(S, cam); c.getContext('2d')!.drawImage(G.domElement, 0, size.y - k, w, k, 0, 0, W, H); G.setScissorTest(false); G.setViewport(0, 0, size.x / p, size.y / p); g.traverse(o => { const q = o as THREE.Mesh; if (q.isMesh) q.geometry.dispose(); }); this.draw(0);
  }
  /** 持ち物と、道具づくり */
  private part = ''; private kind = '';
  openBag(tab: 'have' | 'make' = 'have') {
    const st = this.host.store, bag = st.bag, l = Object.entries(bag).filter(([i, n]) => n > 0 && ITEMS[i]), kg = l.reduce((a, [i, n]) => a + ITEMS[i].massKg * n, 0), bench = this.near3('workbench', BENCH_NEAR), boxes = bench ? this.camp.houses.filter(b => b.kind === 'storage' && this.apart(this.yard.frame(b).d, this.yard.frame(bench).d) < BENCH_BOX) : [], pool = pooled(bag, boxes), can = TOOLS_TO_MAKE.filter(r => !missing(pool, r).length).length;
    const how = (r: Parameters<typeof howToGet>[1], have = bag) => { const t = howToGet(have, r); const f = toSeek(have, r); return t ? `<br>👉 ${esc(t)}${f ? `<button class="find" data-seek="${f}">🔎 近くで探す</button>` : ''}` : ''; };
    const row = (i: string, sub: string, end: string, name = ITEMS[i].name) => `<li><span>${ITEMS[i].icon}</span><div><b>${esc(name)}</b><small>${sub}</small></div>${end}</li>`;
    const kinds = CATEGORIES.filter(c => l.some(([i]) => ITEMS[i].category === c.id)), few = l.length < 13, only = !few && kinds.some(c => c.id === this.kind) ? this.kind : '', chips = (k: string, on: string, x: [string, string][]) => `<div class="ways small">${x.map(([v, t]) => `<button data-${k}="${v}" aria-pressed="${v === on}">${t}</button>`).join('')}</div>`;
    const have = () => l.length ? (few ? '' : chips('kind', only, [['', '全部'], ...kinds.map(c => [c.id, `${c.icon} ${c.name}`] as [string, string])])) + [...CATEGORIES].filter(c => !only || c.id === only).sort((a, b) => +(b.id === 'dish' || b.id === 'food') - +(a.id === 'dish' || a.id === 'food')).map(c => { const x = l.filter(([i]) => ITEMS[i].category === c.id); return x.length ? `<h3>${c.name}</h3><ul class="items">${x.map(([i, n]) => { const w = left(st.wear, i); return row(i, `${this.camp.foodOf(i) ? this.foodText(i) : wearSlot(i) ? this.wearText(i) : esc(noteOf(i))}${useText(i) ? `<br>➡️ ${useText(i)}` : ''}${w === null ? '' : `<br>あと${Math.max(1, Math.round(w * 100))}%使えます`}`, `<b>×${n}</b>${this.camp.foodOf(i) ? `<button class="go" data-eat="${i}">${isWater(i) ? '飲む' : '食べる'}</button>` : ''}${wearSlot(i) ? `<button data-wear="${i}" aria-pressed="${st.gear[wearSlot(i)!] === i}">${st.gear[wearSlot(i)!] === i ? '脱ぐ' : '着る'}</button>` : ''}${holdable(i) ? `<button data-hold="${i}" aria-pressed="${st.held === i}">${st.held === i ? 'しまう' : '持つ'}</button>` : ''}${isInvented(i) || isBuilt(i) ? `<button data-copy="${i}">改良</button>` : ''}`); }).join('')}</ul>` : ''; }).join('') + `<p class="fine">全部で ${kg.toFixed(1)} kg</p>` : '<p>まだ何も持っていません。木・草・石に近づくと、採るボタンが出ます。</p>';
    const need = (i: string, n: number, tool = false, have = bag) => `<i class="${(have[i] ?? 0) >= n ? 'ok' : 'lack'}">${ITEMS[i].name}${tool ? '（道具）' : ` ${Math.min(have[i] ?? 0, n)}/${n}`}</i>`;
    const fireLack = missing(bag, FIRE_RECIPE).length > 0, fireRow = `<li><span>🔥</span><div><b>焚き火</b><small>${Object.entries(FIRE_RECIPE.need).map(([i, n]) => need(i, n!)).join('')}${how(FIRE_RECIPE)}<br>火をつけるには、火きり棒もいります</small></div><button class="go" data-fire ${fireLack ? 'disabled' : ''}>置く</button></li>${HOUSE_KINDS.filter(k => k !== 'hall').map(k => { const h = HOUSES[k], q = h.recipe; return `<li><span>${h.icon}</span><div><b>${h.name}</b><small>${Object.entries(q.need).map(([i, n]) => need(i, n!)).join('')}${(q.tools ?? []).map(i => need(i, 1, true)).join('')}${how(q)}<br>${({ hall: '', anvil: '炉のそばに置くと、金床を持ち歩かなくても、金属をたたけます', potter: '粘土から、食器やつぼの形を作ります', loom: '繊維から糸と布を作り、服にします', stove: 'パン・干し肉・煮こみなどを作ります', mason: '石を切り石にします。石壁や石の床に使えます', bed: '眠ると、疲れが早く取れます', shelter: '中は暖かく、動物に襲われません', storage: '物をしまっておけます', fence: 'ぐるりと閉じると、中で動物を飼えます。人は、跳ぶと越えられます', farm: '種や実を植えて、育てます', pen: `捕まえた動物を、${PEN.capacity}頭まで飼えます。広く平らな所がいります`, trap: '近くを通る小さめの動物が、ときどきかかります', workbench: 'そばで道具を作ると、近くの物置の材料も使え、まとめて作れます', waterwheel: '川・滝・水路の方を向いて建てます。流れと落差が大きいほど、力が出ます', shaft: '回る力を、7 m 先まで伝えます', mill: '水車から7 m 以内に建て、製粉機・製材機・ポンプ・送風機・鍛造機のどれかを置きます', furnace: '色々な物を焼いて、炭・れんが・ガラス・金属を作れます。粘土は、掘り棒かシャベルで掘れます', cabin: `場所を決めて、丸太を1本ずつ積みます。全部で${CABIN_LOGS}本と、屋根の草がいります` } as Record<HouseKind, string>)[k]}</small></div><button class="go" data-house="${k}" ${missing(bag, q).length ? 'disabled' : ''}>${k === 'cabin' ? '始める' : k === 'farm' || k === 'storage' || k === 'pen' || k === 'workbench' || k === 'furnace' || k === 'shaft' ? '作る' : k === 'trap' ? 'しかける' : '建てる'}</button></li>`; }).join('')}${[this.near3('bed', 2.5), this.near3('shelter', 3.2), this.near3('storage', 2.2), this.near3('fence', 1.8), this.near3('farm', 2.8), this.near3('cabin', 3.6), this.near3('pen', 4.6), this.near3('trap', 1.8), this.near3('workbench', 2), this.near3('furnace', 2.2), this.near3('waterwheel', 3), this.near3('shaft', 1.5), this.near3('mill', 2.2), ...STATIONS.map(k => this.near3(k, 1.9))].filter(x => !!x && !x.herd?.length && !this.yard.holds(x)).map(x => `<li><span>🧹</span><div><b>そばの${HOUSES[x!.kind].name}を片づける</b><small>材料の半分${x!.kind === 'storage' ? 'と、中の物' : ''}が戻ります</small></div><button data-down="${x!.id}">片づける</button></li>`).join('')}`;
    const sort = (r: Recipe) => wearSlot(r.out) ? 'wear' : PART_RECIPES.includes(r) ? 'parts' : ['weapon', 'tool'].includes(ITEMS[r.out].category) || FURNACE_TOOLS.includes(r.out) ? 'tool' : 'stuff', ready = TOOLS_TO_MAKE.filter(r => !missing(pool, r).length), part = this.part || (bench ? 'tool' : 'build');
    const recipes = (x: Recipe[]) => `<ul class="items">${[...x].sort((a, b) => +!!missing(pool, a).length - +!!missing(pool, b).length).map(r0 => { const r = suited(pool, r0); return row(r.out, `${Object.entries(r.need).map(([i, n]) => need(i, n!, false, pool)).join('')}${(r.tools ?? []).map(i => need(i, 1, true, pool)).join('')}${how(r, pool)}${wearSlot(r.out) ? `<br>${this.wearText(r.out)}` : ''}${useText(r.out) ? `<br>➡️ ${useText(r.out, 4)}` : ''}`, `${bench && !wearSlot(r.out) && !missing(pool, { ...r, need: Object.fromEntries(Object.entries(r.need).map(([i, n]) => [i, n! * MANY])) }).length ? `<button data-many="${r.id}">${MANY}回</button>` : ''}<button class="go" data-make="${r.id}" ${missing(pool, r).length ? 'disabled' : ''}>作る${r.n > 1 ? `（${r.n}）` : ''}</button>`, recipeName(r)); }).join('')}</ul>`;
    const place = () => `<button class="go wide idea-go" data-hall>🏭 工房と建物を建てる・設計する</button><p class="fine">製材所・鍛冶屋・陶器工房などの、中に設備を置ける建物です。形も自由に作れます。</p><ul class="items"><li><span>⛰️</span><div><b>地面を掘る・整地する</b><small>掘る・埋める・盛る・広い土地を平らにする。掘り棒やシャベルがあると早く、素手でも少しずつできます</small></div><button class="go" data-dig>始める</button></li>${fireRow}</ul>`;
    const make = () => `${chips('part', part, [['build', '🏠 建てる'], ['ready', `✅ 今すぐ ${ready.length}`], ['tool', '🧰 道具'], ['parts', '⚙️ 部品'], ['stuff', '🧵 材料'], ['wear', '👕 服']])}${part !== 'build' && bench ? `<p>🪚 作業台のそばです。${boxes.length ? '近くの物置の材料も使えます。' : '近くに物置を建てると、その材料も使えます。'}</p>` : ''}${part === 'build' ? place() : part === 'tool' ? '<button class="go wide idea-go" data-idea>💡 自由に発明する</button><p class="fine">形・素材・柄を選んで、自分だけの道具を考えます。</p>' : part === 'parts' ? '<button class="go wide idea-go" data-build>🧩 部品を組み立てる</button><p class="fine">車輪・滑車・歯車などを組み合わせて、荷車や巻き上げ機を考えます。</p><button class="go wide idea-go" data-kara>🛠️ 機械を組み立てる</button><p class="fine">歯車・ベルト・クランクなどをつないで、動くしくみを考えます。材料が無くても、ためせます。</p>' : ''}${part === 'build' ? '' : part === 'ready' && !ready.length ? '<p>今の材料で作れる物は、まだありません。</p>' : recipes(part === 'ready' ? ready : TOOLS_TO_MAKE.filter(r => sort(r) === part))}`;
    const box = sheet('持ち物', `<div class="two" role="tablist"><button role="tab" data-tab="have" aria-selected="${tab === 'have'}">持っている物</button><button role="tab" data-tab="make" aria-selected="${tab === 'make'}">作る${can ? `（${can}）` : ''}</button></div>${tab === 'have' ? have() : make()}`);
    const again = (t = tab) => { const y = box.scrollTop; this.openBag(t); if (t === tab) $('#sheet .body').scrollTop = y; }, act = (f: () => Promise<unknown>) => async () => { try { await f(); } catch (e) { console.error(e); toast('保存できませんでした。空き容量を確かめてください'); } if (this.closed) return; this.showTool(); this.dressUp(); this.ground.redress(); if (!$('#sheet').hidden) again(); };
    box.querySelectorAll<HTMLElement>('[data-tab]').forEach(b => b.onclick = () => again(b.dataset.tab as 'have'));
    for (const k of ['part', 'kind'] as const) box.querySelectorAll<HTMLElement>(`[data-${k}]`).forEach(b => b.onclick = () => { this[k] = b.getAttribute(`data-${k}`)!; this.openBag(tab); });
    const kb = box.querySelector<HTMLElement>('[data-kara]'); if (kb) kb.onclick = () => this.shopfloor.begin(null); const bb = box.querySelector<HTMLElement>('[data-build]'); if (bb) bb.onclick = () => this.idea.assemble();
    box.querySelectorAll<HTMLElement>('[data-hold]').forEach(b => b.onclick = act(() => hold(st, st.held === b.dataset.hold ? null : b.dataset.hold!)));
    const ib = box.querySelector<HTMLElement>('[data-idea]'); if (ib) ib.onclick = () => this.idea.open(); box.querySelectorAll<HTMLElement>('[data-copy]').forEach(b => b.onclick = () => isBuilt(b.dataset.copy) ? this.idea.again(b.dataset.copy) : this.idea.copy(b.dataset.copy!));
    const hb = box.querySelector<HTMLElement>('[data-hall]'); if (hb) hb.onclick = () => this.halls.begin(); const dg = box.querySelector<HTMLElement>('[data-dig]'); if (dg) dg.onclick = () => this.works.begin();
    box.querySelectorAll<HTMLElement>('[data-seek]').forEach(b => b.onclick = () => this.startSeek(b.dataset.seek!));
    box.querySelectorAll<HTMLElement>('[data-house]').forEach(b => b.onclick = () => this.build(b.dataset.house as HouseKind));
    box.querySelectorAll<HTMLElement>('[data-down]').forEach(b => b.onclick = act(() => this.camp.tearDown(+b.dataset.down!)));
    box.querySelectorAll<HTMLElement>('[data-wear]').forEach(b => b.onclick = act(() => wear(st, b.dataset.wear!)));
    const fb = box.querySelector<HTMLElement>('[data-fire]'); if (fb) fb.onclick = () => this.buildFire();
    box.querySelectorAll<HTMLElement>('[data-eat]').forEach(b => b.onclick = act(async () => { const i = b.dataset.eat!, x = await this.camp.eat(i); this.vitals(); if (x) toast(x === 'sick' ? `${ITEMS[i].name}で、おなかをこわしました` : `${ITEMS[i].name}を${isWater(i) ? '飲みました' : '食べました'}`); }));
    box.querySelectorAll<HTMLButtonElement>('[data-make],[data-many]').forEach(b => b.onclick = () => { b.disabled = true; const many = !!b.dataset.many, q = TOOLS_TO_MAKE.find(x => x.id === (b.dataset.make ?? b.dataset.many))!; void act(async () => { const d = bench ? await craftAtBench(this.camp, st, q, boxes.map(x => x.id), many ? MANY : 1).then(x => ({ ok: x.n > 0, found: x.found, n: x.n * q.n })) : { ...await craft(st, q), n: q.n }; if (d.ok) toast(`${ITEMS[q.out].icon}${ITEMS[q.out].name}${d.n > 1 ? `×${d.n}` : ''}を作りました${d.found ? '（新しい発見）' : ''}`); })(); });
  }
  // ---------- コントローラー ----------
  behind() { this.look = this.face; }
  zoomBy(k: number) { this.near = clamp(this.near * k, 3, 14); }
  /** 向いている先の、いちばん近い動物を調べる */
  peek() { const id = this.high ? null : this.animals?.ahead(this.dir, this.look) ?? null; if (id) this.host.met(id); else toast('目の前に動物はいません'); }
  /** Aですることの順番。眠る・木を切り倒すは、ほかにすることが無いときだけ、はじめから選ばれる */
  first(): string[] { return ['strike', 'lasso', 'trap', 'cut', 'pick', 'cast', ...(this.target?.pick ? [] : ['chat']), 'hallput', 'farm', 'store', 'stack', 'station', 'act', 'chat', this.hearth?.lit ? 'cook' : 'fire', 'pen', 'kiln', 'mill', 'bench', 'hall', 'fill', 'drink', 'dig', 'sleep', 'fell']; }
  jump() { if (this.down || this.asleep || this.flow.mode !== 'play') return; if (this.fishing.active) return this.fishing.stop('しかけを上げました'); if (this.crouch) this.sneak(false); if (this.busy <= 0 && this.started && !this.air && !this.swim && !this.high && !this.jumping) { this.rise = JUMP; this.jumping = true; } }
  setHigh(h: boolean) { this.high = h; if (h) this.fishing.stop(); if (h) $('[data-a=town]', this.root).hidden = true; this.pitch = h ? 0.95 : PITCH; $('[data-a=high]', this.root).textContent = h ? '地面に戻る' : '上から見る'; this.root.classList.toggle('high', h); $('[data-a=jump]', this.root).hidden = h; $('[data-a=bag]', this.root).hidden = h; $('[data-a=sneak]', this.root).hidden = h; }
  turn(yaw: number, pitch: number) { const r = cross(this.look, this.dir); this.look = unit(comb([this.look, Math.cos(yaw)], [r, Math.sin(yaw)])); this.pitch = clamp(this.pitch + pitch, this.high ? 0.3 : -0.1, 1.2); }
  // ---------- 足りない材料を探す ----------
  private sought: Sought | null = null; /** 案内している人（旅人など）の key */ private trail2: string | null = null;
  private beam = (() => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 14, 8, 1, true).translate(0, 7, 0), new THREE.MeshBasicMaterial({ color: '#ffd34a', transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide, fog: false })); m.visible = false; return m; })();
  private startSeek(item: string) {
    const gem = MATTER[item] ? this.lodes.seek(this.dir, item) : null, s = this.sought = gem ? { ...gem.gem, m: gem.m } : seek(this.T, { tempC: this.earth.f.tempC, precipMm: this.earth.f.precipMm }, this.nature, this.dir, item), n = ITEMS[item].name.replace(/（.*）/, ''); this.trail2 = null; hideSheet(); this.guide(); if (!s && item === 'fiber') return toast('イラクサは、近くに見つかりません。繊維は、樹皮からも作れます');
    toast(s ? `${n}は、約${Math.max(1, Math.round(s.m))} m先にあります。光の柱へ向かいましょう` : `${n}は、近くに見つかりません。別の所で探しましょう`);
  }
  private unseek() { this.sought = this.trail2 = null; this.guide(); }
  /** 人のいる所まで案内する。動いても、光の柱がついていく */
  private lead(f: Folk) { this.sought = null; this.trail2 = f.key; hideSheet(); this.guide(); toast(`👣 ${isGuest(f.key) && !f.p.met ? '旅人' : f.p.name}は、約${Math.max(1, Math.round(this.apart(f.d, this.dir)))} m先にいます。光の柱へ向かいましょう`); }
  /** 光の柱と、方角・距離の案内 */
  private guide(rel?: (v: Vec3) => THREE.Vector3): void {
    const f = this.trail2 ? this.people.all.find(q => q.key === this.trail2) ?? null : null; if (this.trail2 && (!f || this.apart(f.d, this.dir) < 3.5)) { this.trail2 = null; return this.guide(rel); }
    const s = this.sought, box = $('.seek', this.root), aim = f ? comb([f.d, groundRadius(this.T, f.d).r]) : s?.at; if (s && this.frames % 6 === 0 && this.nature.stock(s.id, s.kind)[s.item] < 1) { this.sought = null; return this.guide(); }
    box.hidden = this.beam.visible = !!aim && !this.high && !this.asleep; box.hidden = !box.hidden; if (!aim || !rel || box.hidden) return; this.beam.position.copy(rel(aim)); this.beam.quaternion.copy(this.pin.quaternion); const to = comb([aim, 1], [this.dir, -this.radius]), m = Math.hypot(...to), k = Math.max(1, m / 60); this.beam.scale.set(k, k, k);
    if (this.frames % 6) return; const a = Math.atan2(dot(to, cross(this.look, this.dir)), dot(to, this.look)) * 180 / Math.PI, t = f ? `👣 ${isGuest(f.key) && !f.p.met ? '旅人' : f.p.name}` : `🔎 ${ITEMS[s!.item].name.replace(/（.*）/, '')}`; if ($('b', box).textContent !== t) $('b', box).textContent = t; $('i', box).style.transform = `rotate(${a.toFixed(0)}deg)`; $('span', box).textContent = `${Math.round(m)} m`;
  }
  private fail(m: string) { const c = $('.cover', this.root); c.hidden = false; c.innerHTML = `<p>${esc(m)}</p>`; }
  private input(dt: number): [number, number] {
    let x = this.stick?.dx ?? 0, y = -(this.stick?.dy ?? 0); const k = this.keys, any = (...a: string[]) => a.some(c => k.has(c));
    const kx = +any('KeyD', 'ArrowRight') - +any('KeyA', 'ArrowLeft'), ky = +any('KeyW', 'ArrowUp') - +any('KeyS', 'ArrowDown'); if (kx || ky) { const s = 0.7 / Math.hypot(kx, ky); x = kx * s; y = ky * s; }
    // コントローラーのボタンは shell/pad.ts が受け持つ。ここでは、スティックだけを読む
    const q = padState; this.padRun = any('ShiftLeft', 'ShiftRight') || q.run; if (q.x || q.y) { x = q.x; y = q.y; } if (q.rx || q.ry) this.turn(q.rx * 2.7 * dt, q.ry * 1.8 * dt); // 1秒に描く回数が変わっても、回る速さは同じ
    const l = Math.hypot(x, y); return l > 1 ? [x / l, y / l] : [x, y];
  }
  /** dt 秒ぶん動く。x・y はカメラから見た右・前（倒し具合 0〜1） */
  step(dt: number, x: number, y: number) {
    this.moved = Math.hypot(x, y); if (this.fishing.active) x = y = 0; this.fishing.view?.update(this.dir, dt, this.crouch || this.moved < 0.05, this.swim); this.fishing.tick(dt, this.moved);
    if (this.down || this.asleep) x = y = 0; if (this.busy > 0) { this.busy -= dt; if (this.blend.act !== 'Swing' || this.busy > 0.6) x = y = 0; else { x *= 0.4; y *= 0.4; } } if (this.swim && this.crouch) this.sneak(false);
    const g0 = { ...gaitFor(Math.min(1, Math.hypot(x, y)), true, this.crouch, this.swim, this.padRun) }, T = this.T; if (this.wade > 0.15 && !this.swim) g0.speed *= 1 - 0.5 * Math.min(1, this.wade); // 水の中は歩きにくい
    if (g0.gait !== 'idle') {
      const go = unit(comb([this.look, y], [cross(this.look, this.dir), x])), R = this.radius, move = g0.speed * dt; this.face = flat(comb([this.face, 1], [go, dt * 14]), this.dir);
      if (this.face.some(Number.isNaN)) this.face = go;
      const here = groundRadius(T, this.dir), to = unit(this.solid(comb([this.dir, R], [go, move]), this.air < 0.45)), there = groundRadius(T, to);
      // 急な坂は登れない（下りはできる）
      if (this.swim || this.air > 0 || (there.r - here.r) / Math.max(1e-6, move) < 1.3) { this.dir = to; this.look = flat(this.look, to); this.face = flat(this.face, to); }
    }
    if (this.frames % 24 === 7 && !this.away.catching) { if (this.frames % 240 === 7) this.rivers.sip(this.dir); this.rivers.tick(); } if (this.poolOld && this.clock - this.poolAt > 6) { this.poolOld = false; this.poolAt = this.clock; this.waters.P.stale(); }
    if (!this.away.catching || this.away.flowing) this.waters.tick(dt, this.dir);
    this.drift(dt); const g = groundRadius(T, this.dir), deep = g.water === null ? 0 : g.water - g.r; this.wade = Math.max(0, deep); this.swim = deep > (this.swim ? 0.95 : 1.1) && this.air < 0.3; const r = this.swim ? g.water! - 1.0 : g.r;
    if (this.jumping) { // 跳んでいる間は、地面とは別に高さを決める
      const top = this.radius + this.air + (this.rise - FALL * dt / 2) * dt; this.rise -= FALL * dt; this.radius = r; this.air = Math.max(0, top - r); if (this.rise < 0 && (this.air < 0.02 || this.swim)) { this.air = this.rise = 0; this.jumping = false; }
    } else { const d = r - this.radius; this.radius = Math.abs(d) < 1e-3 ? r : this.radius + d * Math.min(1, dt * 14); }
    this.fight(dt, g0.speed > 3.2, g0.speed > 0); this.folk(dt); const v = g0.speed; if (this.down || this.asleep) return; if (this.jumping) this.play('Jump', (this.acts.Jump?.getClip().duration ?? 0.6) * FALL / (2 * JUMP)); else if (this.swim) this.play('Swim', v ? 1 : 0.5); else if (this.busy > 0) { /* 採る動きの途中 */ } else if (!v) { if (this.flow.mode === 'fast') this.rest(); else this.play('Idle'); } else if (v > 3.2) this.play('Run', clamp(v / 6 + 0.2, 0.7, 1.4)); else this.play('Walk', this.crouch ? 0.6 : clamp(v / 2.1, 0.45, 1.35));
  }
  /** ひざより深い所では流される。深いほど、速いほど強い */
  private wade = 0;
  private drift(dt: number) {
    if (this.wade < 0.45 || this.air > 0.3) return; const c = this.T.streams?.current(this.dir) ?? this.T.rivers?.current(this.dir) ?? this.T.pools?.current(this.dir); if (!c) return; const v = c.speed * (this.swim ? 0.85 : 0.4 * (this.wade - 0.45)); const to = unit(this.solid(comb([this.dir, this.radius], [c.dir, v * dt]), true)); this.dir = to; this.look = flat(this.look, to); this.face = flat(this.face, to);
  }
  private loop = (t: number) => {
    this.raf = requestAnimationFrame(this.loop); if (document.hidden || !quality.pace.due1(t)) return; const dt = Math.min(0.13, (t - this.last) / 1000 || 0.016), a = performance.now(), open = !$('#sheet').hidden; this.last = t; if (this.blank) { quality.pace.rest(); return; } // 描かない早送りの間は、何も描かない
    // 持ち物などの画面を開いている間は、景色を描かない。留守や集落の計算だけを、1秒に4回進める
    if (open && this.started && !this.works.view) { if (++this.still0 > 6) { if (t - this.idleAt < 250) return; this.flow.frame(Math.min(0.5, (t - this.idleAt) / 1000)); this.idleAt = t; quality.pace.rest(); this.away.tick(this.away.catching && !this.away.flowing ? 14 : 4); this.times.show(); const c = this.gl.domElement, z = this.gl.getSize(this.size); if (z.x !== c.clientWidth || z.y !== c.clientHeight) this.still0 = 0; return; } } else this.still0 = 0;
    if (this.started) { if (this.away.catching || this.away.working || this.frames % 5 === 0) this.away.tick(this.away.catching && !this.away.flowing ? 14 : 4); if (this.pale && this.frames % 20 === 0) { this.pale = false; this.ground.redress(); } const [x, y] = this.input(dt), stop = this.high || open, F = this.flow; if (F.mode === 'fast') { if (Math.hypot(x, y) > 0.3 && !open) F.play('歩き出しました'); else { F.frame(dt); this.away.pose(this.clock); } } if (!open && F.mode !== 'pause') this.step(dt, stop || F.mode === 'fast' ? 0 : x, stop || F.mode === 'fast' ? 0 : y); if (this.frames % 5 === 0) this.times.show(); }
    this.draw(this.flow.mode === 'pause' ? 0 : dt); this.fps += (1 / Math.max(dt, 0.001) - this.fps) * 0.05;
    if (this.started && t - this.saveAt > 4000) { this.saveAt = t; this.host.moved(toGeo(this.dir)); }
    quality.pace.calm(this.calm(a));
    // 重いときは、細かさと見える距離を下げ、軽くなったら戻す
    if (this.started && this.frames > 60 && !this.away.catching && quality.pace.drew(t, performance.now() - a)) quality.changed();
  };
  /** 最後に操作した時刻 [ms] */ private touched = 0;
  /** 何も操作していないとき、1秒に描く回数を下げる：4秒で3分の2、15秒で idle まで。眠っている間はすぐ下げる。動いている・戦っている・釣っている間は下げない。0：下げない */
  private calm(t: number): number {
    const Q = quality.look, rest = t - Math.max(this.touched, padState.at); if (this.started && (this.flow.mode === 'fast' || this.flow.mode === 'pause')) return rest > 1000 ? Q.idle : 0; if (!this.started || this.away.catching) return 0; if (this.asleep) return rest > 1000 ? Q.idle : 0;
    if (rest < 4000 || this.stick || this.fingers.size || this.keys.size || this.jumping || this.swim || this.busy > 0 || this.down || this.works.view || this.fishing.active || this.flying.length || this.falling.length || this.air > 0.02 || (this.foe && ['charge', 'alert'].includes(this.foe.b.mood)) || Math.abs(this.dist - (this.high ? HIGH : this.near)) > 0.05) return 0;
    return rest < 15000 ? Math.max(Q.idle, Math.round(Q.fps * 2 / 3)) : Q.idle;
  }
  private idleAt = 0; private size = new THREE.Vector2();
  private draw(dt: number) {
    const c = this.gl.domElement, w = c.clientWidth, h = c.clientHeight, size = this.gl.getSize(this.size); if (size.x !== w || size.y !== h) { this.gl.setSize(w, h, false); this.cam.aspect = w / h; this.cam.fov = h > w ? 66 : 54; }
    if (!this.started || $('#sheet').hidden) this.clock += dt; const want = this.high ? HIGH : this.near; this.dist = Math.abs(want - this.dist) < want * 0.002 ? want : Math.exp(Math.log(this.dist) + (Math.log(want) - Math.log(this.dist)) * Math.min(1, dt * 3));
    const up = this.dir, base = comb([up, this.radius]), foot = comb([up, this.radius + this.air]); let aim = comb([base, 1], [up, 1.25 + this.air * 0.5]); let eye = comb([aim, 1], [this.look, -Math.cos(this.pitch) * this.dist], [up, Math.sin(this.pitch) * this.dist]);
    this.lean += ((this.fishing.active ? 1 : 0) - this.lean) * Math.min(1, dt * 3); if (this.lean > 0.01) { const s = cross(this.look, up), k = this.lean; aim = comb([aim, 1], [s, 0.95 * k], [this.look, 1.5 * k]); eye = comb([eye, 1], [s, 0.95 * k], [up, 0.7 * k]); } // 釣りの間は、浮きが頭に隠れないように、主人公を左へ寄せる
    const pv = this.works.view; if (pv) { const c0 = comb([pv.at, pv.r]), far = (w > h ? 6 : 9) + pv.size * (w > h ? 1.3 : 1.75); aim = c0; eye = comb([c0, 1], [this.look, -Math.cos(0.85) * far], [up, Math.sin(0.85) * far]); this.cam.setViewOffset(w, h, w > h ? -w * 0.2 : 0, w > h ? 0 : h * 0.24, w, h); } else if (this.cam.view) this.cam.clearViewOffset();
    const er = Math.hypot(...eye), ed = unit(eye), g = groundRadius(this.T, ed), low = Math.max(g.r, g.water ?? 0) + 0.6 + this.dist * 0.01; if (er < low) eye = comb([ed, low]);
    const alt = Math.max(2, Math.hypot(...eye) - this.T.R), reach = this.dist > 1500 ? Math.min(260000, Math.sqrt(2 * this.T.R * alt) + 60000) : Math.min(Math.sqrt(2 * this.T.R * alt), quality.look.reach * 2) + quality.look.reach; // 高い土地では地平線が100 km 先になるので、地平線までの分にも上限を付ける
    this.ground.split = this.dist > 1500 ? 2.6 : quality.look.split;
    if (this.frames++ % 3 === 0 || !this.started) this.ground.update(eye, base, reach);
    if (!this.started && this.frames > 2 && this.ground.stats.waiting === 0 && this.heroReady) { this.started = true; $('.cover', this.root).hidden = true; this.wokeAt = this.clock; setTimeout(() => this.closed || $('.tip', this.root).classList.add('gone'), 9000); }
    this.ground.place(foot, this.dist < 900, this.dist < 60 ? this.dist * 0.92 : 0); if (this.animals) { this.animals.group.visible = this.dist < 900; if (this.started) this.animals.update(foot, this.look, this.clock); }
    const V = (v: Vec3) => new THREE.Vector3(...v), rel = (v: Vec3) => V(comb([v, 1], [foot, -1]));
    this.cam.near = Math.max(0.3, this.dist * 0.05); this.cam.far = reach * 1.3; this.cam.up.set(...up); this.cam.position.copy(rel(eye)); this.cam.lookAt(rel(aim)); this.cam.updateProjectionMatrix(); this.cam.updateMatrixWorld(); this.crowd.eye = this.dist < 60 && this.started ? this.eyes.setFromProjectionMatrix(this.lens.multiplyMatrices(this.cam.projectionMatrix, this.cam.matrixWorldInverse)) : null;
    const mist = this.gloom, near = reach * 0.02, wide = reach * 0.85; this.fog.near = near * (60 / Math.max(60, near)) ** mist; this.fog.far = wide * (900 / Math.max(900, wide)) ** mist; // 雨の日は、遠くがかすむ
     this.sky.position.set(...up); (this.dome.material as THREE.ShaderMaterial).uniforms.up.value.set(...up);
    this.hero.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(cross(up, this.face)), V(up), V(this.face))); this.hero.position.copy(V(up).multiplyScalar(this.crouch ? -0.14 : this.asleep && this.near3('bed', 1.6) ? 0.2 : 0)); this.blend.step(dt); this.mixer?.update(dt);
    this.gloom += ((this.sky2 === 'clear' || this.dist > 60 ? 0 : this.sky2 === 'rain' ? 1 : 0.8) - this.gloom) * Math.min(1, dt * 0.8); this.rig?.update(0, true); this.daylight(up); this.rain.update(this.dist > 60 ? 'clear' : this.sky2, V(up), $('#sheet').hidden ? dt : 0, this.clock, this.indoors(), this.cam.position); this.stars.position.copy(this.cam.position); this.stars.scale.setScalar(this.cam.far * 0.9);
    if (this.tool && this.hand) { this.hero.updateMatrixWorld(true); this.hero.worldToLocal(this.hand.getWorldPosition(this.tool.obj.position)); this.tool.obj.rotation.set(this.fishing.active ? 0.95 - this.fishing.tight * 0.5 : this.blend.act === 'Swing' ? 0.9 : this.blend.act === 'Run' ? 0.25 : 0.12, 0, 0); this.tool.obj.visible = !this.swim && !this.asleep; }
    for (const f of [...this.falling]) { f.t += dt; const k = Math.min(1, f.t / 1.1); f.m.position.copy(rel(f.at)); f.m.quaternion.setFromAxisAngle(f.axis, k * k * 1.5).multiply(f.q); if (f.t > 1.7) { this.scene.remove(f.m); (f.m.material as THREE.Material).dispose(); this.falling.splice(this.falling.indexOf(f), 1); } }
    this.shade.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), V(up)); this.shade.position.copy(V(up).multiplyScalar(0.06 - this.air)); this.shade.visible = quality.look.shade && !this.swim && this.dist < 60;
    this.pin.visible = this.dist > 60; this.pin.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), V(up)); this.pin.scale.setScalar(this.dist * 0.035);
    if (this.started && this.frames % 6 === 0) { this.look1(); this.aim1(); this.arms(); } this.guide(rel); this.halls.draw(rel, this.frames); this.labors(rel, $('#sheet').hidden ? dt : 0); this.lodes.update(this.dir, foot, this.dist < 900 && this.started); this.waters.view.update(foot, $('#sheet').hidden ? dt : 0, this.dist < 60); this.riverView.update(foot, $('#sheet').hidden ? dt : 0, this.dist < 900); this.streams.update(foot, $('#sheet').hidden ? dt : 0, this.dist < 900); this.hearIn += dt; if (this.hearIn > 0.09) { this.hear(this.hearIn); this.hearIn = 0; } this.works.draw(rel, this.frames); this.marks.update(rel, this.dir, this.frames); this.marks.group.visible = this.dist < 900; if (this.frames % 30 === 9) { const b = $('[data-a=town]', this.root), c = this.away.catching && !this.away.flowing, t = c ? `計算中 ${Math.floor(this.away.progress * 100)}%` : this.away.unread ? '📜 集落' : '集落'; b.hidden = this.high || !this.desk.any; if (b.textContent !== t) b.textContent = t; } this.label(rel); this.hearth3(rel); this.town(rel); this.spin(rel); if (this.pets) { this.pets.group.visible = this.dist < 900; this.pets.update(this.camp, foot, this.dir, this.face, $('#sheet').hidden ? dt : 0, this.clock); } this.crowd.group.visible = this.dist < 900; this.crowd.update(this.people, foot, this.dir, $('#sheet').hidden ? dt : 0, this.clock, this.clock, this.light < 0.3); if (this.started && this.frames % 60 === 3) this.layThrown();
    for (const f of [...this.flying]) { f.t += dt; const k = Math.min(1, f.t / f.dur), a = comb([f.from, 1 - k], [f.to, k], [up, Math.sin(k * Math.PI) * 0.5]); f.obj.position.copy(rel(a)); f.obj.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), V(unit(comb([f.to, 1], [f.from, -1])))); if (k >= 1) { this.scene.remove(f.obj); this.flying.splice(this.flying.indexOf(f), 1); f.done(); } }
    for (const v of this.lying.values()) { v.obj.position.copy(rel(v.at)); v.obj.visible = v.obj.position.length() < 200 && this.dist < 60; }
    if (this.clock - this.dressed > 60) { this.dressed = this.clock; this.ground.redress(); } // 時間がたつと、また育つ
    const T = this.target; this.mark.visible = !!T && this.dist < 60; if (T) { this.mark.position.copy(rel(this.ground.where(T.t))).addScaledVector(V(up), (T.t.shape < 5 ? 2.5 : T.t.shape === 9 ? 1.45 : 1) + Math.sin(this.clock * 4) * 0.05); this.mark.quaternion.copy(this.pin.quaternion); }
    if (this.frames % 20 === 1) { const t = `🗺 ${esc(this.place())}<small>高さ ${Math.max(0, Math.round(this.radius - this.T.R)).toLocaleString()} m・${this.skyIcon()} ${this.temp()}℃・${this.time()}</small>`, b = $('.where', this.root); if (b.innerHTML !== t) b.innerHTML = t; }
    { const v = this.fishing.view, t = this.tool; if (v) { v.group.visible = this.dist < 60; let tip: THREE.Vector3 | null = null; if (t && this.fishing.float) { t.obj.updateWorldMatrix(true, false); tip = t.obj.localToWorld(new THREE.Vector3(0, (ITEMS[t.id].holdM ?? 1.7) * 0.88, 0.08)); } this.fishing.draw(rel, $('#sheet').hidden ? dt : 0, tip); } }
    if (this.gl.getPixelRatio() !== quality.look.ratio) this.gl.setPixelRatio(quality.look.ratio); // 変えると画面が消えるので、描く直前に変える
    if (this.started || this.frames % 30 === 0) this.gl.render(this.scene, this.cam); // 地面がそろうまでは幕の下なので、描く手間をはぶく
  }
  private eyes = new THREE.Frustum(); private lens = new THREE.Matrix4();
  private cell() { return this.cellOf(this.dir); }
  private cellOf(d: Vec3) { return this.T.grid.cellAt(...this.T.riverDir(d)); }
  private env() { const c = this.cell(), h = Math.max(0, this.radius - this.T.R); return { ...this.earth.env(c), tempC: this.dryTemp() - (this.sky2 === 'clear' ? 0 : RAIN_COOL), elevM: h, depthM: 0 }; }
  // ---------- 天気 ----------
  private minNow() { return this.camp.now() / 1000; }
  private dryTemp() { const c = this.cell(); return this.earth.f.tempC[c] - 0.0065 * Math.max(0, this.radius - this.T.R) + dayWarmth(this.hour(), this.earth.f.cloud[c]); }
  private skyNow(): Sky { return this.weather.at(this.cell(), this.minNow(), this.dryTemp()); }
  /** 天気を確かめて、変わり目を知らせる */
  private lookUp() {
    if (this.frames % 20 !== 5 && !this.asleep) return; const s = this.skyNow(), old = this.sky2; this.sky2 = s; this.nature.wet = s !== 'clear'; if (s === old || this.asleep) return;
    if (s === 'clear') toast(old === 'snow' ? '雪がやみました' : '雨がやみました'); else toast(s === 'snow' ? '雪が降ってきました' : this.indoors() ? '雨が降ってきました' : '雨が降ってきました。ぬれると体が冷えます。小屋や家に入るとぬれません');
  }
  /** 焚き火に雨が当たるか。小屋や家のそばなら当たらない */
  private rainOn(f: Fire) { const d = toDir(f) as Vec3; return this.weather.wet(this.cellOf(d), this.minNow()) && this.sky2 !== 'snow' && !this.yard.near('shelter', d, 2.6) && !this.yard.home(d); }
  private skyText() { const n = this.weather.change(this.cell(), this.minNow()), t = this.sky2 === 'rain' ? '雨' : this.sky2 === 'snow' ? '雪' : '晴れ'; return n >= 48 ? `${t}。しばらく続きそうです` : `${t}（あと約${n}時間）`; }
  private skyIcon() { return this.sky2 === 'rain' ? '🌧️' : this.sky2 === 'snow' ? '❄️' : this.sunUp() < -0.05 ? '🌙' : '☀️'; }
  private temp() { return Math.round(this.env().tempC); }
  /** 今いる所の呼び名 */
  place() { const s = this.T.sample(this.dir); return s.kind === 'sea' ? '海' : s.kind === 'river' ? '川' : s.kind === 'lake' ? '湖' : s.bank < 60 ? (s.by === 'lake' ? '湖のほとり' : '川のほとり') : s.height < 4 ? '海岸' : floraAt({ ...this.env(), tempC: this.earth.f.tempC[this.cell()] - 0.0065 * Math.max(0, this.radius - this.T.R) })?.name ?? '荒れ地'; }
  /** 地面の下の重なりと、出るかもしれない鉱物 */
  private beneath() { const { strata: s, ores, bodies } = this.works.D.under(this.dir), get = [...bodies.flatMap(b => b.sys.cap.map(c => ITEMS[c[0]].name.replace(/（.*）/, ''))),...ores.map(i => ITEMS[ORES[i].item].name), ...(s.rock < 3 && s.layers.some(l => l[0] === 'sand') ? ['砂鉄'] : [])], n = { soil: '土', sand: '砂', clay: '粘土', rock: `岩（${ROCK_SHORT[s.rock]}）` }; return `${s.layers.map(([k, b]) => `${n[k]}${b < Infinity ? ` ${b.toFixed(1)} mまで` : ''}`).join(' → ')}${get.length ? `<br>見つかるかも：${[...new Set(get)].join('・')}${bodies.length ? `<br>足もとの鉱脈：${bodies.map(b => b.sys.name).join('・')}。${bodies[0].sys.why}` : ''}` : ''}`; }
  /** まわり1.8 km の地図：川・湖・池・仲間・建物。上が、今向いている方 */
  private area(c: HTMLCanvasElement) {
    const span = 1800, F = frameAt(this.dir, this.look), m = new LocalMap(this.T, F, span), S = this.T.streams, dots = [...this.camp.houses.filter(h => h.kind !== 'fence').map(h => ({ at: toDir(h) as Vec3, icon: HOUSES[h.kind].icon })), ...this.people.all.filter(f => f.p.met || isGuest(f.key)).map(f => ({ at: f.d, color: isGuest(f.key) && f.p.role === 'wild' ? '#ffa93b' : '#ffffff', r: 5 })), { at: this.dir, color: '#ff3d5a', r: 7 }]; m.draw(c, [], []);
    if (S) { const g = c.getContext('2d')!, N = S.within(this.dir, span * 0.75), z = c.width; g.lineCap = 'round'; for (const p of N.pieces) { const [a, b] = m.xy(p.a), [x, y] = m.xy(p.b); g.strokeStyle = p.fall ? '#ffffff' : '#3fa9f0'; g.lineWidth = Math.max(3, p.ha * 2 / span * z * 1.6); g.beginPath(); g.moveTo(a * z, b * z); g.lineTo(x * z, y * z); g.stroke(); } for (const w of N.ponds) { const [a, b] = m.xy(w.d); g.fillStyle = w.marsh ? '#5fb7a8' : '#3fa9f0'; g.beginPath(); g.arc(a * z, b * z, Math.max(5, w.r / span * z), 0, 7); g.fill(); } } m.draw(c, [], dots, false);
  }
  /** 科学計算の値と、補った分を分けて見せる */
  info() {
    const s = this.T.sample(this.dir), p = toGeo(this.dir), e = this.env(), m = (x: number) => `${Math.round(x).toLocaleString()} m`, row = (k: string, v: string) => `<dt>${k}</dt><dd>${v}</dd>`;
    const spot = this.host.store.spotAt(p), box = sheet(esc(spot?.name ?? this.place()), `<canvas class="atlasmap" role="img" aria-label="世界地図。赤い丸が今いる所"></canvas>${qualityPanel(this.live)}<h3>音</h3>${(Object.keys(BUSES) as Bus[]).map(b => `<div class="vol"><span>${BUSES[b]}</span><div class="ways">${LEVELS.map(([t, v]) => `<button data-vol="${b}:${v}" aria-pressed="${this.sound.mix.vol[b] === v}">${t}</button>`).join('')}</div></div>`).join('')}<h3>まわりの地図</h3><div class="field"><canvas class="area" width="600" height="600" role="img" aria-label="まわり1.8キロの地図。青い線が川、赤い点が今いる所"></canvas></div><p class="fine">上が、今向いている方です。青は川と湖、白は滝。はしからはしまで約1.8 km。</p><button class="btn wide" data-a="trail">行った所の一覧</button>${this.host.store.fish ? '<button class="btn wide" data-a="fishlog">🎣 釣った魚の記録</button>' : ''}${this.camp.village && this.apart(this.center()!, this.dir) < 1000 ? `<button class="btn wide" data-a="village">🏘 ${esc(this.camp.village.name)}のようす</button>` : ''}<dl class="data">${row('ここは', this.place())}${row('時刻', this.time())}${row('天気', this.skyText())}${row('気温', `${Math.round(e.tempC)}℃`)}${row('雨', `${Math.round(e.precipMm ?? 0).toLocaleString()} mm/年`)}${row('高さ', m(s.height))}${s.bank < Infinity ? row(s.by === 'lake' ? '湖まで' : '川まで', s.bank < 0 ? (s.by === 'lake' ? '湖の中' : '川の中') : s.bank < 1000 ? m(s.bank) : `${(s.bank / 1000).toFixed(1)} km`) : ''}${s.kind === 'land' ? row('地面の下', this.beneath()) : ''}</dl><details><summary>地形のデータ</summary><dl class="data">${row('地球の計算の標高', m(s.science))}${row('補った起伏', `${s.added >= 0 ? '+' : '−'}${m(Math.abs(s.added))}`)}${row('場所', `${Math.abs(p.lat).toFixed(4)}°${p.lat < 0 ? '南' : '北'}　${Math.abs(p.lon).toFixed(4)}°${p.lon < 0 ? '西' : '東'}`)}${row('地形の版', `${TERRAIN_VERSION}`)}</dl><p class="fine">地球の計算は約150 km ごとの値です。その間の丘や谷は、傾斜と岩石に合わせて補っています。</p></details>`); this.host.map($<HTMLCanvasElement>('canvas', box), p); this.area($<HTMLCanvasElement>('.area', box)); wireQuality(box, this.live); box.querySelectorAll<HTMLElement>('[data-vol]').forEach(x => x.onclick = () => { const [b, v] = x.dataset.vol!.split(':'); this.sound.mix.set(b as Bus, +v); this.sound.mix.wake(); box.querySelectorAll<HTMLElement>(`[data-vol^="${b}:"]`).forEach(y => y.setAttribute('aria-pressed', String(y === x))); }); $('[data-a=trail]', box).onclick = () => this.host.trail(p); const fl = box.querySelector<HTMLElement>('[data-a=fishlog]'); if (fl) fl.onclick = () => this.fishing.log(); const vb = box.querySelector<HTMLElement>('[data-a=village]'); if (vb) vb.onclick = () => this.openVillage();
  }
  /** 画面を開く直前の重さ */
  private live: Live = () => { const P = quality.pace, I = this.gl.info; return [['1秒に描いた回数', `${Math.round(P.fps || this.fps)}（上限 ${P.cap}）`], ['1回の計算', `${P.busy.toFixed(1)} ミリ秒`], ['描く命令', `${I.render.calls} 回`], ['三角形', I.render.triangles.toLocaleString()], ['画面の細かさ', `${this.gl.getPixelRatio()} 倍`], ['自動調整', P.step ? `${P.step} 段下げています` : '下げていません'], ['形・絵の数', `${I.memory.geometries}・${I.memory.textures}`]]; };
  /** 足もとの地面の高さ [m] */
  floor(d: Vec3) { return groundRadius(this.T, d).r - this.T.R; }
  get stats() { return { flow: this.flow.mode, ...this.ground.stats, tris: this.gl.info.render.triangles, calls: this.gl.info.render.calls, fps: this.fps, started: this.started, high: this.high, dist: this.dist, sky: this.sky2, pets: this.pets?.count ?? 0, mates: this.people.mates.length, folk: this.crowd.count, swim: this.swim, act: this.blend.act, blend: this.blend.weights, hp: this.hp, temp: this.camp.body.temp, fatigue: this.camp.body.fatigue, asleep: this.asleep, hour: this.hour(), light: this.light, kcal: this.camp.body.kcal, water: this.camp.body.water, foe: this.foe?.b.sp.name ?? null, air: this.air, animals: this.animals?.count ?? 0, height: this.radius - this.T.R }; }
  /** 自動確認用：動く物を止めて、同じ絵になるかを見る */
  freeze() { cancelAnimationFrame(this.raf); this.mixer?.stopAllAction(); this.mixer = null; }
  still() { this.draw(0); return this.gl.domElement.toDataURL('image/png'); }
  close() { this.flow.play(); void this.people.save(true).catch(e => console.error(e)); this.away.stop(); this.crowd.dispose(); this.labor.dispose(); this.waters.dispose(); this.riverView.dispose(); this.rivers.dispose(); this.lodes.dispose(); this.streams.dispose(); this.fishing.view?.dispose(); this.sound.stop(); this.rain.dispose(); this.works.dispose(); this.marks.dispose(); void this.camp.save().catch(e => console.error(e)); this.host.moved(toGeo(this.dir)); this.closed = true; cancelAnimationFrame(this.raf); hideSheet(); this.off.forEach(f => f()); this.ground.dispose(); tidyAll(); this.gl.dispose(); this.gl.forceContextLoss(); this.root.innerHTML = ''; }
}
export { MOVE };
