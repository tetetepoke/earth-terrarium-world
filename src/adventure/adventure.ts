// 「冒険」の画面。今までの冒険（別の土地）と、新しい地球への降下を、はっきり分けて見せる
import { $, esc } from '../shell/ui';
import { OLD_BASE, parseOldGame, readRaw } from '../world/old-game';
import { sites } from './sites';
import type { Spot } from './walk';
import type { WorldStore } from '../world/store';
export function renderAdventure(root: HTMLElement, store: WorldStore, go: { trail(): void; choose(): void; suggest(): void; visit(id: string): void; walk(s: Spot): void; last: Spot | null }) {
  const raw = readRaw(), old = parseOldGame(raw), home = store.home, pins = store.spots.filter(p => p.kind !== 'home');
  const when = old?.savedAt ? new Intl.DateTimeFormat('ja-JP', { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(old.savedAt) : null;
  root.innerHTML = `<div class="page"><h1>冒険</h1>
    <section class="card new"><h2>新しい地球</h2>
      <p>好きな場所に降りて、歩いて回れます。物を集め、道具を作り、狩りや料理をして、小屋で眠れます。煙の見える所には人がいて、仲良くなると仲間になります。畑を作り、丸太の家も建てられます。仲間に住んでもらうと村になり、採集や畑の仕事を頼めます。動物を捕まえて、囲いで飼うこともできます。</p>
      ${go.last ? `<button class="go wide" data-l>続きから歩く</button>` : ''}
      ${home ? `<button class="${go.last ? 'btn' : 'go'} wide" data-p="${esc(home.id)}">${esc(home.name)}へ帰る</button><div class="pair"><button data-a="choose">ほかの場所を選ぶ</button><button data-a="suggest">暮らしやすい場所を探す</button></div>`
      : `<button class="${go.last ? 'btn' : 'go'} wide" data-a="suggest">暮らしやすい場所を探す</button><div class="pair"><button data-a="choose">地球から自分で選ぶ</button></div>`}
      ${pins.length ? `<h3>行った所</h3><div class="pair wrap">${pins.slice(0, 5).map(p => `<button data-p="${esc(p.id)}">${esc(p.name)}</button>`).join('')}<button data-a="trail">🗺 地図と一覧で見る</button></div>` : ''}
      <h3>おすすめの場所</h3><div class="pair">${sites.map(s => `<button data-w="${s.id}">${s.name}</button>`).join('')}</div>
    </section>
    <section class="card old"><h2>今までの冒険</h2>
      <p>${old ? `${old.village ? `${esc(old.village)}の` : ''}続きから遊べます。${when ? `最後の記録は${when}です。` : ''}` : raw ? 'この端末に記録がありますが、中身を読めませんでした。記録はそのまま残しています。' : '狩り・料理・建築・集落づくりが遊べます。'}</p>
      <a class="btn" href="${OLD_BASE}play.html">${old ? '続きから遊ぶ' : '遊びに行く'}</a>
      <p class="fine">新しい地球とは別の土地です。記録も別々に残ります。ここへ戻るときは、ブラウザの「戻る」を使ってください。</p>
    </section></div>`;
  root.querySelectorAll<HTMLElement>('[data-p]').forEach(b => b.onclick = () => go.visit(b.dataset.p!));
  root.querySelectorAll<HTMLElement>('[data-w]').forEach(b => b.onclick = () => go.walk(sites.find(x => x.id === b.dataset.w)!));
  const l = $('[data-l]', root); if (l) l.onclick = () => go.walk(go.last!);
  const t = $('[data-a=trail]', root); if (t) t.onclick = go.trail;
  const c = $('[data-a=choose]', root); if (c) c.onclick = go.choose;
  const s = $('[data-a=suggest]', root); if (s) s.onclick = go.suggest;
}
