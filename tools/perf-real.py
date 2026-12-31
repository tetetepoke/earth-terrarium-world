# 実時間の連続動作。時計は早回しにしない。使い方: perf-real.py ポート 名前 [分=60] [人数=16]    1分ごとに /tmp/real-名前.log へ書く
# 歩く・立ち止まる・持ち物や集落の画面を開け閉めする・別のアプリへ移って戻る・地球へ戻って回し、また降りる、をくり返す
# パソコンには GPU が無いので、画面の細かさだけは小さくして、1秒30回に近い回数で動くようにする（自動調整は止める）。それ以外は iPhone の初期設定（省電力）のまま
import json, os, sys, time
from playwright.sync_api import sync_playwright
port, name = sys.argv[1:3]; mins = float(sys.argv[3]) if len(sys.argv) > 3 else 60; folk = int(sys.argv[4]) if len(sys.argv) > 4 else 16
here = os.path.dirname(os.path.abspath(__file__)); src = open(os.path.join(here, 'screen-check.py')).read(); perf = open(os.path.join(here, 'perf-check.py')).read()
OPEN = json.loads(next(l for l in src.split('\n') if l.startswith('    OPEN = '))[len('    OPEN = '):]); VILLAGE = perf.split('VILLAGE = r"""')[1].split('"""')[0]
exe = next((p for p in ('/opt/pw-browsers/chromium', '/usr/bin/chromium') if os.path.isfile(p)), None); log = open(f'/tmp/real-{name}.log', 'w')
UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1'
# 描いた回数と、1回の計算・描く命令の時間を数える
COUNT = r"""(()=>{const w=__world.walk(),q=w.quality;q.pace.drew=()=>false;q.globe.drew=()=>false;const R=Object.getPrototypeOf(w);const M=window.__M={n:0,ms:0,max:0};const G=w.gl;G.setPixelRatio(0.3);G.setPixelRatio=()=>{};G.getPixelRatio=()=>0.3;const f=w.loop;w.loop=t=>{const a=performance.now(),k=G.info.render.frame;f(t);const d=performance.now()-a;if(G.info.render.frame!==k){M.n++;M.ms+=d;M.max=Math.max(M.max,d)}};w.wokeAt=1e9})()"""
HIDE = "(h=>{Object.defineProperty(document,'hidden',{value:h,configurable:true});document.dispatchEvent(new Event('visibilitychange'))})"
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=exe, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-precise-memory-info', '--js-flags=--expose-gc'])
    c = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=3, is_mobile=True, has_touch=True, user_agent=UA); pg = c.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:200])); cdp = c.new_cdp_session(pg); cdp.send('Performance.enable')
    pg.goto(f'http://localhost:{port}/#walk-lake'); up = lambda: pg.wait_for_function("window.__world?.walk()?.stats.started", timeout=120000); up(); pg.evaluate(COUNT); pg.evaluate(OPEN); pg.wait_for_timeout(3000); pg.evaluate(f'{VILLAGE}({folk})'); pg.wait_for_timeout(3000)
    pg.touchscreen.tap(200, 700); t0 = time.time(); out = []; step = 0; pg.evaluate("Object.assign(__M,{n:0,ms:0,max:0})")
    def shut():
        if pg.evaluate("!document.querySelector('#sheet').hidden"): pg.evaluate("document.querySelector('#sheet button[data-x]')?.click()"); pg.wait_for_timeout(300)
    for m in range(1, int(mins) + 1):
        until = t0 + m * 60
        while time.time() < until - 4:
            k = step % 6; step += 1
            if k in (0, 1, 3):  # 歩く（ときどき向きを変える）
                pg.keyboard.down('KeyW'); [(pg.keyboard.down(d), pg.wait_for_timeout(700), pg.keyboard.up(d), pg.wait_for_timeout(2500)) for d in ('KeyA', 'KeyD', 'KeyD')]; pg.keyboard.up('KeyW')
            elif k == 2: pg.evaluate("__world.walk().openBag()"); pg.wait_for_timeout(3000); shut(); pg.evaluate("__world.walk().openTown()"); pg.wait_for_timeout(3000); shut()
            elif k == 4: pg.wait_for_timeout(18000)  # 何もしない
            else: pg.evaluate(HIDE + '(true)'); pg.wait_for_timeout(3000); pg.evaluate(HIDE + '(false)'); pg.wait_for_timeout(1000)
        shut()
        if m % 10 == 0:  # 地球へ戻って回し、また降りる
            pg.evaluate("location.hash=''"); pg.wait_for_timeout(1500); pg.evaluate("(async()=>{const v=__world.earth.view;for(let i=0;i<90;i++){v.cam.pan(6,2,844);await new Promise(r=>setTimeout(r,33))}})()"); pg.evaluate("location.hash='#walk-lake'"); pg.wait_for_timeout(500); up(); M = pg.evaluate("({...__M})"); pg.evaluate(COUNT); pg.evaluate(f"Object.assign(__M,{json.dumps(M)})")
        while time.time() < until: pg.wait_for_timeout(200)
        cdp.send('HeapProfiler.collectGarbage'); v = {x['name']: x['value'] for x in cdp.send('Performance.getMetrics')['metrics']}; g = pg.evaluate("(()=>{const w=__world.walk(),I=w.gl.info,E=__world.earth.view.renderer.info,r={...__M,calls:I.render.calls,tris:I.render.triangles,geo:I.memory.geometries,tex:I.memory.textures,egeo:E.memory.geometries,tiles:w.ground.tiles.size,folk:w.people.all.length,rows:0};Object.assign(__M,{n:0,ms:0,max:0});return r})()")
        r = {'min': m, 'fps': round(g['n'] / 60, 1), 'msPerFrame': round(g['ms'] / max(1, g['n']), 2), 'max': round(g['max']), 'heapMB': round(v['JSHeapUsedSize'] / 1e6, 1), 'nodes': int(v['Nodes']), 'listeners': int(v['JSEventListeners']), 'script_s': round(v['ScriptDuration'], 1), **{k: g[k] for k in ('calls', 'tris', 'geo', 'tex', 'egeo', 'tiles', 'folk')}, 'errors': len(errs)}; out.append(r); print(r, file=log, flush=True)
    json.dump({'rows': out, 'errors': errs}, open(f'/tmp/real-{name}.json', 'w'), ensure_ascii=False, indent=1); b.close()
