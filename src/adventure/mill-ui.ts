// 機械小屋と水車の画面：動力の流れを1本の道で見せ、機械・歯車・入れる物を決める
import { ITEMS } from '@et/game/data';
import { $, esc, hideSheet, sheet, toast } from '../shell/ui';
import type { Camp, House } from './camp';
import { COG, FEED, HOPPER, LINK, MACHINES, MAX_COGS, WHEELS, WHEEL_D, cogsOf, gristFor, network, powerOf, ratioOf, type Mach } from './machines';
export interface MillHost { camp: Camp; R: number; bag(): Record<string, number>; free(): boolean; closed(): boolean; changed(): void; oops(e: unknown): void }
const kw = (w: number) => w >= 1000 ? `${(w / 1000).toFixed(1)} kW` : `${Math.round(w)} W`;
export const wheelText = (h: House) => { const p = powerOf({ speed: h.flow ?? 0, depth: 0.4, head: h.head ?? 0 }); return (h.watts ?? 0) >= 5 ? `${WHEELS[p.kind].name}・${kw(h.watts!)}・${h.rpm}回転/分` : '水が流れていないので、止まっています'; };
export class Mills {
  constructor(private h: MillHost) {}
  /** 水車のようす */
  wheel(o: House) {
    if ($('#sheet').hidden && !this.h.free()) return; const net = network(this.h.camp.houses, this.h.R), on = [...net.run].filter(([i]) => net.wheel.get(i)?.id === o.id).map(([i, r]) => ({ m: this.h.camp.houses.find(h => h.id === i)!, r })), k = powerOf({ speed: o.flow ?? 0, depth: 0.4, head: o.head ?? 0 }).kind;
    sheet('水車', `<p class="lead">${esc(wheelText(o))}</p><dl class="facts wide"><div><dt>流れの速さ</dt><dd>${(o.flow ?? 0).toFixed(2)} m/秒</dd></div><div><dt>落差</dt><dd>${(o.head ?? 0).toFixed(2)} m${(o.head ?? 0) > WHEEL_D ? `（使えるのは${WHEEL_D} m）` : ''}</dd></div><div><dt>動力</dt><dd>${kw(o.watts ?? 0)}</dd></div></dl><p class="fine">${WHEELS[k].note}。落差のある所（滝・段差・水路の終わり）に建てると、力が大きくなります。水路を掘って、段差を作ることもできます。</p><h3>つながっている機械</h3>${on.length ? `<ul class="items">${on.map(x => `<li><span>${MACHINES[x.m.mach as Mach].icon}</span><div><b>${MACHINES[x.m.mach as Mach].name}</b><small>${esc(x.r.why)}</small></div></li>`).join('')}</ul>` : `<p>まだありません。${LINK} m 以内に「機械小屋」を建てると、軸でつながります。遠いときは「中継の軸」を間に立てます。</p>`}`);
  }
  open(id: number, top = 0) {
    const H = this.h, o = H.camp.houses.find(h => h.id === id && h.kind === 'mill'); if (!o || ($('#sheet').hidden && !H.free())) return; const bag = H.bag(), net = network(H.camp.houses, H.R), w = net.wheel.get(o.id), r = net.run.get(o.id), m = MACHINES[o.mach as Mach] as typeof MACHINES[Mach] | undefined, n = cogsOf(o), items = Object.entries(o.items ?? {}).filter(([, x]) => x > 0), feed = m ? FEED[o.mach as Mach] : [];
    const step = (icon: string, a: string, b: string) => `<li><span>${icon}</span><b>${a}</b><small>${b}</small></li>`, hour = m && r?.pace ? m.rate * r.pace : 0;
    const box = sheet(m ? m.name : '機械小屋', `<ol class="chain">${w ? step('🎡', kw(w.watts ?? 0), `${w.rpm ?? 0}回転/分`) : step('❔', '水車がない', `${LINK} m 以内に`)}${step('⚙️', n ? `${ratioOf(o)}倍` : 'そのまま', `歯車 ${n}組`)}${step(m?.icon ?? '❔', r ? `${r.rpm}回転/分` : '–', r ? kw(r.watts) : '機械を選ぶ')}</ol>
      <p class="can">${m ? `<b>${esc(r?.why ?? (w ? '動力が来ていません' : '水車とつながっていません'))}</b>${hour ? `<br>1時間に約${hour >= 10 ? Math.round(hour) : hour.toFixed(1)}回` : ''}<br><small>${m.note}。${m.rpm}回転/分・${kw(m.watts)}で、いちばんよく動きます</small>` : '中に置く機械を選びましょう'}</p>
      ${m ? `<h3>歯車（1組で${COG}倍速く、力は${COG}分の1）</h3><div class="ways"><button data-cog="gear,1" ${n < MAX_COGS && bag.gear >= 2 ? '' : 'disabled'}>＋ 木（${bag.gear ?? 0}）</button><button data-cog="metal_gear,1" ${n < MAX_COGS && bag.metal_gear >= 2 ? '' : 'disabled'}>＋ 金属（${bag.metal_gear ?? 0}）</button><button data-cog="${o.fine ? 'metal_gear' : 'gear'},-1" ${n ? '' : 'disabled'}>− 外す</button></div><p class="fine">1組に、歯車を2つ使います。</p>
      ${feed.length || items.length ? `<h3>入っている物</h3>${items.length ? `<ul class="items">${items.map(([i, x]) => `<li><span>${ITEMS[i].icon}</span><div><b>${ITEMS[i].name}</b><small>${feed.includes(i) ? `材料${o.mach === 'grind' ? `・${gristFor(i)}つで粉1つ` : ''}` : 'できた物'}</small></div><b>×${x}</b><button data-out="${i}" class="${feed.includes(i) ? '' : 'go'}">取る</button></li>`).join('')}</ul>` : '<p>空です。</p>'}
      ${feed.some(i => bag[i] > 0) ? `<div class="ways">${feed.filter(i => bag[i] > 0).map(i => `<button data-in="${i}" ${(o.items?.[i] ?? 0) < HOPPER ? '' : 'disabled'}>${ITEMS[i].icon} ${ITEMS[i].name}を入れる（${bag[i]}）</button>`).join('')}</div>` : feed.length ? `<p class="fine">入れられる物：${feed.map(i => ITEMS[i].name).join('・')}</p>` : ''}<p class="fine">離れていても、アプリを閉じていても、水の力がある間は動き続けます。</p>` : ''}` : ''}
      <h3>${m ? '別の機械に替える' : '機械を選ぶ'}</h3><ul class="items">${(Object.entries(MACHINES) as [Mach, typeof m & object][]).filter(([k]) => k !== o.mach).map(([k, x]) => { const no = Object.entries(x.need).some(([i, q]) => (bag[i] ?? 0) < q); return `<li><span>${x.icon}</span><div><b>${x.name}</b><small>${Object.entries(x.need).map(([i, q]) => `<i class="${(bag[i] ?? 0) >= q ? 'ok' : 'lack'}">${ITEMS[i].name} ${Math.min(bag[i] ?? 0, q)}/${q}</i>`).join('')}<br>${x.note}</small></div><button class="go" data-mach="${k}" ${no ? 'disabled' : ''}>置く</button></li>`; }).join('')}</ul>${m ? '<p class="fine">替えると、前の機械の材料と、入っていた物は手もとにもどります。</p>' : ''}`); box.scrollTop = top;
    const on = (q: string, f: (b: HTMLElement) => Promise<unknown>) => box.querySelectorAll<HTMLButtonElement>(q).forEach(b => b.onclick = () => { b.disabled = true; void f(b).then(() => { if (H.closed()) return; H.changed(); if (!$('#sheet').hidden) this.open(id, box.scrollTop); }).catch(H.oops); });
    on('[data-mach]', async b => { const k = b.dataset.mach as Mach; if (await H.camp.setMachine(id, k)) toast(`${MACHINES[k].icon} ${MACHINES[k].name}を置きました`); }); on('[data-cog]', async b => { const [k, s] = b.dataset.cog!.split(','); await H.camp.setCogs(id, k as 'gear', +s as 1); }); on('[data-in]', b => H.camp.hopper(id, b.dataset.in!, HOPPER)); on('[data-out]', b => H.camp.hopper(id, b.dataset.out!, -9999));
  }
  close() { hideSheet(); }
}
