// 旅人の画面：話す・迎える・泊める・交換する・教わる・見送る、近づいてくる人の地図、来やすさ
import { FAR_KM } from './trade';
import { ITEMS } from '@et/game/data';
import { foodKcal, moodIcon, skillOf, traitIcons, trustLabel, type Skill } from '@et/game/people';
import { $, esc, sheet, hideSheet, toast } from '../shell/ui';
import type { WorldTerrain } from '../terrain/terrain';
import { flat } from '../terrain/vec';
import type { Vec3 } from '@et/sim/cubesphere';
import { toDir } from '../world/geo';
import { WAYS } from '../world/peoples';
import { TIES, type Trip } from './guest-save';
import { AIMS, HOUR, JOBS, deal, pull, rateOf, worth, type Guests, type Town } from './guests';
import { frameAt } from './dig';
import { LocalMap } from './order-view';
import type { Folk } from './people';
import { BOOK } from './smelt';

export interface HostDesk { G: Guests; T: WorldTerrain; bag(): Record<string, number>; /** わたしたくない物（手に持っている道具・着ている物） */ keep(): string[]; center(): Vec3 | null; town(): Town; mates(): boolean; closed(): boolean; free(): boolean; food(f: Folk): void; /** 仲間としての、いつもの話の画面 */ talk(f: Folk, say: string): void; chat(f: Folk): Promise<string>; work(f: Folk): void; back(): void; me(): Vec3; /** その人の所まで、光の柱で案内する */ lead(f: Folk): void; /** 隊商を出す */ caravan(id: string): void; changed(): void; oops(e: unknown): void }
const short = (i: string) => esc((ITEMS[i]?.name ?? i).replace(/（.*）/, '')), hours = (ms: number) => { const h = Math.max(0, ms) / HOUR; return h < 1 ? `約${Math.max(1, Math.round(h * 60))}分` : h < 36 ? `約${Math.round(h)}時間` : `約${(h / 24).toFixed(1)}日`; }, km = (x: number) => x < 1 ? `${Math.round(x * 1000 / 10) * 10} m` : `${x < 10 ? x.toFixed(1) : Math.round(x)} km`;
export class GuestDesk {
  constructor(private h: HostDesk) {}
  /** はじめのひとこと */
  private hello(f: Folk, t: Trip): string {
    const p = f.p, l = p.life!; if (t.state === 'home') return 'また、どこかで会おう'; if (t.state === 'road') return `${l.from.name}から歩いてきたんだ。この先に、人の集まる所があると聞いてね`;
    if (p.memories.length < 2) return ({ home: 'この集落のうわさを聞いて来たんだ。落ち着いて暮らせる所を探している', trade: `${l.from.name}の品を持ってきたよ。何かと交換しないか`, see: '遠くの土地を見て回っているんだ。ここは、いい所だね', learn: 'ここの人は、いろいろな物を作ると聞いたよ。見せてもらえるかな', pass: '旅の途中なんだ。少し休ませてもらえるかい' } as const)[l.aim]; if (p.kcal < 900) return 'おなかがすいた…。何か、食べる物はあるかな'; return p.trust > 45 ? 'あなたと話すと、ほっとするよ' : p.traits.curious > 0.6 ? 'あれは何に使う物？ おもしろいなあ' : 'ここの暮らしは、どうだい';
  }
  talk(f: Folk, say = '') {
    const H = this.h, t = H.G.trip(f), p = f.p, l = p.life; if (!t || !l) return H.talk(f, say); const w = H.G.will(f), with1 = H.G.folks(t).filter(x => x !== f), here = t.state !== 'home', tie = (id: number) => l.kin.find(k => k.id === id);
    const box = sheet(esc(p.name), `<p class="say">「${esc(say || this.hello(f, t))}」</p><div class="bond"><span>${moodIcon(p)} 旅人・${trustLabel(p.trust)}</span><div role="img" aria-label="信頼 ${Math.round(p.trust)}"><i style="width:${Math.round(p.trust)}%"></i></div></div>
      <dl class="grid who"><div><dt>年齢</dt><dd>${p.age}歳</dd></div><div><dt>出身</dt><dd>${WAYS[l.from.way].icon} ${esc(l.from.name)}</dd></div><div><dt>得意</dt><dd>${JOBS[l.best]}</dd></div></dl><p class="fine">${traitIcons(p.traits).join('　')}<br>${AIMS[l.aim]}${with1.length ? `<br>いっしょに来た人：${with1.map(x => `${esc(x.p.name)}${tie(x.p.id) ? `（${TIES[tie(x.p.id)!.tie]}）` : ''}`).join('・')}` : ''}</p>
      ${here ? `<button class="go wide" data-g="join">🏡 集落に迎える</button>${w.yes ? '<p class="can">💭 ここで暮らしたいと思っているようです</p>' : ''}<div class="ways many"><button data-g="chat">💬 話す</button><button data-g="food">🍲 食事を出す</button><button data-g="bed" ${t.bed !== undefined ? 'disabled' : ''}>🛏 ${t.bed !== undefined ? '泊まっています' : '宿を貸す'}</button><button data-g="trade">🔁 交易</button><button data-g="learn">📚 教わる</button><button data-g="land">🗺️ ふるさとを聞く</button><button data-g="trip">🎒 冒険に誘う</button><button data-g="bye">👋 見送る</button></div>` : '<p>ふるさとへ帰るところです。</p>'}`);
    const on = (k: string, g: () => unknown) => { const b = box.querySelector<HTMLButtonElement>(`[data-g=${k}]`); if (b) b.onclick = () => { void g(); }; }, act = (g: () => Promise<string | null>) => { box.querySelectorAll('button').forEach(b => { b.disabled = true; }); return g().then(m => { if (m !== null && !H.closed() && !$('#sheet').hidden) this.talk(f, m); }).catch(e => { H.oops(e); if (!H.closed()) hideSheet(); }); };
    on('chat', () => act(() => H.chat(f))); on('food', () => H.food(f)); on('bed', () => act(() => H.G.lodge(f))); on('trade', () => this.trade(f)); on('join', () => this.join(f));
    on('learn', () => act(async () => { const x = await H.G.learn(f); H.changed(); if (x.kind === 'art') { toast(`🔬 新しく分かったこと：${BOOK[x.id]?.text ?? ''}`); return `ふるさとでは、こうするんだ。「${BOOK[x.id]?.text ?? ''}」`; } if (x.kind === 'skill') { toast(`📚 ${x.who.slice(0, 3).join('・')}${x.who.length > 3 ? `ほか${x.who.length - 3}人` : ''}の${JOBS[x.id]}の腕が上がりました`); return `${JOBS[x.id]}のこつを、みんなに教えたよ`; } return x.why; }));
    on('land', () => act(async () => { const r = await H.G.hear(f); if (!r) return ''; const g = H.G.trips.length ? this.group(r.id) : null, c = H.center(), way = WAYS[r.way]; toast(`🗺️ ${r.name}を、旅人の地図に載せました`); return `${r.name}は、${c ? `ここから${H.G.side(c, toDir(r) as Vec3)}へ、${km(this.far(r))}ほど。` : ''}${way.note}${g ? `。${g.pop}人くらいで、${g.goods.slice(0, 3).map(short).join('や')}が手に入るよ` : 'んだ'}`; }));
    on('trip', () => act(async () => { const x = await H.G.adventure(f, H.mates()); if (!x.ok) return x.why; toast(`🎒 ${p.name}が、いっしょに歩きます`); H.changed(); H.talk(f, 'うん、行こう！ 知らない景色を見てみたい'); return null; }));
    on('bye', () => act(async () => { await H.G.bye(f); hideSheet(); toast(`👋 ${H.G.folks(t).map(x => x.p.name).join('と')}を見送ります`); return null; }));
  }
  private group(id: string) { return this.h.G.group(id); }
  private far(r: { lat: number; lon: number }) { const c = this.h.center(); return c ? this.h.G.km(toDir(r) as Vec3, c) : 0; }
  /** 迎える前に、本人の気持ちを見る */
  private join(f: Folk) {
    const H = this.h, w = H.G.will(f), p = f.p, list = (h: string, c: string, l: string[]) => l.length ? `<h3>${h}</h3><ul class="notes">${l.map(x => `<li class="${c}">${esc(x)}</li>`).join('')}</ul>` : '';
    const box = sheet(`${esc(p.name)}の気持ち`, `<div class="bond"><span>暮らしたい気持ち</span><div role="img" aria-label="${w.score}"><i class="fit" style="left:45%;width:55%"></i><i style="width:${Math.max(3, Math.min(100, w.score))}%"></i></div></div><p class="fine">緑の所まで気持ちが高まると、移り住んでくれます。</p>${w.stop ? `<p class="warn">⚠️ ${esc(w.stop)}<br><small>${w.stop.includes('寝床') ? '寝床・小屋・丸太の家を増やすと、迎えられます' : w.stop.includes('食べ物') ? '物置に食べ物をためると、迎えられます' : ''}</small></p>` : ''}${list('気に入っている所', 'good', w.good)}${list('気になっている所', 'bad', w.bad)}<button class="go wide" data-y>ここで暮らさないかと聞く</button><button class="btn wide" data-n>もどる</button>`);
    $<HTMLButtonElement>('[data-n]', box).onclick = () => this.talk(f); $<HTMLButtonElement>('[data-y]', box).onclick = e => { (e.currentTarget as HTMLButtonElement).disabled = true; void H.G.welcome(f).then(({ ok, will }) => { if (H.closed()) return; if (!ok) return this.talk(f, will.stop ? `うれしいけれど、${will.stop}みたいだね` : will.maybe ? `いい所だね。${will.bad[0] ? `ただ、${will.bad[0]}のが気になって…。` : ''}もう少し考えさせて` : `ありがとう。でも、${will.bad[0] ?? 'まだここのことをよく知らないから'}…今はやめておくよ`); toast(`🎉 ${p.name}が、集落の住民になりました`); H.changed(); H.work(f); }).catch(er => { H.oops(er); if (!H.closed()) hideSheet(); }); };
  }
  private trade(f: Folk, want = '') {
    const H = this.h, p = f.p, bag = H.bag(), keep = new Set(H.keep()), goods = p.bag.filter(([i]) => worth(i) > 0), row = (i: string, sub: string, b: string) => `<li><span>${ITEMS[i].icon}</span><div><b>${esc(ITEMS[i].name)}</b><small>${sub}</small></div>${b}</li>`;
    const pay = want ? Object.keys(bag).filter(i => bag[i] > 0 && !keep.has(i)).map(i => ({ i, d: deal(p, i, want) })).filter((x): x is { i: string; d: NonNullable<ReturnType<typeof deal>> } => !!x.d && x.d.n <= bag[x.i]).sort((a, b) => +b.d.keen - +a.d.keen || a.d.n * worth(a.i) - b.d.n * worth(b.i) || a.d.n - b.d.n).slice(0, 14) : [];
    const box = sheet(want ? `${short(want)}と交換` : `${esc(p.name)}の品物`, want ? `<p>何をわたしますか。ほしい物は、少なめの数で交換してくれます。</p>${pay.length ? `<ul class="items">${pay.map(({ i, d }) => row(i, `${d.keen ? '⭐ ほしがっている・' : ''}持っている数 ${bag[i]}`, `<button class="go" data-pay="${i}">${d.n}個 → ${d.k}個</button>`)).join('')}</ul>` : '<p>つり合う物を持っていません。</p>'}<button class="btn wide" data-b>もどる</button>` : `<p>${esc(p.life!.from.name)}から持ってきた物です。</p>${goods.length ? `<ul class="items">${goods.map(([i, n]) => row(i, `${n}個${foodKcal(i) > 0 ? '・食べ物' : ''}`, `<button class="go" data-want="${i}">選ぶ</button>`)).join('')}</ul>` : '<p>もう、交換できる物がありません。</p>'}<button class="btn wide" data-b>もどる</button>`);
    $<HTMLButtonElement>('[data-b]', box).onclick = () => want ? this.trade(f) : this.talk(f); box.querySelectorAll<HTMLButtonElement>('[data-want]').forEach(b => b.onclick = () => this.trade(f, b.dataset.want!));
    box.querySelectorAll<HTMLButtonElement>('[data-pay]').forEach(b => b.onclick = () => { box.querySelectorAll('button').forEach(x => { x.disabled = true; }); void H.G.trade(f, b.dataset.pay!, want).then(d => { if (H.closed()) return; H.changed(); if (!d) toast('交換できませんでした'); else toast(`🔁 ${short(b.dataset.pay!)}×${d.n} を ${short(want)}×${d.k} と交換しました`); if (!$('#sheet').hidden) this.trade(f, d && p.bag.some(x => x[0] === want) ? want : ''); }).catch(H.oops); });
  }
  /** 集落の画面に出す、ひとこと */
  line(): string { const G = this.h.G, r = G.trips.filter(t => t.state === 'road').length, n = G.trips.filter(t => t.state === 'here').reduce((a, t) => a + t.keys.length, 0); return `🚶 旅人${n ? `・${n}人が滞在中` : ''}${r ? `・${r}組が向かっている` : ''}`; }
  /** 近づいてくる人と、来やすさ */
  open() {
    const H = this.h, G = H.G, c = H.center(); if (!c) return void toast('集落をつくると、旅人が来るようになります'); const now = G.clock, D = G.data, T = H.town(), l = pull(T, G.fame, G.nearest()), per = rateOf(l), mark = (v: number) => v >= 0.66 ? '◎' : v >= 0.33 ? '○' : '△', low = [...l].filter(x => x.id !== 'road').sort((a, b) => a.v - b.v)[0];
    const row = (t: Trip) => { const p = G.party(t), d = G.at(t), seen = G.folks(t)[0], off = seen ? G.km(d, H.me()) : 0, met = p.some(x => x.met) || t.state === 'here', home = D?.known.some(k => k.id === t.from.id); return `<li><span>${t.state === 'here' ? '🎒' : t.boat ? '🛶' : '🚶'}</span><div><b>${met ? p.map(x => esc(x.name)).join('・') : `旅人 ${p.length}人`}</b><small>${t.state === 'here' ? `集落にいます・ここから${G.side(H.me(), d)}へ${km(off)}${t.bed !== undefined ? '・宿に泊まっている' : ''}` : t.state === 'road' ? `${G.side(c, d)} ${km(G.km(d, c))}・あと${hours(t.eta - now)}` : `ふるさとへ帰る途中・${km(G.km(d, c))}`}${met || home ? `<br>${WAYS[t.from.way].icon} ${esc(t.from.name)}` : ''}</small></div>${seen && off < 1.5 ? `<button class="go" data-lead="${seen.key}">👣 案内</button>` : ''}</li>`; }, order = { here: 0, road: 1, home: 2 };
    const box = sheet('旅人', `<div class="field"><canvas class="area" width="600" height="600" role="img" aria-label="旅人の地図。真ん中が集落"></canvas></div><p class="fine" data-span></p>${G.trips.length ? `<ul class="items">${[...G.trips].sort((a, b) => order[a.state] - order[b.state] || a.eta - b.eta).map(row).join('')}</ul>` : '<p>今、向かっている人はいません。</p>'}
      <h3>旅人の来やすさ</h3><p>${per > 1.1 ? 'とても来やすい' : per > 0.7 ? '来やすい' : per > 0.45 ? 'ときどき来る' : 'あまり来ない'}・遊びの${per >= 1 ? '1日' : `${Math.round(1 / per * 10) / 10}日`}に1組くらい</p><dl class="grid pull">${l.map(x => `<div><dt>${x.icon} ${x.name}</dt><dd>${mark(x.v)}</dd></div>`).join('')}</dl>${low && low.v < 0.66 ? `<p class="fine">💡 ${low.tip}</p>` : ''}
      ${D?.known.length ? `<h3>話に聞いた土地</h3><ul class="items">${D.known.map(k => { const g = G.group(k.id); return `<li><span>${WAYS[k.way].icon}</span><div><b>${esc(k.name)}</b><small>${WAYS[k.way].name}・${G.side(c, toDir(k) as Vec3)}へ${km(this.far(k))}${g ? `<br>産物：${g.goods.slice(0, 4).map(short).join('・')}` : ''}</small></div>${g && this.far(k) <= FAR_KM ? `<button class="go" data-trade="${k.id}">🐾 隊商</button>` : ''}</li>`; }).join('')}</ul>` : '<h3>話に聞いた土地</h3><p class="fine">旅人に「ふるさとを聞く」と、その土地へ隊商を送れるようになります。</p>'}${D?.log.length ? `<h3>できごと</h3><ul class="notes">${D.log.slice(0, 8).map(x => `<li>${esc(x.text)}<small>${hours(now - x.at)}前</small></li>`).join('')}</ul>` : ''}<button class="btn wide" data-b>もどる</button>`);
    $<HTMLButtonElement>('[data-b]', box).onclick = () => H.back(); box.querySelectorAll<HTMLButtonElement>('[data-trade]').forEach(b => b.onclick = () => H.caravan(b.dataset.trade!)); box.querySelectorAll<HTMLButtonElement>('[data-lead]').forEach(b => b.onclick = () => { const f = G.trips.flatMap(t => G.folks(t)).find(x => x.key === b.dataset.lead); if (f) H.lead(f); else this.open(); }); const span = this.map($<HTMLCanvasElement>('.area', box), c); $('[data-span]', box).textContent = `上が北です。はしからはしまで約${Math.round(span / 1000)} km。`;
  }
  /** 集落を真ん中に、近づいてくる人の道すじを描く */
  private map(c: HTMLCanvasElement, at: Vec3): number {
    const G = this.h.G, D = G.data, T = G.trips.filter(t => t.state !== 'here'), known = (D?.known ?? []).map(k => ({ k, d: toDir(k) as Vec3, m: this.far(k) })).filter(x => x.m < 320), far = Math.max(8, ...T.map(t => G.km(G.at(t), at)), ...known.map(x => x.m)), span = Math.min(700, far * 2.35) * 1000, m = new LocalMap(this.h.T, frameAt(at, flat([0, 1, 0], at)), span), g = c.getContext('2d')!, S = c.width; m.draw(c, [], []);
    const pt = (d: Vec3): [number, number] => { const [x, y] = m.xy(d); return [x * S, y * S]; }, text = (s: string, x: number, y: number) => { g.font = `700 ${S / 25}px system-ui, sans-serif`; const w = g.measureText(s).width + 16, X = Math.max(w / 2 + 4, Math.min(S - w / 2 - 4, x)); g.fillStyle = '#0b1640d0'; g.beginPath(); g.roundRect(X - w / 2, y - S / 34, w, S / 17, S / 34); g.fill(); g.fillStyle = '#fff'; g.fillText(s, X, y + 1); }; const [cx, cy] = pt(at);
    for (const { k, d } of known) { const [x, y] = pt(d); g.font = `${S / 17}px system-ui`; g.fillText(WAYS[k.way].icon, x, y); text(k.name, x, y + S / 17); }
    for (const t of T) { const [x, y] = pt(G.at(t)); if (t.state === 'road') { g.setLineDash([S / 60, S / 60]); g.lineWidth = S / 130; g.strokeStyle = '#fff'; g.beginPath(); g.moveTo(x, y); g.lineTo(cx, cy); g.stroke(); g.setLineDash([]); } g.fillStyle = t.state === 'road' ? '#ffa93b' : '#c9d2ea'; g.beginPath(); g.arc(x, y, S / 26, 0, 7); g.fill(); g.font = `${S / 20}px system-ui`; g.fillStyle = '#fff'; g.fillText(t.boat ? '🛶' : '🚶', x, y + 1); }
    g.font = `${S / 14}px system-ui`; g.fillText('🏘️', cx, cy); return span;
  }
}
/** 住民・仲間の生い立ち：出身・家族・仲のよい人・知っていること */
export function roots(f: Folk, all: Folk[]): string {
  const p = f.p, l = p.life, by = new Map(all.map(x => [x.p.id, x.p.name])), pals = Object.entries(p.rel ?? {}).map(([i, n]) => [by.get(+i), n] as const).filter((x): x is readonly [string, number] => !!x[0] && x[1] >= 15).sort((a, b) => b[1] - a[1]).slice(0, 3), row = (k: string, v: string) => `<dt>${k}</dt><dd>${v}</dd>`;
  return `<h3>どんな人</h3><dl class="data">${row('年齢', `${p.age}歳`)}${row('出身', l ? `${WAYS[l.from.way].icon} ${esc(l.from.name)}` : 'この近くの野営地')}${l ? row('得意な仕事', `${JOBS[l.best]}（${Math.round(skillOf(p, l.best as Skill) * 100)}）`) : ''}${l?.knows.length ? row('知っていること', l.knows.map(k => BOOK[k] ? `${BOOK[k].icon}${esc(BOOK[k].text.split('→').pop()!.replace(/（.*）/, '').trim())}` : '').filter(Boolean).join('・')) : ''}${l?.kin.length ? row('家族や連れ', l.kin.map(k => `${esc(k.name)}（${TIES[k.tie]}）`).join('・')) : ''}${row('仲のよい人', pals.length ? pals.map(([n, v]) => `${esc(n)}${v >= 60 ? '💛' : ''}`).join('・') : 'まだいません')}</dl>`;
}
