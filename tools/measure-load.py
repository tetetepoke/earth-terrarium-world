# 読み込みと、歩いているときの計算の重さを測る。iPhone の代わりに、CPU を遅くし、回線を絞った Chromium を使う（実機の数字ではない）。
# 使い方: python3 tools/measure-load.py http://localhost:4180/ [CPUを遅くする倍率] [画面の番号]
import glob, json, sys
from playwright.sync_api import sync_playwright
url, slow, where = sys.argv[1], float(sys.argv[2]) if len(sys.argv) > 2 else 4, sys.argv[3] if len(sys.argv) > 3 else 'walk-stream'
exe = (glob.glob('/opt/pw-browsers/chromium-*/chrome-linux*/chrome') or [None])[0]
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=exe, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    c = b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True); pg = c.new_page(); cdp = c.new_cdp_session(pg); size = {}
    cdp.send('Network.enable'); cdp.send('Network.emulateNetworkConditions', {'offline': False, 'latency': 60, 'downloadThroughput': 9e6 / 8, 'uploadThroughput': 3e6 / 8}); cdp.send('Emulation.setCPUThrottlingRate', {'rate': slow})
    cdp.on('Network.loadingFinished', lambda e: size.__setitem__(e['requestId'], e['encodedDataLength']))
    pg.goto(url + f'#{where}'); pg.wait_for_function("window.__world?.earth.earth", timeout=120000, polling=50); t1 = pg.evaluate('performance.now()'); pg.wait_for_function("__world.walk()?.stats.started", timeout=180000, polling=50); t2 = pg.evaluate('performance.now()'); kb = sum(size.values()) / 1000
    pg.wait_for_timeout(9000); pg.evaluate("(()=>{const w=__world.walk();w.wokeAt=1e9;const f=w.step.bind(w);w.gl.render=()=>{};window.__go=true;w.step=(d,x,y)=>f(d,0,1)})()"); cdp.send('Profiler.enable'); cdp.send('Profiler.setSamplingInterval', {'interval': 250}); f0 = pg.evaluate("__world.walk().frames"); cdp.send('Profiler.start'); pg.wait_for_timeout(8000); pr = cdp.send('Profiler.stop')['profile']; frames = pg.evaluate("__world.walk().frames") - f0
    nodes = {n['id']: n for n in pr['nodes']}; kid = {k: n['id'] for n in pr['nodes'] for k in n.get('children', [])}; own = {}; total = {}
    for s, d in zip(pr['samples'], pr['timeDeltas']):
        n = nodes[s]['callFrame']['functionName'] or '(無名)'; own[n] = own.get(n, 0) + d; seen = set(); i = s
        while i: f = nodes[i]['callFrame']['functionName'] or '(無名)'; (seen.add(f), total.__setitem__(f, total.get(f, 0) + d)) if f not in seen else None; i = kid.get(i)
    idle = own.get('(idle)', 0); busy = sum(own.values()) - idle
    print(json.dumps({'地球が読めた ms': round(t1), '歩ける ms': round(t2), '受け取った KB': round(kb), '8秒のコマ数': frames, '1コマの計算 ms(絵を除く)': round(busy / 1000 / max(1, frames), 2)}, ensure_ascii=False))
    for name, d in (('そこだけ', own), ('中もふくむ', total)): print(name, [(k, round(v / 1000 / max(1, frames), 2)) for k, v in sorted(d.items(), key=lambda x: -x[1]) if k not in ('(idle)', '(root)', '(program)')][:22])
    b.close()
