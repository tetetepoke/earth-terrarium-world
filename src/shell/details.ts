// 「くわしく」：地図の種類、地球のデータ、控え、速さの計測。いつもは隠しておく
import { $, esc, hideSheet, sheet, toast } from './ui';
import { MAPS, type EarthScreen } from '../earth/earth';
import type { WorldStore } from '../world/store';
import { OLD_BASE, OLD_KEY, parseOldGame, readRaw, restoreOldGame, safeStorage } from '../world/old-game';
import { MAX_BACKUP, backupName, makeBackup, parseBackup } from '../world/backup';
import type { MapMode } from '@et/render/palette';

export function openDetails(earth: EarthScreen, store: WorldStore) {
  const e = earth.earth, h = e?.head;
  const box = sheet('くわしく', `
    <h3>地球の色</h3><div class="maps" role="group">${MAPS.map(([m, n]) => `<button data-map="${m}" aria-pressed="${m === earth.mode}">${n}</button>`).join('')}</div><p class="legend fine"></p>
    <h3>見え方</h3><div class="pair"><button data-z="0.55">近づく</button><button data-z="1.8">はなれる</button><button data-a="space">全体を見る</button></div>
    <details><summary>この地球のデータ</summary>${h ? `<dl class="data"><dt>酸素</dt><dd>${(h.o2 * 100).toFixed(1)}%</dd><dt>気圧</dt><dd>${Math.round(h.surfacePressurePa / 100).toLocaleString()} hPa</dd><dt>地球の名前</dt><dd>${esc(h.seed)}</dd></dl><p class="fine">科学シミュレーターで計算した結果です。ここでは表示するだけで、値は変わりません。</p>` : '<p>まだ読み込んでいません。</p>'}<a class="btn" href="${OLD_BASE}">科学シミュレーターを開く</a></details>
    <details><summary>記録の控え</summary><p>印、発見、持ち物、今までの冒険の記録を、1つのファイルに保存します。長く開かないと、Safariが記録を消すことがあります。</p><div class="pair"><button data-a="save">控えを保存</button><button data-a="load">控えから戻す</button></div><input type="file" accept="application/json,.json" hidden><p class="fine">${store.saved ? '記録は、このiPhoneの中だけにあります。' : '今は端末に保存できません。プライベートブラウズを切って、開き直してください。'}</p></details>
    <details><summary>動作の速さを測る</summary><p>6秒間、地球が回ります。</p><button data-a="speed">測る</button><p class="speed" role="status"></p></details>
    <p class="fine">版 ${__WORLD_BUILD__}・地球と図鑑 ${__ENGINE_BUILD__}</p>`);
  const legend = () => { $('.legend', box).textContent = ({ normal: '', temperature: '紫や青は寒い所、黄色は暖かい所、赤は暑い所です。', rain: '茶色は乾いた所、緑はほどよい所、青は雨の多い所です。', elevation: '高さで色を分けています。', water: '青い線は川、水色は湖です。緑はしめった土、茶色は乾いた土です。', rock: '灰色は玄武岩、うすいオレンジは花こう岩など、赤は火山の安山岩、紫は変成岩、黄色は堆積岩です。', resources: 'オレンジは銅、黄は金とすず、白は塩、赤茶はアルミができやすい所です。宝石の印は、できた鉱床です。' } as Record<string, string>)[earth.mode] ?? ''; };
  legend();
  box.querySelectorAll<HTMLElement>('[data-map]').forEach(b => b.onclick = () => { earth.setMode(b.dataset.map as MapMode); box.querySelectorAll('[data-map]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); legend(); });
  box.querySelectorAll<HTMLElement>('[data-z]').forEach(b => b.onclick = () => earth.zoom(Number(b.dataset.z)));
  $('[data-a=space]', box).onclick = () => { hideSheet(); earth.look(); };
  $('[data-a=save]', box).onclick = () => void saveBackup(store);
  const file = $<HTMLInputElement>('input[type=file]', box);
  $('[data-a=load]', box).onclick = () => file.click();
  file.onchange = () => { const f = file.files?.[0]; file.value = ''; if (f) void loadBackup(f, store); };
  $('[data-a=speed]', box).onclick = async ev => {
    const b = ev.currentTarget as HTMLButtonElement; if (!earth.earth) return;
    b.disabled = true;
    const r = await earth.measure(); b.disabled = false;
    const text = `1秒に${r.fps}回（50ミリ秒を超えた回数 ${r.slowFrames}）・三角形 ${r.triangles.toLocaleString()}・描画 ${r.drawCalls}・解像度 ${r.pixelRatio}・起動 ${(earth.loadMs / 1000).toFixed(1)}秒・画面 ${innerWidth}×${innerHeight}・版 ${__WORLD_BUILD__}`;
    const out = box.querySelector('.speed'); if (!out) return;
    out.innerHTML = `${esc(text)}<br><button>結果をコピー</button>`;
    ($('button', out as HTMLElement)).onclick = () => void navigator.clipboard.writeText(text).then(() => toast('コピーしました'), () => toast('コピーできませんでした。文字を長押しして選んでください'));
  };
}
async function saveBackup(store: WorldStore) {
  const f = new File([JSON.stringify(makeBackup(store.places, [...store.found.values()], readRaw(), new Date(), store.bagRecord, [...store.taken.values()], [...store.land.values()]))], backupName(), { type: 'application/json' });
  try { if (navigator.canShare?.({ files: [f] }) && matchMedia('(pointer: coarse)').matches) { await navigator.share({ files: [f] }); return; } }
  catch (e) { if ((e as Error).name === 'AbortError') return; }
  const a = document.createElement('a'), url = URL.createObjectURL(f); a.href = url; a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 10000);
  toast('控えを保存しました');
}
async function loadBackup(f: File, store: WorldStore) {
  try {
    if (f.size > MAX_BACKUP) throw new Error('ファイルが大きすぎます');
    const b = parseBackup(await f.text()), n = await store.merge(b.places) + await store.mergeFound(b.discoveries), bag = await store.mergeBag(b.bag, b.taken, b.land);
    let old = '';
    if (b.oldGame) {
      if (safeStorage()?.getItem(OLD_KEY) != null) old = '今までの冒険は、今ある記録をそのまま残しました。';
      else old = parseOldGame(b.oldGame) && restoreOldGame(b.oldGame) ? '今までの冒険の記録も戻しました。' : '今までの冒険の記録は戻せませんでした。';
    }
    hideSheet(); toast(`${n ? '印と発見の記録を戻しました。' : ''}${bag ? '持ち物を戻しました。' : b.bag && Object.keys(store.bag).length ? '持ち物は、今の物をそのまま残しました。' : ''}${n || bag ? '' : '新しく戻す記録はありませんでした。'}${old}`);
  } catch (e) { console.error(e); toast((e as Error).message || '控えを読めませんでした'); }
}
