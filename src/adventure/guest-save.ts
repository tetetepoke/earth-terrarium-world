// 旅人の記録の形と確かめ（最初の画面でも読むので、地形や3Dは読み込まない）
import type { Way } from '../world/peoples';
/** 出身地。くわしいことは、id から同じ計算で分かる */
export interface Roots { id: string; name: string; way: Way; lat: number; lon: number }
export type Tie = 'partner' | 'sibling' | 'parent' | 'child' | 'friend';
export const TIES: Record<Tie, string> = { partner: '夫婦', sibling: 'きょうだい', parent: '親', child: '子', friend: '友だち' };
export type Aim = 'home' | 'trade' | 'see' | 'learn' | 'pass';
/** その人の生い立ち。家族（kin）は、人の id でつなぐので、結婚・子ども・世代交代も同じ形で足せる */
export interface Life { from: Roots; aim: Aim; /** いちばん得意な仕事 */ best: string; /** 炉の知識（smelt.ts の BOOK） */ knows: string[]; kin: { id: number; name: string; tie: Tie }[]; /** 背の高さ 1が主人公 */ tall: number; /** 頭の飾り 0〜5 */ hat: number; /** ふるさとの気温 */ tempC: number; /** 移り住んだ遊びの時刻 [ms] */ came?: number; /** 最後に教わった日・最後に移住を聞いた日 */ taught?: number; asked?: number; /** 食事と宿の世話になった日 */ fedDay?: number; /** 住民がもてなした日 */ hostDay?: number }
/** 旅の1組。road：来る途中、here：集落にいる、home：帰る途中 */
export interface Trip { id: number; from: Roots; state: 'road' | 'here' | 'home'; /** 出た時刻と、着く時刻 [ms] */ left: number; eta: number; /** 通った所の、はじまり（途中で会って、そこからまた歩き出したとき） */ lat: number; lon: number; boat?: true; /** 滞在する日数と、数えはじめた時刻 */ stay: number; seen?: number; came?: number; /** 泊まっている寝床の建物 */ bed?: number; /** 見送られた */ bye?: true; /** 食べ物を持たせてもらった */ fed?: true; near?: true; wish?: true; keys: string[]; /** 遠くにいる間の人。近づいて姿が見えると people に移る */ who: unknown[] }
export interface Guests { next: number; at: number; /** 評判 0〜100 */ fame: number; trips: Trip[]; /** 話を聞いて、地図に載せた所 */ known: Roots[]; log: { at: number; text: string }[]; /** 人づきあいを進めた日 */ day?: number }
export const MAX_TRIPS = 6, MAX_KNOWN = 60, MAX_LOG = 20;
const num = (...l: unknown[]) => l.every(x => Number.isFinite(x)), text = (s: unknown, n: number) => typeof s === 'string' && s.length > 0 && s.length <= n && !/[<>&"'`\u0000-\u001f]/.test(s), yes = (x: unknown) => x === undefined || x === true, opt = (x: unknown) => x === undefined || (Number.isFinite(x) && (x as number) >= 0);
export const validRoots = (o: unknown): o is Roots => { const r = o as Roots; return !!r && text(r.id, 16) && text(r.name, 16) && ['village', 'nomad', 'hunter', 'fisher'].includes(r.way) && num(r.lat, r.lon) && Math.abs(r.lat) <= 90 && Math.abs(r.lon) <= 180; };
export const validLife = (o: unknown): o is Life => { const l = o as Life; return !!l && validRoots(l.from) && ['home', 'trade', 'see', 'learn', 'pass'].includes(l.aim) && ['gather', 'farm', 'hunt', 'cook', 'build', 'herd'].includes(l.best) && Array.isArray(l.knows) && l.knows.length <= 24 && l.knows.every(k => /^[a-z_]{1,30}$/.test(k)) && Array.isArray(l.kin) && l.kin.length <= 24 && l.kin.every(k => !!k && num(k.id) && text(k.name, 12) && k.tie in TIES) && num(l.tall, l.hat, l.tempC) && l.tall > 0.4 && l.tall < 1.4 && [l.came, l.taught, l.asked, l.fedDay, l.hostDay].every(opt); };
/** who の1人ずつは、呼ぶ側（store.ts）が人の確かめで見る */
export function validGuests(o: unknown, person: (p: unknown) => boolean): o is Guests {
  const g = o as Guests; return !!g && Number.isInteger(g.next) && g.next > 0 && num(g.at, g.fame) && g.fame >= 0 && g.fame <= 100 && opt(g.day) && Array.isArray(g.known) && g.known.length <= MAX_KNOWN && g.known.every(validRoots) && Array.isArray(g.log) && g.log.length <= MAX_LOG && g.log.every(l => !!l && num(l.at) && typeof l.text === 'string' && l.text.length <= 160)
    && Array.isArray(g.trips) && g.trips.length <= MAX_TRIPS && g.trips.every(t => !!t && Number.isInteger(t.id) && validRoots(t.from) && ['road', 'here', 'home'].includes(t.state) && num(t.left, t.eta, t.lat, t.lon, t.stay) && Math.abs(t.lat) <= 90 && Math.abs(t.lon) <= 180 && [t.seen, t.came, t.bed].every(opt) && [t.boat, t.bye, t.fed, t.near, t.wish].every(yes) && Array.isArray(t.keys) && t.keys.length <= 4 && t.keys.every(k => /^guest\d+#\d$/.test(k)) && Array.isArray(t.who) && t.who.length <= 4 && t.who.every(person));
}
