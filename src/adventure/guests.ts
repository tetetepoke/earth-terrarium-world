// 旅人（画面を使わない）。世界の人々（world/peoples.ts）が、集落の評判や暮らしぶりを聞いて、遠くから歩いてくる。
// 遠くにいる間は「どこを出て、いつ着くか」だけを持ち、位置は時刻から計算する。姿が見える近さに来たら、そこから先は1人の人として本当に歩く。
// 急に現れることはない：出た所・道の途中・着く時刻は、いつもつながっている。持ち物も、出るときに持って出た分だけ
import type { Vec3 } from '@et/sim/cubesphere';
import { ITEMS } from '@et/game/data';
import { bagAdd, bagCount, bagRemove, befriend, foodKcal, remember, skillOf, type Skill } from '@et/game/people';
import { comb, cross, flat, unit } from '../terrain/vec';
import { WAYS, along, wordIn, type Group, type Peoples } from '../world/peoples';
import { toDir, toGeo } from '../world/geo';
import type { WorldStore } from '../world/store';
import type { Fellow } from './folk-save';
import { MAX_KNOWN, MAX_LOG, MAX_TRIPS, type Aim, type Guests as Saved, type Life, type Roots, type Tie, type Trip } from './guest-save';
import { DAY_MS } from './nature';
import type { Folk, People } from './people';

/** 今の集落のようす */
export interface Town { pop: number; /** 食べ物は何日分か */ food: number; /** 空いている寝る所 */ beds: number; /** その仕事をする所があるか */ jobs: Partial<Record<Skill, boolean>>; /** 工房や畑などの数 */ shops: number; /** 火・柵・建物で守られているか 0〜1 */ safe: number; /** 分かっている技術の数 */ tech: number; tempC: number; /** 住める人数に、まだ空きがあるか */ room: boolean; /** もう大きな集落か。食べ物の蓄えが無いと、増やせない */ big?: boolean; /** 自動運営で、食べ物と住まいに余裕があり、住む人を集めているか */ call?: boolean }
export interface GuestHost {
  R: number; store: WorldStore; people: People; peoples: Peoples; center(): Vec3 | null; me(): Vec3; now(): number; day(): number; town(): Town; /** 空いている寝床 */ beds(): { id: number; at: Vec3 }[]; /** 集落の中で、立って待つ所 */ spot(i: number): Vec3; /** そこに立てるか */ stand(d: Vec3): boolean; tell(text: string): void; oops(e: unknown): void;
  /** 沢や川で水がくめる土地か */ moist?(d: Vec3): boolean;
  /** 自動運営のもてなし：物置の食べ物を1食分出す。出せたか */ meal?(): Promise<boolean>; /** 新しい住民が来た */ joined?(f: Folk): void;
}
/** この近さで、姿が見えるようになる・見えなくなる [m]。集落の中とみなす広さ */
export const SHOW = 380, HIDE = 520, INSIDE = 14, HOUR = DAY_MS / 24;
const SIDES = ['北', '北東', '東', '南東', '南', '南西', '西', '北西'];
export const AIMS: Record<Aim, string> = { home: '新しく住む所を探している', trade: '品物を交換しに来た', see: '遠くの土地を見て回っている', learn: '技術を学びに来た', pass: '旅の途中で立ち寄った' };
export const JOBS: Record<string, string> = { gather: '採集', farm: '畑仕事', hunt: '狩り', cook: '料理', build: '建築', herd: '牧畜' };
const rootsOf = (g: Group): Roots => ({ id: g.id, name: g.name, way: g.way, lat: g.lat, lon: g.lon });
export const isGuest = (key: string) => key.startsWith('guest');

/** 来やすさ：人口・食べ物・住まい・仕事・治安・技術・評判・交通。0〜1 */
export function pull(t: Town, fame: number, nearKm: number): { id: string; icon: string; name: string; v: number; tip: string }[] {
  const c = (x: number) => Math.max(0, Math.min(1, x)); return [
    { id: 'pop', icon: '👥', name: '人口', v: c((t.pop - 1) / 6), tip: '仲間に住んでもらうと、にぎやかになります' },
    { id: 'food', icon: '🍖', name: '食料', v: c(t.food / 6), tip: '物置に食べ物をためましょう' },
    { id: 'beds', icon: '🏠', name: '住居', v: c(t.beds / 3), tip: '空いている寝床や小屋を増やしましょう' },
    { id: 'jobs', icon: '🔨', name: '仕事', v: c(t.shops / 6), tip: '畑・囲い・炉・工房があると、働きたい人が来ます' },
    { id: 'safe', icon: '🔥', name: '治安', v: c(t.safe), tip: '火をともし、柵や家で囲うと安心です' },
    { id: 'tech', icon: '🔬', name: '技術', v: c(t.tech / 8), tip: '炉や発明で分かったことが増えると、学びに来ます' },
    { id: 'fame', icon: '⭐', name: '評判', v: c(fame / 60), tip: '旅人に食事や宿を出し、よく見送ると上がります' },
    { id: 'road', icon: '🛤️', name: '交通', v: c(1.15 - nearKm / 180), tip: '人の住む土地に近いほど、来やすくなります' },
  ];
}
/** 1日に来る組の数の目安 */
export const rateOf = (l: { v: number }[]) => 0.2 + 1.5 * l.reduce((a, x) => a + x.v, 0) / l.length;

/** 迎える用意：食べ物と寝床の、少ないほうに合わせて、来る組の数を変える。はじめの数人のうちは変えない */
export const ready = (t: Town) => (t.call ? 1.6 : 1) * (t.pop <= 4 ? 1 : 0.3 + 0.7 * Math.min(1, t.food / 2, (t.beds + 0.5) / 2));
/** 移り住みたいか。よい所と、気になる所も言葉で返す */
export interface Will { score: number; yes: boolean; maybe: boolean; good: string[]; bad: string[]; /** これが無いと、住めない */ stop: string }
export function willOf(p: Fellow, t: Town, fame: number, kinHere: boolean): Will {
  const l = p.life, good: string[] = [], bad: string[] = []; let s = p.trust * 0.55; const add = (n: number, g: string, b: string) => { s += n; if (n > 0 && g) good.push(g); if (n < 0 && b) bad.push(b); };
  if (!l) return { score: 0, yes: false, maybe: false, good, bad, stop: '' };
  add(({ home: 24, learn: 6, see: 0, trade: -4, pass: -14 } as const)[l.aim], '住む所を探していた', l.aim === 'pass' ? '行く先が決まっている' : '');
  add(t.food >= 6 ? 14 : t.food >= 2.5 ? 8 : t.food < 1 ? -22 : 0, '食べ物が十分にある', '食べ物が足りなそう');
  add(t.jobs[l.best as Skill] ? 12 : -3, `得意な${JOBS[l.best]}ができる`, `得意な${JOBS[l.best]}をする所がない`);
  add(t.safe >= 0.6 ? 8 : t.safe < 0.3 ? -7 : 0, '安心して眠れる', '夜が少し心配'); const far = Math.abs(t.tempC - l.tempC); add(far > 13 ? -11 : far < 5 ? 4 : 0, 'ふるさとと気候が似ている', t.tempC > l.tempC ? 'ふるさとより、ずっと暑い' : 'ふるさとより、ずっと寒い');
  if (p.traits.social > 0.6) add(t.pop >= 4 ? 7 : -6, 'にぎやかで楽しい', '人が少なくてさびしい'); else if (p.traits.social < 0.3) add(t.pop >= 8 ? -6 : 4, '静かでよい', '人が多くて落ち着かない');
  if (p.traits.curious > 0.55) add(t.tech >= 4 ? 7 : 0, '知らない技術がある', ''); if (kinHere) add(16, '家族や友だちがいる', ''); if (p.traits.curious < 0.35) add(-7, '', 'ふるさとが恋しい'); s += (fame - 15) * 0.15; if (p.mood < -0.3) add(-6, '', '疲れている');
  const stop = !t.room ? 'これ以上は、住める人数をこえてしまう' : t.beds < 1 ? '空いている寝床がない' : t.big && t.food < 2 ? '人が多いので、食べ物の蓄えが2日分はいる' : ''; return { score: Math.round(s), yes: !stop && s >= 45, maybe: s >= 32, good, bad, stop };
}

// ---------- 品物のねうち ----------
const VALUE: Record<string, number> = { copper_bar: 9, tin_bar: 12, lead_bar: 6, silver_bar: 24, gold_bar: 48, bronze_bar: 12, brass_bar: 12, iron_bloom: 8, iron_bar: 14, steel_bar: 22, hard_steel: 26, cast_iron: 10, cloth: 9, thread: 3, ware: 5, jar: 7, raw_ware: 2, raw_jar: 3, glass: 7, rock_salt: 5, hide: 5, rope: 5, cord: 1.5, board: 2.5, beam: 5, cut_stone: 4, brick: 2.5, gold_ore: 8, silver_ore: 7, placer_ore: 5, copper_ore: 3, copper_sulfide: 3, tin_ore: 4, native_copper: 5, quicklime: 3, charcoal: 1.2, flint: 1.2, coal: 1.5, bone: 1, arrow: 1.5, nail: 1.5, gear: 6, metal_gear: 14, bearing: 12, wheel: 9, stone: 0.4, soil: 0.1, sand: 0.1, clay: 0.4, branch: 0.3, dry_branch: 0.3, dry_grass: 0.15, leaves: 0.1, fiber: 0.4, bark: 0.4, log: 2, log_short: 1 };
export function worth(id: string): number { const i = ITEMS[id]; if (!i) return 0; if (VALUE[id] !== undefined) return VALUE[id]; const k = foodKcal(id); if (k > 0) return Math.max(0.5, k / 110) * (i.category === 'dish' ? 1.3 : 1); if (id.startsWith('iv_')) return 10; return i.category === 'weapon' ? 9 : i.category === 'armor' ? 8 : i.category === 'tool' ? 5 : i.category === 'material' ? 2 : 0; }
/** ほしがる物：ふるさとに無い物。行商の人は、なんでも少し安くする */
export function deal(p: Fellow, give: string, want: string): { n: number; k: number; keen: boolean } | null {
  const a = worth(give), b = worth(want); if (!(a > 0) || !(b > 0) || give === want || bagCount(p, want as never) < 1) return null; const hungry = foodKcal(give) > 0 && p.kcal < 1300, keen = hungry || (p.id * 31 + give.length * 7 + give.charCodeAt(0)) % 4 === 0, m = (p.trust >= 40 ? 1 : 1.25) * (p.life?.aim === 'trade' ? 0.9 : 1) / (keen ? 1.35 : 1), ask = b * m;
  return a >= ask ? { n: 1, k: Math.max(1, Math.min(bagCount(p, want as never), Math.floor(a / ask))), keen } : { n: Math.ceil(ask / a), k: 1, keen };
}

// ---------- 人をつくる ----------
const HATS = 6;
export function person(g: Group, id: number, rnd: () => number, used: Set<string>, mate?: Fellow): Fellow {
  const t = () => Math.round(Math.max(0, Math.min(1, 0.5 + (rnd() - 0.5) * 1.35)) * 100) / 100, sex = rnd() < 0.5 ? 'f' as const : 'm' as const; let name = wordIn(g.tongue, rnd); for (let k = 0; k < 30 && used.has(name); k++) name = wordIn(g.tongue, rnd); used.add(name);
  let age = 18 + Math.floor((rnd() + rnd()) * 26), tie: Tie | null = null, back: Tie | null = null; if (mate) { const r = rnd(); if (r < 0.35) { tie = back = 'sibling'; age = Math.max(18, mate.age + Math.floor(rnd() * 13) - 6); } else if (r < 0.65) { tie = back = 'partner'; age = Math.max(20, mate.age + Math.floor(rnd() * 11) - 5); } else if (r < 0.82 && mate.age >= 38) { tie = 'parent'; back = 'child'; age = mate.age - 20 - Math.floor(rnd() * 6); if (age < 18) age = 18; } else tie = back = 'friend'; if (tie === 'partner' && mate.age < 20) tie = back = 'friend'; }
  const W = WAYS[g.way], best = W.skills[Math.floor(rnd() * W.skills.length)] as Skill, other = (['gather', 'farm', 'hunt', 'cook', 'build', 'herd'] as Skill[])[Math.floor(rnd() * 6)], aims: Aim[] = ['home', 'home', 'home', 'trade', 'trade', 'see', 'see', 'learn', 'pass'];
  const life: Life = { from: rootsOf(g), aim: mate?.life ? mate.life.aim : aims[Math.floor(rnd() * aims.length)], best, knows: g.knows.filter(() => rnd() < 0.55).slice(0, 4), kin: mate && tie ? [{ id: mate.id, name: mate.name, tie }] : [], tall: Math.round((sex === 'f' ? 0.95 : 1.01) * (0.92 + rnd() * 0.16) * 100) / 100, hat: Math.floor(rnd() * HATS), tempC: Math.round(g.tempC) };
  const bag: [string, number][] = [], goods = [...g.goods]; for (let i = 0, n = life.aim === 'trade' ? 4 : 2; i < n && goods.length; i++) { const x = goods.splice(Math.floor(rnd() * Math.min(3, goods.length)), 1)[0]; if (!ITEMS[x]) continue; const c = ITEMS[x].category, w = worth(x); bag.push([x, ['tool', 'weapon', 'armor'].includes(c) ? 1 : Math.max(1, Math.round((life.aim === 'trade' ? 26 : 14) / Math.max(1.6, w) * (0.6 + rnd() * 0.7)))]); }
  if (!bag.some(([i]) => foodKcal(i) > 60)) bag.push(['jerky', 2]);
  const p = { id, name, sex, age, look: { skin: g.skin, hair: Math.floor(rnd() * 6), cloth: Math.floor(rnd() * 6) }, traits: { kind: t(), brave: t(), curious: t(), diligent: t(), social: t() }, mood: 0.15, kcal: 1100 + rnd() * 800, energy: 60, social: 40, bag, trust: 0, met: false, memories: [], role: 'wild', job: null, x: 0, z: 0, facing: 0, homeX: 0, homeZ: 0, doing: 'idle', think: 3, lastTalkDay: -1, giftsDay: -1, giftsToday: 0, alive: true, skill: { [other]: 0.2 + Math.round(rnd() * 20) / 100, [best]: 0.4 + Math.round(rnd() * 45) / 100 }, life } as unknown as Fellow;
  if (mate?.life && back) { mate.life.kin.push({ id, name, tie: back }); befriend(p, mate, { partner: 80, sibling: 60, parent: 65, child: 65, friend: 45 }[back]); } return p;
}

export class Guests {
  data: Saved | null; private line = 0; private dirty = false; private ticking = 0;
  constructor(private h: GuestHost, private rnd: () => number = Math.random) { this.data = structuredClone(h.store.guests); }
  private gap(a: Vec3, b: Vec3) { return this.h.peoples.gap(a, b); }
  get fame() { return this.data?.fame ?? 10; }
  /** 今、来ている途中か、集落にいる組 */ get trips() { return this.data?.trips ?? []; }
  folks(t: Trip): Folk[] { return t.keys.map(k => this.h.people.all.find(f => f.key === k)).filter((f): f is Folk => !!f); }
  trip(f: Folk) { return this.trips.find(t => t.keys.includes(f.key)) ?? null; }
  /** 組の人。遠くにいる間は who、姿が見える間は people にいる */ party(t: Trip): Fellow[] { return t.who.length ? t.who as Fellow[] : this.folks(t).map(f => f.p); }
  /** 今いる所 */
  at(t: Trip): Vec3 { const f = t.who.length ? null : this.folks(t)[0]; if (f) return f.d; const a = toDir(t) as Vec3, b = t.state === 'home' ? toDir(t.from) as Vec3 : this.h.center() ?? toDir(t.from) as Vec3; return along(a, b, Math.max(0, Math.min(1, (this.h.now() - t.left) / Math.max(1, t.eta - t.left)))); }
  km(a: Vec3, b: Vec3) { return this.gap(a, b) / 1000; }
  get clock() { return this.h.now(); }
  /** 歩いて行けるか。海をこえる道と、水の無い土地が2日分つづく道は、だめ */ foot(a: Vec3, b: Vec3): 'ok' | 'sea' | 'dry' { if (this.h.peoples.crossing(a, b) !== 'foot') return 'sea'; const n = Math.max(2, Math.ceil(this.gap(a, b) / 9000)); let dry = 0; for (let i = 1; i < n; i++) { if (this.h.moist?.(along(a, b, i / n)) ?? true) dry = 0; else if (++dry >= 6) return 'dry'; } return 'ok'; }
  group(id: string) { return this.h.peoples.byId(id); }
  side(from: Vec3, to: Vec3) { const a = toGeo(from), b = toGeo(to), dx = ((b.lon - a.lon + 540) % 360 - 180) * Math.cos(a.lat * Math.PI / 180); return SIDES[Math.round(Math.atan2(dx, b.lat - a.lat) / (Math.PI / 4) + 8) % 8]; }
  private travel(km: number, t: Pick<Trip, 'from' | 'boat'>) { return km / (t.boat ? 60 : WAYS[t.from.way].pace) * DAY_MS; }
  private log(text: string) { const d = this.data!; d.log.unshift({ at: this.h.now(), text: text.slice(0, 160) }); d.log.length = Math.min(d.log.length, MAX_LOG); this.dirty = true; }
  praise(n: number) { if (this.data) { this.data.fame = Math.max(0, Math.min(100, this.data.fame + n)); this.dirty = true; } }
  /** まわりで、いちばん近い人々までの距離 */
  nearest() { const c = this.h.center(); return c ? this.around()[0]?.km ?? 400 : 400; }
  private ring: { at: Vec3; l: { g: Group; km: number }[] } | null = null;
  around() { const c = this.h.center(); if (!c) return []; if (!this.ring || this.gap(this.ring.at, c) > 3000) { let l: { g: Group; km: number }[] = []; for (const km of [160, 330, 600]) { l = this.h.peoples.near(c, km); if (l.length >= 6) break; } this.ring = { at: c, l: l.filter(x => x.km > 2) }; } return this.ring.l; }

  // ---------- 時間を進める ----------
  /** 1秒に1〜2回呼ぶ */
  tick(): void {
    const c = this.h.center(), now = this.h.now(); if (!c || this.ticking) return; this.ticking = 1;
    try {
      if (!this.data) { this.data = { next: 1, at: now, fame: 10, trips: [], known: [], log: [] }; this.dirty = true; const g = this.choose(); if (g) { const t = this.start(g.g, g.km, now); if (t) { const soon = Math.min(t.eta - t.left, 5 * HOUR); t.left -= t.eta - now - soon; t.eta = now + soon; } } } // はじめの旅人は、うわさを聞いて、もう歩き出している
      const D = this.data; if (now - D.at > 40 * DAY_MS) D.at = now - 40 * DAY_MS; for (; now - D.at >= 6 * HOUR; D.at += 6 * HOUR) { this.dirty = true; this.roll(D.at + 6 * HOUR); }
      for (const t of [...D.trips]) t.state === 'road' ? this.come(t, c, now) : t.state === 'here' ? this.stay(t, c, now) : this.go(t, now);
      const day = this.h.day(); if (D.day !== day) { D.day = day; this.dirty = true; this.mingle(); }
    } finally { this.ticking = 0; } if (this.dirty) { this.dirty = false; void this.save().catch(e => this.h.oops(e)); }
  }
  save() { this.line++; return this.h.store.change(h => { if (!this.data) return false; h.guests = structuredClone(this.data); h.people = this.h.people.snap(); return []; }); }
  /** 6時間ごとに、だれかが旅に出るかを決める */
  private roll(at: number) { const D = this.data!; if (D.trips.length >= MAX_TRIPS || D.trips.filter(t => t.state === 'road').length >= 3 || D.trips.filter(t => t.state === 'here').length >= 2) return; const T = this.h.town(), r = rateOf(pull(T, D.fame, this.nearest())) * ready(T); if (this.rnd() > 1 - Math.exp(-r / 4)) return; const g = this.choose(); if (g) this.start(g.g, g.km, at); }
  private choose() { const l = this.around().filter(x => !this.trips.some(t => t.from.id === x.g.id)); let sum = 0; const w = l.map(x => sum += Math.sqrt(x.g.pop) / (1 + (x.km / 70) ** 2)), r = this.rnd() * sum; return l[w.findIndex(x => x >= r)] ?? l[0] ?? null; }
  start(g: Group, km: number, at: number): Trip | null {
    const D = this.data!, c = this.h.center(); if (!c || D.trips.length >= MAX_TRIPS) return null; const id = D.next++, used = new Set([...this.h.people.all.map(f => f.p.name), ...D.trips.flatMap(t => this.party(t).map(p => p.name))]), r = this.rnd(), n = r < 0.62 ? 1 : r < 0.9 ? 2 : 3, who: Fellow[] = []; for (let k = 0; k < n; k++) who.push(person(g, 5e9 + id * 8 + k, this.rnd, used, who[0]));
    const boat = this.h.peoples.crossing(g.d, c) === 'boat', from = rootsOf(g), t: Trip = { id, from, state: 'road', left: at, eta: at, lat: g.lat, lon: g.lon, stay: 2 + Math.floor(this.rnd() * 3), keys: who.map((_, k) => `guest${id}#${k}`), who, ...(boat && { boat: true as const }) }; t.eta = at + this.travel(km, t); D.trips.push(t); this.dirty = true; return t;
  }
  /** 遠くの1組を、その場所の人として出す */
  private show(t: Trip, at: Vec3, face: Vec3) { const side = cross(flat(face, at), at), who = t.who as Fellow[]; who.forEach((p, i) => { let d = unit(comb([at, 1], [side, (i - (who.length - 1) / 2) * 1.6 / this.h.R])); if (!this.h.stand(d)) d = at; const f = this.h.people.add(t.keys[i], p, d, d); f.h = flat(face, d); f.pace = 1.9; }); t.who = []; this.dirty = true; }
  /** 見えなくなった1組を、また遠くの計算に戻す */
  private fade(t: Trip, now: number) { const l = this.folks(t); if (!l.length) return this.end(t); const g = toGeo(l[0].d); t.lat = g.lat; t.lon = g.lon; t.left = now; t.who = l.map(f => this.h.people.drop(f)); const to = t.state === 'home' ? toDir(t.from) as Vec3 : this.h.center()!; t.eta = now + this.travel(this.gap(l[0].d, to) / 1000, t); this.dirty = true; }
  private end(t: Trip) { for (const f of this.folks(t)) if (isGuest(f.key) && f.p.role === 'wild') this.h.people.drop(f); this.data!.trips = this.data!.trips.filter(x => x !== t); this.dirty = true; }
  /** 立てる所を、まわりから探す */
  private firm(d: Vec3): Vec3 { if (this.h.stand(d)) return d; const n = flat([0.3, 1, 0.2], d), e = cross(n, d); for (let r = 6; r < 90; r += 7) for (let k = 0; k < 10; k++) { const q = unit(comb([d, 1], [n, Math.cos(k * 0.628) * r / this.h.R], [e, Math.sin(k * 0.628) * r / this.h.R])); if (this.h.stand(q)) return q; } return d; }
  private come(t: Trip, c: Vec3, now: number) {
    const me = this.h.me(), names = () => this.party(t).length > 1 ? `旅人${this.party(t).length}人が` : '旅人が'; if (t.who.length) {
      const d = this.at(t), m = this.gap(d, c); if (!t.near && m < 3500 && this.gap(me, c) < 1500) { t.near = true; this.dirty = true; this.h.tell(`🚶 ${this.side(c, d)}のほうから、${names()}近づいています`); }
      if (now >= t.eta) { this.show(t, this.firm(this.h.spot(t.id)), c); return this.arrive(t, now); } if (this.gap(d, me) < SHOW) this.show(t, this.firm(d), flat(comb([c, 1], [d, -1]), d)); return;
    }
    const l = this.folks(t); if (!l.length) return this.end(t); if (this.gap(l[0].d, me) > HIDE) return this.fade(t, now);
    const m = this.gap(l[0].d, c); l.forEach((f, i) => { const goal = this.gap(f.d, c) < 160 ? this.h.spot(t.id + i) : this.firm(along(f.d, c, Math.min(1, 45 / Math.max(1, this.gap(f.d, c))))); f.home = goal; if (!f.goal || this.gap(f.goal, f.d) < 2) f.goal = goal; }); if (m < INSIDE || (now > t.eta + 6 * HOUR && m < 200)) this.arrive(t, now);
  }
  private arrive(t: Trip, now: number) { t.state = 'here'; t.came = now; this.dirty = true; const l = this.folks(t); l.forEach((f, i) => { f.home = this.firm(this.h.spot(t.id + i)); f.pace = undefined; f.goal = f.home; }); const s = `${t.from.name}から、${l.map(f => f.p.name).join('と')}が来ました`; this.log(s); if (this.gap(this.h.me(), this.h.center()!) < 600) this.h.tell(`🎒 旅人が着きました。話しかけてみましょう`); else this.h.tell('🎒 集落に、旅人が来ています'); }
  private asking = false;
  /** 自動運営で余裕があるとき：着いた人に食事を出し、ここで暮らしたい人を、住民が迎える。住むかどうかは、遊ぶ人がさそうときと同じ気持ちの計算（willOf）で決まる */
  private async invite(t: Trip) {
    const T = this.h.town(), day = this.h.day(); if (!T.call || this.asking) return; this.asking = true;
    try { for (const f of this.folks(t)) { const l = f.p.life; if (!l || l.hostDay === day) continue; l.hostDay = day; if (l.fedDay !== day && await this.h.meal?.()) { l.fedDay = day; f.p.kcal = Math.min(2600, f.p.kcal + 400); f.p.trust = Math.min(100, f.p.trust + 12); this.praise(1); } if (!this.will(f).yes || !this.h.town().call) continue; if ((await this.welcome(f)).ok) { this.h.joined?.(f); this.h.tell(`🏠 ${f.p.name}（${l.from.name}）が、集落の住民になりました`); } } } finally { this.asking = false; }
  }
  private stay(t: Trip, c: Vec3, now: number) {
    const l = this.folks(t); if (!l.length) return this.end(t); if (this.h.meal && now - (t.came ?? now) > HOUR) void this.invite(t).catch(e => this.h.oops(e)); if (t.seen === undefined && this.gap(this.h.me(), c) < HIDE) { t.seen = now; this.dirty = true; } const bed = t.bed === undefined ? null : this.h.beds().find(b => b.id === t.bed)?.at ?? null; l.forEach((f, i) => { if (bed && this.gap(f.home, bed) > 0.5) f.home = bed; else if (this.gap(f.home, c) > 60) f.home = this.firm(this.h.spot(t.id + i)); });
    if (!t.wish && t.seen !== undefined) { const T = this.h.town(), f = l.find(x => x.p.met && x.p.life?.aim === 'home' && this.will(x, T).yes); if (f) { t.wish = true; this.dirty = true; this.h.tell(`💭 ${f.p.name}が、ここで暮らしたいようです`); } }
    if (!(t.bye || (t.seen !== undefined ? now - t.seen > (t.stay + (t.bed === undefined ? 0 : 1)) * DAY_MS : now - (t.came ?? now) > 6 * DAY_MS))) return;
    const met = l.some(f => f.p.met); t.state = 'home'; delete t.bed; for (const f of l) { f.pace = 1.7; f.goal = null; } if (!t.bye) { this.praise(met ? 0 : -1); this.log(`${l.map(f => f.p.name).join('と')}は、${met ? 'また旅に出ました' : 'だれとも話せずに、立ち去りました'}`); if (this.gap(this.h.me(), c) < 200) this.h.tell(`👋 ${met ? l.map(f => f.p.name).join('と') : '旅人'}が、旅立ちます`); } this.dirty = true;
  }
  private go(t: Trip, now: number) {
    if (t.who.length) { if (now >= t.eta) this.end(t); else { const d = this.at(t); if (this.gap(d, this.h.me()) < SHOW - 80) this.show(t, this.firm(d), flat(comb([toDir(t.from) as Vec3, 1], [d, -1]), d)); } return; } const l = this.folks(t), to = toDir(t.from) as Vec3; if (!l.length) return this.end(t); if (this.gap(l[0].d, this.h.me()) > SHOW) return this.fade(t, now);
    for (const f of l) { f.pace = 1.7; const goal = this.firm(along(f.d, to, Math.min(1, 45 / Math.max(1, this.gap(f.d, to))))); f.home = goal; if (!f.goal || this.gap(f.goal, f.d) < 2) f.goal = goal; }
  }
  /** 1日に1度：住民どうしが、性格の合う人と少しずつ仲よくなる */
  private mingle() { const l = this.h.people.residents, p = Math.min(0.4, 16 / l.length); /* 41人からは、1人が会う相手の数をそろえる */ for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) { if (this.rnd() > p) continue; const a = l[i].p, b = l[j].p, far = (['kind', 'brave', 'curious', 'diligent', 'social'] as const).reduce((s, k) => s + Math.abs(a.traits[k] - b.traits[k]), 0) / 5; befriend(a, b, Math.round((0.42 - far) * 14 + (a.traits.kind + b.traits.kind) * 2)); } }

  // ---------- 旅人とすること ----------
  will(f: Folk, t = this.h.town()): Will { const kin = new Set(f.p.life?.kin.map(k => k.id)), r = this.h.people.residents; return willOf(f.p, t, this.fame, r.some(x => kin.has(x.p.id) || x.p.life?.from.id === f.p.life?.from.id)); }
  /** 人の気持ちと、集落のようすで決まる。住むと決めたら、住民になる */
  async welcome(f: Folk): Promise<{ ok: boolean; will: Will }> {
    const w = this.will(f), t = this.trip(f), l = f.p.life; if (!t || !l) return { ok: false, will: w }; const day = this.h.day(); if (!w.yes) { if (!w.stop && l.asked !== day) await this.h.people.edit(f, () => { f.p.life!.asked = day; if (!w.maybe) f.p.trust = Math.max(0, f.p.trust - 1); return true; }); return { ok: false, will: w }; }
    const old = f.home, bed = this.h.beds()[0]; if (bed) f.home = bed.at; const keep = structuredClone(this.data!); this.leaving(t, f); this.data!.fame = Math.min(100, this.fame + 2); this.log(`${f.p.name}（${l.from.name}）が、集落の住民になりました`); this.dirty = false;
    const ok = await this.h.people.edit(f, h => { const p = f.p; p.role = 'resident'; p.job = null; p.doing = 'idle'; p.life!.came = this.h.now(); p.trust = Math.min(100, p.trust + 8); p.mood = Math.min(1, p.mood + 0.3); remember(p, { day, kind: 'joined', note: '集落に迎えてもらった', trust: 8 }); h.guests = structuredClone(this.data!); return true; }).catch(e => { this.data = keep; f.home = old; throw e; }); if (!ok) { this.data = keep; f.home = old; } f.goal = null; f.pace = undefined; return { ok, will: w };
  }
  /** いっしょに冒険する：信頼と、勇気や好奇心で決まる */
  async adventure(f: Folk, room: boolean): Promise<{ ok: boolean; why: string }> {
    const p = f.p, t = this.trip(f), s = p.trust + p.traits.brave * 22 + p.traits.curious * 16 - (p.age > 55 ? 10 : 0); if (!t || !p.life) return { ok: false, why: '' }; if (!room) return { ok: false, why: 'いっしょに歩けるのは4人までだね' }; if (s < 44) return { ok: false, why: s > 32 ? 'おもしろそう。もう少し、あなたのことを知ってからね' : 'まだ、よく知らない人と遠くへは行けないな' };
    const keep = structuredClone(this.data!); this.leaving(t, f); this.log(`${p.name}（${p.life.from.name}）が、冒険の仲間になりました`); this.dirty = false; const day = this.h.day(), ok = await this.h.people.edit(f, h => { f.p.role = 'follow'; f.p.doing = 'idle'; f.p.trust = Math.min(100, f.p.trust + 5); remember(f.p, { day, kind: 'joined', note: 'いっしょに冒険に出た', trust: 5 }); h.guests = structuredClone(this.data!); return true; }).catch(e => { this.data = keep; throw e; }); if (!ok) this.data = keep; f.goal = null; f.pace = undefined; return { ok, why: '' };
  }
  private leaving(t: Trip, f: Folk) { t = this.data!.trips.find(x => x.id === t.id) ?? t; t.keys = t.keys.filter(k => k !== f.key); if (!t.keys.length) this.data!.trips = this.data!.trips.filter(x => x !== t); return t; }
  /** 食事を出したあと（渡すのは people.give）。1日1回、評判が上がる */
  fed(f: Folk) { const l = f.p.life, day = this.h.day(); if (!l || !this.trip(f) || l.fedDay === day) return; l.fedDay = day; this.praise(1); void this.save().catch(e => this.h.oops(e)); }
  /** 宿：空いている寝床で眠ってもらう。組の人数分いる */
  async lodge(f: Folk): Promise<string> {
    const t = this.trip(f), l = t ? this.folks(t) : [], free = this.h.beds(); if (!t) return ''; if (t.bed !== undefined) return 'もう泊めてもらっているよ。ありがとう'; if (free.length < l.length) return free.length ? `ありがとう。でも、${l.length}人分の寝床は無いみたい` : '空いている寝床が無いみたい。焚き火のそばで休むよ'; const day = this.h.day();
    t.bed = free[0].id; this.data!.fame = Math.min(100, this.fame + 2); this.dirty = false; for (const x of l) { x.p.trust = Math.min(100, x.p.trust + 9); x.p.mood = Math.min(1, x.p.mood + 0.25); remember(x.p, { day, kind: 'gift', note: '寝床をもらった', trust: 9 }); x.home = free[0].at; } await this.save(); return 'ありがとう！ 屋根や寝床があると、ぐっすり眠れるよ。もう1日ゆっくりしていくね';
  }
  /** 交換：give を n 個わたして、want を k 個もらう */
  async trade(f: Folk, give: string, want: string): Promise<{ n: number; k: number } | null> {
    const day = this.h.day(); let d: ReturnType<typeof deal> = null; const ok = await this.h.people.edit(f, h => { d = deal(f.p, give, want); if (!d || !((h.items[give] ?? 0) >= d.n) || !bagRemove(f.p, want as never, d.k)) return false; h.items[give] -= d.n; h.items[want] = (h.items[want] ?? 0) + d.k; bagAdd(f.p, give as never, d.n); f.p.trust = Math.min(100, f.p.trust + 2); if (!f.p.memories.some(m => m.day === day && m.note === '品物を交換した')) remember(f.p, { day, kind: 'talk', note: '品物を交換した', trust: 2 }); return true; }); if (ok && d) { this.praise(0.5); return d; } return null;
  }
  /** 教わる：1日に1つ。炉の知識が先、無ければ得意な仕事のこつ */
  lesson(f: Folk): { kind: 'art' | 'skill' | 'none'; id: string; why: string } { const l = f.p.life; if (!l) return { kind: 'none', id: '', why: '' }; if (l.taught === this.h.day()) return { kind: 'none', id: '', why: '今日はもう教えたよ。また明日ね' }; if (f.p.trust < 18) return { kind: 'none', id: '', why: 'もう少し仲よくなったら、教えるよ' }; const known = this.h.store.craft.known, k = l.knows.find(x => !known.includes(x)); return k ? { kind: 'art', id: k, why: '' } : { kind: 'skill', id: l.best, why: '' }; }
  async learn(f: Folk): Promise<{ kind: 'art' | 'skill' | 'none'; id: string; why: string; who: string[] }> {
    const x = this.lesson(f), day = this.h.day(), who: string[] = []; if (x.kind === 'none') return { ...x, who }; const pupils = x.kind === 'skill' ? this.h.people.all.filter(q => (q.p.role === 'resident' || q.p.role === 'follow') && skillOf(q.p, x.id as Skill) < skillOf(f.p, x.id as Skill)) : [];
    if (x.kind === 'skill' && !pupils.length) return { kind: 'none', id: '', why: '教わる仲間がいないね。住民がいれば、仕事のこつを教えるよ', who }; const ok = await this.h.people.edit(f, h => { f.p.life!.taught = day; if (x.kind === 'art') { const c = h.craft ?? { names: {}, known: [] }; if (!c.known.includes(x.id)) h.craft = { ...c, known: [...c.known, x.id].slice(-60) }; } return true; }); if (!ok) return { kind: 'none', id: '', why: '', who };
    for (const q of pupils) { q.p.skill = { ...q.p.skill, [x.id]: Math.min(1, skillOf(q.p, x.id as Skill) + 0.06) }; who.push(q.p.name); } if (who.length) await this.save(); return { ...x, who };
  }
  /** 出身地を聞いて、地図に載せる */
  async hear(f: Folk): Promise<Roots | null> { const r = f.p.life?.from; if (!r || !this.data) return null; if (!this.data.known.some(k => k.id === r.id)) { this.data.known = [r, ...this.data.known].slice(0, MAX_KNOWN); this.log(`${r.name}の話を聞きました`); this.dirty = false; await this.save(); } return r; }
  /** 見送る。食べ物を持たせると、評判がよく伝わる */
  async bye(f: Folk): Promise<void> { const t = this.trip(f); if (!t) return; const l = this.folks(t); t.bye = true; const good = l.some(x => x.p.trust >= 25); this.praise(good ? 2 : 0); this.log(`${l.map(x => x.p.name).join('と')}を見送りました`); this.dirty = false; await this.save(); }
}
