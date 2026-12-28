// 留守の間の記録の形と確かめ（最初の画面でも読むので、地形や3Dは読み込まない）
/** 留守の間の報告。読むまで、足し合わせて残す */
export interface Report { /** 遊びの時刻 [ms] */ from: number; to: number; /** アプリを閉じていた間の分をふくむ */ offline?: true; /** 読んだ */ read?: true; /** 出来事（作業の完了・壊れた道具など） */ news: string[]; /** 物置に入った物・食べた物・使った材料 */ got: Record<string, number>; ate: Record<string, number>; used: Record<string, number>; /** 新しく見つけた物の名前 */ found: string[]; /** 止まっているわけ */ why: string[]; /** 仲間のようす [名前, ようす] */ folk: [string, string][] }
/** 仲間が暮らす・働く1つの集まり。村は 'v'、村の外の作業は 'o番号'。いくつあってもよい */
export interface Site { id: string; lat: number; lon: number; report?: Report; /** まわりの獲物の残りと、数えた時刻 [ms] */ game?: { n: number; at: number } }
/** ここまで進めた時刻は、1人ずつの記録（Fellow.seen）にある */
export interface Away { /** アプリを閉じている間は進めない */ off?: true; sites: Site[] }
export const MAX_SITES = 12, MAX_NEWS = 14, MAX_FOUND = 40, MAX_WHY = 24;
const num = (...l: unknown[]) => l.every(x => Number.isFinite(x)), count = (o: unknown) => !!o && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).length <= 200 && Object.entries(o).every(([k, n]) => /^[a-z][a-z0-9_]{0,40}$/.test(k) && Number.isFinite(n) && (n as number) >= 0), text = (l: unknown, max: number) => Array.isArray(l) && l.length <= max && l.every(s => typeof s === 'string' && s.length <= 160), mark = (x: unknown) => x === undefined || x === true;
const validReport = (r: Report) => !!r && num(r.from, r.to) && mark(r.offline) && mark(r.read) && text(r.news, MAX_NEWS) && text(r.found, MAX_FOUND) && text(r.why, MAX_WHY) && count(r.got) && count(r.ate) && count(r.used) && Array.isArray(r.folk) && r.folk.length <= 40 && r.folk.every(x => Array.isArray(x) && x.length === 2 && x.every(s => typeof s === 'string' && s.length <= 80));
export function validAway(p: unknown): p is Away { const a = p as Away; return !!a && mark(a.off) && Array.isArray(a.sites) && a.sites.length <= MAX_SITES && a.sites.every(s => !!s && typeof s.id === 'string' && s.id.length <= 60 && num(s.lat, s.lon) && Math.abs(s.lat) <= 90 && Math.abs(s.lon) <= 180 && (s.report === undefined || validReport(s.report)) && (s.game === undefined || (!!s.game && num(s.game.n, s.game.at) && s.game.n >= 0))); }
