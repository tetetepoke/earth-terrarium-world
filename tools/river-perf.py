# 人工河川の負荷：同じ村で、川が無いときと、掘り上がった川があるときを比べる。 使い方: river-perf.py ポート
import os, sys, json
from playwright.sync_api import sync_playwright
port = sys.argv[1]; exe = next((p for p in ('/opt/pw-browsers/chromium', '/usr/bin/chromium') if os.path.isfile(p)), None)
CPU = """(async n=>{const w=__world.walk(),G=w.gl,r=G.render;cancelAnimationFrame(w.raf);let t=performance.now()+1e3;w.last=t;const l=[];G.render=()=>{};for(let i=0;i<n;i++){t+=1000/60;const a=performance.now();w.loop(t);l.push(performance.now()-a);cancelAnimationFrame(w.raf);if(i%60==0)await new Promise(r=>setTimeout(r,0))}G.render=r;G.info.reset();r.call(G,w.scene,w.cam);const o={ms:+(l.reduce((a,b)=>a+b)/n).toFixed(3),max:+Math.max(...l).toFixed(1),calls:G.info.render.calls,tris:G.info.render.triangles};w.last=performance.now();w.raf=requestAnimationFrame(w.loop);return o})"""
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=exe, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']); c = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True); pg = c.new_page()
    pg.goto(f'http://localhost:{port}/'); pg.evaluate("localStorage.setItem('etWorld.walk.v1',JSON.stringify({lat:55,lon:140}))"); pg.goto(f'http://localhost:{port}/#walk'); pg.reload(); pg.wait_for_function("window.__world?.walk()?.stats.started", timeout=120000); pg.wait_for_timeout(12000)
    for n in range(3): print('川なし', pg.evaluate(CPU + '(1200)'))
    print(pg.evaluate("""(async()=>{const w=__world.walk(),W=w.rivers,s=await W.planner.survey(w.dir),far=s.streams.filter(s=>s.up>0.5&&s.q>.01&&s.far>500).sort((a,b)=>a.far-b.far);for(const from of [...far.slice(0,8),null]){const d=await W.planner.draft({to:w.dir,from,w:.6,depth:.8,slope:.001,drop:true,pond:false,outlet:true},s);if(typeof d==='string')continue;const r=await W.create(d,'計測');for(let n=0;n<600&&r.done<Math.ceil((r.pts.length-1)/4);n++){const p=W.plan(r.id);if(typeof p!=='string')for(const x of w.works.D.patches(p.moves))w.T.edit.set(x);await W.next(r.id)}w.ground.dirty?.();w.camp.clock.min+=4320;W.tick();return{len:d.len,cut:d.cut,done:r.done}}})()""")); pg.wait_for_timeout(15000)
    for n in range(3): print('川あり', pg.evaluate(CPU + '(1200)'))
    print('水の計算だけ', pg.evaluate("(()=>{const w=__world.walk(),R=w.rivers.R;let t=performance.now();for(let i=0;i<200;i++)w.rivers.tick(w.camp.now()+i*60000);return ((performance.now()-t)/200).toFixed(3)+' ms/回（0.4秒に1回）'})()"))
    b.close()
