// 炉と金床：燃料・風・空気の量・炭・入れ物・素材の組み合わせから、できる物が決まる（画面を使わない）。
// 温度と反応は実際の金属づくりに合わせた。1回にかかる時間、取れる数、炭の量は、遊びに合わせた簡略
import { ITEMS } from '@et/game/data';
import { MATTER, elemOf } from '../world/matter';
import type { Hands } from '../world/store';
import type { Camp } from './camp';
import { pooled } from './craft';
import { hammerIn, anvilIn } from './forge-tools';
import './goods';

/** 炉に入れられる数 */ export const ROOM = 8;
/** 燃料だけで（風を送らずに）とどく熱さの目安 [℃]。木は炎が長く、熱くなりにくい */
export const FUELS: Record<string, number> = { dry_branch: 720, log_short: 800, charcoal: 960, coal: 980, coke: 1040 };
const WOODY = new Set(['dry_branch', 'log_short']), CLEAN = new Set(['charcoal', 'coke']);
/** 水車の風が来ているときだけ、持ち物に1つあることにする印 */ export const WIND = 'water_wind';
/** 風の送り方。gain：熱くなる分、few：これより多く入れると、風が足りない */
export type Air = 0 | 1 | 2 | 3 | 4;
export const AIRS: { name: string; icon: string; item: string | null; gain: number; few: number }[] = [{ name: '自然の風', icon: '🍃', item: null, gain: 0, few: 99 }, { name: '火吹き竹', icon: '🎋', item: 'blowpipe', gain: 170, few: 3 }, { name: 'ふいご', icon: '🪗', item: 'bellows', gain: 300, few: 8 }, { name: '足ふみふいご', icon: '🦶', item: 'foot_bellows', gain: 400, few: 99 }, { name: '水車の送風機', icon: '🎡', item: WIND, gain: 470, few: 99 }];
/** 空気の量。open：たっぷり（酸素が多い）、shut：しぼって炭でおおう（酸素が少なく、一酸化炭素が出る） */
export type Vent = 'open' | 'shut';
export interface Setup { fuel: string; n: number; air: Air; vent: Vent; /** ふたをしたるつぼに入れる */ pot: boolean; brick: boolean }
/** 火の熱さ [℃] */
export function heatOf(s: Setup, load: number): number { const full = Math.max(1, Math.ceil(load / 3)), a = AIRS[s.air]; return s.n <= 0 || !FUELS[s.fuel] ? 0 : Math.round((FUELS[s.fuel] + a.gain * Math.min(1, a.few / Math.max(1, load)) * (WOODY.has(s.fuel) ? 0.55 : 1) + (s.brick ? 90 : 0)) * Math.min(1, 0.6 + 0.4 * s.n / full)); }
export const flame = (c: number) => c < 600 ? '暗い火' : c < 900 ? '赤い火' : c < 1150 ? 'だいだい色の火' : c < 1350 ? '黄色い火' : '白い火';
const TREE: Record<string, number> = { log: 4, log_short: 2, branch: 0.5, dry_branch: 0.5 };
export interface Result { out: Record<string, number>; /** 分かったことの番号 */ key: string | null; text: string; /** どんな反応か */ how?: string }
/** 分かったこと。how は化学の説明 */
export const BOOK: Record<string, { icon: string; text: string; how: string }> = {
  charcoal: { icon: '⚫', text: '木だけ＋空気をしぼる → 炭', how: '木から水やガスが抜けて、炭素が残る' },
  ash: { icon: '🌫️', text: '木だけ＋空気をたっぷり → 灰', how: '炭素が燃えて二酸化炭素になり、燃えない物が残る' },
  coke: { icon: '🩶', text: '石炭だけ＋空気をしぼる → コークス（だいだい色の火から）', how: '石炭から、油と硫黄の一部が抜ける' },
  brick: { icon: '🧱', text: '粘土だけ → れんが（赤い火から）', how: '粘土の粒どうしが、焼きついて固まる' },
  ware: { icon: '🍽️', text: '器かつぼの生地だけ → 食器・つぼ（赤い火から）', how: '粘土の粒どうしが焼きつき、水にとけない器になる' },
  glass: { icon: '🔷', text: '砂か石英＋灰 → ガラス（黄色い火から）', how: '灰のカリウムが、砂のとける温度を1700℃から1200℃くらいまで下げる' },
  lime: { icon: '◻️', text: '石灰石だけ → 生石灰（だいだい色の火から）', how: 'CaCO₃ → CaO ＋ CO₂' },
  cold: { icon: '🔨', text: '自然銅を金床でたたく → 銅', how: '自然銅は、はじめから金属。たたくと延び、結晶がゆがんでかたくなる' },
  copper: { icon: '🟧', text: '孔雀石＋炭、空気をしぼる → 銅（だいだい色の火から）', how: 'CuO ＋ CO → Cu ＋ CO₂。一酸化炭素が、酸素をうばう' },
  roast: { icon: '🟤', text: '黄銅鉱、空気をたっぷり → 焼いた銅鉱石（赤い火。熱すぎないこと）', how: '硫黄が酸素と結びつき、二酸化硫黄になって抜ける' },
  tin: { icon: '🤍', text: 'スズ石＋炭、空気をしぼる → スズ（だいだい色の火から）', how: 'SnO₂ ＋ 2CO → Sn ＋ 2CO₂' },
  bronze: { icon: '🟫', text: '銅5〜12にスズ1、るつぼ → 青銅（だいだい色の火から）', how: '大きさの違うスズの原子が入り、銅の結晶がずれにくくなる' },
  lead: { icon: '◼️', text: '方鉛鉱、空気をたっぷり → 鉛（赤い火。熱すぎないこと）', how: '一部が酸化鉛になり、残りの方鉛鉱と反応して、鉛と二酸化硫黄になる' },
  silver: { icon: '🥈', text: '鉛4か銀鉱石、空気をたっぷり → 銀（だいだい色の火から）', how: '鉛は酸化して流れ去り、酸化しない銀が残る（灰吹き法）' },
  gold: { icon: '🟨', text: '砂金か、金をふくむ石英 → 金（だいだい色の火から）', how: '金は酸素と結びつかない。とかすと、重いので底にたまる' },
  brass: { icon: '🟡', text: '銅＋亜鉛鉱石＋炭、るつぼ → 黄銅（だいだい色の火から）', how: '気体になった亜鉛が、ふたの中で銅にしみこむ' },
  iron: { icon: '🧽', text: '鉄の鉱石＋炭たっぷり、空気をしぼる → 鉄のかたまり（1150℃から）', how: 'Fe₂O₃ ＋ 3CO → 2Fe ＋ 3CO₂。鉄はとけず、かすだけがとけて流れる' },
  wrought: { icon: '⬜', text: '鉄のかたまりを、熱いうちに金床でたたく → 錬鉄', how: 'とけたかすがしぼり出され、鉄どうしがくっつく' },
  cast: { icon: '🖤', text: '鉄の鉱石＋同じ数の炭、白い火 → 鋳鉄', how: '炭素がたくさんしみこむと、鉄のとける温度が1538℃から1150℃くらいに下がる' },
  fine: { icon: '♻️', text: '鋳鉄、空気をたっぷり → 錬鉄（黄色い火から）', how: '多すぎる炭素が、酸素と結びついて抜ける' },
  steel: { icon: '⬛', text: '鉄＋炭、るつぼ、空気をしぼる → 鋼（だいだい色の火から）', how: '炭素が、鉄の表面からゆっくりしみこむ' },
  quench: { icon: '🔳', text: '鋼を熱して、水に入れる → 焼き入れした鋼', how: '急に冷えると、炭素が逃げられず、結晶がゆがんで、とてもかたくなる' }
};
/** 焼いた結果。うまくいかなければ、入れた物はそのまま残る（燃料だけ減る） */
export function smelt(mix: Record<string, number>, s: Setup): Result {
  const m = Object.fromEntries(Object.entries(mix).filter(([, n]) => n > 0)), k = Object.keys(m), n = (i: string) => m[i] ?? 0, load = Object.values(m).reduce((a, x) => a + x, 0), heat = heatOf(s, load), shut = s.vent === 'shut', half = Math.floor;
  const stay = (text: string): Result => ({ out: { ...m }, key: null, text }), cold = (need: number) => stay(need - heat < 160 ? '少し赤くなりました。あと少し熱い火なら、変わりそうです' : 'びくともしません。もっとずっと熱い火がいりそうです'), done = (key: string, out: Record<string, number>, text: string): Result => ({ out: Object.fromEntries(Object.entries(out).filter(([, x]) => x > 0)), key, text, how: BOOK[key].how });
  const only = (...l: string[]) => k.length > 0 && k.every(i => l.includes(i)), any = (...l: string[]) => l.some(i => n(i) > 0), odd = (i: string, by: number) => ({ [i]: n(i) % by });
  /** 鉱石から酸素をうばう力。まぜた炭と、しぼった空気の中の燃料の炭から */
  const c = n('charcoal') + n('coke'), co = !shut ? 0 : c + (s.pot ? 0 : CLEAN.has(s.fuel) ? s.n : s.fuel === 'coal' ? s.n * 0.8 : s.n * 0.35);
  if (!k.length) return stay('何も入っていません');
  if (k.every(i => TREE[i])) { if (heat < 450) return cold(450); const v = k.reduce((a, i) => a + TREE[i] * m[i], 0); if (!shut) return done('ash', { ash: Math.max(1, half(v / 2)) }, '木は燃えつきて、灰になりました'); return v >= 1 ? done('charcoal', { charcoal: half(v) }, '木がむし焼きになり、炭ができました') : stay('木が少なすぎます。もう少し入れましょう'); }
  if (only('coal')) return !shut ? stay('石炭が燃えだしそうなので、取り出しました。空気をしぼると、変わるかもしれません') : heat < 900 ? cold(900) : n('coal') < 2 ? stay('石炭が少なすぎます') : done('coke', { coke: half(n('coal') * 0.75) }, '石炭がむし焼きになり、軽くてかたいコークスになりました');
  if (only('clay')) return heat < 800 ? cold(800) : done('brick', { brick: n('clay') * 2 }, '粘土が焼きかたまり、れんがになりました');
  if (only('raw_ware', 'raw_jar')) return heat < 780 ? cold(780) : done('ware', { ware: n('raw_ware'), jar: n('raw_jar') }, '生地が焼きかたまり、水のもれない器になりました');
  if (only('sand', 'quartz')) return stay('砂や石英だけでは、1700℃くらいまでとけません。とけやすくする物を、混ぜてみましょう');
  if (only('sand', 'quartz', 'ash', 'limestone', 'quicklime') && n('ash') && any('sand', 'quartz')) { const g = n('sand') + n('quartz'); return n('ash') * 4 < g ? stay('一部だけがとけました。灰が足りないようです') : g < 2 ? stay('砂が少なすぎます') : heat < 1180 ? cold(1180) : done('glass', { glass: half(g / 2), sand: n('sand') % 2 && g % 2 ? 1 : 0 }, '砂と灰がとけ合い、ガラスになりました'); }
  if (only('limestone')) return heat < 900 ? cold(900) : done('lime', { quicklime: n('limestone') }, '石灰石から二酸化炭素が抜け、生石灰になりました');
  if (only('native_copper')) return heat < 1090 ? cold(1090) : done('copper', { copper_bar: n('native_copper') }, '自然銅がとけて、かたまりになりました');
  // 銅の硫化物：先に焼いて、硫黄を抜く
  if (any('copper_sulfide')) { if (!only('copper_sulfide')) return stay('黄銅鉱の硫黄がじゃまをして、うまくとけ合いません。先に、黄銅鉱だけを焼いてみましょう'); return shut ? stay('とけて固まりましたが、硫黄が残って、もろいままです。空気をたっぷり入れると、硫黄が抜けそうです') : heat < 600 ? cold(600) : heat > 1000 ? stay('熱すぎて、硫黄が抜ける前にとけてしまいました。もう少しおだやかな火にしましょう') : done('roast', { roasted_copper: n('copper_sulfide') }, 'つんとするにおいのガスが出て、鉱石が黒っぽくなりました。硫黄が抜けたようです'); }
  // 黄銅
  if (any('zinc_ore')) {
    if (only('zinc_ore', 'charcoal', 'coke')) return heat < 900 || !shut ? stay('変わりませんでした。亜鉛は、開いた炉ではつかまえにくい金属です') : stay('白い煙が上がりました。亜鉛は907℃で気体になり、逃げてしまいます。銅といっしょに、ふたをした入れ物で焼くと、つかまえられるかもしれません');
    if (only('zinc_ore', 'copper_bar', 'charcoal', 'coke') && n('copper_bar')) return !s.pot ? stay('白い煙が逃げていきました。ふたのできる入れ物がいります') : !shut || !c ? stay('亜鉛が、鉱石からはなれません。るつぼの中に、炭も入れて、空気をしぼりましょう') : heat < 920 ? cold(920) : n('zinc_ore') * 3 < n('copper_bar') ? stay('少しだけ黄色くなりました。亜鉛鉱石が足りないようです') : done('brass', { copper_bar: 0, brass_bar: n('copper_bar') + half(Math.min(n('zinc_ore'), n('copper_bar')) / 3), charcoal: 0 }, '赤い銅が、金色の黄銅に変わりました');
  }
  // 金（砂金・砂スズ、金をふくむ石英）
  if (only('placer_ore', 'charcoal', 'coke') && n('placer_ore')) { const a = n('placer_ore'); if (heat < 1070) return cold(1070); if (a < 2) return stay('粒が少なすぎて、集まりません'); const sn = co >= 1 ? half(a / 4) : 0; return done('gold', { gold_bar: half(a / 2), tin_bar: sn, placer_ore: a % 2 }, sn ? '重い金が底にたまり、スズも少し取れました' : '重い粒がとけて、金が底にたまりました'); }
  if (only('gold_ore')) return heat < 1070 ? cold(1070) : n('gold_ore') < 2 ? stay('金が少なすぎて、集まりません') : done('gold', { gold_bar: half(n('gold_ore') / 2), ...odd('gold_ore', 2) }, '石英の中の金がとけて、底にたまりました');
  // 銅・青銅
  const cuOre = n('copper_ore') + n('roasted_copper'), cu = n('copper_bar') + n('native_copper') + half(cuOre / 2), sn = n('tin_bar') + half(n('tin_ore') / 2) + half(n('placer_ore') / 2);
  if (only('copper_ore', 'roasted_copper', 'copper_bar', 'native_copper', 'tin_bar', 'tin_ore', 'placer_ore', 'charcoal', 'coke') && (cuOre || cu || sn || n('tin_ore'))) {
    const ore = cuOre + n('tin_ore'), tinny = any('tin_bar', 'tin_ore', 'placer_ore'), coppery = cuOre + n('copper_bar') + n('native_copper') > 0;
    if (ore && !shut) return stay(cuOre ? '黒くなっただけでした。空気が多くて、銅が酸素とくっついたままです' : '変わりませんでした。空気が多くて、スズが酸素とくっついたままです');
    if (ore && co < Math.max(1, ore / 4)) return stay('少しだけ、金属の粒が見えました。酸素をうばう炭が、足りないようです');
    if (!tinny) { if (!cuOre) return heat < 1090 ? cold(1090) : stay('銅がとけて、また固まりました'); return heat < 1090 ? cold(1090) : cuOre < 2 ? stay('鉱石が少なすぎて、銅が集まりません') : done('copper', { copper_bar: half(cuOre / 2) + n('copper_bar') + n('native_copper'), copper_ore: cuOre % 2 && n('copper_ore') ? 1 : 0, roasted_copper: cuOre % 2 && !n('copper_ore') ? 1 : 0 }, '石の中から、赤い銅が流れ出ました'); }
    if (!coppery) { if (!n('tin_ore')) return heat < 240 ? cold(240) : stay('スズがとけて、また固まりました'); return heat < 1000 ? cold(1000) : n('tin_ore') < 2 ? stay('鉱石が少なすぎて、スズが集まりません') : done('tin', { tin_bar: half(n('tin_ore') / 2) + n('tin_bar'), ...odd('tin_ore', 2) }, '白いスズが、とけて流れ出ました'); }
    if (!cu || !sn) return stay('鉱石が少なすぎて、金属が集まりません'); if (heat < 1050) return cold(1050); if (!s.pot) return stay('とけた金属が、炭のすき間へ流れて、混ざりませんでした。とけた物をためる入れ物がいります'); const r = cu / sn;
    return r < 5 ? stay('銀色でかたい物ができましたが、軽くたたくと割れました。スズが多すぎるようです') : r > 12 ? stay('少しだけ色が変わりました。スズが足りないようです') : done('bronze', { bronze_bar: cu + sn }, '2つがとけ合い、銅よりかたい青銅になりました');
  }
  // 鉛と銀
  if (any('lead_ore')) return !only('lead_ore') ? stay('方鉛鉱の硫黄がじゃまをして、うまくいきません。方鉛鉱だけで試しましょう') : shut ? stay('硫黄がはなれません。空気をたっぷり入れると、抜けそうです') : heat < 700 ? cold(700) : heat > 1000 ? stay('熱すぎて、煙になって逃げてしまいそうです。もう少しおだやかな火にしましょう') : n('lead_ore') < 3 ? stay('鉱石が少なすぎます') : done('lead', { lead_bar: half(n('lead_ore') / 3) * 2, ...odd('lead_ore', 3) }, 'つんとするガスが抜け、とけた鉛がたまりました');
  if (only('lead_bar', 'silver_ore')) { const a = half(n('lead_bar') / 4), b = half(n('silver_ore') / 2); return n('silver_ore') || a ? shut ? stay('とけましたが、銀と鉛が混ざったままです。空気をたっぷり入れると、分かれるかもしれません') : heat < 970 ? cold(970) : !(a + b) ? stay('少なすぎて、銀が集まりません') : done('silver', { silver_bar: a + b, lead_bar: n('lead_bar') % 4, silver_ore: n('silver_ore') % 2 }, a ? '鉛が酸化して炉の底にしみこみ、銀の粒が残りました' : '硫黄が抜けて、白い銀が残りました') : stay('鉛がとけて、また固まりました'); }
  // 鉄・鋼・鋳鉄
  const ore = n('iron_sand') + n('iron_ore') + n('bog_iron'), left = () => { let q = ore % 2; return Object.fromEntries(['iron_sand', 'iron_ore', 'bog_iron'].map(i => { const x = Math.min(q, n(i)); q -= x; return [i, x]; })); };
  if (ore && only('iron_sand', 'iron_ore', 'bog_iron', 'charcoal', 'coke', 'limestone', 'sand', 'quartz')) {
    if (!shut) return stay('赤黒くなっただけでした。空気が多くて、鉄が酸素とくっついたままです'); if (s.fuel === 'coal') return stay('鉄はできましたが、石炭の硫黄が入り、たたくと割れてしまいました。別の燃料がよさそうです'); if (WOODY.has(s.fuel) && c < ore / 2) return stay('薪の火では、酸素をうばう力が足りません。炭がいりそうです');
    if (heat < 1000) return cold(1150); if (heat < 1150) return stay('鉱石の一部が、鉄に変わりかけています。かすをとかすには、あと少し熱い火がいりそうです'); if (co < ore * 0.75) return stay('鉄の粒が、少しだけ見えました。酸素をうばう炭が、足りないようです'); if (ore < 2) return stay('鉱石が少なすぎて、集まりません');
    return heat >= 1400 && co >= ore * 1.25 ? done('cast', { cast_iron: half(ore / 2), ...left() }, '鉄がとけて流れ出ました。炭素の多い鋳鉄です') : done('iron', { iron_bloom: half(ore / 2), ...left() }, 'かすが流れ、穴だらけの鉄のかたまりができました。とけてはいません');
  }
  if (only('iron_bar', 'steel_bar', 'cast_iron', 'charcoal', 'coke') && n('cast_iron') && !n('steel_bar')) { if (n('iron_bar')) return heat < 1430 ? cold(1430) : !s.pot ? stay('とけた鉄をためる、るつぼがいります') : done('steel', { steel_bar: n('iron_bar') + n('cast_iron') }, '鋳鉄の炭素が鉄に分けられ、鋼になりました'); if (c) return stay('変わりませんでした'); return shut ? stay('とけて、また固まりました') : heat < 1180 ? cold(1180) : done('fine', { iron_bar: Math.max(1, half(n('cast_iron') * 0.9)) }, '火花が散り、炭素が抜けて、たたける鉄になりました'); }
  if (only('iron_bar', 'charcoal', 'coke') && n('iron_bar')) { if (!c) return stay('赤く熱くなりましたが、とけません。鉄がとけるのは1538℃です'); return !shut || !s.pot ? stay('表面がさびただけでした。炭でつつんで、ふたをした入れ物に入れてみましょう') : heat < 900 ? cold(900) : c * 2 < n('iron_bar') ? stay('炭が足りないようです') : done('steel', { steel_bar: n('iron_bar') }, '炭素がしみこみ、かたい鋼になりました'); }
  if (only('iron_bloom', 'charcoal', 'coke')) return stay('赤く熱くなりました。このかたまりは、金床の上でたたくとよさそうです');
  // 今の炉では取り出せない物
  if (any('nickel_ore')) return stay('色が変わっただけでした。ニッケルを取り出すには、1500℃くらいの、もっと大きな炉がいります');
  if (any('chrome_ore')) return stay('びくともしません。クロムは酸素と強く結びついているので、電気の炉がいります'); if (any('bauxite')) return stay('かたく焼けただけでした。アルミニウムを取り出すには、とかして電気を流す必要があります'); if (any('lithium_ore')) return stay('白くふくらんだだけでした。リチウムを取り出すには、電気がいります');
  if (only('sulfur')) return stay('青い火で燃えだしたので、取り出しました'); if (only('bitumen')) return stay('やわらかくなり、よくねばります。熱いうちなら、物をくっつけられそうです');
  return stay(k.length === 1 ? '熱くなっただけで、変わりませんでした' : 'いろいろ混ざって、うまくとけ合いませんでした。入れる物をしぼってみましょう');
}
/** 炉に入れて試せる物 */
export const TRY = ['raw_ware', 'raw_jar', 'log', 'log_short', 'branch', 'dry_branch', 'clay', 'sand', 'native_copper', 'copper_ore', 'copper_sulfide', 'roasted_copper', 'tin_ore', 'placer_ore', 'zinc_ore', 'lead_ore', 'silver_ore', 'gold_ore', 'iron_ore', 'bog_iron', 'iron_sand', 'copper_bar', 'tin_bar', 'lead_bar', 'iron_bar', 'cast_iron', 'iron_bloom', 'charcoal', 'coke', 'coal', 'ash', 'quartz', 'limestone', 'nickel_ore', 'chrome_ore', 'bauxite', 'lithium_ore', 'sulfur', 'bitumen', 'stone', 'flint', 'bone', 'rock_salt', 'soil'];

/** 手もと → 近くの物置の順に取る。足りなければ null */
export function draw(items: Record<string, number>, boxes: Map<number, Record<string, number>>, need: Record<string, number>): boolean { const all = pooled(items, [...boxes].map(([id, x]) => ({ id, items: x }))); if (Object.entries(need).some(([i, n]) => (all[i] ?? 0) < n)) return false; for (const [i, k] of Object.entries(need)) { let n = k; for (const b of [items, ...boxes.values()]) { const t = Math.min(n, b[i] ?? 0); if (t > 0) { b[i] -= t; if (!b[i]) delete b[i]; n -= t; } } } return true; }
/** 炉で焼く。材料と燃料を取るのと、できた物を受け取るのは、1回の書き込み。持っていない道具は選べない */
export async function fire(camp: Camp, id: number, mix: Record<string, number>, s: Omit<Setup, 'brick'>, boxes: number[], wind = false): Promise<(Result & { heat: number }) | null> {
  let r: (Result & { heat: number }) | null = null, rest = new Map<number, Record<string, number>>(); const load = Object.values(mix).reduce((a, x) => a + x, 0); if (load < 1 || load > ROOM || s.n < 1 || !FUELS[s.fuel]) return null;
  const ok = await camp.op(h0 => {
    const h = h0 as unknown as Hands, f = camp.houses.find(x => x.id === id && x.kind === 'furnace'); if (!f) return false; rest = boxed(camp, boxes); const pool = pooled(h.items, [...rest].map(([k, items]) => ({ id: k, items }))), blow = AIRS[s.air].item; if (wind) pool[WIND] = 1; if ((blow && !(pool[blow] > 0)) || (s.pot && !(pool.crucible > 0))) return false;
    const need = { ...mix }, set = { ...s, brick: !!f.stage }; need[s.fuel] = (need[s.fuel] ?? 0) + s.n; if (!draw(h.items, rest, need)) return false; r = { ...smelt(mix, set), heat: heatOf(set, load) }; for (const [i, k] of Object.entries(r.out)) h.items[i] = (h.items[i] ?? 0) + k; if (r.key) learn(h, r.key); return true;
  }, (_, __, p) => putBack(p, rest)); return ok ? r : null;
}
/** れんがの炉に作り変えるのに要る数 */ export const BRICKS = 8;
export async function lineBricks(camp: Camp, id: number, boxes: number[]): Promise<boolean> { let rest = new Map<number, Record<string, number>>(); return camp.op(h => { const f = camp.houses.find(x => x.id === id && x.kind === 'furnace'); if (!f || f.stage) return false; rest = new Map(camp.houses.filter(b => boxes.includes(b.id)).map(b => [b.id, { ...b.items }])); return draw(h.items, rest, { brick: BRICKS }); }, (_, __, p) => { for (const b of p) { const x = rest.get(b.id); if (x) b.items = { ...x }; if (b.id === id) b.stage = 1; } }); }

// ---------- 金床でたたく ----------
export interface Beat { key: 'cold' | 'wrought' | 'quench'; name: string; icon: string; from: string; /** ほかに要る物 */ need: Record<string, number>; to: string; back?: Record<string, number>; note: string; hot: boolean }
export const BEATS: Beat[] = [
  { key: 'cold', name: '自然銅をたたいてのばす', icon: '🔨', from: 'native_copper', need: {}, to: 'copper_bar', note: '火はいりません', hot: false },
  { key: 'wrought', name: '鉄のかたまりをきたえる', icon: '⚒️', from: 'iron_bloom', need: { charcoal: 1 }, to: 'iron_bar', note: '熱してたたき、かすをしぼり出します。かたいハンマーほど、たくさん取れます', hot: true },
  { key: 'quench', name: '鋼を焼き入れする', icon: '💧', from: 'steel_bar', need: { charcoal: 1, water_bark: 1 }, to: 'hard_steel', back: { bark_container: 1 }, note: '赤く熱して、水に入れます', hot: true }
];
/** たたいて取れる数。自然銅と焼き入れは減らない。鉄のかたまりは、かすの分だけ減る */
export const beaten = (b: Beat, n: number, skill: number) => b.key === 'wrought' ? Math.max(1, Math.floor(n * (0.3 + 0.7 * skill))) : n;
export async function beat(camp: Camp, b: Beat, n: number, boxes: number[]): Promise<Result | null> {
  let r: Result | null = null, rest = new Map<number, Record<string, number>>(); if (n < 1 || n > ROOM) return null; const known = b.key;
  const ok = await camp.op(h0 => { const h = h0 as unknown as Hands; rest = boxed(camp, boxes); const pool = pooled(h.items, [...rest].map(([id, items]) => ({ id, items }))), t = hammerIn(pool); if (!t || !(anvilIn(pool) || camp.houses.some(o => o.kind === 'anvil' && boxes.includes(o.id)))) return false; const need = { ...b.need, [b.from]: n }; if (!draw(h.items, rest, need)) return false; const got = beaten(b, n, t.skill); h.items[b.to] = (h.items[b.to] ?? 0) + got; for (const [i, k] of Object.entries(b.back ?? {})) h.items[i] = (h.items[i] ?? 0) + k; learn(h, known); r = { out: { [b.to]: got }, key: b.key, text: { cold: '自然銅がのびて、銅の板になりました', wrought: 'かすが飛び散り、ひとつの鉄にまとまりました', quench: 'じゅっと音がして、とてもかたい鋼になりました' }[b.key], how: BOOK[b.key].how }; return true; }, (_, __, p) => putBack(p, rest));
  return ok ? r : null;
}
const learn = (h: Hands, key: string) => { const c = h.craft ?? { names: {}, known: [] }; if (!c.known.includes(key)) h.craft = { ...c, known: [...c.known, key].slice(-60) }; };
const boxed = (camp: Camp, boxes: number[]) => new Map(camp.houses.filter(b => boxes.includes(b.id)).map(b => [b.id, { ...b.items } as Record<string, number>])), putBack = (p: { id: number; items?: Record<string, number> }[], rest: Map<number, Record<string, number>>) => { for (const b of p) { const x = rest.get(b.id); if (x) b.items = { ...x }; } };
/** できた物から、図鑑に残す番号：素材と、その元素 */
export const atlasOf = (r: Result): string[] => !r.key ? [] : [...new Set(Object.keys(r.out).flatMap(i => { const m = MATTER[i]; return !m ? ITEMS[i]?.atlasId ? [ITEMS[i].atlasId] : [] : [m.atlas, ...(m.kind === 'metal' || m.kind === 'alloy' ? m.els.flatMap(e => elemOf.get(e)?.id ?? []) : [])]; }))];
