// 1つの地球の地形。地球の画面と、歩く画面で、同じ物を使う
import type { Earth } from '@et/earth/data';
import type { EarthGeo } from '../earth/geo-data';
import { gentle } from './node';
import { WorldTerrain, type TerrainSource } from './terrain';
import type { Vec3 } from '@et/sim/cubesphere';
export const terrainSource = (e: Earth, g: EarthGeo): TerrainSource => ({ N: e.head.N, seed: e.head.seed, planetRadius: e.head.planetRadius, seaLevel: e.head.seaLevel, height: e.f.height, slope: e.f.slope, rock: g.rock, receiver: g.receiver, discharge: e.f.discharge, lake: e.f.lake });
// 同じ地球の地形は1度だけ用意する
let made: { e: Earth; T: WorldTerrain; src: TerrainSource } | null = null;
export const terrainOf = (e: Earth, g: EarthGeo) => made?.e === e ? made : made = (src => ({ e, src, T: new WorldTerrain(src) }))({ ...terrainSource(e, g), rain: e.f.precipMm, temp: e.f.tempC });
/** 「暮らしやすい場所」に出してよい、ゆるやかな土地か */
export const easyLand = (e: Earth, g: EarthGeo, d: Vec3) => gentle(terrainOf(e, g).T, d) >= 0.4;
