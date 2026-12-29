// 炉：入れた物と火の熱さから、できる物が決まる（画面を使わない）。温度の目安は実際の物の性質に合わせ、割合と数はゲームの決まり
import type { Camp } from './camp';
import { pooled } from './craft';

/** 炉に入れられる数 */ export const ROOM = 8;
export const FUELS: Record<string, number> = { dry_branch: 720, log_short: 860, charcoal: 1120 };
/** 火の熱さ [℃]。燃料が少ないと上がらない */
export function heatOf(fuel: string, n: number, load: number, o: { brick: boolean; bellows: boolean }): number { const full = Math.max(1, Math.ceil(load / 3)); return n <= 0 || !FUELS[fuel] ? 0 : Math.round((FUELS[fuel] + (o.brick ? 150 : 0) + (o.bellows ? 210 : 0)) * Math.min(1, 0.6 + 0.4 * n / full)); }
export const flame = (c: number) => c < 600 ? '暗い火' : c < 900 ? '赤い火' : c < 1150 ? 'だいだい色の火' : c < 1350 ? '黄色い火' : '白い火';
const TREE: Record<string, number> = { log: 4, log_short: 2, branch: 0.5, dry_branch: 0.5 };
export interface Result { out: Record<string, number>; /** 分かったことの番号 */ key: string | null; text: string }
export const BOOK: Record<string, { icon: string; text: string }> = { charcoal: { icon: '⚫', text: '木だけ → 炭' }, brick: { icon: '🧱', text: '粘土だけ → れんが（赤い火から）' }, glass: { icon: '🔷', text: '砂だけ → ガラス（黄色い火から）' }, copper: { icon: '🟧', text: '銅鉱石 → 銅（だいだい色の火から）' }, bronze: { icon: '🟫', text: '銅3〜9に、砂金・砂スズ1 → 青銅（だいだい色の火から）' }, gold: { icon: '🟨', text: '砂金・砂スズだけ → 金（だいだい色の火から）' }, iron: { icon: '⬜', text: '砂鉄 → 鉄（黄色い火から）' }, steel: { icon: '⬛', text: '鉄か砂鉄に炭を混ぜる → 鋼（白い火）' } };
/** この地球には、科学計算の結果として銅の鉱床が無い。手に入るまでは、画面に出さない */
export const RARE = new Set(['copper', 'bronze']);
/** 焼いた結果。何も起きなければ、入れた物はそのまま残る（燃料だけ減る） */
export function smelt(mix: Record<string, number>, heat: number): Result {
  const m = Object.fromEntries(Object.entries(mix).filter(([, n]) => n > 0)), k = Object.keys(m), only = (...l: string[]) => k.length > 0 && k.every(i => l.includes(i)), n = (i: string) => m[i] ?? 0, stay = (text: string): Result => ({ out: { ...m }, key: null, text }), cold = (need: number) => stay(need - heat < 160 ? '少し赤くなりました。あと少し熱い火なら、変わりそうです' : 'びくともしません。もっとずっと熱い火がいりそうです');
  if (!k.length) return stay('何も入っていません'); if (k.every(i => TREE[i])) { if (heat < 500) return cold(500); const c = Math.floor(k.reduce((a, i) => a + TREE[i] * m[i], 0)); return c ? { out: { charcoal: c }, key: 'charcoal', text: '木がむし焼きになり、炭ができました' } : stay('木が少なすぎて、燃えつきそうです。もう少し入れましょう'); }
  if (only('clay')) return heat < 800 ? cold(800) : { out: { brick: n('clay') * 2 }, key: 'brick', text: '粘土が焼きかたまり、れんがになりました' };
  if (only('sand')) return n('sand') < 2 ? stay('砂が少なすぎます') : heat < 1200 ? cold(1200) : { out: { glass: Math.floor(n('sand') / 2), ...(n('sand') % 2 && { sand: 1 }) }, key: 'glass', text: '砂がとけて、すきとおったガラスになりました' };
  if (only('placer_ore')) return heat < 1070 ? cold(1070) : n('placer_ore') < 2 ? stay('粒が少なすぎて、集まりません') : { out: { gold_bar: Math.floor(n('placer_ore') / 2), ...(n('placer_ore') % 2 && { placer_ore: 1 }) }, key: 'gold', text: '重い粒がとけて、金が底にたまりました' };
  if (only('copper_ore', 'copper_bar', 'placer_ore')) { const cu = n('copper_ore') + n('copper_bar'), sn = n('placer_ore'); if (heat < 1090) return cold(1090); if (!sn) return n('copper_ore') ? { out: { copper_bar: cu }, key: 'copper', text: '石の中から、赤い銅が流れ出ました' } : stay('銅がとけて、また固まりました'); const r = cu / sn; return r >= 3 && r <= 9 ? { out: { bronze_bar: cu + sn }, key: 'bronze', text: '2つがとけ合い、銅よりかたい青銅になりました' } : stay(r < 3 ? '混ざりましたが、もろくてくずれました。粒が多すぎるようです' : 'ほとんど銅のままです。粒が少なすぎるようです'); }
  if (only('iron_sand', 'iron_bar', 'charcoal') && (n('iron_sand') || n('iron_bar'))) { const fe = Math.floor(n('iron_sand') / 2) + n('iron_bar'), rest: Record<string, number> = n('iron_sand') % 2 ? { iron_sand: 1 } : {}, c = n('charcoal'); if (!fe) return stay('砂鉄が少なすぎて、集まりません'); if (c) return heat < 1400 ? heat >= 1250 && n('iron_sand') > 1 ? stay('鉄はとれそうですが、炭がしみこむには、もっと熱い白い火がいりそうです') : cold(1400) : c * 2 < fe ? stay('炭が少なくて、かたくなりません') : { out: { steel_bar: fe, ...rest }, key: 'steel', text: '炭が鉄にしみこみ、かたい鋼になりました' }; return heat < 1250 ? cold(1250) : n('iron_sand') > 1 ? { out: { iron_bar: fe, ...rest }, key: 'iron', text: '黒い砂から、鉄のかたまりができました' } : stay('鉄が真っ赤になりました。何かを混ぜると、変わるかもしれません'); }
  return stay(only('stone', 'bone', 'flint', 'rock_salt', 'bauxite', 'soil') ? '熱くなっただけで、変わりませんでした' : 'いろいろ混ざって、うまくとけ合いませんでした。入れる物をしぼってみましょう');
}
/** 炉に入れて試せる物 */
export const TRY = ['log', 'log_short', 'branch', 'dry_branch', 'clay', 'sand', 'copper_ore', 'placer_ore', 'iron_sand', 'copper_bar', 'iron_bar', 'charcoal', 'stone', 'flint', 'bone', 'rock_salt', 'bauxite', 'soil'];
/** 手もと → 近くの物置の順に取る。足りなければ null */
export function draw(items: Record<string, number>, boxes: Map<number, Record<string, number>>, need: Record<string, number>): boolean { const all = pooled(items, [...boxes].map(([id, x]) => ({ id, items: x }))); if (Object.entries(need).some(([i, n]) => (all[i] ?? 0) < n)) return false; for (const [i, k] of Object.entries(need)) { let n = k; for (const b of [items, ...boxes.values()]) { const t = Math.min(n, b[i] ?? 0); if (t > 0) { b[i] -= t; if (!b[i]) delete b[i]; n -= t; } } } return true; }
/** 炉で焼く。材料と燃料を取るのと、できた物を受け取るのは、1回の書き込み */
export async function fire(camp: Camp, id: number, mix: Record<string, number>, fuel: string, n: number, boxes: number[]): Promise<(Result & { heat: number }) | null> {
  let r: (Result & { heat: number }) | null = null, rest = new Map<number, Record<string, number>>(); const load = Object.values(mix).reduce((a, x) => a + x, 0); if (load < 1 || load > ROOM || n < 1 || !FUELS[fuel]) return null;
  const ok = await camp.op(h => { const f = camp.houses.find(x => x.id === id && x.kind === 'furnace'); if (!f) return false; rest = new Map(camp.houses.filter(b => boxes.includes(b.id)).map(b => [b.id, { ...b.items }])); const pool = pooled(h.items, [...rest].map(([k, items]) => ({ id: k, items }))), need = { ...mix }; need[fuel] = (need[fuel] ?? 0) + n; const heat = heatOf(fuel, n, load, { brick: !!f.stage, bellows: pool.bellows > 0 }); if (!draw(h.items, rest, need)) return false; r = { ...smelt(mix, heat), heat }; for (const [i, k] of Object.entries(r.out)) h.items[i] = (h.items[i] ?? 0) + k; if (r.key) { const c = (h as unknown as { craft?: { names: Record<string, string>; known: string[] } }), o = c.craft ?? { names: {}, known: [] }; if (!o.known.includes(r.key)) c.craft = { ...o, known: [...o.known, r.key] }; } return true; }, (_, __, p) => { for (const b of p) { const x = rest.get(b.id); if (x) b.items = { ...x }; } }); return ok ? r : null;
}
/** れんがの炉に作り変えるのに要る数 */ export const BRICKS = 8;
export async function lineBricks(camp: Camp, id: number, boxes: number[]): Promise<boolean> { let rest = new Map<number, Record<string, number>>(); return camp.op(h => { const f = camp.houses.find(x => x.id === id && x.kind === 'furnace'); if (!f || f.stage) return false; rest = new Map(camp.houses.filter(b => boxes.includes(b.id)).map(b => [b.id, { ...b.items }])); return draw(h.items, rest, { brick: BRICKS }); }, (_, __, p) => { for (const b of p) { const x = rest.get(b.id); if (x) b.items = { ...x }; if (b.id === id) b.stage = 1; } }); }
