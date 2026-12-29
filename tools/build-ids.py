# 共通番号の表 data/ids.json と、図鑑の受領記録 data/atlas/registry.json を作る。
# 使い方: python3 tools/build-ids.py 図鑑の atlas.csv
# - 一度出した番号（issued）は、名前が変わっても消さず、使い回さない。新しい物は末尾に足す
# - status: provisional は、最新の立体図鑑の台帳と照らし合わせるまでの暫定の番号。照らし合わせが済んだら status だけを消す。番号は変えない
# - 動物は学名（属と種）が一致したときだけ「same」。名前だけの一致は、data/reviewed.json で確認ずみの物だけ「same」、ほかは「candidate」
import csv, json, os, re, sys
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__))) + '/'
V = R + 'vendor/earth-terrarium/'
load = lambda p: json.load(open(p, encoding='utf-8'))
rows = list(csv.DictReader(open(sys.argv[1], encoding='utf-8-sig')))
assert len({r['id'] for r in rows}) == len(rows), '図鑑の番号が重複しています'
old = load(R + 'data/ids.json') if os.path.exists(R + 'data/ids.json') else {'issued': []}
issued = {x['id']: x for x in old['issued']}
reviewed = load(R + 'data/reviewed.json')['same']
game = load(V + 'public/play/atlas/game-atlas.json')['entries']
by_from = {x['from']: x['id'] for x in issued.values() if x.get('from')}

def issue(prefix, name, src, note=None):
    key = src or f'{prefix}:{name}'
    for x in issued.values():
        if (x.get('from') or f"{x['id'][0]}:{x['name']}") == key: return x['id']
    n = max([int(i[1:]) for i in issued if i[0] == prefix] or [0]) + 1
    i = f'{prefix}{n:05d}'; issued[i] = {'id': i, 'name': name, **({'from': src} if src else {}), **({'basis': note} if note else {}), 'status': 'provisional'}
    return i

for src in ['G1-M001', 'G1-M002', 'G1-R001']: issue('M', game[src]['name'], src)
for n in ['銅鉱石（斑岩銅鉱床）', '砂金・砂スズ（漂砂鉱床）', '岩塩・石こう（蒸発岩）', 'ボーキサイト', '海底の熱水鉱石']: issue('M', n, None, '科学エンジンの鉱床の種類')
for n in ['玄武岩', '花こう岩・安山岩', '火山弧の安山岩', '変成岩', '堆積岩']: issue('M', n, None, '科学エンジンの岩石の種類')
for k, e in game.items():
    if re.match(r'G\d-P', k): issue('P', e['name'], k)
    elif re.match(r'G\d-T', k): issue('T', e['name'], k)
    elif re.match(r'G\d-A', k): issue('W', e['name'], k)
mats = sorted((k for k in game if re.match(r'G1-M\d', k)), key=lambda k: k)
for k in mats:
    if not any(x.get('from') == k for x in issued.values()): issue('R', game[k]['name'], k)
src = open(V + 'src/game/data.ts', encoding='utf-8').read()
block = src[src.index('export const BUILDS'):]; block = block[:block.index('\n};')]
for k, n in re.findall(r"^  (\w+): \{ name: '([^']+)'", block, re.M): issue('B', n, f'build:{k}')

aliases = {x['from']: {'to': x['id'], 'match': 'same', 'basis': '新しい番号を割り当て'} for x in issued.values() if x.get('from')}
names = {}
for r in rows: names.setdefault((r['kind'], r['nameJa']), []).append(r)
animals = load(V + 'src/game/catalog/animals.json')['animals']; foods = load(V + 'src/atlas/foods.json')['foods']
pending = []
def cand(i, name, kind):
    hit = names.get((kind, name), [])
    ok = len(hit) == 1 and reviewed.get(i) == hit[0]['id']
    if len(hit) == 1: aliases[i] = {'to': hit[0]['id'], 'match': 'same', 'basis': 'ChatGPT が確認（2026-12-24）。食品としての分類。品種・加工状態は別'} if ok else {'to': hit[0]['id'], 'match': 'candidate', 'basis': '名前の一致だけ。図鑑側の確認待ち'}
    else: pending.append({'id': i, 'name': name, 'reason': '図鑑に同じ名前がない' if not hit else '同じ名前が複数ある'})
for a in animals:
    if not a['id'].startswith('CL-'): continue
    sp = ' '.join(a['sci'].split()[:2])
    hit = [r for r in rows if r['kind'] == 'animal' and re.search(re.escape(sp) + r'(?![a-z])', r['note'])]
    # 説明の中で「○○とは別」と触れているだけの物を除く：最初に書かれた学名だけを見る
    hit = [r for r in hit if (re.search(r'[A-Z][a-z]+ [a-z]+', r['note']) or [None])[0] == sp]
    if len(hit) == 1: aliases[a['id']] = {'to': hit[0]['id'], 'match': 'same', 'basis': f'学名の一致（{sp}）'}
    elif names.get(('animal', a['name'])): aliases[a['id']] = {'to': names[('animal', a['name'])][0]['id'], 'match': 'similar', 'basis': '名前は同じだが、学名が違う'}
    else: pending.append({'id': a['id'], 'name': a['name'], 'reason': '図鑑に同じ種がない'})
for f in foods: cand(f['id'], f['name'], 'food')
for k, e in game.items():
    if re.match(r'G\d-F', k): cand(k, e['name'], 'food')
    elif k.startswith('G1-M') and k not in aliases: pending.append({'id': k, 'name': e['name'], 'reason': '素材（木・骨・皮など）の分類が、共通番号にまだない'})
dump = lambda p, d: open(p, 'w', encoding='utf-8').write(json.dumps(d, ensure_ascii=False, indent=1) + '\n')
dump(R + 'data/ids.json', {'kind': 'etw/ids', 'version': 1, 'issued': sorted(issued.values(), key=lambda x: x['id']), 'aliases': dict(sorted(aliases.items())), 'pending': pending})

# 受領記録：番号と名前と状態だけ。説明・モデル・ハッシュは、非公開の図鑑の物なので入れない
prev = {x['id']: x for x in load(R + 'data/atlas/registry.json')['entries']} if os.path.exists(R + 'data/atlas/registry.json') else {}
now = {r['id'] for r in rows}
gone = [i for i in prev if i not in now]
if gone: sys.exit(f'前にあった番号が消えています。確認してください：{gone[:10]}')
used = {k for k, e in game.items() if e['model'] and re.match(r'[AF]\d{5}$', k)}
ent = [{'id': r['id'], 'kind': r['kind'], 'ja': r['nameJa'], 'en': r['nameEn'], 'status': 'in_use' if r['id'] in used else prev.get(r['id'], {}).get('status', 'listed')} for r in rows]
dump(R + 'data/atlas/registry.json', {'kind': 'etw/atlas-registry', 'version': 1, 'atlas': 'v56', 'entries': ent})
import collections
print('発行', len(issued), collections.Counter(i[0] for i in issued)); print('別名', collections.Counter(a['match'] for a in aliases.values())); print('未決', collections.Counter(p['reason'] for p in pending)); print('受領記録', len(ent), collections.Counter(e['status'] for e in ent))
print([ (k,v) for k,v in aliases.items() if v['match']=='similar'])
