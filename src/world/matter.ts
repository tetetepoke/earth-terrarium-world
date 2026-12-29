// 鉱石・金属・合金・元素の一覧。鉱石（混ざり物のある石）、金属（元素をほぼそれだけにした物）、合金（金属を混ぜた物）、元素を分けて持つ（画面を使わない）。
// 番号は data/ids.json で発行した物。図鑑側の確認待ち（docs/SHARED_DATA_SPEC.md §4.4）
import { ITEMS, type ItemDef } from '@et/game/data';
export type MatterKind = 'ore' | 'metal' | 'alloy' | 'made';
export interface Matter { atlas: string; kind: MatterKind; name: string; icon: string; kg: number; /** 化学式。混ざり物は、おもな物 */ formula: string; /** ふくむ元素 */ els: string[]; note: string; source: string; use: string; /** 地面に落ちているかけらの色 */ color?: number }
const lode = 'その鉱脈がある土地で、地面に落ちているかけらを拾うか、掘る';
export const MATTER: Record<string, Matter> = {
  native_copper: { atlas: 'M00015', kind: 'ore', name: '自然銅', icon: '🟠', kg: 1.5, formula: 'Cu', els: ['Cu'], note: '石の中で、はじめから金属になっている銅。やわらかく、たたくと延びる', source: lode, use: '金床の上でたたくと、火を使わずに銅の板になります。とかして固めることもできます', color: 0xc9713d },
  copper_ore: { atlas: 'M00014', kind: 'ore', name: '孔雀石（銅鉱石）', icon: '🟢', kg: 5, formula: 'Cu₂CO₃(OH)₂', els: ['Cu', 'C', 'O', 'H'], note: '銅の鉱床の、地表に近い所が、空気と水で変わってできた緑色の鉱石。銅は、酸素や炭素と結びついている', source: lode, use: '炉で、炭をたっぷり使い、空気をしぼって焼くと、銅が取れます', color: 0x2f9e6e },
  copper_sulfide: { atlas: 'M00016', kind: 'ore', name: '黄銅鉱', icon: '🟡', kg: 5, formula: 'CuFeS₂', els: ['Cu', 'Fe', 'S'], note: '金色に光るが、金ではない。銅・鉄・硫黄が結びついた鉱石で、銅の鉱床の深い所に多い', source: '銅の鉱脈を、深く掘る', use: 'まず空気を入れて、ほどほどの火で焼き、硫黄を抜きます。そのあと、炭で銅にします', color: 0xc9a63a },
  tin_ore: { atlas: 'M00017', kind: 'ore', name: 'スズ石', icon: '🟤', kg: 4, formula: 'SnO₂', els: ['Sn', 'O'], note: '黒や茶色の、重くてかたい鉱石。大陸どうしがぶつかった土地の、花こう岩のまわりにできる', source: lode, use: '炭と焼くとスズになります。銅に少し混ぜると、青銅ができます', color: 0x4a3626 },
  zinc_ore: { atlas: 'M00018', kind: 'ore', name: '閃亜鉛鉱（亜鉛鉱石）', icon: '🟫', kg: 4, formula: 'ZnS', els: ['Zn', 'S'], note: '亜鉛と硫黄の鉱石。亜鉛は907℃で気体になるので、開いた炉では逃げてしまう', source: lode, use: '銅・炭といっしょに、ふたをしたるつぼで焼くと、黄銅（真ちゅう）ができます', color: 0x7d5a3a },
  lead_ore: { atlas: 'M00019', kind: 'ore', name: '方鉛鉱（鉛鉱石）', icon: '◼️', kg: 6, formula: 'PbS', els: ['Pb', 'S', 'Ag'], note: 'さいころの形に割れる、銀色で重い鉱石。銀を少しふくむことが多い', source: lode, use: '空気を入れて、ほどほどの火で焼くと、鉛が取れます。鉛の粉や煙は、本当は体に毒です', color: 0x6d7480 },
  silver_ore: { atlas: 'M00020', kind: 'ore', name: '輝銀鉱（銀鉱石）', icon: '🩶', kg: 4, formula: 'Ag₂S', els: ['Ag', 'S'], note: '銀と硫黄の鉱石。火山の浅い所の、熱い水の通り道にできる', source: lode, use: '空気を入れて、熱い火で焼くと、銀が取れます', color: 0x8d949e },
  gold_ore: { atlas: 'M00021', kind: 'ore', name: '金をふくむ石英', icon: '🟨', kg: 4, formula: 'Au ＋ SiO₂', els: ['Au', 'Si', 'O'], note: '白い石英の中に、金の粒や筋が入っている。金は、ほかの物と結びつきにくく、金属のまま見つかる', source: lode, use: '熱い火でとかすと、重い金が底にたまります', color: 0xe3c35a },
  iron_ore: { atlas: 'M00022', kind: 'ore', name: '赤鉄鉱・磁鉄鉱（鉄鉱石）', icon: '🟥', kg: 6, formula: 'Fe₂O₃・Fe₃O₄', els: ['Fe', 'O'], note: '鉄と酸素が結びついた、重い鉱石。古い大陸の縞状鉄鉱層や、花こう岩のまわりに多い', source: lode, use: '炭をたっぷり使い、空気を送って焼くと、鉄のかたまりになります', color: 0x7e2f2a },
  bog_iron: { atlas: 'M00023', kind: 'ore', name: '褐鉄鉱（沼鉄鉱）', icon: '🟧', kg: 4, formula: 'FeO(OH)', els: ['Fe', 'O', 'H'], note: '地下水にとけた鉄が、湿った土の中で、空気や細菌のはたらきで固まった物。掘りやすく、昔の人が鉄づくりに使った', source: '雨の多い平らな土地の、浅い所を掘る', use: '炭をたっぷり使い、空気を送って焼くと、鉄のかたまりになります', color: 0xb0672a },
  nickel_ore: { atlas: 'M00024', kind: 'ore', name: 'ニッケル鉱石（赤土）', icon: '🫒', kg: 5, formula: '(Ni,Mg)₃Si₂O₅(OH)₄ など', els: ['Ni', 'Mg', 'Si', 'O'], note: 'マントルの岩が、暑くて雨の多い土地で風化した土。ニッケルを1〜2%ふくむ', source: lode, use: 'ニッケルを取り出すには、約1500℃より熱い炉か、電気がいります。今の炉では取り出せません', color: 0x7d8a4a },
  chrome_ore: { atlas: 'M00025', kind: 'ore', name: 'クロム鉄鉱', icon: '⚫', kg: 6, formula: 'FeCr₂O₄', els: ['Cr', 'Fe', 'O'], note: '黒くて重い、とても熱に強い鉱石。クロムは、さびにくい鋼（ステンレス）のもとになる', source: lode, use: 'クロムを取り出すには、電気炉がいります。今の炉では取り出せません', color: 0x2c2a30 },
  coal: { atlas: 'M00026', kind: 'ore', name: '石炭', icon: '🖤', kg: 3, formula: 'C（おもに）', els: ['C', 'H', 'S'], note: '大昔の湿地の植物が、うまって固まった燃える石。硫黄をふくみ、そのまま鉄に使うと、鉄がもろくなる', source: '低くて平らな土地の、石炭層を掘る', use: '炉の燃料になります。空気をしぼって焼くと、硫黄の少ないコークスになります', color: 0x1d1c20 },
  bitumen: { atlas: 'M00027', kind: 'ore', name: '天然アスファルト', icon: '🛢️', kg: 3, formula: '炭化水素', els: ['C', 'H'], note: '石油が地表にしみ出し、軽い成分が飛んで、ねばる黒いかたまりになった物', source: '石油のしみ出しがある、低い土地で拾う', use: '昔から、石の刃を柄につける「のり」に使われました。発明の「留め方」に使えます', color: 0x17151a },
  limestone: { atlas: 'M00028', kind: 'ore', name: '石灰石', icon: '⬜', kg: 5, formula: 'CaCO₃', els: ['Ca', 'C', 'O'], note: '昔の浅い海で、貝やサンゴのからが積もってできた岩', source: lode, use: '900℃くらいで焼くと、生石灰になります', color: 0xd9d4c2 },
  quartz: { atlas: 'M00029', kind: 'ore', name: '石英', icon: '🤍', kg: 3, formula: 'SiO₂', els: ['Si', 'O'], note: 'かたくて、すきとおった結晶。砂の多くは、石英の粒でできている', source: lode, use: '発明の素材になります。植物の灰と焼くと、ガラスになります', color: 0xf1f1f5 },
  sulfur: { atlas: 'M00030', kind: 'ore', name: '硫黄', icon: '💛', kg: 2, formula: 'S', els: ['S'], note: '火山のガスが冷えてできた、黄色い結晶。115℃くらいでとけ、青い火で燃える', source: '火山や、大地の裂け目のある土地で拾う', use: '今は、図鑑に残すだけです。使い道は、これから足します', color: 0xead94a },
  lithium_ore: { atlas: 'M00031', kind: 'ore', name: 'リチア輝石（リチウム鉱石）', icon: '🩷', kg: 4, formula: 'LiAlSi₂O₆', els: ['Li', 'Al', 'Si', 'O'], note: '花こう岩のマグマの、最後に残った分からできる、大きな結晶。リチウムは、いちばん軽い金属', source: lode, use: 'リチウムを取り出すには、電気がいります。今の炉では取り出せません', color: 0xd9b6cf },
  iron_sand: { atlas: 'M00032', kind: 'ore', name: '砂鉄', icon: '🌑', kg: 1.5, formula: 'Fe₃O₄', els: ['Fe', 'O'], note: '岩からくずれ出た、磁鉄鉱の黒くて重い粒', source: '花こう岩や安山岩の土地で、砂の層を掘る。左下の地名を押すと、足もとの地面が分かる', use: '炭をたっぷり使い、空気を送って焼くと、鉄のかたまりになります' },
  copper_bar: { atlas: 'R00014', kind: 'metal', name: '銅', icon: '🟧', kg: 1.2, formula: 'Cu', els: ['Cu'], note: '赤みのある金属。1085℃でとける。たたくと延び、少しずつかたくなる', source: '自然銅をたたくか、銅の鉱石を炉で焼く', use: '「自由に発明する」で使えます。スズを混ぜると青銅、亜鉛を混ぜると黄銅になります' },
  tin_bar: { atlas: 'R00015', kind: 'metal', name: 'スズ', icon: '🤍', kg: 1, formula: 'Sn', els: ['Sn'], note: '白くてやわらかい金属。232℃の低い温度でとける', source: 'スズ石を、炭と焼く', use: '銅5〜12に対して1混ぜると、かたい青銅になります' },
  lead_bar: { atlas: 'R00016', kind: 'metal', name: '鉛', icon: '🩶', kg: 1.8, formula: 'Pb', els: ['Pb', 'Ag'], note: 'とても重く、やわらかい金属。327℃でとける。中に、銀が少し残っていることがある', source: '方鉛鉱を、空気を入れて焼く', use: '重い槌やおもりになります。4つ集めて、空気を入れて熱い火で焼くと、銀が残ります' },
  silver_bar: { atlas: 'R00017', kind: 'metal', name: '銀', icon: '🥈', kg: 1.4, formula: 'Ag', els: ['Ag'], note: '白く光る金属。962℃でとける', source: '銀の鉱石か、銀をふくむ鉛を、空気を入れて焼く', use: '「自由に発明する」で使えます' },
  gold_bar: { atlas: 'R00018', kind: 'metal', name: '金', icon: '🟨', kg: 2, formula: 'Au', els: ['Au'], note: 'さびない、やわらかくて重い金属。1064℃でとける', source: '砂金や、金をふくむ石英を、熱い火でとかす', use: '「自由に発明する」で使えます。重いので、槌の先に向きます' },
  iron_bloom: { atlas: 'R00019', kind: 'metal', name: '鉄のかたまり（海綿鉄）', icon: '🧽', kg: 2, formula: 'Fe ＋ かす', els: ['Fe'], note: '鉄がとけないまま、かすと混ざって固まった物。穴だらけで、このままでは使えない', source: '鉄の鉱石を、炭をたっぷり使って焼く', use: '金床の上で、熱いうちにたたくと、かすがしぼり出されて鉄になります' },
  iron_bar: { atlas: 'R00020', kind: 'metal', name: '錬鉄（鉄）', icon: '⬜', kg: 1.1, formula: 'Fe（炭素 約0.1%まで）', els: ['Fe'], note: 'たたいて、かすをしぼり出した鉄。ねばり強いが、鋼ほどかたくない', source: '海綿鉄を、金床でたたく', use: '「自由に発明する」で使えます。炭といっしょにるつぼで焼くと、鋼になります' },
  bronze_bar: { atlas: 'R00021', kind: 'alloy', name: '青銅', icon: '🟫', kg: 1.2, formula: 'Cu ＋ Sn 約8〜17%', els: ['Cu', 'Sn'], note: '銅にスズを混ぜた合金。銅よりかたく、低い温度でとけて、型に流しやすい', source: '銅とスズを、るつぼでとかし合わせる', use: '「自由に発明する」で、道具の先・びょうに使えます' },
  brass_bar: { atlas: 'R00022', kind: 'alloy', name: '黄銅（真ちゅう）', icon: '🟡', kg: 1.2, formula: 'Cu ＋ Zn 約10〜30%', els: ['Cu', 'Zn'], note: '銅に亜鉛を混ぜた、金色の合金。さびにくく、細工しやすい', source: '銅・亜鉛鉱石・炭を、ふたをしたるつぼで焼く', use: '「自由に発明する」で使えます' },
  steel_bar: { atlas: 'R00023', kind: 'alloy', name: '鋼', icon: '⬛', kg: 1.1, formula: 'Fe ＋ C 約0.3〜1.5%', els: ['Fe', 'C'], note: '鉄に、少しの炭素がしみこんだ合金。鉄よりかたい', source: '鉄を炭でつつみ、るつぼで焼く', use: '「自由に発明する」で使えます。熱して水に入れると、もっとかたくなります' },
  hard_steel: { atlas: 'R00024', kind: 'alloy', name: '焼き入れした鋼', icon: '🔳', kg: 1.1, formula: 'Fe ＋ C（急に冷やした物）', els: ['Fe', 'C'], note: '赤く熱した鋼を、水で急に冷やした物。結晶のならびが変わり、とてもかたいが、少し欠けやすい', source: '鋼を熱して、水に入れる', use: '「自由に発明する」で、いちばん鋭い刃になります' },
  cast_iron: { atlas: 'R00025', kind: 'alloy', name: '鋳鉄', icon: '🖤', kg: 1.2, formula: 'Fe ＋ C 約2〜4%', els: ['Fe', 'C'], note: '炭素の多い鉄。約1150℃でとけて、型に流せる。かたいが、たたくと割れる', source: '鉄の鉱石を、とても熱い火と、たくさんの炭で焼く', use: '「自由に発明する」で使えます。空気を入れて焼くと、炭素が抜けて錬鉄になります' },
  roasted_copper: { atlas: 'R00026', kind: 'made', name: '焼いた銅鉱石', icon: '🟤', kg: 4, formula: 'CuO ＋ Fe₂O₃', els: ['Cu', 'Fe', 'O'], note: '黄銅鉱を焼いて、硫黄を抜いた物。銅は、酸素と結びついている', source: '黄銅鉱を、空気を入れて、ほどほどの火で焼く', use: '炭をたっぷり使い、空気をしぼって焼くと、銅が取れます' },
  charcoal: { atlas: 'R00027', kind: 'made', name: '炭', icon: '⚫', kg: 0.3, formula: 'C（おもに）', els: ['C'], note: '木をむし焼きにした燃料。木より熱く燃える。燃えかけの炭から出る一酸化炭素が、鉱石から酸素をうばう', source: '炉に木だけを入れ、空気をしぼって焼く', use: '炉の燃料です。鉱石といっしょに入れると、鉱石を金属に変えます' },
  coke: { atlas: 'R00028', kind: 'made', name: 'コークス', icon: '🩶', kg: 2, formula: 'C（おもに）', els: ['C'], note: '石炭をむし焼きにして、硫黄や油を抜いた燃料。炭より熱く、長く燃える', source: '石炭を、空気をしぼって焼く', use: '炉の燃料です。鉄づくりにも使えます' },
  ash: { atlas: 'R00029', kind: 'made', name: '植物の灰', icon: '🌫️', kg: 0.1, formula: 'K₂CO₃・CaCO₃ など', els: ['K', 'Ca', 'C', 'O'], note: '木が燃えたあとに残る粉。カリウムなどが、砂をとけやすくする', source: '炉で、木に空気をたっぷり入れて燃やす', use: '砂や石英と焼くと、ガラスになります' },
  quicklime: { atlas: 'R00030', kind: 'made', name: '生石灰', icon: '◻️', kg: 3, formula: 'CaO', els: ['Ca', 'O'], note: '石灰石から二酸化炭素が抜けた物。水をかけると熱くなる', source: '石灰石を、900℃くらいで焼く', use: '今は、図鑑に残すだけです。しっくいなどの使い道は、これから足します' },
  brick: { atlas: 'R00031', kind: 'made', name: 'れんが', icon: '🧱', kg: 2.5, formula: 'SiO₂・Al₂O₃ など', els: ['Si', 'Al', 'O'], note: '粘土を焼きかためた物。熱に強い', source: '炉で、粘土を焼く', use: '炉をれんがで作り変えると、もっと熱い火になります' },
  glass: { atlas: 'R00032', kind: 'made', name: 'ガラス', icon: '🔷', kg: 0.8, formula: 'SiO₂ ＋ K₂O・CaO', els: ['Si', 'O', 'K', 'Ca'], note: '砂が灰といっしょにとけて、固まった物。とても鋭いが、割れやすい', source: '炉で、砂か石英に灰を混ぜて焼く', use: '「自由に発明する」で、鋭い刃になります' }
};
for (const [id, m] of Object.entries(MATTER)) (ITEMS as Record<string, ItemDef>)[id] = { id, atlasId: m.atlas, category: 'material', name: m.name, icon: m.icon, massKg: m.kg, note: m.note, source: m.source } as ItemDef;
/** 元素。番号は E＋原子番号。原子量は IUPAC 2021、とける温度は CRC ハンドブックの概数 */
export interface Elem { id: string; z: number; sym: string; name: string; melt: string; note: string }
const E = (z: number, sym: string, name: string, melt: string, note: string): Elem => ({ id: `E${String(z).padStart(5, '0')}`, z, sym, name, melt, note });
export const ELEMS: Elem[] = [
  E(3, 'Li', 'リチウム', '181℃', 'いちばん軽い金属。水と反応するので、自然には金属のまま無い'), E(6, 'C', '炭素', 'とけずに、約3600℃で気体になる', '生き物の体、石炭、炭、ダイヤモンドのもと。鉄に少し入ると鋼になる'), E(8, 'O', '酸素', '−219℃', '空気の約2割。多くの金属と結びついて、鉱石やさびになる'), E(13, 'Al', 'アルミニウム', '660℃', '地殻でいちばん多い金属。酸素と強く結びつくので、取り出すには電気がいる'),
  E(14, 'Si', 'ケイ素', '1414℃', '酸素と結びついて、砂や岩のもとになる'), E(16, 'S', '硫黄', '115℃', '黄色い元素。多くの金属と結びついて、鉱石になる'), E(20, 'Ca', 'カルシウム', '842℃', '石灰石や骨、貝がらのもと'), E(24, 'Cr', 'クロム', '1907℃', 'とてもかたく、さびない金属。ステンレス鋼に入れる'),
  E(26, 'Fe', '鉄', '1538℃', '地球全体でいちばん重さの多い元素。核のほとんどが鉄'), E(28, 'Ni', 'ニッケル', '1455℃', '鉄とともに、地球の核に多い。合金を強くする'), E(29, 'Cu', '銅', '1085℃', '熱と電気をよく通す、赤い金属。自然に金属のまま見つかることがある'), E(30, 'Zn', '亜鉛', '420℃（907℃で気体になる）', '銅と混ぜると黄銅になる。生き物の体にも、少しいる'),
  E(47, 'Ag', '銀', '962℃', '金属の中で、いちばん電気をよく通す'), E(50, 'Sn', 'スズ', '232℃', 'やわらかく、低い温度でとける。銅と混ぜると青銅になる'), E(79, 'Au', '金', '1064℃', 'ほとんど何とも結びつかず、いつまでもさびない'), E(82, 'Pb', '鉛', '327℃', '重くて、やわらかい。体には毒になる')
];
export const elemOf = new Map(ELEMS.map(e => [e.sym, e]));
export const KIND_NAME: Record<MatterKind, string> = { ore: '鉱石', metal: '金属', alloy: '合金', made: '加工した素材' };
