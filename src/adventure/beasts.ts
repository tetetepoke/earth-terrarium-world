// 動物の動きと戦い（画面を使わない）。体力・強さ・足の速さ・性格は、今までの冒険の動物カタログのまま
import type { Vec3 } from '@et/sim/cubesphere';
import { speciesById, type SpeciesDef } from '@et/game/catalog';
import { comb, cross, dot, flat, unit } from '../terrain/vec';

export type Mood = 'graze' | 'wander' | 'alert' | 'flee' | 'charge' | 'dead';
export interface Beast {
  sp: SpeciesDef; /** 今いる向き・はじめの場所・顔の向き */ d: Vec3; home: Vec3; h: Vec3; speed: number; hp: number; mood: Mood; timer: number;
  /** 体の大きさの半分 [m]。届く距離に足す */ body: number;
  angryUntil: number; attackCd: number; /** かみつく直前の構え。この時刻に当たるかが決まる */ bite: number; stunUntil: number; hitAt: number; deadAt: number;
  /** なわばりに入られてからの秒数 */ warned: number; /** おなかをすかせて、人をねらう */ hungry: boolean; stalking: boolean; /** 水を飲みに行く所、飲んでいるか、次にのどが渇く時刻 */ drink?: Vec3 | null; sip?: boolean; thirstAt?: number; /** 追い出すための怒り。外までは追わない */ drive: boolean;
}
export interface Person { dir: Vec3; crouch: boolean; running: boolean; /** 動物から手を出せない（倒れた・水の中） */ safe: boolean; /** 跳んでいる高さ [m] */ air: number; night?: boolean }
export type BeastEvent = { type: 'warn' | 'stalk' | 'miss' } | { type: 'attack'; damage: number };

/** 戦える動物：陸を歩く、0.3 kg 以上の野生の種。家畜とペット・鳥・海の動物・小さな動物は、おだやかなまま */
export const fighter = (id: string): SpeciesDef | null => { const s = speciesById(id); return s && s.huntable && ['walk', 'swim'].includes(s.profile.move) ? s : null; };
/** 気づく距離は、近づいて見られるよう、今までの冒険の6割にする */
const SEE = 0.6, FLEE = 0.55;
export const territory = (s: SpeciesDef) => s.temperament === 'predator' ? Math.max(14, Math.min(60, 10 + 4 * Math.sqrt(s.massKg))) * 0.6 : Math.max(8, Math.min(30, 6 + 2 * Math.sqrt(s.massKg))) * 0.8;
const guards = (s: SpeciesDef) => !!s.attack && (s.temperament === 'predator' || s.temperament === 'defensive');
export const makeBeast = (sp: SpeciesDef, d: Vec3, h: Vec3, body: number, hungry: boolean): Beast => ({ sp, d, home: d, h, speed: 0, hp: sp.hp, mood: 'graze', timer: 3, body, angryUntil: 0, attackCd: 0, bite: 0, stunUntil: 0, hitAt: -9, deadAt: 0, warned: -1, hungry: hungry && sp.temperament === 'predator', stalking: false, drive: false });

export function sight(b: Beast, p: Person, toP: Vec3) {
  let r = b.sp.alert * SEE; if (p.crouch) r *= 0.3; if (p.running) r *= 1.4; if (p.night) r *= 0.7; if (b.mood === 'graze') r *= 0.7;
  if (dot(b.h, toP) < -0.5) r *= 0.6; return r; // 背中の側からは気づきにくい
}
const turn = (h: Vec3, to: Vec3, d: Vec3, k: number): Vec3 => { const a = Math.atan2(dot(cross(h, to), d), dot(h, to)), t = Math.max(-k, Math.min(k, a)); return unit(comb([h, Math.cos(t)], [cross(d, h), Math.sin(t)])); };

/** dt 秒進める。wet：その向きに水があるか。R：地球の半径。rnd：0〜1 の乱数 */
export function stepBeast(b: Beast, dt: number, now: number, p: Person, R: number, wet: (d: Vec3) => boolean, rnd: () => number): BeastEvent[] {
  if (b.mood === 'dead' || dt <= 0) return []; const ev: BeastEvent[] = [], s = b.sp, off = comb([p.dir, 1], [b.d, -1]), gap = Math.hypot(...off) * R, d = Math.max(0, gap - b.body), toP = gap > 0.01 ? flat(off, b.d) : b.h, away = comb([toP, -1]);
  const far = Math.hypot(...comb([p.dir, 1], [b.home, -1])) * R, terr = territory(s), sees = !p.safe && d < sight(b, p, toP); b.attackCd = Math.max(0, b.attackCd - dt);
  let angry = now < b.angryUntil; if (p.safe && angry) { b.angryUntil = 0; angry = false; }
  // なわばり：入られると威嚇し、5秒たっても離れなければ襲う
  if (guards(s) && !p.safe && !angry && far < terr && d < terr) { if (b.warned < 0) { b.warned = now; ev.push({ type: 'warn' }); } else if (now - b.warned > 5) { b.angryUntil = now + 15; b.drive = angry = true; } if (!angry) { b.mood = 'alert'; b.timer = 2; } }
  else if (far > terr * 1.6) b.warned = -1;
  // おなかをすかせた肉食の動物：忍び寄り、12 m で飛びかかる
  const hunt = b.hungry && !!s.attack && !p.safe && d < (p.night ? 63 : 45); if (hunt && !b.stalking) ev.push({ type: 'stalk' }); b.stalking = hunt; if (hunt && !angry && d < 12) { b.angryUntil = now + 20; b.drive = false; angry = true; }
  if (angry && b.drive && far > terr * 1.5) { b.angryUntil = 0; b.drive = angry = false; b.mood = 'wander'; b.timer = 2; b.h = flat(comb([b.home, 1], [b.d, -1], [b.h, 1e-9]), b.d); }
  if (angry && s.temperament !== 'shy' && s.attack) b.mood = 'charge';
  else if (b.stalking) b.mood = 'wander';
  else if (sees && !(guards(s) && far < terr)) b.mood = guards(s) && d > 5 ? 'alert' : 'flee';
  else if (b.mood === 'flee' && d < s.alert * SEE * 1.3 + 8 && !p.safe) b.mood = 'flee';
  else if (b.mood === 'flee') { b.mood = 'alert'; b.timer = 3 + rnd() * 3; } // 立ち止まって振り返る
  else if (b.mood === 'charge') { b.mood = 'wander'; b.timer = 3; }
  else if (b.mood === 'alert' && !(guards(s) && far < terr && !p.safe) && (b.timer -= dt) <= 0) { b.mood = 'graze'; b.timer = 3 + rnd() * 5; }
  let go = 0; b.sip = false; if (b.drink && b.mood !== 'graze' && b.mood !== 'wander') b.drink = null;
  if (now < b.stunUntil) b.speed *= Math.max(0, 1 - dt * 6);
  else if (b.mood === 'flee') { b.h = turn(b.h, away, b.d, dt * 4); go = s.run * FLEE * (0.45 + 0.55 * b.hp / s.hp); }
  else if (b.mood === 'charge') {
    b.h = turn(b.h, toP, b.d, dt * 5); go = d < 1.2 || b.bite ? 0 : s.run * 0.75;
    if (d < 1.5 && !b.bite && b.attackCd <= 0) b.bite = now + 0.45; // 構える：この間に離れるか跳べば、よけられる
  } else if (b.mood === 'alert') b.h = turn(b.h, toP, b.d, dt * 3);
  else if (b.stalking) { b.h = turn(b.h, toP, b.d, dt * 2); go = s.walk * 1.6; }
  else if (b.drink) { const to = comb([b.drink, 1], [b.d, -1]), m = Math.hypot(...to) * R; if (m > 70 || b.timer < -40) { b.drink = null; b.timer = 2; } else if (m > b.body + 1.1 && !(m < b.body + 4 && wet(unit(comb([b.d, 1], [flat(to, b.d), (b.body + 0.8) / R]))))) { b.timer -= dt; b.mood = 'wander'; b.h = turn(b.h, flat(to, b.d), b.d, dt * 2.5); go = s.walk; } else { b.mood = 'graze'; b.sip = b.speed < 0.2; if (b.timer < 0) b.timer = 8 + rnd() * 8; b.h = turn(b.h, flat(to, b.d), b.d, dt * 3); if ((b.timer -= dt) <= 0) { b.drink = null; b.timer = 1; } } }
  else { if ((b.timer -= dt) <= 0) { b.mood = rnd() < 0.55 ? 'graze' : 'wander'; b.timer = 3 + rnd() * 8; if (b.mood === 'wander') { const back = comb([b.home, 1], [b.d, -1]); b.h = Math.hypot(...back) * R > 25 ? flat(back, b.d) : turn(b.h, flat([rnd() - 0.5, rnd() - 0.5, rnd() - 0.5], b.d), b.d, 1.2); } } go = b.mood === 'wander' ? s.walk : 0; }
  if (b.bite && now >= b.bite) { b.bite = 0; b.attackCd = b.drive ? 3 : 1.6; if (now >= b.stunUntil && b.mood === 'charge') ev.push(d < 2 && p.air < 0.45 && !p.safe ? { type: 'attack', damage: s.attack! * (0.6 + rnd() * 0.6) * (b.drive ? 0.5 : 1) * 0.6 } : { type: 'miss' }); }
  b.speed += (go - b.speed) * Math.min(1, dt * 3);
  if (b.speed > 0.01) { const n = unit(comb([b.d, 1], [b.h, b.speed * dt / R])); if (wet(n) && !wet(b.d)) { b.h = turn(b.h, comb([b.h, -1], [cross(b.d, b.h), rnd() - 0.5]), b.d, 2.2); b.speed *= 0.3; } else { b.d = n; b.h = flat(b.h, n); } }
  return ev;
}
/** 攻撃を当てる。倒したら true */
export function strike(b: Beast, damage: number, now: number, from: Vec3 | null = null): boolean {
  if (b.mood === 'dead') return false; b.hp -= damage; b.hitAt = now; b.bite = 0;
  if (b.hp <= 0) { b.hp = 0; b.mood = 'dead'; b.speed = 0; b.deadAt = now; return true; }
  b.stunUntil = now + (damage >= 8 ? 0.8 : 0.3); if (b.sp.temperament !== 'shy' && b.sp.attack) { b.angryUntil = now + 20; b.drive = false; } else { b.mood = 'flee'; if (from) b.h = flat(comb([b.d, 1], [from, -1], [b.h, 1e-9]), b.d); }
  return false;
}
