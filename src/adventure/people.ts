// 人と仲間（画面を使わない）。個性・信頼・気分・空腹・記憶と、仲良くなる決まりは、今までの冒険のまま
import { ORDER, styleOf } from './weapons';
import type { Hands } from '../world/store';
import type { Fellow } from './folk-save';
import { dirToFace, faceToDir, type Vec3 } from '@et/sim/cubesphere';
import { ITEMS } from '@et/game/data';
import { MAX_SAVED, type SavedFolk } from './folk-save';
import { PCELL, bagAdd, befriend, eatFromBag, foodKcal, gift, invite, meet, peopleForCell, remember, stepNeeds, talk, type Person } from '@et/game/people';
import type { WorldTerrain } from '../terrain/terrain';
import { groundRadius } from '../terrain/node';
import { comb, cross, dot, flat, unit } from '../terrain/vec';
import { toDir, toGeo } from '../world/geo';
import type { WorldStore } from '../world/store';

/** 話すと、さびしさがやわらぐ */ export const chat = (p: Pick<Fellow, 'social'>) => { p.social = Math.min(100, p.social + 30); };
export interface Folk { key: string; /** 話しに行く相手 */ pal?: Folk; /** 火のそばへ休みに行く */ warm?: boolean; p: Fellow; d: Vec3; h: Vec3; home: Vec3; goal: Vec3 | null; /** 着いたらすること */ arrive: (() => void) | null; speed: number; anim: string; animUntil: number; throwAt: number; helpAt: number; /** 村や指示での今の仕事 */ task: Task | null; /** 今、手に持っている道具 */ tool?: string; /** 今、姿を描いているか（folk-view が入れる）。描いていない人は、まとめて動かす */ drawn?: boolean; /** まだ動かしていない時間（画面の秒と、遊びの分） */ owe?: number; oweMin?: number; /** 今の仕事の手つき。動きの音と粒を決める */ craft?: import('./work-view').Craft; /** 働いている設備 */ desk?: number; /** 旅の途中の、歩く速さ */ pace?: number; /** 向く先 */ face?: Vec3; /** 遠くにいて、away.ts が進めている */ away?: boolean }
/** 行って、着いたら reach。at が null になったらやめる */
export interface Task { at: () => Vec3 | null; stop: number; speed: number; until: number; reach: () => void; /** 遠くの人のための近道：どこで、何秒かけて、何をするか */ quick?: { sec: number; end: () => Promise<unknown>; text: string; eat?: boolean } }
/** 人が暮らす区画の細かさ（約1.2 km 四方）と、動かす距離、いっしょに来られる人数 */
export const CELL_LEVEL = 13, ACTIVE = 500, MAX_FOLLOW = 4, TALK_NEAR = 3.2;
const FIELDS: (keyof Fellow)[] = ['id', 'name', 'sex', 'age', 'look', 'traits', 'mood', 'kcal', 'energy', 'social', 'bag', 'trust', 'met', 'memories', 'role', 'job', 'skill', 'lastTalkDay', 'giftsDay', 'giftsToday', 'alive', 'arm', 'armWear', 'water', 'hp', 'loose', 'wear', 'back', 'seen', 'life', 'rel', 'auto', 'own'];
const pick = (p: Fellow) => Object.fromEntries(FIELDS.filter(k => p[k] !== undefined).map(k => [k, p[k]])) as unknown as Fellow;
/** 話したときの、ためになるひとこと */
const TIPS = ['青い石は、川のそばでよく見つかるよ', 'シカには、しゃがんで後ろから近づくといい', '火のそばにいれば、けものは寄ってこない', '肉は焼いて食べないと、おなかをこわすよ', 'クマが立ち止まってこっちを見たら、ゆっくり離れるんだ', 'かみつかれる前に、一瞬だけ動きが止まる。そこで跳ぶといい', '毛皮の上着があると、夜がずっと楽になる', '枯れ枝は多めに持っておくと、火が長くもつ', '木の実は、しばらくするとまた実るよ', '山の上は寒い。服を用意してから登るといい', '投げた槍は、拾えばまた使える', '石斧があれば、木を倒して丸太が取れる'];
export const tipFor = (p: Person, day: number) => TIPS[Math.abs(p.id * 7 + day * 5 + p.memories.length) % TIPS.length];

type Hour = number;
export interface Scene { me: Vec3; day: number; hour: Hour; asleep: boolean; /** 戦っている相手。傷ついたか怒っているときだけ */ foe: { d: Vec3; hit: (damage: number) => boolean; name: string } | null }
export interface Help { /** 近くで採れる物を1つ選ぶ */ find: (from: Vec3) => { at: Vec3; take: () => Promise<string | null> } | null; /** 村に住む人の、次の仕事 */ work?: (f: Folk) => Task | null; /** おなかがすいた住民が、物置から食べる */ eat?: (f: Folk) => void; /** 作業の指示を受けているか */ duty?: (f: Folk) => boolean; /** 集まって休める火 */ hearth?: () => Vec3 | null; /** 水・食べ物・休みが要るとき。あれば eat の代わりに使い、歩いて行く */ needs?: (f: Folk) => Task | null }
/** のどの渇きと体力。食べ物も水も無いと弱るが、倒れはしない */
export function body(p: Fellow, min: number, work: boolean) { p.water = Math.max(0, (p.water ?? 3) - min * (work ? 2.6 : 1.8) / 1440); const bad = p.water <= 0 || p.kcal <= 0; p.hp = Math.max(bad ? 20 : 0, Math.min(100, (p.hp ?? 100) + min * (bad ? -100 / 2880 : p.doing === 'sleep' ? 100 / 480 : 100 / 1440))); }
export class People {
  all: Folk[] = []; events: string[] = []; /** 仲間が飛ばした物。画面に出したら空にする */ shots: { item: string; from: Vec3; to: Vec3; speed: number; hit: boolean }[] = []; private cells = new Set<string>(); private since = 0;
  constructor(private T: WorldTerrain, private store: Pick<WorldStore, 'change' | 'folk'>, private rnd: () => number = Math.random, private tempAt: (d: Vec3) => number = () => 15) {
    for (const s of store.folk) { const d = toDir({ lat: s.lat, lon: s.lon }) as Vec3; this.all.push(this.make(s.key, { ...structuredClone(s.p), bag: s.p.bag.filter(([i]) => !!ITEMS[i]).map(([i, n]) => [i, n]), doing: 'idle', think: 3, x: 0, z: 0, homeX: 0, homeZ: 0, facing: 0 }, d, toDir({ lat: s.homeLat, lon: s.homeLon }) as Vec3)); }
  }
  private make(key: string, p: Fellow, d: Vec3, home: Vec3): Folk { return { key, p, d, home, h: flat([0.3, 0.2, 0.9], d), goal: null, arrive: null, speed: 0, anim: '', animUntil: 0, throwAt: 0, helpAt: 0, task: null }; }
  private gap(a: Vec3, b: Vec3) { return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) * this.T.R; }
  private ok(d: Vec3) { const s = this.T.sample(d); return s.kind === 'land' && s.height > 3 && s.bank > 12 && groundRadius(this.T, d).slope < 0.35 && this.tempAt(d) > -8; }
  get residents() { return this.all.filter(f => f.p.role === 'resident'); }
  get mates() { return this.all.filter(f => f.p.role === 'follow'); }
  /** 遠くから来た人を、その場所に出す・遠くの計算に戻す */
  add(key: string, p: Fellow, d: Vec3, home: Vec3): Folk { const f = this.make(key, { ...p, doing: 'idle', think: 3, x: 0, z: 0, homeX: 0, homeZ: 0, facing: 0 }, d, home); this.all.push(f); return f; }
  drop(f: Folk): Fellow { this.all = this.all.filter(x => x !== f); return structuredClone(pick(f.p)); }
  /** 1人と、いっしょに変わる物を、1回で保存する */ edit(f: Folk, act: (h: Hands) => boolean) { return this.op(f, (_, h) => act(h)); }
  /** 話せる人。ついて来る仲間はいつもそばにいるので、face（主人公の向き）の先にいるときだけ */
  near(me: Vec3, face: Vec3 | null = null, r = TALK_NEAR) { return this.all.filter(f => this.gap(f.d, me) < r && (!face || f.p.role !== 'follow' || dot(unit(flat(comb([f.d, 1], [me, -1], [face, 1e-12]), me)), face) > 0.6)).sort((a, b) => this.gap(a.d, me) - this.gap(b.d, me))[0] ?? null; }
  /** 野営地（まだ仲間になっていない人の、暮らしている所） */
  camps() { const o = new Map<string, Vec3>(); for (const f of this.all) if (f.p.role === 'wild' && !f.key.startsWith('guest')) o.set(f.key.replace(/#\d+$/, ''), f.home); return o; }
  /** まわりの区画に暮らす人を、決まった乱数で用意する。同じ区画なら、いつ来ても同じ人 */
  around(me: Vec3) {
    const M = 2 ** CELL_LEVEL, p = dirToFace(...me), x0 = (p.s + 1) / 2 * M, y0 = (p.t + 1) / 2 * M;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const q = dirToFace(...faceToDir(p.f, -1 + (x0 + i) * 2 / M, -1 + (y0 + j) * 2 / M)), x = Math.min(M - 1, Math.floor((q.s + 1) / 2 * M)), y = Math.min(M - 1, Math.floor((q.t + 1) / 2 * M)), key = `${q.f}/${x}/${y}`; if (this.cells.has(key)) continue; this.cells.add(key);
      const at = (hx: number, hz: number): Vec3 => faceToDir(q.f, -1 + hx / PCELL * 2 / M, -1 + hz / PCELL * 2 / M);
      peopleForCell(118 + q.f * 7919, x, y, (q.f * M + x) * M + y, (hx, hz) => this.ok(at(hx, hz))).forEach((o, k) => { if (this.all.some(f => f.key === `${key}#${k}`)) return; const home = at(o.homeX, o.homeZ), side = flat([0.5, 0.1, 0.4], home); this.all.push(this.make(`${key}#${k}`, { ...o, id: o.id * 2 + k }, unit(comb([home, 1], [side, (1.8 + k * 1.5) / this.T.R])), home)); });
    }
    this.all = this.all.filter(f => f.p.met || f.p.role !== 'wild' || f.key.startsWith('first') || f.key.startsWith('guest') || this.gap(f.d, me) < 5000);
    if (this.cells.size > 400) this.cells.clear();
  }
  /** まだだれとも会っていないとき：降りた所の先に、最初の1人の野営地を置く */
  first(me: Vec3, look: Vec3) {
    if (this.all.some(f => f.p.met) || [...this.camps().values()].some(h => this.gap(h, me) < 350)) return; const side = cross(look, me);
    this.all = this.all.filter(f => !f.key.startsWith('first'));
    for (const r of [55, 75, 100, 40, 140, 200, 300]) for (const a of [0.18, -0.18, 0.4, -0.4, 0.8, -0.8, 1.6, -1.6, 2.6, -2.6, 3.1]) {
      const home = unit(comb([me, 1], [look, Math.cos(a) * r / this.T.R], [side, Math.sin(a) * r / this.T.R])); if (!this.ok(home)) continue;
      const seed = Math.floor((me[0] + 1) * 9999) ^ Math.floor((me[1] + 1) * 7777); for (let k = 0; k < 50; k++) { const o = peopleForCell(seed, k, 3, 900000 + k, () => true)[0]; if (!o) continue; this.all.push(this.make('first#0', o, unit(comb([home, 1], [look, -1.8 / this.T.R])), home)); return; }
    }
  }
  /** 降りた・目を覚ましたとき：仲間をそばに連れてくる */
  gather(me: Vec3, look: Vec3) { const side = cross(look, me); this.mates.forEach((f, i) => { f.d = this.dry(unit(comb([me, 1], [side, (i % 2 ? 1 : -1) * (1.6 + i * 0.5) / this.T.R], [look, -1.2 / this.T.R])), me); f.goal = null; f.arrive = null; }); }
  private dry(d: Vec3, back: Vec3) { return groundRadius(this.T, d).water === null ? d : back; }
  /** 建物をよける道（walk.ts が入れる） */
  route: ((from: Vec3, to: Vec3, stop: number) => Vec3[]) | null = null; private now = 0;
  private trips = new WeakMap<Folk, { to: Vec3; way: Vec3[]; again: number; /** 進めているかを見る */ from: Vec3; check: number; stuck: number; side: number; until: number }>();
  /** まとめて動かすときも、1歩が大きくなって壁を抜けないように、分けて歩く */
  private walk(f: Folk, end: Vec3, halt: number, speed: number, dt: number, push: (p: Vec3) => Vec3): boolean { const n = Math.max(1, Math.min(6, Math.ceil(dt * Math.max(speed, f.speed) / 0.35))); for (let k = 0; k < n; k++) if (this.stride(f, end, halt, speed, dt / n, push)) return true; return false; }
  private stride(f: Folk, end: Vec3, halt: number, speed: number, dt: number, push: (p: Vec3) => Vec3): boolean {
    if (this.gap(f.d, end) <= halt) { f.speed = 0; this.trips.delete(f); return true; }
    let t = this.trips.get(f), to = end, stop = halt; if (!t || this.gap(t.to, end) > 3) this.trips.set(f, t = { to: end, way: [], again: 0, from: f.d, check: this.now + 1, stuck: 0, side: 1, until: 0 });
    if (this.now >= t.again || this.gap(t.to, end) > 0.6) { t.way = this.route?.(f.d, end, halt) ?? []; t.to = end; t.again = this.now + (f.drawn === false ? 2 : 0.7); }
    // 1秒歩いても進んでいなければ（木や岩）、少し横へよける。何度やってもだめなら、あきらめて次の用事にする
    if (this.now >= t.check) { if (this.gap(f.d, t.from) < 0.2) { if (++t.stuck > 8) { this.trips.delete(f); f.task = null; f.goal = null; f.arrive = null; f.speed = 0; return false; } t.side = t.stuck % 4 < 2 ? 1 : -1; t.until = this.now + 0.5 + t.stuck * 0.15; } else if (this.now > t.until) t.stuck = 0; t.from = f.d; t.check = this.now + 1; }
    while (t.way.length && this.gap(f.d, t.way[0]) < 0.12) t.way.shift(); if (t.way.length) { to = t.way[0]; stop = 0; }
    if (this.now < t.until) { const a = flat(comb([to, 1], [f.d, -1], [f.h, 1e-12]), f.d); to = unit(comb([f.d, 1], [cross(a, f.d), t.side * 2 / this.T.R], [a, 0.5 / this.T.R])); stop = 0; }
    const g = this.gap(f.d, to); f.h = flat(comb([f.h, 1], [flat(comb([to, 1], [f.d, -1], [f.h, 1e-12]), f.d), Math.min(3, dt * 10)]), f.d); f.speed += (speed - f.speed) * Math.min(1, dt * 5);
    const n = unit(comb([f.d, 1], [flat(comb([to, 1], [f.d, -1]), f.d), Math.min(g - stop * 0.8, f.speed * dt) / this.T.R])), r = groundRadius(this.T, n); f.d = unit(push(comb([n, r.r]))); f.h = flat(f.h, f.d); return false;
  }
  /** dt 秒（遊びの min 分）進める */
  step(each: number, eachMin: number, now: number, s: Scene, help: Help, push: (p: Vec3) => Vec3) {
    this.since += each; this.now = now; let i = 0; const slack = Math.min(0.5, 0.1 + this.all.length / 1250); // 姿を描いていない人は、人が多いほど、間をあけて動かす
    let quota = Math.max(8, Math.ceil(this.all.length * each / slack * 1.25)); // 同じ回に全員が重ならないように、1回に動かす人数を決める
    for (const f of this.all) {
      if (f.away) continue; const p = f.p, far = this.gap(f.d, s.me), mate = p.role === 'follow';
      // 遠い人は、何回かぶんをまとめて動かす
      f.owe = (f.owe ?? 0) + each; f.oweMin = (f.oweMin ?? 0) + eachMin; const seen = f.drawn !== false; if (!mate && !(seen && far < 24) && far > 4 && f.owe < (far > ACTIVE ? 0.5 : seen ? far > 50 ? 0.16 : 0.07 : slack)) continue; if (!mate && !seen && far > 4 && f.owe < 1.5 && quota-- <= 0) continue; const dt = f.owe, min = f.oweMin; f.owe = f.oweMin = 0;
      const duty = !!help.duty?.(f), live = duty || p.role === 'resident'; stepNeeds(p, min, s.hour);
      if (live && help.needs && far <= ACTIVE) body(p, min, !!f.task);
      if (p.kcal < 900 && !(live && help.needs) && eatFromBag(p)) { f.anim = 'Eat'; f.animUntil = now + 2; }
      // 仲間以外は、自分で食べ物を見つけて暮らしている（細かい動きは省く）
      if (!mate && !live && p.kcal < 700) bagAdd(p, 'berries', 3);
      // 住民は物置から食べる。何も無い日が続くと、自分の食べる分だけは探してくる
      if (p.role === 'resident' && !help.needs && p.kcal < 900 && now > f.helpAt) { f.helpAt = now + 12; help.eat?.(f); if (p.kcal < 250) bagAdd(p, 'berries', 3); }
      if (mate) {
        const k = i++, busy = now < f.animUntil; if (s.asleep) { p.doing = 'sleep'; f.speed = 0; p.energy = Math.min(100, p.energy + min * 100 / 420); continue; } p.doing = 'follow'; if (far > 70) { this.gather(s.me, f.h); continue; } if (busy) { f.speed = 0; continue; }
        // 狩りと戦いを手伝う：18 m までの相手に、4秒に1度、石槍を投げる。勇敢な人ほどよく当たる
        const S = styleOf(p.arm), near = s.foe ? this.gap(f.d, s.foe.d) : Infinity;
        // 近くで戦う武器なら、相手のそばまで走る。主人公から離れすぎない
        if (s.foe && S.close && near > S.range && near < 24 && this.gap(s.me, s.foe.d) < 24) { this.walk(f, s.foe.d, S.range * 0.8, 6, dt, push); continue; }
        if (s.foe && near < S.range && now > f.throwAt) {
          f.throwAt = now + S.every; f.anim = 'Swing'; f.animUntil = now + 0.8; f.h = flat(comb([s.foe.d, 1], [f.d, -1], [f.h, 1e-12]), f.d);
          const hit = this.rnd() < S.aim + p.traits.brave * 0.3; if (S.flies) this.shots.push({ item: S.flies, from: f.d, to: s.foe.d, speed: S.speed, hit });
          if (hit) { const dead = s.foe.hit(S.power[0] + this.rnd() * (S.power[1] - S.power[0])); if (!S.close) this.events.push(`${p.name}の${p.arm ? S.name : '投げた石槍'}が、${s.foe.name}に当たりました`); if (dead) { p.trust = Math.min(100, p.trust + 4); remember(p, { day: s.day, kind: 'hunt', note: 'いっしょに狩りをした', trust: 4 }); } } continue;
        }
        if (s.foe && S.close && near <= S.range) { f.speed = 0; f.goal = null; f.arrive = null; continue; } // 次にたたくまで、相手のそばにとどまる
        if (f.goal && far < 26 && !s.foe) { if (this.walk(f, f.goal, 1, 2.4, dt, push)) { const go = f.arrive; f.goal = null; f.arrive = null; go?.(); } continue; }
        f.goal = null; f.arrive = null;
        // ときどき、近くの木の実や枝を集めてくれる。働き者ほどよく動く
        if (!s.foe && now > f.helpAt) { const first = !f.helpAt; f.helpAt = now + 75 - p.traits.diligent * 40; const t = !first && p.kcal > 300 && far < 12 ? help.find(f.d) : null; if (t && this.gap(t.at, s.me) < 18) { f.goal = t.at; f.arrive = () => { f.anim = 'PickUp'; f.animUntil = now + 1.2; void t.take().then(m => { if (m) this.events.push(`${p.name}が${m}を集めてくれました`); }).catch(e => console.error(e)); }; } }
        const stop = 2.2 + k * 0.9; if (far > stop + 1.2 || f.speed > 0.1) this.walk(f, s.me, stop, far > 7 ? 7.4 : far > 4.5 ? 4 : 2.1, dt, push); continue;
      }
      if (far > ACTIVE) { f.task = null; continue; }
      if (live && p.doing !== 'sleep') {
        if (now < f.animUntil) { f.speed = 0; if (f.face) f.h = flat(comb([f.h, 1], [flat(comb([f.face, 1], [f.d, -1], [f.h, 1e-12]), f.d), dt * 8]), f.d); continue; } f.face = undefined; const t = f.task, at = t && now < t.until ? t.at() : null;
        if (t && at) { if (this.walk(f, at, t.stop, t.speed * (p.kcal < 500 ? 0.6 : 1), dt, push)) t.reach(); continue; } f.task = null;
        if (!duty) f.tool = undefined; if ((p.job || duty || help.needs) && now > f.throwAt) { f.throwAt = now + (duty ? 0.3 : 5); f.task = (duty ? null : help.needs?.(f)) ?? (duty || p.job ? help.work?.(f) : null) ?? null; if ((p.doing as string) === 'sleep') continue; if (f.task) { f.goal = null; continue; } }
      }
      if (p.doing === 'sleep') { f.task = null; if (this.walk(f, f.home, 2, 1.4, dt, push)) f.speed = 0; continue; } if (far < (live ? 2.5 : 5)) { f.speed = 0; f.h = flat(comb([f.h, 1], [flat(comb([s.me, 1], [f.d, -1], [f.h, 1e-12]), f.d), dt * 5]), f.d); continue; } // 近づくと、こちらを見る
      if (f.goal) { if (this.walk(f, f.goal, f.pal || f.warm ? 1.4 : 0.6, f.pace ?? 1.3, dt, push)) { f.goal = null; p.think = live ? 2 + this.rnd() * 5 : 4 + this.rnd() * 9; this.pause(f); } }
      else if ((p.think -= dt) <= 0) { if (live && this.leisure(f, help)) continue; const a = this.rnd() * 6.28, r = 2.5 + this.rnd() * 11, n = flat([1, 0.2, 0.3], f.home), g = unit(comb([f.home, 1], [n, Math.cos(a) * r / this.T.R], [cross(n, f.home), Math.sin(a) * r / this.T.R])); if (groundRadius(this.T, g).water === null) f.goal = g; p.think = live ? 2 : 5; }
    }
  }
  // ---------- 手のあいている住民 ----------
  /** 仕事も用事も無く、起きている住民か */
  private idle(f: Folk) { return f.p.role === 'resident' && !f.away && !f.task && !f.pal && f.p.doing !== 'sleep' && this.now >= f.animUntil; }
  /** 次のひま時間を決める：近くのひまな人と話す・火のそばで座る。どちらでもなければ、散歩。1人が数秒に1度だけ呼ぶ */
  private leisure(f: Folk, help: Help): boolean {
    const r = this.rnd(); f.pal = undefined; f.warm = false; if (r < (f.p.social < 50 ? 0.7 : 0.35)) { let g: Folk | null = null, n = 25; for (const x of this.all) { if (x === f || !this.idle(x)) continue; const d = this.gap(x.d, f.d); if (d < n) { n = d; g = x; } } if (g) { g.goal = null; g.p.think = 4 + n / 1.3; f.pal = g; f.goal = g.d; f.p.think = 5; return true; } }
    const at = r > 0.75 ? help.hearth?.() : null; if (at && this.gap(at, f.home) < 120) { f.goal = at; f.warm = true; f.p.think = 5; return true; } return false;
  }
  /** 着いた所で、話したり座ったりする。話すと、さびしさがやわらぎ、仲がよくなる */
  private pause(f: Folk) {
    const g = f.pal, sec = 10 + this.rnd() * 14; f.pal = undefined; if (g) { if (!this.idle(g) || this.gap(g.d, f.d) > 4) { g.p.think = Math.min(g.p.think, 3); return; } const sit = this.rnd() < 0.3; for (const [a, b] of [[f, g], [g, f]] as const) { a.face = b.d; a.anim = sit ? 'Sit' : 'Idle'; a.animUntil = this.now + sec; a.goal = null; a.p.think = 2 + this.rnd() * 5; chat(a.p); } befriend(f.p, g.p, 1); }
    else if (f.warm) { f.warm = false; f.anim = 'Sit'; f.animUntil = this.now + sec * 1.6; f.p.think = 3; }
  }
  // ---------- 話す・あげる・誘う ----------
  /** 1人を変えて、いっしょに保存する。保存できなければ元に戻す */
  private async op(f: Folk, act: (items: Record<string, number>, h: Hands) => boolean): Promise<boolean> {
    const old = structuredClone(f.p); try { const ok = await this.store.change(h => { f.p = structuredClone(old); if (!act(h.items, h)) return false; h.people = this.snap(); return []; }); if (!ok) f.p = old; return ok; } catch (e) { f.p = old; throw e; }
  }
  meet(f: Folk, day: number) { return f.p.met ? Promise.resolve(true) : this.op(f, () => { meet(f.p, day); return true; }); }
  async talk(f: Folk, day: number) { let d = 0; await this.op(f, () => { d = talk(f.p, day); return true; }); return d; }
  async give(f: Folk, id: string, day: number): Promise<number | null> { let d = 0; const ok = await this.op(f, h => { if (!(h[id] > 0) || !foodKcal(id)) return false; h[id]--; d = gift(f.p, id, day); if (f.p.kcal < 1900) eatFromBag(f.p); return true; }); return ok ? d : null; }
  /** 武器を渡す（id が null なら、返してもらう）。前に渡した武器は、持ち物に戻る */
  arm(f: Folk, id: string | null): Promise<boolean> {
    return this.op(f, (items, h) => {
      if (f.p.role === 'wild' || (id ? !(items[id] > 0) || !(ORDER.includes(id) || (id.startsWith('iv_') && ITEMS[id])) : !f.p.arm)) return false; const old = f.p.arm, worn = f.p.armWear ?? 0;
      if (id) { items[id]--; f.p.arm = id; f.p.armWear = h.wear[id] ?? 0; h.wear[id] = 0; } else { delete f.p.arm; delete f.p.armWear; }
      if (old) { items[old] = (items[old] ?? 0) + 1; h.wear[old] = Math.max(h.wear[old] ?? 0, worn); } return true;
    });
  }
  async invite(f: Folk, day: number): Promise<{ ok: boolean; why: string }> { if (this.mates.length >= MAX_FOLLOW) return { ok: false, why: `いっしょに歩けるのは${MAX_FOLLOW}人までです` }; let r = { ok: false, why: '' }; await this.op(f, () => { r = invite(f.p, day, this.rnd); return true; }); f.goal = null; return r; }
  /** ついて来る・ここで待つ */
  async role(f: Folk, role: 'follow' | 'wait' | 'resident', job: Person['job'] = null, home: Vec3 | null = null) { if (role === 'follow' && this.mates.length >= MAX_FOLLOW) return false; const old = f.home; if (role === 'wait') f.home = f.d; else if (home) f.home = home; f.goal = null; f.task = null; try { return await this.op(f, () => { if (f.p.role === 'wild') return false; f.p.role = role; f.p.job = role === 'resident' ? job : null; f.p.doing = 'idle'; return true; }); } catch (e) { f.home = old; throw e; } }
  snap(): SavedFolk[] {
    const keep = this.all.filter(f => f.p.met || f.key.startsWith('first') || f.key.startsWith('guest')).sort((a, b) => +b.key.startsWith('guest') - +a.key.startsWith('guest') || +(b.p.role !== 'wild') - +(a.p.role !== 'wild') || b.p.trust - a.p.trust).slice(0, MAX_SAVED);
    return keep.map(f => { const a = toGeo(f.d), h = toGeo(f.home); return { key: f.key, lat: a.lat, lon: a.lon, homeLat: h.lat, homeLon: h.lon, p: { ...structuredClone(pick(f.p)), memories: f.p.memories.slice(-24) } }; });
  }
  save(force = false) { if (!force && this.since < 20) return Promise.resolve(false); this.since = 0; const l = this.snap(); return l.length ? this.store.change(h => { h.people = this.snap(); return []; }) : Promise.resolve(false); }
}
