// 人工河川の記録の形と確かめ（最初の画面でも読むので、地形や3Dは読み込まない）
export type SourceKind = 'stream' | 'lake' | 'spring' | 'rain' | 'pump';
/** 川に置いた設備。s：水のもとからの道のり [m] */
export interface RiverWork {
  kind: 'gate' | 'weir' | 'bridge' | 'pond'; s: number;
  /** 水門：開き具合 0〜1。堰：高さ [m]。池：半径 [m] */ size: number;
  /** 池：ためられる深さ [m]、今たまっている水 [m³]、流し出す量 [m³/秒]、いま流しているか */ deep?: number; hold?: number; out?: number; run?: boolean; /** つながった機械に仕事があるときだけ流す */ wait?: boolean;
}
export interface River {
  id: number; name: string; made: number;
  /** 水のもとから終わりまでの点：[緯度, 経度, 底の高さ m] */ pts: [number, number, number][];
  /** 底の幅の半分 [m] */ w: number;
  /** q：取りこめる水 [m³/秒]。area：雨を集める広さ [m²]。lift：ポンプで上げる高さ [m] */ source: { kind: SourceKind; q: number; lift?: number; area?: number };
  /** water：終わりが自然の川・湖。end：行き止まり（水はたまるだけで、流れ続けない） */ out: 'water' | 'end';
  /** 掘り終えた区間の数。終わりの側から数える */ done: number;
  /** 川の中にある水 [m³] と、そこまで進めた遊びの時刻 [ms] */ fill: number; at: number; works: RiverWork[];
}
export const MAX_RIVERS = 12, MAX_POINTS = 800, MAX_WORKS = 24, /** 1区間の、点の数。点はおよそ6 m おき */ SPAN = 4;
export const sections = (r: Pick<River, 'pts'>) => Math.ceil((r.pts.length - 1) / SPAN);
export const isDug = (r: Pick<River, 'pts' | 'done'>) => r.done >= sections(r);
const n = (...l: unknown[]) => l.every(x => Number.isFinite(x)), plus = (...l: unknown[]) => l.every(x => x === undefined || (Number.isFinite(x) && (x as number) >= 0));
export const validRiver = (p: unknown): p is River => {
  const r = p as River; return !!r && Number.isInteger(r.id) && r.id > 0 && typeof r.name === 'string' && [...r.name].length >= 1 && [...r.name].length <= 16 && !/[<>&"'`\u0000-\u001f]/.test(r.name) && n(r.made, r.at, r.fill) && r.fill >= 0 && Number.isFinite(r.w) && r.w >= 0.3 && r.w <= 4
    && Array.isArray(r.pts) && r.pts.length >= 3 && r.pts.length <= MAX_POINTS && r.pts.every(q => Array.isArray(q) && q.length === 3 && n(...q) && Math.abs(q[0]) <= 90 && Math.abs(q[1]) <= 180) && Number.isInteger(r.done) && r.done >= 0 && r.done <= sections(r) && (r.out === 'water' || r.out === 'end')
    && !!r.source && ['stream', 'lake', 'spring', 'rain', 'pump'].includes(r.source.kind) && n(r.source.q) && r.source.q >= 0 && plus(r.source.lift, r.source.area) && Array.isArray(r.works) && r.works.length <= MAX_WORKS && r.works.every(w => !!w && ['gate', 'weir', 'bridge', 'pond'].includes(w.kind) && n(w.s, w.size) && w.s >= 0 && w.size >= 0 && plus(w.deep, w.hold, w.out) && [w.run, w.wait].every(x => x === undefined || typeof x === 'boolean'));
};
