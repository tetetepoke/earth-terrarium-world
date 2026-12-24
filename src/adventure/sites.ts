// 試作で歩ける場所。tools/pick-sites.mts が選ぶ
import SITES from '../../data/sites.json';
export interface Site { id: string; name: string; lat: number; lon: number; facing: number; height: number }
export const sites = SITES.sites as Site[];
