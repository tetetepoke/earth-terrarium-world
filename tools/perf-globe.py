# 地球の観察画面の負荷。使い方: perf-globe.py ポート 名前    結果は /tmp/globe-名前.json
# 場面（全体・大陸・地域。これより近づくと、歩く画面に変わる）ごとに、止めているとき・回しているときの、画面の書きかえ600回（60回/秒で10秒ぶん）を送り、計算の時間・描いた回数・描く命令・三角形・画素を測る
import json, os, sys, time
from playwright.sync_api import sync_playwright
port, name = sys.argv[1:3]; exe = next((p for p in ('/opt/pw-browsers/chromium', '/usr/bin/chromium') if os.path.isfile(p)), None)
UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1'
# turn：1秒に回す角度の速さ（画面の高さに対する割合）。描く命令は出すが、模擬の GPU は遅いので、画面を小さくして描く（画素は、元の大きさで数える）
RUN = r"""(async turn=>{const v=__world.earth.view,G=v.renderer,rr=G.render,pn=performance.now.bind(performance),raf=window.requestAnimationFrame;cancelAnimationFrame(v.raf);let cb=v.loop,n=0,draw=0,calls=0,tris=0;const F=v.loop;window.requestAnimationFrame=f=>f===v.loop||f===F?(cb=f,1):raf(f);
let t=pn()+1000;performance.now=()=>t;v.lastFrame=t;G.render=function(...a){const x=pn();rr.apply(this,a);draw+=pn()-x;n++;calls=Math.max(calls,G.info.render.calls);tris=Math.max(tris,G.info.render.triangles)};let sum=0,max=0;const h=v.canvas.clientHeight,c=G.domElement,px=c.width*c.height;G.setSize(39,84,false);
for(let i=0;i<600;i++){t+=1000/60;if(turn)v.cam.pan(h*turn/60,h*turn/240,h);const a=pn();cb(t);const d=pn()-a;sum+=d;max=Math.max(max,d);if(i%20===19)await new Promise(r=>setTimeout(r,0))}
performance.now=pn;window.requestAnimationFrame=raf;G.render=rr;v.lastFrame=pn();v.raf=raf(v.loop);v.resize();return{ms:+sum.toFixed(0),max:+max.toFixed(1),draws:n,drawMs:+draw.toFixed(0),calls,tris,px,ratio:G.getPixelRatio(),geo:G.info.memory.geometries,tex:G.info.memory.textures}})"""
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=exe, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-precise-memory-info'])
    c = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=3, is_mobile=True, has_touch=True, user_agent=UA); pg = c.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:200])); out = {}
    t0 = time.time(); pg.goto(f'http://localhost:{port}/'); pg.wait_for_function("window.__world?.earth?.earth", timeout=120000); out['load'] = round(time.time() - t0, 2); pg.wait_for_timeout(6000)
    # 自動調整を止め、設定どおりの画質で比べる
    pg.evaluate("(()=>{const v=__world.earth.view;v.adapt=()=>{};const r=__world.earth.ratio?.()??2;v.pixelRatio=r;v.renderer.setPixelRatio(r);v.lod.quality=1;v.resize()})()")
    for stage, label in ((1, '全体'), (2, '大陸'), (3, '地域')):
        pg.evaluate(f"__world.earth.view.flyToStage({stage})"); pg.wait_for_timeout(12000); out[label + '・止めている'] = pg.evaluate(f'{RUN}(0)'); out[label + '・回している'] = pg.evaluate(f'{RUN}(0.35)'); pg.wait_for_timeout(1500); pg.screenshot(path=f'/tmp/globe-{name}-{stage}.png')
    out['errors'] = errs; json.dump(out, open(f'/tmp/globe-{name}.json', 'w'), ensure_ascii=False, indent=1); b.close()
for k, v in out.items(): print(k, v, flush=True)
