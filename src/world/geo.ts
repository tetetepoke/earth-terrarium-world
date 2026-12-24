// 場所の共通の表し方。保存する正本は緯度・経度（docs/SHARED_DATA_SPEC.md §2）
export type Dir = [number, number, number];
export interface GeoPos { lat: number; lon: number }
const DEG = 180 / Math.PI, r9 = (x: number) => Math.round(x * 1e9) / 1e9;
/** 地球の中心からの向き → 緯度・経度。+Y が北極、経度は +Z が 0 度で東まわり（科学エンジンの東の向きと同じ） */
export function toGeo([x, y, z]: Dir): GeoPos {
  const l = Math.hypot(x, y, z);
  return { lat: r9(Math.asin(Math.max(-1, Math.min(1, y / l))) * DEG), lon: r9(Math.atan2(x, z) * DEG) };
}
export function toDir({ lat, lon }: GeoPos): Dir {
  const a = lat / DEG, o = lon / DEG, c = Math.cos(a);
  return [Math.sin(o) * c, Math.sin(a), Math.cos(o) * c];
}
/** 2つの場所の間の角度 [rad] */
export function angle(a: Dir, b: Dir) { return Math.atan2(Math.hypot(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]), a[0] * b[0] + a[1] * b[1] + a[2] * b[2]); }
export const validGeo = (g: unknown): g is GeoPos => { const v = g as GeoPos; return !!v && Number.isFinite(v.lat) && Number.isFinite(v.lon) && Math.abs(v.lat) <= 90 && Math.abs(v.lon) <= 180; };
