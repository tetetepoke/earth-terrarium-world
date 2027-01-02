// 新しい地球での遊びの記録。iPhone の中（IndexedDB の etWorld）だけに保存する。今のゲームのセーブとは別
import { MAX_PARTNERS, validPartner, type Partner } from '../adventure/trade-save';
import { MAX_LEADS, validLead, type Lead } from '../adventure/scout-save';
import { isUse, validPlan } from '../adventure/hall';
import { MAX_DESIGNS, validDesign, type Design } from '../adventure/designs';
import { validKara } from '../adventure/karakuri';
import { validWet } from '../terrain/wet';
import type { Nutrition } from '@et/game/data';
import type { Kept } from '../adventure/keep';
import { MAX_SAVED, validFolk, type SavedFolk } from '../adventure/folk-save';
import type { BodyState, Clock, Fire, House, Village } from '../adventure/camp';
import { validGeo, type GeoPos } from './geo';
import { MAX_TRAIL, SAME_KM, apartKm } from './trail';
import { canonical, isId } from './ids';
import { MAX_RIVERS, validRiver, type River } from '../adventure/river-save';
import { MAX_ORDERS, validGoals, validOrder, type Goals, type Order } from '../adventure/order-save';
import { validFish, type FishLog } from '../adventure/fish-save';
import { validGuests, type Guests } from '../adventure/guest-save';
import { validAway, type Away } from '../adventure/away-save';
import { MAX_CHUNKS, validCells, validKey, validOld } from '../terrain/edit';

export const WORLD_ID = 'TERRARIUM-1@1';
export interface Place { id: string; rev: number; updatedAt: number; ownerId: string; world: string; pos: GeoPos; name: string; /** trail：降りた所の自動の記録 */ kind: 'home' | 'pin' | 'trail' }

/** 見つけた記録。id は共通番号 */
export interface Discovery { id: string; rev: number; updatedAt: number; ownerId: string; world: string; how: 'seen' | 'got' | 'made'; firstAt: number; pos: GeoPos | null }

/** 採った木・草・石に残っている量。updatedAt からの時間で、また育つ */
export interface Taken { id: string; rev: number; updatedAt: number; ownerId: string; world: string; stock: Record<string, number>; /** 切り倒した木 */ felled?: true }
/** 遊ぶ人が変えた地面の1まとまり（約38 m 四方）。cells は src/terrain/edit.ts。採った跡と同じ入れ物に入れるので、前の版のページで開いても、ほかの記録はこわれない */
export interface Land { id: string; rev: number; updatedAt: number; ownerId: string; world: string; cells: number[]; /** 前に草がもどった点 */ old?: number[]; /** 掘った所の水：[点の番号, 深さ mm] の並びと、そのときの遊びの時刻 [ms] */ wet?: number[]; wetAt?: number }
export const landKey = (l: { id: string }) => l.id.slice(3);
export const validLand = (p: unknown): p is Land => { const v = p as Land; return !!v && typeof v.id === 'string' && v.id.startsWith('e1:') && validKey(v.id.slice(3)) && Number.isInteger(v.rev) && Number.isFinite(v.updatedAt) && typeof v.ownerId === 'string' && v.world === WORLD_ID && validCells(v.cells) && validOld(v.old) && (v.wet === undefined || validWet(v.wet)) && (v.wetAt === undefined || Number.isFinite(v.wetAt)); };
/** 持ち物。items の名前は、今までの冒険と同じゲーム内の番号 */
export interface Bag { id: 'bag'; rev: number; updatedAt: number; ownerId: string; world: string; items: Record<string, number>; /** 道具を使った回数。items と同じ名前 */ wear?: Record<string, number>; /** 手に持っている道具 */ held?: string | null; /** 投げて、まだ拾っていない物 */ thrown?: Thrown[]; /** 体の様子・焚き火・作った料理の栄養 */ body?: BodyState; fires?: Fire[]; dish?: Record<string, Nutrition>; /** 身につけている物、寝床と小屋、遊びの時刻 */ gear?: Record<string, string>; houses?: House[]; clock?: Clock; /** 会ったことのある人と仲間 */ people?: SavedFolk[]; village?: Village; /** 連れて歩いている動物 */ led?: Kept[]; /** 掘った土などの、1つにならない残り [L] */ loose?: Record<string, number>; /** 仲間への指示 */ orders?: Order[]; /** 留守の間の記録と設定 */ away?: Away; /** 沢ができる前に作った物の場所 [緯度, 経度]。まわりの地面を変えない */ stay?: [number, number][]; /** 釣りの記録 */ fish?: FishLog; /** 発明した道具に付けた名前と、炉で分かったこと */ craft?: Craft; /** 集落の備蓄の目標 */ goals?: Goals; /** 自分の設計図 */ designs?: Design[]; /** 旅人と、評判と、話に聞いた土地 */ guests?: Guests; partners?: Partner[]; leads?: Lead[]; rivers?: River[] }
export interface Craft { names: Record<string, string>; known: string[] }
const validCraft = (c: Craft) => !!c && !!c.names && typeof c.names === 'object' && Object.keys(c.names).length <= 300 && Object.entries(c.names).every(([k, n]) => /^iv_[a-z0-9]{7}$/.test(k) && typeof n === 'string' && [...n].length >= 1 && [...n].length <= 12 && !/[<>&"'`\u0000-\u001f]/.test(n)) && Array.isArray(c.known) && c.known.length <= 60 && c.known.every(k => typeof k === 'string' && /^[a-z_]{1,30}$/.test(k));
export interface Thrown { item: string; lat: number; lon: number }
/** 道具の使える回数と、作り方の計算は、持ち物の外（src/adventure/craft.ts）で決める */
export interface Hands { items: Record<string, number>; wear: Record<string, number>; held: string | null; thrown: Thrown[]; body?: BodyState; fires: Fire[]; dish: Record<string, Nutrition>; gear: Record<string, string>; houses: House[]; clock?: Clock; people?: SavedFolk[]; village?: Village; led?: Kept[]; loose: Record<string, number>; orders?: Order[]; away?: Away; stay?: [number, number][]; fish?: FishLog; craft?: Craft; goals?: Goals; designs?: Design[]; guests?: Guests; partners?: Partner[]; leads?: Lead[]; rivers?: River[]; /** 変えた地面。書けたときだけ残る */ land?: { key: string; cells: number[]; old?: number[] }[] }

const DB = 'etWorld', STORE = 'places', FOUND = 'discoveries', TAKEN = 'resources', PLAYER = 'player', MAX_NAME = 16;
const amounts = (o: unknown, whole: boolean) => !!o && typeof o === 'object' && !Array.isArray(o) && Object.entries(o).every(([k, n]) => /^[a-z][a-z0-9_]{0,40}$/.test(k) && Number.isFinite(n) && (n as number) >= 0 && (!whole || Number.isInteger(n)));
export const validTaken = (p: unknown): p is Taken => { const v = p as Taken; return !!v && typeof v.id === 'string' && /^[no]\d+:[\d/]+:\d+$/.test(v.id) && Number.isInteger(v.rev) && Number.isFinite(v.updatedAt) && typeof v.ownerId === 'string' && v.world === WORLD_ID && amounts(v.stock, false) && (v.felled === undefined || v.felled === true); };
const nums = (o: unknown, keys: string[]) => !!o && typeof o === 'object' && keys.every(k => Number.isFinite((o as Record<string, number>)[k]) && (o as Record<string, number>)[k] >= 0), FOOD = ['kcal', 'protein', 'fat', 'carb', 'vitC', 'water'];
const validHerd = (l: unknown, max: number) => Array.isArray(l) && l.length <= max && l.every(k => nums(k, ['id', 'tame', 'hunger', 'gen']) && Number.isInteger((k as Kept).id) && (k as Kept).tame <= 1 && typeof (k as Kept).sp === 'string' && /^[a-z][a-z0-9_-]{0,40}$/i.test((k as Kept).sp));
const validInside = (h: House) => (h.herd === undefined || validHerd(h.herd, 6)) && (h.caught === undefined || (typeof h.caught === 'string' && h.caught.length <= 40)) && (h.tick === undefined || nums(h, ['tick'])) && (h.kara === undefined || validKara(h.kara)) && (h.kind === 'hall' ? validPlan(h.plan) : h.plan === undefined) && (h.use === undefined || isUse(h.use)) && (h.hall === undefined || Number.isInteger(h.hall)) && (h.name === undefined || (typeof h.name === 'string' && [...h.name].length <= 16 && !/[<>&"'`\u0000-\u001f]/.test(h.name))) && (h.mach === undefined || (typeof h.mach === 'string' && /^[a-z]{1,12}$/.test(h.mach))) && [h.cogs, h.fine].every(n => n === undefined || (Number.isInteger(n) && n >= 0 && n <= 3)) && [h.part, h.watts, h.rpm, h.head, h.flow].every(n => n === undefined || (Number.isFinite(n) && n >= 0)) && (h.wet === undefined || (nums(h, ['wet']) && h.wet <= 1)) && (h.pen === undefined || (validGeo(h.pen) && Number.isInteger(h.pen.room) && h.pen.room >= 1 && h.pen.room <= 6)) && (h.items === undefined || amounts(h.items, true)) && (h.stage === undefined || (Number.isInteger(h.stage) && h.stage >= 0 && h.stage <= 25)) && (h.crop === undefined || (nums(h.crop, ['growth', 'moist', 'at']) && h.crop.growth <= 1 && h.crop.moist <= 1 && (h.crop.well === undefined || (Number.isFinite(h.crop.well) && h.crop.well >= 0 && h.crop.well <= 1)) && typeof h.crop.kind === 'string' && h.crop.kind.length <= 40));
const validHome = (v: Bag) => (v.gear === undefined || (!!v.gear && typeof v.gear === 'object' && Object.entries(v.gear).every(([k, i]) => ['head', 'body', 'legs', 'feet', 'lhand'].includes(k) && typeof i === 'string' && /^[a-z][a-z0-9_]{0,40}$/.test(i)))) && (v.houses === undefined || (Array.isArray(v.houses) && v.houses.length <= 200 && v.houses.every(h => validGeo(h) && Number.isInteger((h as House).id) && ['bed', 'shelter', 'storage', 'fence', 'farm', 'cabin', 'pen', 'trap', 'workbench', 'furnace', 'waterwheel', 'shaft', 'mill', 'hall', 'anvil', 'potter', 'loom', 'stove', 'mason', 'well'].includes((h as House).kind) && Number.isFinite((h as House).rot) && validInside(h as House)))) && (v.clock === undefined || (Number.isFinite(v.clock?.min) && v.clock!.min >= 0 && Number.isFinite(v.clock!.skew) && (v.clock!.hold === undefined || Number.isFinite(v.clock!.hold)))) && (v.led === undefined || validHerd(v.led, 3)) && (v.village === undefined || (validGeo(v.village) && nums(v.village, ['founded', 'seen']) && typeof v.village.name === 'string' && [...v.village.name].length >= 1 && [...v.village.name].length <= 16)) && (v.people === undefined || (Array.isArray(v.people) && v.people.length <= MAX_SAVED && v.people.every(validFolk)));
const validCamp = (v: Bag) => validHome(v) && (v.body === undefined || nums(v.body, ['hp', 'kcal', 'water', 'sick', 'protein', 'fat', 'carb', 'vitC'])) && (v.fires === undefined || (Array.isArray(v.fires) && v.fires.length <= 20 && v.fires.every(f => validGeo(f) && Number.isInteger((f as Fire).id) && typeof (f as Fire).lit === 'boolean' && nums(f, ['fuel'])))) && (v.dish === undefined || (amounts(Object.fromEntries(Object.keys(v.dish ?? {}).map(k => [k, 0])), false) && Object.values(v.dish).every(n => nums(n, FOOD))));
export const validBag = (p: unknown): p is Bag => { const v = p as Bag; return !!v && v.id === 'bag' && Number.isInteger(v.rev) && Number.isFinite(v.updatedAt) && typeof v.ownerId === 'string' && v.world === WORLD_ID && amounts(v.items, true) && (v.loose === undefined || amounts(v.loose, false)) && (v.orders === undefined || (Array.isArray(v.orders) && v.orders.length <= MAX_ORDERS && v.orders.every(validOrder))) && (v.partners === undefined || (Array.isArray(v.partners) && v.partners.length <= MAX_PARTNERS && v.partners.every(validPartner))) && (v.leads === undefined || (Array.isArray(v.leads) && v.leads.length <= MAX_LEADS && v.leads.every(validLead))) && (v.rivers === undefined || (Array.isArray(v.rivers) && v.rivers.length <= MAX_RIVERS && v.rivers.every(validRiver))) && (v.away === undefined || validAway(v.away)) && (v.fish === undefined || validFish(v.fish)) && (v.craft === undefined || validCraft(v.craft)) && (v.goals === undefined || validGoals(v.goals)) && (v.designs === undefined || (Array.isArray(v.designs) && v.designs.length <= MAX_DESIGNS && v.designs.every(validDesign))) && (v.guests === undefined || validGuests(v.guests, p => validFolk({ key: 'x', lat: 0, lon: 0, homeLat: 0, homeLon: 0, p }))) && (v.stay === undefined || (Array.isArray(v.stay) && v.stay.length <= 400 && v.stay.every(p => Array.isArray(p) && p.length === 2 && validGeo({ lat: p[0], lon: p[1] })))) && (v.wear === undefined || amounts(v.wear, true)) && (v.held == null || typeof v.held === 'string') && validCamp(v) && (v.thrown === undefined || (Array.isArray(v.thrown) && v.thrown.length <= 60 && v.thrown.every(t => validGeo(t) && /^[a-z][a-z0-9_]{0,40}$/.test((t as Thrown).item)))); };
export const cleanName = (s: string, fallback: string) => [...s.replace(/[\u0000-\u001f]/g, '').trim()].slice(0, MAX_NAME).join('') || fallback;
const uid = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
export const validPlace = (p: unknown): p is Place => { const v = p as Place; return !!v && typeof v.id === 'string' && v.id.length > 0 && v.id.length <= 80 && Number.isInteger(v.rev) && Number.isFinite(v.updatedAt) && typeof v.ownerId === 'string' && v.world === WORLD_ID && validGeo(v.pos) && typeof v.name === 'string' && ['home', 'pin', 'trail'].includes(v.kind); };

export const validDiscovery = (p: unknown): p is Discovery => { const v = p as Discovery; return !!v && isId(v.id) && Number.isInteger(v.rev) && Number.isFinite(v.updatedAt) && typeof v.ownerId === 'string' && v.world === WORLD_ID && ['seen', 'got', 'made'].includes(v.how) && Number.isFinite(v.firstAt) && (v.pos === null || validGeo(v.pos)); };

export class WorldStore {
  places: Place[] = [];
  found = new Map<string, Discovery>();
  taken = new Map<string, Taken>();
  /** 変えた地面。名前は「e1:面/横/たて」 */ land = new Map<string, Land>();
  /** 取り引きをした集落 */ get partners(): Partner[] { return this.bagRecord?.partners ?? []; }
  /** 村が知っている、遠くの鉱脈 */ get leads(): Lead[] { return this.bagRecord?.leads ?? []; }
  /** 人工河川 */ get rivers(): River[] { return this.bagRecord?.rivers ?? []; }
  get orders(): Order[] { return this.bagRecord?.orders ?? []; }
  get loose(): Record<string, number> { return this.bagRecord?.loose ?? {}; }
  get fish(): FishLog | null { return this.bagRecord?.fish ?? null; }
  get stay(): [number, number][] | null { return this.bagRecord?.stay ?? null; }
  get craft(): Craft { return this.bagRecord?.craft ?? { names: {}, known: [] }; }
  get designs(): Design[] { return this.bagRecord?.designs ?? []; }
  get guests(): Guests | null { return this.bagRecord?.guests ?? null; }
  get goals(): Goals | null { return this.bagRecord?.goals ?? null; }
  get away(): Away | null { return this.bagRecord?.away ?? null; }
  bagRecord: Bag | null = null;
  get bag(): Record<string, number> { return this.bagRecord?.items ?? {}; }
  get wear(): Record<string, number> { return this.bagRecord?.wear ?? {}; }
  get camp(): { body: BodyState | null; fires: Fire[]; dish: Record<string, Nutrition>; houses: House[]; clock: Clock | null; village: Village | null; led: Kept[] } { const b = this.bagRecord; return { led: b?.led ?? [], village: b?.village ?? null, houses: b?.houses ?? [], clock: b?.clock ?? null, body: b?.body ?? null, fires: b?.fires ?? [], dish: b?.dish ?? {} }; }
  get folk(): SavedFolk[] { return this.bagRecord?.people ?? []; }
  /** 身につけている物。持っていない物は外れる */
  get gear(): Record<string, string> { return Object.fromEntries(Object.entries(this.bagRecord?.gear ?? {}).filter(([, i]) => (this.bag[i] ?? 0) > 0)); }
  get thrown(): Thrown[] { return this.bagRecord?.thrown ?? []; }
  /** 手に持っている道具。無くなっていたら素手 */
  get held(): string | null { const h = this.bagRecord?.held; return h && (this.bag[h] ?? 0) > 0 ? h : null; }
  /** 端末に保存できているか（プライベートブラウズなどでは false。閉じると消える） */
  saved = false;
  onChange: () => void = () => {};
  private db: IDBDatabase | null = null;

  async open() {
    try {
      this.db = await new Promise<IDBDatabase>((ok, ng) => {
        const r = indexedDB.open(DB, 3);
        r.onupgradeneeded = () => { for (const s of [STORE, FOUND, TAKEN, PLAYER]) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s, { keyPath: 'id' }); };
        r.onsuccess = () => ok(r.result); r.onerror = () => ng(r.error); r.onblocked = () => ng(new Error('blocked'));
      });
      this.db.onversionchange = () => { this.db?.close(); this.db = null; this.saved = false; };
      const read = (s: string) => new Promise<unknown[]>((ok, ng) => { const r = this.db!.transaction(s).objectStore(s).getAll(); r.onsuccess = () => ok(r.result); r.onerror = () => ng(r.error); });
      const all = await read(STORE);
      this.found = new Map((await read(FOUND)).filter(validDiscovery).map(d => [d.id, d]));
      const marks = await read(TAKEN); this.taken = new Map(marks.filter(validTaken).map(t => [t.id, t])); this.land = new Map(marks.filter(validLand).map(t => [t.id, t]));
      this.bagRecord = (await read(PLAYER)).find(validBag) ?? null;
      this.places = all.filter(validPlace).sort((a, b) => a.updatedAt - b.updatedAt);
      this.saved = true;
    } catch (e) { console.warn('端末に保存できません', e); this.db = null; this.saved = false; }
    this.onChange();
  }
  get home() { return this.places.find(p => p.kind === 'home') ?? null; }
  /** 一覧と地球に出す所：帰る場所、あとは新しい順。印のすぐそばの自動の記録は、印にまとめる */
  get spots(): Place[] { const own = this.places.filter(p => p.kind !== 'trail'), l = [...own, ...this.places.filter(p => p.kind === 'trail' && !own.some(o => apartKm(o.pos, p.pos) < SAME_KM))]; return l.sort((a, b) => +(b.kind === 'home') - +(a.kind === 'home') || b.updatedAt - a.updatedAt); }
  /** この場所にあたる印か記録 */
  spotAt(pos: GeoPos): Place | null { return this.spots.map(p => ({ p, d: apartKm(p.pos, pos) })).filter(x => x.d < SAME_KM).sort((a, b) => a.d - b.d)[0]?.p ?? null; }
  /** 降りた所を記録する。前に来た所なら、日時だけ新しくする。同じ名前には番号を付ける */
  async visit(pos: GeoPos, name: string, at = Date.now()): Promise<{ place: Place; first: boolean }> {
    const o = this.spotAt(pos); if (o) { const p = { ...o, rev: o.rev + 1, updatedAt: Math.max(o.updatedAt, at) }; await this.commit(this.places.map(x => x.id === p.id ? p : x), [p]); return { place: p, first: false }; }
    const base = cleanName(name, '知らない土地'), used = new Set(this.places.map(p => p.name)); let n = base; for (let i = 2; used.has(n); i++) n = `${[...base].slice(0, MAX_NAME - 4).join('')} ${i}`;
    const place: Place = { id: uid(), rev: 1, updatedAt: at, ownerId: 'local', world: WORLD_ID, pos: { lat: pos.lat, lon: pos.lon }, name: n, kind: 'trail' }, old = this.places.filter(p => p.kind === 'trail').sort((a, b) => b.updatedAt - a.updatedAt).slice(MAX_TRAIL - 1).map(p => p.id);
    await this.commit([...this.places.filter(p => !old.includes(p.id)), place], [place], old); return { place, first: true };
  }

  /** 見つけた物を記録する。初めてなら true。2回目からは最初の記録を残す */
  async discover(id: string, how: Discovery['how'], pos: GeoPos | null): Promise<boolean> {
    const key = canonical(id); if (this.found.has(key)) return false;
    const now = Date.now(), d: Discovery = { id: key, rev: 1, updatedAt: now, ownerId: 'local', world: WORLD_ID, how, firstAt: now, pos }; if (this.lazy) { this.found.set(key, d); this.owed.found.add(key); this.fresh.push(key); } else await this.putFound([d]); return true;
  }
  private async putFound(list: Discovery[]) {
    if (this.db) await new Promise<void>((ok, ng) => { const t = this.db!.transaction(FOUND, 'readwrite'); list.forEach(d => t.objectStore(FOUND).put(d)); t.oncomplete = () => ok(); t.onerror = t.onabort = () => ng(t.error ?? new Error('保存できませんでした')); });
    list.forEach(d => this.found.set(d.id, d));
  }
  /** 控えから戻す：同じ物は、先に見つけた記録を残す */
  async mergeFound(list: Discovery[]) { const put = list.filter(d => { const o = this.found.get(d.id); return !o || d.firstAt < o.firstAt; }); if (put.length) await this.putFound(put); return put.length; }

  /** 持ち物と、採った跡を、1回の書き込みでいっしょに変える（片方だけ残ることがない）。順番に行うので、続けて押しても数がずれない。f が false を返したら何も変えない */
  private line: Promise<unknown> = Promise.resolve();
  /** 留守の計算の間だけ true。1回ずつ書かずに手もとだけ変え、次の書き込みでまとめて残す（途中で閉じたら、まとめて無かったことになる） */
  lazy = false; private owed = { taken: new Set<string>(), land: new Set<string>(), found: new Set<string>(), bag: false }; /** まとめている間に見つけた物 */ fresh: string[] = [];
  /** 並んでいる書き込みが、全部終わるまで待つ */
  async settled() { for (let l; l !== this.line;) { l = this.line; await l; } }
  /** まとめていた分を、今すぐ書く */
  flush(): Promise<void> { const p = this.line.then(() => this.keep([], null)); this.line = p.catch(() => {}); return p; }
  change(f: (h: Hands) => { id: string; stock: Record<string, number>; felled?: true }[] | false, now = Date.now()): Promise<boolean> {
    const lazy = this.lazy, run = async () => {
      const h: Hands = { items: { ...this.bag }, wear: { ...this.wear }, held: this.held, thrown: this.thrown, body: this.camp.body ?? undefined, fires: this.camp.fires, dish: { ...this.camp.dish }, gear: { ...this.gear }, houses: this.camp.houses, clock: this.camp.clock ?? undefined, people: this.bagRecord?.people, village: this.bagRecord?.village, led: this.bagRecord?.led, loose: { ...this.loose }, orders: this.bagRecord?.orders, away: this.bagRecord?.away, stay: this.bagRecord?.stay, fish: this.bagRecord?.fish, craft: this.bagRecord?.craft, goals: this.bagRecord?.goals, designs: this.bagRecord?.designs, guests: this.bagRecord?.guests, rivers: this.bagRecord?.rivers, leads: this.bagRecord?.leads, partners: this.bagRecord?.partners }, t = f(h); if (!t) return false; const base = { updatedAt: now, ownerId: 'local', world: WORLD_ID };
      const kept = (k: string) => h.items[k] > 0 || h.houses.some(o => (o.items?.[k] ?? 0) > 0); // 物置に入れても、道具の傷みと料理の栄養は残す
      for (const k of Object.keys(h.items)) if (!h.items[k]) delete h.items[k]; for (const k of Object.keys(h.wear)) if (!h.wear[k] || !kept(k)) delete h.wear[k]; for (const k of Object.keys(h.dish)) if (!kept(k)) delete h.dish[k];
      await this.keep(t.map(x => ({ ...base, ...x, rev: (this.taken.get(x.id)?.rev ?? 0) + 1 })), { ...base, id: 'bag', rev: (this.bagRecord?.rev ?? 0) + 1, items: h.items, wear: h.wear, held: h.held && h.items[h.held] ? h.held : null, thrown: h.thrown, ...(h.body && { body: h.body }), fires: h.fires, dish: h.dish, gear: Object.fromEntries(Object.entries(h.gear).filter(([, i]) => h.items[i] > 0)), houses: h.houses, ...(h.clock && { clock: h.clock }), ...(h.people && { people: h.people }), ...(h.village && { village: h.village }), ...(h.led?.length && { led: h.led }), ...(Object.keys(h.loose).length && { loose: h.loose }), ...(h.orders?.length && { orders: h.orders }), ...(h.away && { away: h.away }), ...(h.stay && { stay: h.stay }), ...(h.fish && { fish: h.fish }), ...(h.craft && { craft: h.craft }), ...(h.goals && { goals: h.goals }), ...(h.designs?.length && { designs: h.designs }), ...(h.guests && { guests: h.guests }), ...(h.rivers?.length && { rivers: h.rivers }), ...(h.leads?.length && { leads: h.leads }), ...(h.partners?.length && { partners: h.partners }) }, (h.land ?? []).map(l => ({ ...base, id: `e1:${l.key}`, rev: (this.land.get(`e1:${l.key}`)?.rev ?? 0) + 1, cells: l.cells, ...(l.old?.length && { old: l.old }), ...(this.land.get(`e1:${l.key}`)?.wet && { wet: this.land.get(`e1:${l.key}`)!.wet, wetAt: this.land.get(`e1:${l.key}`)!.wetAt }) })), lazy); return true;
    };
    const p = this.line.then(run); this.line = p.catch(() => {}); return p;
  }
  /** 掘った所の水だけを書きかえる。草のもどり具合に使う日付は変えない */
  soak(l: { key: string; wet: number[] }[], at: number): Promise<void> { if (!l.length) return Promise.resolve(); const lazy = this.lazy, p = this.line.then(() => { const land = l.flatMap(w => { const o = this.land.get(`e1:${w.key}`); if (!o) return []; const { wet: _, wetAt: __, ...r } = o; return [{ ...r, rev: o.rev + 1, ...(w.wet.length && { wet: w.wet, wetAt: at }) }]; }); return land.length ? this.keep([], null, land, lazy) : undefined; }); this.line = p.catch(() => {}); return p; }
  private async keep(taken: Taken[], bag: Bag | null, land: Land[] = [], lazy = false) {
    const o = this.owed; if (lazy) { taken.forEach(x => o.taken.add(x.id)); land.forEach(x => o.land.add(x.id)); o.bag ||= !!bag; }
    else if (this.db) await new Promise<void>((ok, ng) => { const t = this.db!.transaction([TAKEN, PLAYER, FOUND], 'readwrite'); const late = [...[...o.taken].map(i => this.taken.get(i)), ...[...o.land].map(i => this.land.get(i))]; [...late, ...taken, ...land].forEach(x => x && t.objectStore(TAKEN).put(x)); for (const i of o.found) t.objectStore(FOUND).put(this.found.get(i)); const b = bag ?? (o.bag ? this.bagRecord : null); if (b) t.objectStore(PLAYER).put(b); t.oncomplete = () => ok(); t.onerror = t.onabort = () => ng(t.error ?? new Error('保存できませんでした')); });
    if (!lazy) this.owed = { taken: new Set(), land: new Set(), found: new Set(), bag: false }; land.forEach(x => this.land.set(x.id, x)); taken.forEach(x => this.taken.set(x.id, x)); if (bag) this.bagRecord = bag;
  }
  /** 控えから戻す：持ち物は、今が空のときだけ戻す（混ぜると増えてしまうため）。採った跡も、そのときだけいっしょに戻す */
  async mergeBag(bag: Bag | null, taken: Taken[], land: Land[] = []): Promise<boolean> {
    if (!bag || Object.values(this.bag).some(n => n > 0) || !(Object.values(bag.items).some(n => n > 0) || bag.people?.length)) return false;
    // 人は、今いる人も残す。同じ人なら、信頼の高い方
    const m = new Map((bag.people ?? []).map(f => [f.key, f])); for (const f of this.folk) if (!((m.get(f.key)?.p.trust ?? -1) >= f.p.trust)) m.set(f.key, f); if (m.size) bag = { ...bag, people: [...m.values()].slice(0, MAX_SAVED) };
    await this.keep(taken.filter(t => (this.taken.get(t.id)?.updatedAt ?? 0) < t.updatedAt), bag, land.filter(l => (this.land.get(l.id)?.updatedAt ?? 0) < l.updatedAt).slice(0, MAX_CHUNKS)); return true;
  }

  /** 1回の書き込みにまとめる。書けたときだけ画面の一覧も変える */
  private async commit(next: Place[], put: Place[], del: string[] = []) {
    if (this.db) await new Promise<void>((ok, ng) => {
      const t = this.db!.transaction(STORE, 'readwrite'), s = t.objectStore(STORE);
      put.forEach(p => s.put(p)); del.forEach(id => s.delete(id));
      t.oncomplete = () => ok(); t.onerror = t.onabort = () => ng(t.error ?? new Error('保存できませんでした'));
    });
    this.places = next; this.onChange();
  }
  async add(pos: GeoPos, name: string): Promise<Place> {
    const p: Place = { id: uid(), rev: 1, updatedAt: Date.now(), ownerId: 'local', world: WORLD_ID, pos, name: cleanName(name, '印'), kind: this.home ? 'pin' : 'home' };
    await this.commit([...this.places, p], [p]); return p;
  }
  async rename(id: string, name: string) {
    const o = this.places.find(p => p.id === id); if (!o) return;
    const p = { ...o, name: cleanName(name, o.name), rev: o.rev + 1, updatedAt: Date.now() };
    await this.commit(this.places.map(x => x.id === id ? p : x), [p]);
  }
  /** 帰る場所は1つだけ */
  async setHome(id: string) {
    if (!this.places.some(p => p.id === id)) return;
    const put: Place[] = [], next = this.places.map(p => { const kind = p.id === id ? 'home' as const : p.kind === 'trail' ? 'trail' as const : 'pin' as const; if (kind === p.kind) return p; const q = { ...p, kind, rev: p.rev + 1, updatedAt: Date.now() }; put.push(q); return q; });
    await this.commit(next, put);
  }
  async remove(id: string) { await this.commit(this.places.filter(p => p.id !== id), [], [id]); }
  /** 控えから戻す：無い物は足し、同じ物は新しい方を残す。今ある記録は消さない */
  async merge(list: Place[]) {
    const m = new Map(this.places.map(p => [p.id, p])), put: Place[] = [];
    let home = !!this.home;
    for (const p of list) {
      const o = m.get(p.id); if (o && o.rev >= p.rev) continue;
      const q = { ...p, name: cleanName(p.name, '印'), kind: p.kind === 'home' && (!home || o?.kind === 'home') ? 'home' as const : p.kind === 'trail' && o?.kind !== 'home' ? 'trail' as const : 'pin' as const };
      if (q.kind === 'home') home = true;
      m.set(q.id, q); put.push(q);
    }
    if (put.length) await this.commit([...m.values()], put);
    return put.length;
  }
}
