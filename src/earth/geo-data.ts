// 地球データ v2 の追加分（地質・鉱床・川の向き）を読む。値は科学エンジンの結果のままで、ここでは変えない
import type { Earth } from '@et/earth/data';
import type { Ores } from '../world/ores';
export const GEO_FIELDS = ['sediment', 'salinity', 'volcanism', 'seismicity', 'copper', 'placer', 'evaporite', 'bauxite'] as const;
export type GeoField = typeof GEO_FIELDS[number];
export interface GeoHead { kind: string; version: number; seed: string; N: number; base: { sha256: string }; source: string; rocks: string[]; depositTypes: { key: string; name: string; els: string[] }[]; deposits: number; missing: Record<string, string>; fields: string[] }
export interface Deposit { type: number; depthM: number; kg: number }
export class EarthGeo {
  /** 補完した鉱床。科学計算の結果とは別の物（world/ores.ts）。読めなければ null */ ores: Ores | null = null;
  /** セルごとの鉱床 */
  private at = new Map<number, Deposit[]>();
  constructor(readonly head: GeoHead, readonly receiver: Int32Array, readonly f: Record<GeoField, Float32Array>, readonly list: Float32Array, readonly rock: Uint8Array) {
    for (let j = 0; j < list.length; j += 12) { let kg = 0; for (let k = 0; k < 6; k++) kg += list[j + 6 + k]; const c = list[j], a = this.at.get(c) ?? []; a.push({ type: list[j + 1], depthM: list[j + 4], kg }); this.at.set(c, a); }
  }
  deposits(c: number) { return this.at.get(c) ?? []; }
  /** 有望度をセル×4の並びにする（表示用） */
  prospects() { const n = this.rock.length, o = new Float32Array(n * 4); for (let c = 0; c < n; c++) { o[c * 4] = this.f.copper[c]; o[c * 4 + 1] = this.f.placer[c]; o[c * 4 + 2] = this.f.evaporite[c]; o[c * 4 + 3] = this.f.bauxite[c]; } return o; }
}
export function parseGeo(buf: ArrayBuffer, earth: Earth): EarthGeo {
  const len = new DataView(buf).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, len))) as GeoHead, n = earth.cells;
  if (h.kind !== 'etw/earth-geo' || h.version !== 2) throw new Error('地質のデータの形が違います');
  if (h.seed !== earth.head.seed || h.N !== earth.head.N) throw new Error('地質のデータが別の地球の物です');
  let p = 4 + len; const need = p + n * 4 * (1 + h.fields.length) + h.deposits * 48 + n;
  if (buf.byteLength !== need) throw new Error('地質のデータの大きさが違います');
  const receiver = new Int32Array(buf, p, n); p += n * 4;
  const f = {} as Record<GeoField, Float32Array>; for (const k of h.fields) { f[k as GeoField] = new Float32Array(buf, p, n); p += n * 4; }
  for (const k of GEO_FIELDS) if (!f[k]) throw new Error(`地質のデータに ${k} がありません`);
  const list = new Float32Array(buf, p, h.deposits * 12); p += h.deposits * 48;
  return new EarthGeo(h, receiver, f, list, new Uint8Array(buf, p, n));
}
