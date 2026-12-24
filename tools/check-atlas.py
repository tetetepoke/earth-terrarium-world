# 図鑑の受け渡しの検査：フォルダか ZIP を渡す。合格した番号だけを data/atlas/registry.json に「verified」と記録する。
# モデルはこの公開リポジトリへ写さない（公開してよいかは、持ち主が決める）
# 使い方: python3 tools/check-atlas.py 図鑑のフォルダまたはZIP [--write]
import collections, csv, hashlib, io, json, os, re, struct, sys, zipfile
src = sys.argv[1]; R = os.path.dirname(os.path.dirname(os.path.abspath(__file__))) + '/'
LIMIT = 40_000_000
if zipfile.is_zipfile(src):
    z = zipfile.ZipFile(src); info = {i.filename: i for i in z.infolist() if not i.is_dir()}
    if sum(i.file_size for i in info.values()) > 2_000_000_000: sys.exit('ZIP が大きすぎます')
    listing = list(info); read = lambda p: z.read(p) if info[p].file_size <= LIMIT else b''
else:
    listing = [os.path.relpath(os.path.join(d, f), src) for d, _, fs in os.walk(src) for f in fs]; read = lambda p: open(os.path.join(src, p), 'rb').read(LIMIT + 1)
mp = [p for p in listing if os.path.basename(p) == 'manifest.json']
if len(mp) != 1: sys.exit(f'manifest.json が1つではありません：{mp}')
base = mp[0][:-len('manifest.json')]; m = json.loads(read(mp[0])); csv_raw = read(base + 'atlas.csv')
err = []
if m.get('kind') != 'etw/atlas-export' or m.get('schemaVersion') != 1: sys.exit('管理情報の形が違います')
if hashlib.sha256(csv_raw).hexdigest() != m['atlasCsvSha256']: err.append('atlas.csv の内容が管理情報と違います')
rows = {r['id']: r for r in csv.DictReader(io.StringIO(csv_raw.decode('utf-8-sig')))}; models = m['models']
ids = [x['id'] for x in models]
if len(set(ids)) != len(ids): err.append('番号が重複しています')
if set(ids) != set(rows): err.append(f'台帳と管理情報の番号が違います：{sorted(set(ids) ^ set(rows))[:5]}')
if len(ids) != m['count']: err.append('件数が違います')

def glb(b):
    if len(b) < 20 or b[:4] != b'glTF' or struct.unpack('<II', b[4:12]) != (2, len(b)): raise ValueError('GLB の見出しが違います')
    p, chunks = 12, []
    while p < len(b):
        n, t = struct.unpack('<II', b[p:p + 8]); chunks.append((t, b[p + 8:p + 8 + n])); p += 8 + n
        if p > len(b): raise ValueError('途中で切れています')
    j = json.loads(chunks[0][1]); bn = chunks[1][1] if len(chunks) > 1 else b''
    for k in ('buffers', 'images'):
        if any('uri' in x for x in j.get(k, [])): raise ValueError('外のファイルを参照しています')
    for v in j.get('bufferViews', []):
        if v.get('byteOffset', 0) + v['byteLength'] > len(bn): raise ValueError('中のデータが足りません')
    acc = j.get('accessors', []); tri = 0
    for me in j.get('meshes', []):
        for pr in me['primitives']:
            if pr.get('mode', 4) != 4: raise ValueError('三角形以外の形です')
            a = acc[pr['attributes']['POSITION']]; tri += (acc[pr['indices']]['count'] if 'indices' in pr else a['count']) // 3
            if not all(abs(x) < 1e6 for x in a.get('min', []) + a.get('max', [])): raise ValueError('大きさの値がおかしいです')
    return tri, [x.get('name', '') for x in j.get('animations', [])]
good, missing, bad = [], [], []
for x in models:
    i, p = x['id'], base + x['file']
    if not re.fullmatch(r'[AFPMTWBR]\d{5}', i) or x['file'] != f'models/{i}.glb': bad.append((i, 'ファイル名が番号と違います')); continue
    if p not in listing: missing.append(i); continue
    try:
        b = read(p)
        if len(b) != x['bytes'] or hashlib.sha256(b).hexdigest() != x['sha256']: raise ValueError('中身が管理情報と違います')
        tri, clips = glb(b)
        if tri != x['triangles'] or tri != int(rows[i]['triangles']): raise ValueError(f'三角形の数が違います（{tri}）')
        if sorted(clips) != sorted(x['clips']): raise ValueError(f'動きの名前が違います（{clips}）')
        good.append(i)
    except Exception as e: bad.append((i, str(e)))
extra = [p for p in listing if p.endswith('.glb') and p[len(base):] not in {x['file'] for x in models}]
if extra: err.append(f'台帳にないモデル：{extra[:5]}')
print(f"{m['atlasVersion']}：台帳 {len(rows)}・合格 {len(good)}・未取得 {len(missing)}・不合格 {len(bad)}")
for e in err: print('NG', e)
for b in bad[:20]: print('NG', *b)
if '--write' in sys.argv and not err:
    P = R + 'data/atlas/registry.json'; g = json.load(open(P, encoding='utf-8')); G = set(good)
    for e in g['entries']:
        if e['id'] in G and e['status'] != 'in_use': e['status'] = 'verified'
    open(P, 'w', encoding='utf-8').write(json.dumps(g, ensure_ascii=False, indent=1) + '\n'); print('記録しました', collections.Counter(e['status'] for e in g['entries']))
sys.exit(bool(err or bad))
