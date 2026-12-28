# 画面の自動確認：npm run build のあと、npx vite preview --port 4180 を動かしてから実行する
import glob, json, os, sys
from playwright.sync_api import sync_playwright
exe = (glob.glob('/opt/pw-browsers/chromium-*/chrome-linux*/chrome') or [None])[0]
out = sys.argv[1] if len(sys.argv) > 1 else '/tmp'
URL = 'http://localhost:4180/'
SAVE = json.dumps({'v': 1, 'savedAt': 1766500000000, 'village': {'name': 'はじまりの村'}, 'inv': [['stone', 3]], 'discovered': ['A00003', 'A00025', 'A00128', 'G1-F002', 'G1-P001', 'G1-T001', 'CL-A031']}, ensure_ascii=False)
bad = []
ANIMALS = "[...__world.store.found.keys()].filter(k=>/^(A|CL-A)/.test(k)).length"
def ok(name, cond, info=''):
    print('OK ' if cond else 'NG ', name, info)
    if not cond: bad.append(name)
FIT = """()=>{const w=innerWidth,h=innerHeight,r=[];for(const b of document.querySelectorAll('button,a,input:not([hidden])')){if(!b.offsetParent&&getComputedStyle(b).position!=='fixed')continue;const q=b.getBoundingClientRect();if(!q.width||q.bottom<0||q.top>h)continue;if(b.closest('.at-cats,.cats'))continue;if(q.left<-1||q.right>w+1)r.push('はみ出し '+b.innerText);if(q.height<40||q.width<40)r.push('小さい '+b.innerText+' '+Math.round(q.width)+'x'+Math.round(q.height))}return r}"""
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=exe, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    for name, w, h in [v for v in [('tate', 390, 844), ('yoko', 844, 390)] if os.environ.get('ONLY', v[0]) == v[0]]:
        c = b.new_context(viewport={'width': w, 'height': h}, is_mobile=True, has_touch=True); pg = c.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)[:200])); pg.on('console', lambda m: errs.append(m.text[:200]) if m.type == 'error' else None)
        pg.add_init_script(f"if(!localStorage.getItem('earthTerrarium.g1.play.v1'))localStorage.setItem('earthTerrarium.g1.play.v1',{json.dumps(SAVE)})")
        # 天気は時刻で変わるので、確認の間は晴れにしておき、雨と雪は決めた所で降らせる
        pg.add_init_script("window.SKY='clear';setInterval(()=>{const w=window.__world&&__world.walk&&__world.walk();if(!w||!w.weather||w.weather.fixed)return;const p=Object.getPrototypeOf(w.weather);p.fixed=true;p.wet=()=>SKY!=='clear';p.at=()=>SKY},20)")
        shot = lambda n: pg.screenshot(path=f'{out}/{name}-{n}.png')
        def fit(n): r = pg.evaluate(FIT); ok(f'{name} {n} 収まり', not r, r[:4])
        pg.goto(URL); pg.wait_for_function("document.querySelector('#load')?.hidden", timeout=60000); pg.wait_for_timeout(3500); shot('1earth'); fit('地球')
        n = pg.evaluate("[...document.querySelectorAll('button')].filter(b=>b.offsetParent||b.closest('nav')).length"); ok(f'{name} 見えるボタン4つ以下', n <= 4, n)
        pg.evaluate("__world.earth.suggest()"); pg.wait_for_function("!document.querySelector('.live')?.textContent.includes('調べて')", timeout=40000); pg.wait_for_timeout(1500); shot('2place'); fit('場所')
        pg.click('[data-a=mark]'); pg.wait_for_timeout(600); ok(f'{name} 帰る場所', pg.evaluate("__world.store.home!==null&&__world.store.saved"))
        pg.click('nav [data-t=adventure]'); pg.wait_for_timeout(500); shot('3adventure'); fit('冒険'); ok(f'{name} 村の名前', 'はじまりの村' in pg.inner_text('#adventure'))
        pg.click('#adventure .go'); pg.wait_for_timeout(1600); shot('4home'); pg.click('[data-a=land]'); pg.wait_for_function("__world.walk()?.stats.started&&__world.walk().stats.animals>0", timeout=60000); pg.wait_for_timeout(3000); shot('5land'); pg.click('[data-a=info]'); pg.wait_for_selector('#sheet canvas'); pg.wait_for_timeout(500); shot('9here'); fit('今いる所の地図'); pg.click('#sheet button[data-x]'); fit('降りた所')
        pg.evaluate("__world.walk().wokeAt=1e9;window.d0=[...__world.walk().dir]"); pg.keyboard.down('KeyW'); pg.wait_for_timeout(2000); w1 = pg.evaluate('__world.walk().stats.act'); pg.keyboard.down('ShiftLeft'); pg.wait_for_timeout(2000); w2 = pg.evaluate('__world.walk().stats.act'); far = pg.evaluate('Math.hypot(...__world.walk().dir.map((v,i)=>v-d0[i]))*__world.walk().T.R'); pg.evaluate('window.J=0;window.I=setInterval(()=>{J=Math.max(J,__world.walk().stats.air)},20)'); pg.click('[data-a=jump]'); pg.wait_for_timeout(900); w3 = pg.evaluate('clearInterval(I),J'); pg.keyboard.up('KeyW'); pg.keyboard.up('ShiftLeft')
        ok(f'{name} 歩く・走る・跳ぶ', w1 == 'Walk' and w2 == 'Run' and far > 3 and w3 > 0.05, [w1, w2, round(far, 1), round(w3, 2)])
        pg.click('[data-a=high]'); pg.wait_for_timeout(9000); shot('5high'); fit('上から'); pg.click('[data-a=high]'); pg.wait_for_timeout(4000); pg.click('[data-a=info]'); pg.wait_for_timeout(500); shot('5info'); fit('地形の情報'); pg.click('#sheet button[data-x]')
        # 近くの石まで行き、ボタンで拾う
        pg.evaluate('''()=>{const w=__world.walk(),G=w.ground,D=t=>Math.hypot(...G.where(t).map((v,i)=>v-w.dir[i]*w.radius)),t=G.things.filter(t=>t.shape===7).sort((a,b)=>D(a)-D(b))[0],p=G.where(t),l=Math.hypot(...p),d=p.map((x,i)=>x/l-w.look[i]*1.3/l),m=Math.hypot(...d);w.dir=d.map(x=>x/m)}''')
        pg.wait_for_selector('[data-a=act]:not([hidden])', timeout=20000); pg.wait_for_timeout(1500); shot('5act'); fit('採るボタン'); pg.click('[data-a=act]'); pg.wait_for_function("Object.keys(__world.store.bag).length>0", timeout=15000); pg.wait_for_timeout(500); shot('5got')
        hit = pg.evaluate('''()=>{const t=document.querySelector('#toast').getBoundingClientRect();return [...document.querySelectorAll('#walk button:not([hidden])')].filter(b=>{const q=b.getBoundingClientRect();return q.left<t.right&&q.right>t.left&&q.top<t.bottom&&q.bottom>t.top}).map(b=>b.innerText)}'''); ok(f'{name} 知らせがボタンに重ならない', not hit, hit)
        pg.click('[data-a=bag]'); pg.wait_for_timeout(500); shot('5bag'); fit('持ち物'); ok(f'{name} 採った物が持ち物に入る', '×' in pg.inner_text('#sheet')); pg.click('#sheet button[data-x]')
        # 道具を作り、石斧で木を切り倒す
        pg.evaluate("__world.store.change(h=>{Object.assign(h.items,{stone:2,flint:1,branch:2,fiber:6});return[]})"); pg.click('[data-a=bag]'); pg.click('[data-tab=make]'); pg.wait_for_timeout(300); shot('5make'); fit('道具を作る')
        for r in ('flake', 'cord', 'cord', 'axe'): pg.click(f'[data-make={r}]'); pg.wait_for_timeout(500)
        ok(f'{name} 石斧を作って手に持つ', pg.evaluate("__world.store.held") == 'stone_axe', pg.evaluate("JSON.stringify(__world.store.bag)")); pg.click('[data-tab=have]'); pg.wait_for_timeout(300); shot('5have'); fit('持っている物'); pg.click('#sheet button[data-x]')
        pg.wait_for_function("__world.walk().ground.things.some(t=>t.shape<4)", timeout=20000)
        pg.evaluate('''()=>{const w=__world.walk(),G=w.ground,D=t=>Math.hypot(...G.where(t).map((v,i)=>v-w.dir[i]*w.radius)),E=(a,b)=>Math.hypot(...G.where(a).map((v,i)=>v-G.where(b)[i])),t=G.things.filter(t=>t.shape<4&&!G.things.some(o=>o!==t&&E(o,t)<4)).sort((a,b)=>D(a)-D(b))[0],p=G.where(t),l=Math.hypot(...p),d=p.map((x,i)=>x/l-w.look[i]*1.5/l),m=Math.hypot(...d);w.dir=d.map(x=>x/m)}''')
        pg.wait_for_selector('[data-a=fell]:not([hidden])', timeout=20000); pg.wait_for_timeout(2500); shot('5axe'); fit('木のそば'); pg.click('[data-a=fell]'); pg.wait_for_function("__world.store.bag.log>0", timeout=20000); pg.wait_for_timeout(500); shot('5fall'); pg.wait_for_timeout(4000); shot('5stump')
        ok(f'{name} 木を切り倒すと切り株になる', pg.evaluate("[...__world.store.taken.values()].some(t=>t.felled)"))
        # 焚き火を作り、火をつけ、肉を焼いて食べる
        pg.evaluate("__world.store.change(h=>{Object.assign(h.items,{stone:4,dry_grass:3,dry_branch:5,hand_drill:1,raw_meat:3,berries:2,branch:2,bark_container:1});return[]})"); pg.evaluate("__world.walk().camp.body.kcal=700"); pg.click('[data-a=bag]'); pg.click('[data-tab=make]'); pg.wait_for_timeout(300); pg.click('[data-fire]')
        for _ in range(25):
            pg.wait_for_timeout(1500)
            if pg.evaluate("__world.walk().camp.fires.length"): break
            print('   焚き火', pg.inner_text('#toast')); pg.evaluate("(()=>{const w=__world.walk();w.turn(1.1,0);w.face=w.look;const m=[0,1,2].map(i=>w.dir[i]+w.look[i]*30/w.T.R),n=Math.hypot(...m);w.dir=m.map(x=>x/n);w.busy=0})()"); pg.wait_for_timeout(1500); pg.click('#sheet button[data-x]') if pg.is_visible('#sheet button[data-x]') else None; pg.click('[data-a=bag]'); pg.click('[data-tab=make]'); pg.click('[data-fire]')
        for _ in range(15):
            if pg.evaluate("__world.walk().camp.fires[0].lit"): break
            pg.wait_for_selector('[data-a=fire]:not([hidden])', timeout=20000); pg.click('[data-a=fire]'); pg.wait_for_timeout(2200)
        pg.wait_for_selector('[data-a=cook]:not([hidden])', timeout=20000); pg.wait_for_timeout(600); shot('7fire'); fit('焚き火'); pg.click('[data-a=cook]'); pg.wait_for_timeout(400); shot('7cook'); fit('料理'); pg.click('[data-t="1"]'); pg.click('[data-more=raw_meat]'); pg.click('[data-more=berries]'); pg.wait_for_timeout(200); shot('7mix'); fit('組み合わせ'); pg.click('[data-own]'); pg.wait_for_function("__world.store.bag.berry_meat>0", timeout=20000); pg.wait_for_timeout(400); shot('7done'); fit('できた')
        pg.evaluate("__world.walk().hp=50"); k0 = pg.evaluate("__world.walk().stats.kcal"); pg.click('[data-a=bag]'); pg.wait_for_timeout(300); shot('7eat'); fit('食べ物'); pg.click('[data-eat=berry_meat]'); pg.wait_for_function("!__world.store.bag.berry_meat", timeout=10000); st = pg.evaluate("[__world.walk().stats.kcal,__world.walk().hp]"); ok(f'{name} 焼いて食べると、おなかと体力が戻る', st[0] > k0 + 200 and st[1] > 60, st); pg.click('#sheet button[data-x]')
        pg.wait_for_timeout(800); hit = pg.evaluate('''()=>{const v=document.querySelector('.vitals').getBoundingClientRect(),q=[...document.querySelectorAll('#walk button:not([hidden]),#toast')].map(b=>[b.innerText,b.getBoundingClientRect()]).filter(([,r])=>r.width&&r.left<v.right&&r.right>v.left&&r.top<v.bottom&&r.bottom>v.top).map(x=>x[0]);return q}'''); ok(f'{name} 体の様子がボタンや知らせに重ならない', not hit, hit)
        # 服を着て、寝床と小屋を建て、夜に眠って朝に起きる
        pg.evaluate("__world.store.change(h=>{Object.assign(h.items,{hide:3,cord:8,flake:2,leaves:30,branch:30});return[]})"); pg.click('[data-a=bag]'); pg.click('[data-tab=make]'); pg.click('[data-make=fur_vest]'); pg.wait_for_timeout(600); pg.click('[data-tab=have]'); pg.wait_for_timeout(300); fit('服'); ok(f'{name} 服を作ると身につく', pg.evaluate("__world.store.gear.body") == 'fur_vest'); pg.click('#sheet button[data-x]')
        for kind in ('bed', 'shelter'):
            for k in range(12):
                n1 = pg.evaluate("__world.walk().camp.houses.length"); pg.evaluate("__world.walk().busy=0"); pg.click('[data-a=bag]'); pg.click('[data-tab=make]'); pg.click(f'[data-house={kind}]'); pg.wait_for_timeout(1800)
                if pg.evaluate("__world.walk().camp.houses.length") > n1: break
                if pg.is_visible('#sheet button[data-x]'): pg.click('#sheet button[data-x]')
                pg.evaluate("__world.walk().turn(0.9,0)"); pg.keyboard.down('KeyW'); pg.wait_for_timeout(1500); pg.keyboard.up('KeyW'); pg.wait_for_timeout(300)
            pg.wait_for_timeout(900); shot(f'8{kind}')
        ok(f'{name} 寝床と小屋を建てる', pg.evaluate("__world.walk().camp.houses.map(h=>h.kind).sort().join()") == 'bed,shelter')
        pg.evaluate("(()=>{const w=__world.walk(),h=w.camp.houses.find(h=>h.kind==='bed'),a=h.lat*Math.PI/180,o=h.lon*Math.PI/180;w.dir=[Math.sin(o)*Math.cos(a),Math.sin(a),Math.cos(o)*Math.cos(a)];w.camp.clock.min+=((21.5-w.hour()+24)%24)*60;w.camp.body.fatigue=60;w.camp.body.temp=37})()"); pg.wait_for_selector('[data-a=sleep]:not([hidden])', timeout=20000); pg.wait_for_timeout(900); shot('8night'); fit('夜'); pg.click('[data-a=sleep]'); pg.wait_for_timeout(2500); shot('8sleep'); fit('眠る'); pg.wait_for_function("!__world.walk().stats.asleep", timeout=120000); st = pg.evaluate("(()=>{const s=__world.walk().stats;return [s.hour,s.fatigue]})()"); ok(f'{name} 眠ると朝になり、疲れが取れる', 5 < st[0] < 12 and st[1] < 20, st); pg.wait_for_timeout(1200); shot('8morning'); up = pg.evaluate("(()=>{const w=__world.walk();let q=null;w.hero.traverse(o=>{if(o.name==='Hips')q=o.quaternion.toArray()});return {tilt:q,mix:w.stats.blend}})()"); ok(f'{name} 起きると、まっすぐ立つ', abs(up['tilt'][0]) < 0.12 and 'Sleep' not in up['mix'], up); pg.evaluate("(()=>{const w=__world.walk();w.camp.clock.min+=((11-w.hour()+24)%24)*60;w.camp.body.temp=37})()")
        # 物置・柵・畑・丸太の家：開けた所で順に建てる
        pg.evaluate("(()=>{const w=__world.walk();w.camp.body.kcal=2000;w.camp.body.water=2.5;w.wokeAt=1e9})()"); pg.evaluate("__world.store.change(h=>{Object.assign(h.items,{branch:60,bark:8,cord:12,flake:3,stone:9,log:30,dry_grass:14,berries:9,wild_yam:3,amaranth:4,water_bark:2,bark_container:1});return[]})")
        def raise_(kind, step=1.6):
            for k in range(40):
                n1 = pg.evaluate("__world.walk().camp.houses.length"); pg.evaluate("__world.walk().busy=0"); pg.click('[data-a=bag]'); pg.click('[data-tab=make]'); pg.click(f'[data-house={kind}]'); pg.wait_for_timeout(1700)
                if pg.evaluate("__world.walk().camp.houses.length") > n1: return True
                if k % 8 == 7: print('   ', kind, k, pg.inner_text('#toast'))
                if k % 8 == 7 and kind == 'pen': # 坂ばかりの所に降りたときは、近くの平らな陸へ移る
                    pg.evaluate("(()=>{const w=__world.walk(),R=w.T.R,d=w.dir,x=w.look,y=[d[1]*x[2]-d[2]*x[1],d[2]*x[0]-d[0]*x[2],d[0]*x[1]-d[1]*x[0]],at=(p,u,v)=>{const m=p.map((c,i)=>c+(x[i]*u+y[i]*v)/R),n=Math.hypot(...m);return m.map(c=>c/n)};let best=null,bs=9;for(let i=0;i<240;i++){const r=15+i*.6,a=i*2.4,q=at(d,Math.cos(a)*r,Math.sin(a)*r),s=[[0,0],[4,0],[-4,0],[0,4],[0,-4]].map(o=>w.T.sample(at(q,...o)));if(s.some(o=>o.kind!=='land'||o.bank<15))continue;const h=s.map(o=>o.height),g=Math.max(...h)-Math.min(...h);if(g<bs){bs=g;best=q}}if(best)w.dir=best})()"); pg.wait_for_timeout(2500)
                if pg.is_visible('#sheet button[data-x]'): pg.click('#sheet button[data-x]')
                pg.evaluate(f"(()=>{{const w=__world.walk();w.turn(0.9,0);w.face=w.look;const m=[0,1,2].map(i=>w.dir[i]+w.look[i]*{step*2+k*0.6}/w.T.R),n=Math.hypot(...m);w.dir=m.map(x=>x/n)}})()"); pg.wait_for_timeout(1200)
            return False
        AT = """(a)=>{const [kind,x,z]=a,w=__world.walk(),l=w.camp.houses.filter(h=>h.kind===kind),f=w.yard.frame(l[l.length-1]),R=w.T.R,m=[0,1,2].map(i=>f.d[i]+f.x[i]*x/R+f.z[i]*z/R),n=Math.hypot(...m);w.dir=m.map(v=>v/n);w.look=f.z.map(v=>-v);w.face=w.look}"""
        ok(f'{name} 物置を作る', raise_('storage')); pg.evaluate(AT, ['storage', 0, 1.4]); pg.wait_for_selector('[data-a=store]:not([hidden])', timeout=20000); pg.wait_for_timeout(600); shot('7storage'); fit('物置のそば'); pg.click('[data-a=store]'); pg.wait_for_selector('[data-mv=stone]'); shot('7store'); fit('物置'); pg.click('[data-mv=stone][data-n="1"]'); pg.wait_for_timeout(400); pg.click('[data-o="1"]'); pg.wait_for_timeout(300); shot('7out'); fit('物置から出す'); ok(f'{name} 物置にしまう', pg.evaluate("__world.store.camp.houses.some(h=>h.items&&h.items.stone===1)")); pg.click('#sheet button[data-x]')
        ok(f'{name} 畑を作る', raise_('farm', 2.2)); pg.evaluate(AT, ['farm', 0, 2.1]); pg.wait_for_selector('[data-a=farm]:not([hidden])', timeout=20000); pg.click('[data-a=farm]'); pg.wait_for_timeout(500); shot('7sow'); fit('植える物'); sow = pg.query_selector('[data-sow]:not([disabled])')
        if sow:
            sow.click(); pg.wait_for_timeout(1800); shot('7planted'); pg.click('[data-a=farm]'); pg.wait_for_timeout(500); shot('7farm'); fit('畑のようす'); 
            if pg.is_visible('#sheet button[data-x]'): pg.click('#sheet button[data-x]')
            pg.evaluate("__world.walk().camp.houses.find(h=>h.crop).crop.growth=1"); pg.wait_for_timeout(3000); shot('7ripe'); pg.click('[data-a=farm]'); pg.wait_for_timeout(1500); ok(f'{name} 収穫する', pg.evaluate("__world.store.camp.houses.every(h=>!h.crop)"))
        else: print('   この土地では、手持ちの種が育たない'); pg.click('#sheet button[data-x]')
        ok(f'{name} 柵を立てる', raise_('fence')); pg.evaluate("(()=>{const w=__world.walk(),s=w.yard.frame(w.camp.houses.at(-1)).x,m=[0,1,2].map(i=>w.dir[i]+s[i]*2.1/w.T.R),n=Math.hypot(...m);w.dir=m.map(x=>x/n)})()"); pg.click('[data-a=bag]'); pg.click('[data-tab=make]'); pg.click('[data-house=fence]'); pg.wait_for_timeout(1500); shot('7fence')
        ok(f'{name} 家の場所を決める', raise_('cabin', 3)); pg.evaluate(AT, ['cabin', 0, 3.0])
        for k in range(60):
            if pg.evaluate("__world.walk().camp.houses.find(h=>h.kind==='cabin').stage") >= 25: break
            pg.evaluate("__world.walk().busy=0"); pg.wait_for_timeout(120)
            if pg.is_visible('[data-a=stack]'): pg.click('[data-a=stack]')
            if k == 9: pg.wait_for_timeout(500); shot('7walls'); fit('丸太を積む')
        ok(f'{name} 丸太の家ができる', pg.evaluate("__world.store.camp.houses.some(h=>h.stage===25)")); pg.evaluate(AT, ['cabin', 0.8, 8]); pg.wait_for_timeout(2500); shot('7cabin'); pg.evaluate(AT, ['cabin', 0, 0]); pg.wait_for_timeout(2500); shot('7inside'); ok(f'{name} 家の中は屋内になる', pg.evaluate("__world.walk().indoors()")); fit('家の中'); pg.evaluate(AT, ['cabin', 0, 9]); pg.wait_for_timeout(1500)
        # 人：野営地へ行き、話し、食べ物をあげて、仲間にする
        TO = '''()=>{const w=__world.walk(),f=w.people.all.find(f=>f.p.role==='wild')||w.people.all[0],k=2.4/w.T.R,m=[0,1,2].map(i=>f.d[i]+w.look[i]*-k),n=Math.hypot(...m);w.dir=m.map(x=>x/n);w.face=w.look;w.wokeAt=1e9;return f.p.name}'''
        ok(f'{name} 近くにだれかの野営地がある', pg.evaluate("__world.walk().people.camps().size") > 0)
        pg.evaluate('''()=>{const w=__world.walk(),h=[...w.people.camps().values()][0],m=[0,1,2].map(i=>h[i]-w.look[i]*70/w.T.R),n=Math.hypot(...m);w.dir=m.map(x=>x/n);w.wokeAt=1e9}'''); pg.wait_for_timeout(4000); shot('8smoke')
        pg.evaluate("__world.store.change(h=>{h.items.cooked_meat=6;return[]})"); who = pg.evaluate(TO); pg.wait_for_selector('[data-a=chat]:not([hidden])', timeout=20000); pg.wait_for_timeout(2500); shot('8folk'); fit('人がいる')
        pg.evaluate(TO); pg.wait_for_timeout(200); pg.click('[data-a=chat]'); pg.wait_for_selector('[data-t=talk]'); pg.wait_for_timeout(400); shot('8talk'); fit('話す'); pg.click('[data-t=talk]'); pg.wait_for_timeout(500)
        for _ in range(3): pg.click('[data-t=food]'); pg.click('[data-g=cooked_meat]'); pg.wait_for_timeout(400)
        pg.click('[data-t=food]'); pg.wait_for_timeout(300); shot('8give'); fit('食べ物をあげる'); pg.click('[data-t=back]'); ok(f'{name} 食べ物をあげると仲良くなる', pg.evaluate("__world.store.bag.cooked_meat===3&&__world.store.folk[0].p.trust>20"), pg.evaluate("__world.store.folk[0].p.trust"))
        pg.evaluate("(()=>{const f=__world.walk().people.all.find(f=>f.p.met);f.p.trust=80;f.p.mood=.6})()"); pg.click('[data-t=invite]'); pg.wait_for_timeout(600); shot('8mate'); ok(f'{name} 仲間になる', pg.evaluate("__world.walk().stats.mates===1&&__world.store.folk[0].p.role==='follow'"), who); pg.click('#sheet button[data-x]')
        pg.evaluate("__world.walk().turn(1.6,0)"); pg.keyboard.down('KeyW'); pg.wait_for_timeout(5000); pg.keyboard.up('KeyW'); pg.wait_for_timeout(2500); pg.evaluate("__world.walk().turn(3.1,0)"); pg.wait_for_timeout(700); shot('8follow'); fit('仲間と歩く')
        gap = pg.evaluate("(()=>{const w=__world.walk(),f=w.people.mates[0];return Math.hypot(...f.d.map((x,i)=>x-w.dir[i]))*w.T.R})()"); ok(f'{name} 仲間がついて来る', gap < 8, gap)
        # 村：物置へ戻り、村をつくって住んでもらい、仕事を頼む
        pg.evaluate(AT, ['storage', 0, 4.5]); pg.evaluate("(()=>{const w=__world.walk();w.wokeAt=1e9;w.camp.clock.min+=((10-w.hour()+24)%24)*60;w.camp.body.temp=37;w.people.mates.forEach(f=>{f.p.kcal=2200;f.p.energy=100;f.p.doing='follow'})})()"); pg.wait_for_timeout(3500)
        pg.evaluate("(()=>{const w=__world.walk();w.openTalk('',false,w.people.mates[0])})()"); pg.wait_for_selector('[data-t=live]'); shot('6ask'); fit('住んでもらう'); pg.click('[data-t=live]'); pg.wait_for_selector('#sheet form'); shot('6name'); fit('村の名前'); pg.click('#sheet form .go'); pg.wait_for_selector('[data-w=gather]'); shot('6work'); fit('仕事を頼む'); pg.click('[data-w=gather]'); pg.wait_for_selector('[data-t=village]'); pg.wait_for_timeout(300); fit('住民と話す'); ok(f'{name} 村に住む', pg.evaluate("__world.store.camp.village!==null&&__world.store.folk.some(f=>f.p.role==='resident'&&f.p.job==='gather')"))
        SUM = "Object.values(__world.walk().hamlet.stock()).reduce((a,b)=>a+b,0)"; b0 = pg.evaluate(SUM); pg.click('[data-t=village]'); pg.wait_for_selector('.spots li'); pg.wait_for_timeout(300); shot('6village'); fit('村のようす'); pg.click('#sheet button[data-x]')
        try: pg.wait_for_function(f"{SUM}>{b0}", timeout=150000); done = True
        except Exception: done = False
        shot('6stock'); ok(f'{name} 住民が集めて物置に入れる', done, pg.evaluate("(()=>{const w=__world.walk(),f=w.people.residents[0];return [f.p.doing,f.p.job,!!f.task,w.hamlet.stock()]})()"))
        b0 = pg.evaluate(SUM); pg.evaluate("(()=>{const w=__world.walk();window.left=w.springs(90,w.center()).filter(s=>w.hamlet.worth(s,w.people.residents[0].p)).length;w.camp.village.seen-=6e5;window.gone0=w.camp.now()-3e5})()"); pg.wait_for_function('__world.walk().camp.village.seen>gone0', timeout=60000); pg.wait_for_function('!__world.walk().catching', timeout=60000); shot('6away'); left = pg.evaluate('left'); ok(f'{name} 留守の間の仕事', pg.evaluate(SUM) >= b0 + min(5, left), [b0, pg.evaluate(SUM), '採れる所', left])
        pg.evaluate("(()=>{const w=__world.walk();w.people.residents[0].p.job='hunt';const o=w.animals.beasts.filter(o=>o.b.sp.huntable&&o.b.sp.temperament==='shy');window.h0=o.length})()"); print('   狩れる動物', pg.evaluate("h0")); pg.wait_for_timeout(6000); shot('6hunt'); pg.evaluate("__world.walk().people.residents[0].p.job='gather'")
        pg.click('[data-a=info]'); pg.wait_for_selector('#sheet [data-a=village]'); shot('6info'); fit('地図から村へ'); pg.click('#sheet button[data-x]')
        # 飼育：わな・囲いを作り、しゃがんで近づいて捕まえ、囲いに入れて、えさをあげる
        pg.evaluate("__world.store.change(h=>{Object.assign(h.items,{branch:40,cord:12,flake:3,dry_grass:20,leaves:20,berries:20});return[]})"); ok(f'{name} わなをしかける', raise_('trap')); pg.wait_for_timeout(400); shot('3trap')
        ok(f'{name} 囲いを作る', raise_('pen', 4)); PEN = "__world.walk().camp.houses.find(h=>h.kind==='pen')"; pg.evaluate(AT, ['pen', 0, 7.5]); pg.wait_for_timeout(2500); shot('3pen')
        CATCH = """()=>{const w=__world.walk(),o=w.animals.beasts.find(o=>o.b.mood!=='dead'&&o.b.sp.temperament==='shy'&&o.b.sp.tame>0&&o.b.sp.massKg<=120);if(!o)return null;const b=o.b,m=[0,1,2].map(i=>b.d[i]-b.h[i]*3.5/w.T.R),n=Math.hypot(...m);w.dir=m.map(x=>x/n);w.crouch=true;b.mood='graze';b.timer=9;b.speed=0;return b.sp.name}"""
        who = None
        for _ in range(25):
            who = pg.evaluate(CATCH)
            if who: # ボタンは6こまごとに見直すので、遅い環境では長めに待つ
                try: pg.wait_for_selector('[data-a=lasso]:not([hidden])', timeout=4000)
                except Exception: pass
            if who and pg.is_visible('[data-a=lasso]'): break
            pg.evaluate("(()=>{const w=__world.walk(),m=[0,1,2].map(i=>w.dir[i]+w.look[i]*(w.animals.beasts.length?2:45)/w.T.R),n=Math.hypot(...m);w.dir=m.map(x=>x/n)})()"); pg.wait_for_timeout(900)
        shot('3lasso'); fit('捕まえる')
        try: pg.click('[data-a=lasso]', timeout=3000); pg.wait_for_function("__world.walk().camp.led.length>0", timeout=8000)
        except Exception: pass
        ok(f'{name} ひもで捕まえる', pg.evaluate("__world.store.camp.led.length") == 1, who); pg.wait_for_timeout(1500); shot('3led'); pg.evaluate("(()=>{const w=__world.walk();w.crouch=false;w.wokeAt=1e9})()")
        pg.evaluate("(async()=>{const c=__world.walk().camp;await c.capture('guineafowl');await c.capture('rabbit')})()"); pg.evaluate(AT, ['pen', 0, 4.2]); pg.wait_for_timeout(2500); shot('3bring'); pg.click('[data-a=pen]'); pg.wait_for_selector('#sheet [data-f]'); pg.wait_for_timeout(500); shot('3sheet'); fit('囲い'); ok(f'{name} 囲いに入れる', pg.evaluate(PEN + ".herd.length===3&&__world.store.camp.led.length===0")); pg.click('#sheet [data-f]'); pg.wait_for_timeout(600); ok(f'{name} えさを入れる', pg.evaluate("Object.values(" + PEN + ".items).reduce((a,b)=>a+b,0)") >= 1); pg.click('#sheet button[data-x]'); pg.evaluate(AT, ['pen', 0, 6.5]); pg.wait_for_timeout(5000); shot('3herd'); ok(f'{name} 囲いの動物が見える', pg.evaluate("__world.walk().stats.pets") >= 3, pg.evaluate("__world.walk().stats.pets"))
        pg.evaluate("(()=>{const p=" + PEN + ";p.items.egg=2})()"); pg.evaluate(AT, ['pen', 0, 4.2]); pg.wait_for_function("document.querySelector('[data-a=pen]').textContent.includes('卵')", timeout=15000); pg.click('[data-a=pen]'); pg.wait_for_timeout(1500); ok(f'{name} 卵を集める', pg.evaluate("__world.store.bag.egg===2")); pg.evaluate(AT, ['storage', 0, 4.5]); pg.wait_for_timeout(1500)
        # 作業台：物置の材料で作る。建築：住民が、物置の材料で寝床を建てる
        pg.evaluate("__world.store.change(h=>{Object.assign(h.items,{branch:12,bark:4,cord:4,stone:6,flake:2});return[]})"); pg.evaluate(AT, ['storage', 0, 5]); pg.wait_for_timeout(1200); ok(f'{name} 作業台を作る', raise_('workbench')); pg.evaluate("(()=>{const w=__world.walk(),b=w.camp.houses.find(h=>h.kind==='workbench'),s=w.camp.houses.find(h=>h.kind==='storage');window.far=w.apart(w.yard.frame(b).d,w.yard.frame(s).d);if(far>18){b.lat=s.lat+0.00005;b.lon=s.lon}s.items={...s.items,fiber:40,branch:10,leaves:12}})()")
        pg.evaluate(AT, ['workbench', 0, 1.5]); pg.wait_for_selector('[data-a=bench]:not([hidden])', timeout=20000); pg.wait_for_timeout(700); shot('4bench'); fit('作業台のそば'); c0 = pg.evaluate("__world.store.bag.cord||0"); pg.evaluate("__world.store.change(h=>{delete h.items.fiber;return[]})"); pg.click('[data-a=bench]'); pg.wait_for_selector('[data-many=cord]'); pg.wait_for_timeout(300); shot('4craft'); fit('作業台で作る'); pg.click('[data-many=cord]'); pg.wait_for_timeout(900); ok(f'{name} 物置の材料でまとめて作る', pg.evaluate("__world.store.bag.cord||0") == c0 + 5 and pg.evaluate("__world.store.camp.houses.find(h=>h.kind==='storage').items.fiber") == 25, [c0, pg.evaluate("__world.store.bag.cord")]); pg.click('#sheet button[data-x]')
        pg.evaluate(AT, ['storage', 0, 5]); beds = "__world.walk().camp.houses.filter(h=>h.kind==='bed').length"; n0 = pg.evaluate(beds); pg.evaluate("(()=>{const w=__world.walk(),f=w.people.residents[0];w.hamlet.beds=()=>[];f.p.job='build';f.p.kcal=2200;f.p.energy=100;f.task=null;f.throwAt=0;w.wokeAt=1e9;w.camp.clock.min+=((10-w.hour()+24)%24)*60})()")
        try: pg.wait_for_function(f"{beds}>{n0}", timeout=120000); done = True
        except Exception: done = False
        pg.wait_for_timeout(800); shot('4built'); ok(f'{name} 住民が寝床を建てる', done, pg.evaluate("(()=>{const w=__world.walk(),f=w.people.residents[0];return [f.p.doing,!!f.task,JSON.stringify(w.hamlet.buildJob(1)),w.hamlet.stock().branch]})()")); pg.evaluate("(()=>{const w=__world.walk();delete w.hamlet.beds;w.people.residents[0].p.job='gather'})()"); pg.evaluate(AT, ['storage', 0, 4.5]); pg.wait_for_timeout(1000)
        # 家の中にいる住民が、戸口を通って、家の裏の用事へ行ける
        walkout = "(()=>{const w=__world.walk(),h=w.camp.houses.find(h=>h.kind==='cabin'&&h.stage===25);if(!h)return null;const f=w.people.residents[0],y=w.yard.frame(h),R=w.T.R,at=(x,z)=>{const m=[0,1,2].map(i=>y.d[i]+y.x[i]*x/R+y.z[i]*z/R),n=Math.hypot(...m);return m.map(v=>v/n)};f.d=at(0,-0.8);f.p.doing='idle';f.p.job=null;window.OUT=false;const to=at(0,-6);f.task={at:()=>to,stop:1.2,speed:1.9,until:w.clock+300,reach:()=>{window.OUT=true;f.task=null}};w.dir=at(5,4);w.look=[0,1,2].map(i=>y.d[i]*0-y.x[i]*.8-y.z[i]*.6);w.face=w.look;return true})()"
        ok(f'{name} 丸太の家がある', pg.evaluate(walkout) is True)
        if True:
            pg.wait_for_timeout(1500); shot('4out')
            try: pg.wait_for_function("window.OUT", timeout=90000); out_ok = True
            except Exception: out_ok = False
            ok(f'{name} 住民が家から出て、裏の用事へ行く', out_ok); pg.evaluate("__world.walk().people.residents[0].p.job='gather'"); pg.evaluate(AT, ['storage', 0, 4.5]); pg.wait_for_timeout(1000)
        # 雨と雪：空が暗くなり、降って、体がぬれる。家の中ではぬれない
        pg.evaluate("(()=>{const w=__world.walk();for(let i=0;i<12&&w.indoors();i++){const m=[0,1,2].map(k=>w.dir[k]-w.look[k]*2/w.T.R),n=Math.hypot(...m);w.dir=m.map(x=>x/n)}})()"); pg.wait_for_timeout(300)
        t0 = pg.evaluate("__world.walk().env().tempC"); pg.evaluate("SKY='rain'"); pg.wait_for_function("__world.walk().stats.sky==='rain'", timeout=20000); pg.wait_for_timeout(1200); shot('0drops'); pg.wait_for_timeout(5000); shot('0rain'); fit('雨'); r = pg.evaluate("(()=>{const w=__world.walk();return [w.around().wet,w.env().tempC,document.querySelector('.where').textContent]})()"); ok(f'{name} 雨でぬれて、気温が下がる', r[0] and r[1] < t0 - 1 and '🌧' in r[2], [t0, r])
        pg.click('[data-a=info]'); pg.wait_for_timeout(400); ok(f'{name} 天気の説明', '雨' in pg.inner_text('#sheet')); shot('0info'); pg.click('#sheet button[data-x]'); pg.evaluate(AT, ['cabin', 0, 0]); pg.wait_for_timeout(1500); shot('0roof'); ok(f'{name} 家の中ではぬれない', not pg.evaluate("__world.walk().around().wet"))
        pg.evaluate(AT, ['storage', 0, 4.5]); pg.evaluate("SKY='snow'"); pg.wait_for_timeout(5000); shot('0snow'); ok(f'{name} 雪が降る', pg.evaluate("__world.walk().stats.sky") == 'snow'); pg.evaluate("SKY='clear'"); pg.wait_for_timeout(5000); ok(f'{name} やむ', pg.evaluate("__world.walk().stats.sky") == 'clear')
        # 戦う：近くの動物を前に連れてきて、槍を投げ、しとめて解体し、槍を拾う。そのあと、やられて目を覚ます
        BRING = '''(k)=>{const w=__world.walk(),l=w.animals.beasts.filter(o=>o.b.mood!=='dead');if(!l.length)return null;const o=l.sort((a,b)=>(b.b.sp.attack?1:0)-(a.b.sp.attack?1:0))[0],m=[0,1,2].map(i=>w.dir[i]+w.look[i]*k/w.T.R),n=Math.hypot(...m);o.b.d=o.b.home=m.map(x=>x/n);o.b.stunUntil=w.clock+3;o.b.angryUntil=0;o.b.mood='graze';w.foe=null;return o.b.sp.name}'''
        pg.wait_for_function("__world.walk().animals.beasts.length>0", timeout=30000)
        pg.evaluate("__world.store.change(h=>{h.items.spear=2;h.items.flake=3;h.held='spear';return[]}).then(()=>__world.walk().showTool())")
        who = pg.evaluate(BRING, 8); pg.wait_for_selector('[data-a=hit]:not([hidden])', timeout=20000); pg.wait_for_timeout(700); shot('6foe'); fit('相手がいる')
        for _ in range(40):
            if pg.evaluate("__world.walk().animals.beasts.some(o=>o.b.mood==='dead')"): break
            pg.evaluate('''()=>{const w=__world.walk(),o=w.animals.beasts.find(o=>o.b.hp<o.b.sp.hp)||w.foe;if(!o)return;w.hp=100;const m=[0,1,2].map(i=>w.dir[i]+w.look[i]*2.2/w.T.R),n=Math.hypot(...m);o.b.d=m.map(x=>x/n);o.b.stunUntil=w.clock+2;w.foe=o}'''); pg.wait_for_timeout(350)
            if pg.evaluate("__world.store.held") != 'spear': pg.evaluate("__world.store.change(h=>{h.items.spear=(h.items.spear||0)+1;h.held='spear';return[]})")
            if pg.is_visible('[data-a=hit]'): pg.click('[data-a=hit]')
            pg.wait_for_timeout(700)
        ok(f'{name} しとめる', pg.evaluate("__world.walk().animals.beasts.some(o=>o.b.mood==='dead')"), who); pg.wait_for_selector('[data-a=cut]:not([hidden])', timeout=20000); pg.wait_for_timeout(900); shot('6dead'); fit('しとめた所'); pg.click('[data-a=cut]'); pg.wait_for_function("__world.store.bag.raw_meat>0", timeout=20000); pg.wait_for_timeout(600); shot('6meat')
        pg.evaluate("__world.store.change(h=>{h.items.spear=1;h.held='spear';return[]}).then(()=>__world.walk().showTool())"); who = pg.evaluate(BRING, 9)
        if who:
            pg.wait_for_selector('[data-a=hit]:not([hidden])', timeout=20000); n0 = pg.evaluate("__world.store.thrown.length"); pg.click('[data-a=hit]'); pg.wait_for_timeout(2500); ok(f'{name} 投げた槍が地面に残る', pg.evaluate("__world.store.thrown.length") == n0 + 1)
            pg.evaluate('''()=>{const w=__world.walk(),t=__world.store.thrown.at(-1),a=t.lat*Math.PI/180,o=t.lon*Math.PI/180;w.dir=[Math.sin(o)*Math.cos(a),Math.sin(a),Math.cos(o)*Math.cos(a)].map((v,i)=>v-w.look[i]*1.2/w.T.R)}'''); pg.wait_for_selector('[data-a=pick]:not([hidden])', timeout=20000); pg.wait_for_timeout(600); shot('6pick'); pg.click('[data-a=pick]'); pg.wait_for_function("__world.store.bag.spear>0", timeout=10000); ok(f'{name} 槍を拾い直す', pg.evaluate("__world.store.thrown.length") == n0)
        pg.evaluate("__world.walk().hurt(70,'ライオン')"); pg.wait_for_timeout(300); shot('6hurt'); pg.evaluate("__world.walk().hurt(70,'ライオン')"); pg.wait_for_selector('.fainted button', timeout=10000); shot('6faint'); fit('気を失った'); pg.click('.fainted button'); pg.wait_for_function("__world.walk().stats.started&&__world.walk().hp===100&&document.querySelector('.cover').hidden", timeout=60000); ok(f'{name} 目を覚ます', pg.evaluate("__world.store.bag.raw_meat>0")); pg.wait_for_function("__world.walk().stats.animals>0", timeout=30000)
        ok(f'{name} 動物がいる', pg.evaluate("__world.walk().stats.animals") > 0)
        n0 = pg.evaluate(ANIMALS)
        # 動物を実際に押して、発見として記録されるか
        for _ in range(60):
            hit = pg.evaluate('''()=>{const w=__world.walk(),l=[...w.animals.all.values()].filter(o=>o.obj).map(o=>{const p=o.obj.position.clone().addScaledVector(o.obj.position.clone().set(...(o.b?.d??o.home)),o.high*.5),f=p.length();p.project(w.cam);return [(p.x+1)/2*innerWidth,(1-p.y)/2*innerHeight,p.z,f]}).filter(p=>p[2]<1&&p[0]>20&&p[0]<innerWidth-20&&p[1]>70&&p[1]<innerHeight-190).sort((a,b)=>a[3]-b[3]);if(!l.length)w.turn(0.5,0);return l[0]||null}''')
            if hit: pg.mouse.click(hit[0], hit[1]); pg.wait_for_timeout(700)
            else: pg.wait_for_timeout(300)
            if pg.evaluate("!document.querySelector('#sheet').hidden"): break
        ok(f'{name} 動物を押すと発見になる', pg.evaluate(ANIMALS) >= max(1, n0) and pg.evaluate("!document.querySelector('#sheet').hidden"), pg.evaluate("[...__world.store.found.keys()]")); pg.wait_for_timeout(600); shot('5tap'); fit('見つけた')
        pg.click('#sheet button[data-x]'); d = json.loads(pg.evaluate('''(async()=>{const w=__world.walk(),t=performance.now();while(w.stats.waiting&&performance.now()-t<20000)await new Promise(r=>setTimeout(r,100));w.sneak(false);w.freeze();const a=[];for(let i=0;i<6;i++)a.push(w.still());return JSON.stringify(a.map(x=>x===a[0]))})()''')); ok(f'{name} 静止中に1画素も変わらない', all(d), d)
        pg.click('[data-a=back]'); pg.wait_for_timeout(1500); ok(f'{name} 地球へ戻る', pg.evaluate("__world.walk()===null&&document.querySelector('#walk').hidden")); shot('5back'); pg.click('#sheet button[data-x]')
        ok(f'{name} 降りた所が残る', pg.evaluate("__world.store.spots.length>0"), pg.evaluate("__world.store.spots.map(p=>p.name)")); pg.evaluate("(async()=>{for(const [lat,lon,n] of [[-20,-60,'草原'],[35,80,'落葉樹の森'],[5,150,'砂漠']])await __world.store.visit({lat,lon},n)})()"); pg.wait_for_timeout(800); shot('9globe')
        pg.click('#trail'); pg.wait_for_selector('.spots li'); pg.wait_for_timeout(500); shot('9trail'); fit('行った所'); n1 = pg.evaluate("document.querySelectorAll('.spots li').length"); ok(f'{name} 行った所の一覧', n1 == pg.evaluate("__world.store.spots.length") and n1 >= 4, n1); pg.click('.spots li:last-child button'); pg.wait_for_timeout(2500); shot('9spot'); fit('行った所のカード'); ok(f'{name} 一覧から場所を開く', pg.is_visible('#sheet [data-a=land]')); pg.click('#sheet button[data-x]')
        pg.click('[data-t=adventure]'); pg.wait_for_selector('[data-a=trail]'); shot('9adv'); fit('冒険の行った所'); pg.click('[data-t=earth]'); pg.wait_for_timeout(500)
        pg.click('nav [data-t=atlas]'); pg.wait_for_selector('.at-card'); pg.wait_for_timeout(5000); shot('6watch'); fit('観察図鑑')
        pg.click('.at-card'); pg.wait_for_timeout(1500); shot('7detail'); fit('くわしい図鑑')
        pg.click('[data-b=found]'); pg.click('[data-k=animal]'); pg.wait_for_selector('#found .cards button'); pg.wait_for_timeout(4000); shot('8found'); fit('冒険図鑑')
        pg.click('#found .cards button'); pg.wait_for_timeout(1500); shot('9one')
        pg.click('[data-b=watch]')
        for k in ('plant', 'mineral', 'craft', 'food'): pg.click(f'[data-k={k}]'); pg.wait_for_timeout(3500 if k == 'mineral' else 1200); shot('8' + k); fit('図鑑 ' + k)
        pg.click('[data-k=mineral]'); pg.wait_for_selector('[data-id=M00006]'); pg.click('[data-id=M00006]'); pg.wait_for_timeout(500); shot('8ore'); pg.click('[data-where]'); pg.wait_for_timeout(2500); shot('8where'); fit('鉱物の場所'); pg.click('#showing button')
        for m in ('rock', 'resources', 'water'):
            pg.evaluate(f"__world.earth.setMode('{m}')"); pg.wait_for_timeout(1200); shot('map-' + m)
        pg.evaluate("__world.earth.setMode('normal')")
        pg.click('nav [data-t=earth]'); pg.wait_for_timeout(500); pg.evaluate("__world.earth.look()"); pg.wait_for_timeout(1500); pg.click('#details'); pg.wait_for_timeout(400); shot('10details'); fit('くわしく')
        pg.click('#sheet button[data-x]'); pg.go_back(); pg.wait_for_timeout(500); ok(f'{name} 戻るで図鑑', pg.evaluate("__world.tab()") == 'atlas')
        heap = []
        for i in range(20):
            for t in ('adventure', 'atlas', 'earth'): pg.click(f'nav [data-t={t}]'); pg.wait_for_timeout(120)
            if i in (4, 19): c.new_cdp_session(pg).send('HeapProfiler.collectGarbage'); heap.append(pg.evaluate("performance.memory.usedJSHeapSize/1e6"))
        ok(f'{name} 20往復でメモリが増え続けない', heap[1] - heap[0] < 8, [round(x, 1) for x in heap])
        ok(f'{name} 今までの冒険のセーブが同じ', pg.evaluate("localStorage.getItem('earthTerrarium.g1.play.v1')") == SAVE)
        pg.goto(URL); pg.wait_for_function("document.querySelector('#load')?.hidden", timeout=60000); ok(f'{name} 開き直しても印・持ち物・仲間が残る', pg.evaluate("__world.store.places.length===4&&__world.store.home!==null&&Object.keys(__world.store.bag).length>0&&__world.store.folk.some(f=>f.p.role==='resident')&&__world.store.camp.village!==null"))
        ok(f'{name} エラーなし', not errs, errs[:3]); c.close()
    # プロコンだけで遊ぶ（パソコンの画面。マウスもキーボードも使わない）
    c = b.new_context(viewport={'width': 1280, 'height': 760}); pg = c.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
    pg.add_init_script("window.PAD={id:'Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)',index:0,connected:true,mapping:'standard',axes:[0,0,0,0],buttons:Array.from({length:18},()=>({pressed:false,value:0}))};navigator.getGamepads=()=>[null,PAD]")
    K = dict(B=0, A=1, Y=2, X=3, L=4, R=5, ZL=6, ZR=7, MINUS=8, PLUS=9, LS=10, RS=11, UP=12, DOWN=13, LEFT=14, RIGHT=15)
    def pad(*ks, ms=260):
        for k in ks: pg.evaluate("async i=>{const f=n=>new Promise(r=>{const g=()=>n--?requestAnimationFrame(g):r();g()});PAD.buttons[i].pressed=true;await f(3);PAD.buttons[i].pressed=false;await f(3)}", K[k]); pg.wait_for_timeout(ms)
    def stick(x, y, ms, i=0): pg.evaluate("([x,y,i])=>{PAD.axes[i]=x;PAD.axes[i+1]=y}", [x, y, i]); pg.wait_for_timeout(ms); pg.evaluate("i=>{PAD.axes[i]=0;PAD.axes[i+1]=0}", i); pg.wait_for_timeout(200)
    FOCUS = "(document.querySelector('.padFocus')?.textContent??'').trim()"
    def goto(text, n=60, keys=('DOWN', 'RIGHT', 'UP', 'LEFT')):
        k = 0
        for _ in range(n):
            f = pg.evaluate(FOCUS)
            if text in f: return True
            pad(keys[k], ms=60)
            if pg.evaluate(FOCUS) == f: k = (k + 1) % len(keys)
        return False
    pg.goto(URL); pg.wait_for_function("document.querySelector('#load')?.hidden", timeout=60000); pg.wait_for_timeout(1500)
    q0 = pg.evaluate("__world.earth.view.cam.q.toArray().join()"); stick(1, 0, 700); ok('プロコン：地球を回す', q0 != pg.evaluate("__world.earth.view.cam.q.toArray().join()")); d0 = pg.evaluate("__world.earth.view.cam.distance"); stick(0, -1, 700, 2); ok('プロコン：地球に近づく', pg.evaluate("__world.earth.view.cam.distance") < d0); pg.wait_for_timeout(500); pg.screenshot(path=f'{out}/pad-1.png')
    pad('A', ms=700); ok('プロコン：まん中の場所を選ぶ', not pg.evaluate("document.querySelector('#sheet').hidden") and pg.evaluate(FOCUS) != '', pg.evaluate(FOCUS)); pg.screenshot(path=f'{out}/pad-2.png'); pad('B'); ok('プロコン：Bでとじる', pg.evaluate("document.querySelector('#sheet').hidden"))
    pad('R', ms=900); ok('プロコン：Rで冒険へ', pg.evaluate("document.body.dataset.tab") == 'adventure'); ok('プロコン：湖のほとりを選ぶ', goto('湖のほとり'), pg.evaluate(FOCUS)); pg.screenshot(path=f'{out}/pad-3.png'); pad('A'); pg.wait_for_function("__world.walk()?.stats.started", timeout=90000); pg.wait_for_timeout(5000); pg.evaluate("__world.walk().wokeAt=1e9"); pg.screenshot(path=f'{out}/pad-4.png')
    W = "__world.walk()"; p0 = pg.evaluate(W + ".dir"); stick(0, -0.9, 1500); ok('プロコン：歩く', pg.evaluate("p=>Math.hypot(...__world.walk().dir.map((v,i)=>v-p[i]))*6371000>0.5", p0)); look = pg.evaluate(W + ".look.join()"); stick(1, 0, 500, 2); ok('プロコン：見回す', look != pg.evaluate(W + ".look.join()"))
    pad('L'); ok('プロコン：しゃがむ', pg.evaluate(W + ".crouch")); pad('L'); ok('プロコン：立つ', not pg.evaluate(W + ".crouch"))
    pg.evaluate("(()=>{window.TOP=0;const w=__world.walk(),f=()=>{TOP=Math.max(TOP,w.air);requestAnimationFrame(f)};f()})()"); pad('X', ms=1500); ok('プロコン：ジャンプ', pg.evaluate("TOP>0.2"), pg.evaluate("TOP"))
    pg.evaluate("(()=>{window.SWUNG=false;const w=__world.walk(),f=()=>{SWUNG||=w.stats.act==='Swing';requestAnimationFrame(f)};f()})()"); pad('Y', ms=600); ok('プロコン：なぐる', pg.evaluate('SWUNG')); pg.wait_for_timeout(1500)
    pg.evaluate("__world.store.change(h=>{Object.assign(h.items,{dry_grass:9,stone:1,flint:2,branch:8,berries:3});return[]})"); pad('PLUS', ms=500); pg.screenshot(path=f'{out}/pad-5.png'); ok('プロコン：＋でメニュー', '持ち物' in pg.evaluate(FOCUS), pg.evaluate(FOCUS)); pad('A', ms=500); ok('プロコン：持ち物を開く', pg.is_visible('#sheet [data-tab=have]')); k0 = pg.evaluate("__world.store.bag.berries"); ok('プロコン：食べるを選ぶ', goto('食べる'), pg.evaluate(FOCUS)); pg.screenshot(path=f'{out}/pad-6.png'); pad('A', ms=700); ok('プロコン：食べる', pg.evaluate("__world.store.bag.berries??0") < k0)
    pad('R', ms=500); ok('プロコン：Rで「作る」へ', pg.evaluate("document.querySelector('#sheet [data-tab=make]').getAttribute('aria-selected')") == 'true'); got = False
    for _ in range(40):
        if pg.evaluate("document.querySelector('.padFocus')?.dataset.make") == 'cord_grass': got = True; break
        pad('DOWN', ms=60)
    pad('A', ms=700); ok('プロコン：ひもを作る', got and pg.evaluate("__world.store.bag.cord") == 1, pg.evaluate("__world.store.bag.cord")); ok('プロコン：作ったあとも選んだまま', pg.evaluate("document.querySelector('.padFocus')?.dataset.make") == 'cord_grass', pg.evaluate("document.querySelector('.padFocus')?.dataset.make")); pad('PLUS', ms=400); ok('プロコン：＋でとじる', pg.evaluate("document.querySelector('#sheet').hidden"))
    # 話す：人のそばへ行って A
    pg.evaluate("(()=>{const w=__world.walk(),f=w.people.all.sort((a,b)=>w.apart(a.d,w.dir)-w.apart(b.d,w.dir))[0],m=f.d.map((v,i)=>v-w.look[i]*1.6/w.T.R),n=Math.hypot(...m);w.dir=m.map(v=>v/n);w.face=w.look;f.goal=null})()"); pg.wait_for_selector('[data-a=chat]:not([hidden])', timeout=20000); pg.wait_for_timeout(900); turns = []
    for _ in range(8): # そばに採れる物があると、そちらが先に選ばれる。Rで「話す」に合わせる
        turns.append(pg.evaluate("document.querySelector('.padAct')?.dataset.a"))
        if turns[-1] == 'chat': break
        pad('R')
    ok('プロコン：話すを選べる', turns[-1] == 'chat', turns); pg.screenshot(path=f'{out}/pad-7.png'); pad('A', ms=800); ok('プロコン：Aで話す', not pg.evaluate("document.querySelector('#sheet').hidden") and pg.evaluate(FOCUS) != '', pg.evaluate(FOCUS)); pad('B', ms=400)
    # 眠る：Aだけで眠って、Aで起きる。することが2つ以上なら、Rで選ぶ
    pg.evaluate("window.HOME0=__world.walk().dir")
    for k in range(16): # 陸の上で、そばに動物も人もいない所を探す
        pg.evaluate("k=>{const w=__world.walk(),R=w.T.R,d=HOME0,x=w.look,y=[d[1]*x[2]-d[2]*x[1],d[2]*x[0]-d[0]*x[2],d[0]*x[1]-d[1]*x[0]],a=k*2.4,r=40+k*12,m=d.map((v,i)=>v+(x[i]*Math.cos(a)+y[i]*Math.sin(a))*r/R),n=Math.hypot(...m),q=m.map(v=>v/n);if(w.T.sample(q).kind!=='land')return;w.dir=q;w.camp.body.fatigue=90;w.camp.body.water=3;w.wokeAt=1e9}", k); pg.wait_for_timeout(2600)
        if pg.is_visible('[data-a=sleep]') and not pg.is_visible('[data-a=chat]'): break
    for _ in range(6):
        if pg.evaluate("document.querySelector('.padAct')?.dataset.a") == 'sleep': break
        pad('R')
    pg.screenshot(path=f'{out}/pad-11.png'); ok('プロコン：眠るが選ばれる', pg.evaluate("document.querySelector('.padAct')?.dataset.a") == 'sleep', pg.evaluate("[...document.querySelectorAll('#walk .acts button:not([hidden])')].map(b=>b.dataset.a+':'+b.className).join()")); pad('A', ms=900); ok('プロコン：Aで眠る', pg.evaluate(W + ".stats.asleep")); pad('A', ms=700); ok('プロコン：Aで起きる', not pg.evaluate(W + ".stats.asleep"))
    pg.evaluate("__world.store.change(h=>{Object.assign(h.items,{dry_branch:5,fire_drill:1});return[]})"); pg.evaluate("(()=>{const w=__world.walk(),R=w.T.R,q=180/Math.PI,m=w.dir.map((v,i)=>v+w.face[i]*1.2/R),n=Math.hypot(...m),d=m.map(v=>v/n);return w.camp.op(()=>true,(b,f)=>{f.push({id:9001,lat:Math.asin(d[1])*q,lon:Math.atan2(d[0],d[2])*q,fuel:600,lit:true})})})()"); pg.wait_for_selector('[data-a=cook]:not([hidden])', timeout=20000); pg.wait_for_timeout(900); pg.screenshot(path=f'{out}/pad-12.png'); acts = []
    for _ in range(5): acts.append(pg.evaluate("document.querySelector('.padAct')?.dataset.a")); pad('R', ms=350)
    ok('プロコン：Rを押すたびに、することが変わる', 'cook' in acts and 'sleep' in acts and acts[0] == 'cook', acts)
    # 文字の入力
    pg.evaluate("(()=>{const b=__world.sheet('名前',`<form class=\"rename\"><label>名前<input maxlength=\"16\" value=\"あ\"></label><button class=\"go\">決める</button></form>`);b.querySelector('form').onsubmit=e=>{e.preventDefault();window.NAMED=b.querySelector('input').value}})()"); pg.wait_for_timeout(300); pad('A', ms=400); ok('プロコン：文字の入力が開く', pg.is_visible('#kana')); pg.screenshot(path=f'{out}/pad-8.png'); goto('か', 30, ('RIGHT', 'LEFT')); pad('A'); ok('プロコン：決めるへ', goto('決める', 40, ('DOWN', 'RIGHT'))); pad('A', ms=400); goto('決める', 10, ('DOWN', 'RIGHT')); pad('A', ms=400); ok('プロコン：名前を入れる', pg.evaluate("window.NAMED") == 'あか', pg.evaluate("window.NAMED")); pad('B', ms=400)
    pad('MINUS', ms=700); ok('プロコン：−で地図', pg.is_visible('#sheet .atlasmap')); pad('B', ms=400); pad('PLUS', ms=400); goto('上から見る'); pad('A', ms=900); ok('プロコン：上から見る', pg.evaluate(W + ".stats.high")); pad('B', ms=600); ok('プロコン：Bで地面に戻る', not pg.evaluate(W + ".stats.high"))
    # 地面：Rで選んで、Aで掘る・整地のパネルを開く・広さを選ぶ
    pg.evaluate("__world.store.change(h=>{h.items.stone_shovel=1;h.held='stone_shovel';return[]})"); OPEN = "(()=>{const w=__world.walk(),R=w.T.R,d=w.dir,x=w.look,y=[d[1]*x[2]-d[2]*x[1],d[2]*x[0]-d[0]*x[2],d[0]*x[1]-d[1]*x[0]];w.wokeAt=1e9;for(let i=0;i<400;i++){const r=i*.8,a=i*2.4,m=d.map((c,k)=>c+(x[k]*Math.cos(a)+y[k]*Math.sin(a))*r/R),n=Math.hypot(...m),q=m.map(c=>c/n);const s=w.T.sample(q);if(s.kind!=='land'||s.bank<30)continue;const p=q.map(c=>c*(R+s.height));if(w.ground.standing(v=>Math.hypot(v[0]-p[0],v[1]-p[1],v[2]-p[2])<14)===0){w.dir=q;return i}}})()"; pg.evaluate(OPEN); pg.wait_for_timeout(3500)
    def choose(a):
        for _ in range(9):
            if pg.evaluate("document.querySelector('.padAct')?.dataset.a") == a: return True
            pad('R', ms=350)
        return False
    ok('プロコン：掘るを選べる', choose('dig')); n0 = pg.evaluate("__world.store.land.size"); pad('A', ms=2600); ok('プロコン：Aで掘る', pg.evaluate("__world.store.land.size") > n0, pg.inner_text('#toast')); ok('プロコン：整地を選べる', choose('level')); pad('A', ms=900); ok('プロコン：整地のパネルで広さを選ぶ', goto('3×3')); pad('A', ms=500); ok('プロコン：広さが変わる', pg.evaluate("document.querySelector('[data-s=\"3\"]')?.getAttribute('aria-pressed')") == 'true'); pg.screenshot(path=f'{out}/pad-12.png'); pad('B', ms=500); ok('プロコン：整地のパネルをとじる', pg.evaluate("document.querySelector('#sheet').hidden"))
    pad('PLUS', ms=400); ok('プロコン：地球へを選ぶ', goto('地球へ')); pad('A', ms=1500); ok('プロコン：地球へ戻る', pg.evaluate("!__world.walk()&&document.body.dataset.tab==='earth'")); pad('B', ms=400)
    pad('L', ms=3500); ok('プロコン：図鑑へ', pg.evaluate("document.body.dataset.tab") == 'atlas'); pg.wait_for_selector('#atGrid button', timeout=30000); seen = set()
    for _ in range(9): pad('DOWN', ms=80); seen.add(pg.evaluate("(()=>{const f=document.querySelector('.padFocus'),r=f?.getBoundingClientRect();return f?Math.round(r.x)+'|'+f.textContent.trim().slice(0,12):''})()"))
    pg.screenshot(path=f'{out}/pad-9.png'); ok('プロコン：図鑑の一覧を下へ選べる', len(seen) >= 6, sorted(seen)); pad('A', ms=1500); ok('プロコン：図鑑を開く', pg.is_visible('#atDetail')); pg.screenshot(path=f'{out}/pad-10.png'); pad('B', ms=600); ok('プロコン：図鑑の一覧へ戻る', not pg.is_visible('#atDetail'))
    pg.mouse.click(640, 300); ok('マウスを使うと、プロコンの印が消える', not pg.evaluate("document.body.classList.contains('pad')")); ok('プロコン エラーなし', not errs, errs[:3]); c.close()
    # 武器：作る一覧、持った姿、弓で射る、矢を拾う、持ちかえる
    c = b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True); pg = c.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
    pg.goto(URL + '#walk-lake'); pg.wait_for_function("__world.walk()?.stats.started", timeout=90000); pg.wait_for_timeout(4000); pg.evaluate("__world.walk().wokeAt=1e9"); NW = ['club', 'hammer', 'bone_dagger', 'throw_stick', 'sling', 'bow', 'atlatl']
    ok('武器が無いときは、持ちかえるボタンを出さない', not pg.is_visible('[data-a=swap]')); pg.evaluate("__world.store.change(h=>{Object.assign(h.items,{branch:20,stone:9,cord:20,flake:6,bone:6});return[]})"); pg.click('[data-a=bag]'); pg.click('[data-tab=make]'); pg.wait_for_timeout(400)
    for w in NW + ['arrow']: pg.click(f'[data-make={w}]'); pg.wait_for_function(f"(__world.store.bag.{w}??0)>0", timeout=8000); pg.wait_for_timeout(250)
    ok('武器を7つと矢を作る', True); pg.evaluate("document.querySelector('[data-make=bow]').scrollIntoView({block:'center'})"); pg.wait_for_timeout(200); pg.screenshot(path=f'{out}/weapon-make.png'); r = pg.evaluate(FIT); ok('武器の一覧 収まり', not r, r[:4]); pg.click('#sheet button[data-x]')
    for w in NW:
        for _ in range(12):
            if pg.evaluate("__world.store.held") == w: break
            pg.click('[data-a=swap]'); pg.wait_for_timeout(350)
        pg.evaluate("(()=>{const w=__world.walk();w.near=3.2;w.pitch=.15;const l=w.look;w.face=[l[1]*w.dir[2]-l[2]*w.dir[1],l[2]*w.dir[0]-l[0]*w.dir[2],l[0]*w.dir[1]-l[1]*w.dir[0]]})()"); pg.wait_for_timeout(1500); pg.screenshot(path=f'{out}/weapon-{w}.png')
        ok(f'持つ {w}', pg.evaluate("__world.store.held") == w and pg.evaluate("__world.walk().tool?.obj.children.length") == 1)
    r = pg.evaluate(FIT); ok('持ちかえるボタン 収まり', not r, r[:4])
    for _ in range(12):
        if pg.evaluate("__world.store.held") == 'bow': break
        pg.click('[data-a=swap]'); pg.wait_for_timeout(350)
    AIM = '''m=>{const w=__world.walk(),R=w.T.R,l=w.animals.beasts.filter(o=>o.b.mood!=='dead'&&o.b.sp.temperament==='shy');const o=window.MARKED&&l.includes(MARKED)?MARKED:l.sort((a,b)=>b.b.sp.massKg-a.b.sp.massKg)[0];if(!o)return null;window.MARKED=o;const b=o.b,q=b.d.map((v,i)=>v-b.h[i]*m/R),n=Math.hypot(...q);w.dir=q.map(v=>v/n);w.near=6.5;w.pitch=.3;const f=b.h;w.look=f;w.face=f;b.mood='graze';b.timer=9;b.speed=0;w.foe=o;return b.sp.name}'''; hit = False; who = None
    for k in range(20):
        who = pg.evaluate(AIM, 14)
        if not who: pg.evaluate("__world.walk().turn(0.8,0)"); pg.keyboard.down('KeyW'); pg.wait_for_timeout(1500); pg.keyboard.up('KeyW'); continue
        pg.wait_for_timeout(500)
        if not pg.is_visible('[data-a=hit]'): continue
        lab = pg.inner_text('[data-a=hit]'); h0 = pg.evaluate("MARKED.b.hp"); a0 = pg.evaluate("__world.store.bag.arrow"); pg.screenshot(path=f'{out}/weapon-aim.png'); pg.click('[data-a=hit]'); pg.wait_for_timeout(120); pg.screenshot(path=f'{out}/weapon-shot.png'); pg.wait_for_timeout(1800); hit = pg.evaluate("MARKED.b.hp") < h0
        if hit: break
    ok('弓で射って当てる', hit and '射る' in lab, [who, lab]); ok('矢が1本減る', pg.evaluate("__world.store.bag.arrow??0") < 4, pg.evaluate("__world.store.bag.arrow")); t = pg.evaluate("__world.store.thrown.filter(t=>t.item==='arrow').length"); ok('矢が落ちている', t > 0, t)
    pg.evaluate("(()=>{const w=__world.walk(),t=__world.store.thrown.find(t=>t.item==='arrow'),q=Math.PI/180;w.dir=[Math.sin(t.lon*q)*Math.cos(t.lat*q),Math.sin(t.lat*q),Math.cos(t.lon*q)*Math.cos(t.lat*q)];w.wokeAt=1e9})()"); pg.wait_for_timeout(1800); pg.screenshot(path=f'{out}/weapon-arrow.png'); n = pg.evaluate("__world.store.bag.arrow??0"); pg.click('[data-a=pick]'); pg.wait_for_timeout(1200); ok('矢を拾う', pg.evaluate("__world.store.bag.arrow") == n + 1); ok('武器 エラーなし', not errs, errs[:3]); c.close()
    # 仲間に武器をわたす：手に持ち、弓で助けてくれる。返してもらえる
    c = b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True); pg = c.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
    pg.goto(URL + '#walk-lake'); pg.wait_for_function("__world.walk()?.stats.started", timeout=90000); pg.wait_for_timeout(3000)
    pg.evaluate("(async()=>{const w=__world.walk();w.wokeAt=1e9;await __world.store.change(h=>{Object.assign(h.items,{bow:1,club:1});h.held=null;return[]});const f=w.people.all.sort((a,b)=>w.apart(a.d,w.dir)-w.apart(b.d,w.dir))[0];await w.people.meet(f,0);f.p.trust=95;f.p.mood=.6;f.p.traits.brave=1;await w.people.invite(f,0);w.people.gather(w.dir,w.look);window.PAL=f})()"); pg.wait_for_timeout(1500)
    FACE = "(()=>{const w=__world.walk(),R=w.T.R,m=PAL.d.map((v,i)=>v-w.look[i]*1.7/R),n=Math.hypot(...m);w.dir=m.map(v=>v/n);w.face=w.look})()"; ok('仲間になっている', pg.evaluate("PAL.p.role") == 'follow', pg.evaluate("PAL.p.role"))
    pg.evaluate(FACE); pg.wait_for_selector('[data-a=chat]:not([hidden])', timeout=20000); pg.click('[data-a=chat]'); pg.wait_for_selector('[data-t=arm]'); pg.wait_for_timeout(300); pg.screenshot(path=f'{out}/arm-1.png'); r = pg.evaluate(FIT); ok('仲間の画面 収まり', not r, r[:4]); pg.click('[data-t=arm]'); pg.wait_for_timeout(300); pg.screenshot(path=f'{out}/arm-2.png'); r = pg.evaluate(FIT); ok('わたす画面 収まり', not r, r[:4])
    pg.click('[data-arm=bow]'); pg.wait_for_timeout(700); pg.screenshot(path=f'{out}/arm-3.png'); ok('弓をわたす', pg.evaluate("PAL.p.arm==='bow'&&!__world.store.bag.bow")); pg.click('#sheet button[data-x]'); pg.evaluate("(()=>{const w=__world.walk();w.near=4;w.pitch=.2;const s=[w.look[1]*w.dir[2]-w.look[2]*w.dir[1],w.look[2]*w.dir[0]-w.look[0]*w.dir[2],w.look[0]*w.dir[1]-w.look[1]*w.dir[0]];PAL.h=s})()"); pg.wait_for_timeout(1500); pg.screenshot(path=f'{out}/arm-4.png'); ok('仲間が弓を手に持つ', pg.evaluate("__world.walk().crowd.bodies.get(PAL.key)?.tool?.children.length") == 1)
    got = 0
    for k in range(14): # おとなしい動物に主人公が一度当てて、仲間の矢を待つ
        r = pg.evaluate("(()=>{const w=__world.walk(),R=w.T.R,o=w.animals.beasts.filter(o=>o.b.mood!=='dead'&&o.b.sp.temperament==='shy').sort((a,b)=>b.b.sp.hp-a.b.sp.hp)[0];if(!o)return null;const b=o.b,m=b.d.map((v,i)=>v-b.h[i]*12/R),n=Math.hypot(...m);w.dir=m.map(v=>v/n);w.look=b.h;w.face=b.h;w.near=7;w.people.gather(w.dir,w.look);b.hp=Math.min(b.hp,b.sp.hp-1);b.mood='graze';b.timer=9;w.foe=o;PAL.throwAt=0;window.SHOT=0;const p=w.people.shots.push;w.people.shots.push=function(...a){SHOT+=a.length;return p.apply(this,a)};return b.sp.name})()")
        if not r: pg.evaluate("__world.walk().turn(0.8,0)"); pg.keyboard.down('KeyW'); pg.wait_for_timeout(1500); pg.keyboard.up('KeyW'); continue
        pg.wait_for_timeout(900); pg.screenshot(path=f'{out}/arm-5.png'); pg.wait_for_timeout(1600); got = pg.evaluate("SHOT")
        if got: break
    ok('仲間が弓で助ける', got > 0, got)
    pg.evaluate("PAL.goal=null;__world.walk().foe=null"); pg.evaluate(FACE); pg.wait_for_selector('[data-a=chat]:not([hidden])', timeout=20000); pg.evaluate(FACE); pg.click('[data-a=chat]'); pg.click('[data-t=arm]'); pg.click('[data-arm=""]'); pg.wait_for_timeout(700); ok('返してもらう', pg.evaluate("!PAL.p.arm&&__world.store.bag.bow===1")); ok('仲間の武器 エラーなし', not errs, errs[:3]); c.close()
    # 材料と道具の点検：熱帯の森の木から枝が取れる、使い道が出る、短い丸太をくべる
    c = b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True); pg = c.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
    pg.goto(URL); pg.wait_for_function("document.querySelector('#load')?.hidden", timeout=60000); pg.evaluate("__world.earth.card({lat:10.265921855,lon:76.643645043})"); pg.wait_for_timeout(500); pg.click('[data-a=land]'); pg.wait_for_function("__world.walk()?.stats.started", timeout=90000); pg.wait_for_timeout(5000); pg.evaluate("__world.walk().wokeAt=1e9"); pg.screenshot(path=f'{out}/rain-1.png')
    pg.click('[data-a=bag]'); pg.click('[data-tab=make]'); pg.wait_for_timeout(400); pg.click('[data-make=throw_stick] >> xpath=ancestor::li >> css=[data-seek]') if pg.locator('[data-make=throw_stick] >> xpath=ancestor::li >> css=[data-seek]').count() else None; pg.wait_for_timeout(600); g = pg.evaluate("(()=>{const s=__world.walk().sought;return s&&[s.item,s.m]})()"); ok('熱帯の森で、枝が見つかる', bool(g) and g[0] == 'branch' and g[1] < 200, g)
    pg.evaluate("(()=>{const w=__world.walk(),t=w.sought.at,n=Math.hypot(...t),R=w.T.R,p=t.map((v,i)=>v/n-w.look[i]*1.6/R),l=Math.hypot(...p);w.dir=p.map(v=>v/l);w.face=w.look})()"); pg.wait_for_function("(()=>{const b=document.querySelector('[data-a=act]');return !b.hidden})()", timeout=20000); pg.wait_for_timeout(500); pg.screenshot(path=f'{out}/rain-2.png'); pg.click('[data-a=act]'); pg.wait_for_function("__world.store.bag.branch>0", timeout=8000); ok('熱帯の森の木から、枝を取る', True)
    pg.evaluate("__world.store.change(h=>{Object.assign(h.items,{bone:2,stone:3,hide:1,dig_stick:1,stone_shovel:1,log_short:2,dry_grass:4,flake:1,branch:3,cord:2,wild_yam:3});return[]})"); pg.click('[data-a=bag]'); pg.wait_for_timeout(400); t = pg.inner_text('#sheet'); ok('持ち物に使い道が出る', '骨の短剣' in t and '1つ多く取れます' in t and '枯れ枝の3倍' in t and '将来' not in t, t[:200]); r = pg.evaluate(FIT); ok('使い道 収まり', not r, r[:4]); pg.evaluate("document.querySelector('[data-hold=dig_stick]').scrollIntoView({block:'center'})"); pg.wait_for_timeout(200); pg.screenshot(path=f'{out}/uses-1.png')
    pg.evaluate("document.querySelector('#sheet .body').scrollTop=0"); pg.screenshot(path=f'{out}/uses-2.png'); pg.click('[data-tab=make]'); pg.wait_for_timeout(300); ok('使い道の無い道具が無い', 'これからつなぎます' not in pg.inner_text('#sheet')); pg.evaluate("document.querySelector('[data-make=dig_stick]').scrollIntoView({block:'center'})"); pg.wait_for_timeout(200); pg.screenshot(path=f'{out}/uses-3.png'); pg.click('#sheet button[data-x]')
    pg.evaluate("(()=>{const w=__world.walk(),d=w.dir,q=180/Math.PI,m=d.map((v,i)=>v+w.look[i]*1.2/w.T.R),n=Math.hypot(...m),p=m.map(v=>v/n);return w.camp.op(h=>{delete h.items.dry_branch;return true},(b,f)=>{f.push({id:1,lat:Math.asin(p[1])*q,lon:Math.atan2(p[0],p[2])*q,lit:true,fuel:50})})})()"); pg.wait_for_selector('[data-a=fire]:not([hidden])', timeout=8000); pg.click('[data-a=fire]'); pg.wait_for_timeout(1200); ok('短い丸太をくべる', pg.evaluate("__world.store.bag.log_short===1&&__world.walk().camp.fires[0].fuel>130"), pg.evaluate("__world.walk().camp.fires[0].fuel")); pg.screenshot(path=f'{out}/uses-4.png')
    ok('点検 エラーなし', not errs, errs[:3]); c.close()
    # 地面：素手で掘る、埋める、整地の予定、広い土地を平らにする、家を建てる、開き直しても同じ。縦横の両方
    OPEN = "(()=>{const w=__world.walk(),R=w.T.R,d=w.dir,x=w.look,y=[d[1]*x[2]-d[2]*x[1],d[2]*x[0]-d[0]*x[2],d[0]*x[1]-d[1]*x[0]];w.wokeAt=1e9;for(let i=0;i<400;i++){const r=i*.8,a=i*2.4,m=d.map((c,k)=>c+(x[k]*Math.cos(a)+y[k]*Math.sin(a))*r/R),n=Math.hypot(...m),q=m.map(c=>c/n);const s=w.T.sample(q);if(s.kind!=='land'||s.bank<30)continue;const p=q.map(c=>c*(R+s.height));if(w.ground.standing(v=>Math.hypot(v[0]-p[0],v[1]-p[1],v[2]-p[2])<14)===0){w.dir=q;return i}}})()"
    for tag, W, H in (('tate', 390, 844), ('yoko', 844, 390)):
        c = b.new_context(viewport={'width': W, 'height': H}, is_mobile=True, has_touch=True); pg = c.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
        pg.goto(URL + '#walk-lake'); pg.wait_for_function("__world.walk()?.stats.started", timeout=90000); pg.wait_for_timeout(3500); pg.evaluate(OPEN); pg.wait_for_timeout(4000)
        ok(f'地面 {tag} 掘る気がないときは、ボタンを出さない', not pg.is_visible('[data-a=dig]')); pg.click('[data-a=bag]'); pg.click('[data-tab=make]'); pg.click('[data-dig]'); pg.wait_for_selector('[data-a=dig]:not([hidden])', timeout=8000); ok(f'地面 {tag} 素手で始める', pg.is_visible('[data-a=digend]'))
        AT = "(()=>{const w=__world.walk(),s=w.works.spot(1),e=w.T.edit.at(s.at);return e?e.h:0})()"; pg.locator('[data-a=dig]').dispatch_event('pointerdown'); pg.wait_for_timeout(2600); h1 = pg.evaluate(AT); ok(f'地面 {tag} 素手で掘る', -0.16 < h1 < -0.05, h1)
        pg.evaluate("__world.store.change(h=>{Object.assign(h.items,{stone_shovel:1,branch:30,leaves:19,cord:9,flake:1});h.held='stone_shovel';return[]})"); pg.wait_for_timeout(1200)
        for _ in range(2): pg.locator('[data-a=dig]').dispatch_event('pointerdown'); pg.wait_for_timeout(2300)
        h2 = pg.evaluate(AT); l0 = pg.evaluate("Object.values(__world.walk().works.stock).reduce((a,b)=>a+b)"); ok(f'地面 {tag} シャベルは深く掘れて、土が取れる', h2 < -0.6 and l0 > 500, [h2, l0]); pg.screenshot(path=f'{out}/{tag}-dig-1.png'); ok(f'地面 {tag} ボタン 収まり', not pg.evaluate(FIT), pg.evaluate(FIT)[:4])
        pg.wait_for_function("document.querySelector('[data-a=pile]').textContent.includes('埋める')", timeout=8000); pg.locator('[data-a=pile]').dispatch_event('pointerdown'); pg.wait_for_timeout(2300); h3 = pg.evaluate(AT); l1 = pg.evaluate("Object.values(__world.walk().works.stock).reduce((a,b)=>a+b)"); ok(f'地面 {tag} 埋めると、浅くなって土が減る', h3 > h2 + 0.1 and l1 < l0, [h3, l1])
        pg.click('[data-a=level]'); pg.wait_for_timeout(700); pg.click('[data-s="10"]'); pg.wait_for_timeout(500); pg.click('[data-m="0,1"]'); pg.wait_for_timeout(500); t = pg.inner_text('#sheet .body'); ok(f'地面 {tag} 整地の予定が出る', all(x in t for x in ['掘る', '盛る', '作業時間', '必要な土']), t[:120]); pg.screenshot(path=f'{out}/{tag}-dig-2.png'); ok(f'地面 {tag} 整地 収まり', not pg.evaluate(FIT), pg.evaluate(FIT)[:4])
        for _ in range(9): pg.click('[data-h="1"]')
        for _ in range(4): pg.click('[data-h="1"]')
        ok(f'地面 {tag} 土が足りないと、始められない', pg.is_disabled('[data-go]') and '土があと' in pg.inner_text('#sheet .body'), pg.inner_text('#sheet .body')[:160]); pg.click('[data-h="0"]'); pg.wait_for_timeout(300); pg.evaluate("window.MID=__world.walk().works.view.at"); pg.click('[data-go]'); pg.wait_for_timeout(3500); ok(f'地面 {tag} 作業中の表示', pg.is_visible('.jobbar') and '%' in pg.inner_text('.jobbar')); ok(f'地面 {tag} 作業中 収まり', not pg.evaluate(FIT), pg.evaluate(FIT)[:4]); pg.screenshot(path=f'{out}/{tag}-dig-3.png'); pg.wait_for_function("!__world.walk().works.job", timeout=300000)
        FLAT = "(M=>{const w=__world.walk(),R=w.T.R,l=[];const x=w.look,y=[M[1]*x[2]-M[2]*x[1],M[2]*x[0]-M[0]*x[2],M[0]*x[1]-M[1]*x[0]];for(let a=-4;a<=4;a++)for(let b=-4;b<=4;b++){const m=M.map((v,i)=>v+(x[i]*a*1.1+y[i]*b*1.1)/R),n=Math.hypot(...m),d=m.map(v=>v/n),_=0;l.push(w.floor(d))}return Math.max(...l)-Math.min(...l)})"
        r = pg.evaluate(f"{FLAT}(MID)"); ok(f'地面 {tag} 10 m 四方が平ら', r < 0.01, r)
        pg.evaluate("(()=>{const w=__world.walk(),m=MID.map((v,i)=>v-w.look[i]*2.4/w.T.R),n=Math.hypot(...m);w.dir=m.map(v=>v/n);w.face=w.look;w.wokeAt=1e9})()"); pg.wait_for_timeout(800); pg.click('[data-a=bag]'); pg.click('[data-tab=make]'); pg.click('[data-house=shelter]'); pg.wait_for_function("__world.walk().camp.houses.length===1", timeout=10000); ok(f'地面 {tag} ならした土地に小屋を建てる', True); pg.wait_for_timeout(1500)
        pg.evaluate("(()=>{const w=__world.walk(),m=MID.map((v,i)=>v-w.look[i]*8/w.T.R),n=Math.hypot(...m);w.dir=m.map(v=>v/n);w.near=9})()"); pg.wait_for_timeout(2500); pg.screenshot(path=f'{out}/{tag}-dig-4.png'); k = pg.evaluate("[MID,__world.store.land.size,JSON.stringify(__world.store.bag),__world.walk().floor(MID),__world.walk().look]")
        ok(f'地面 {tag} 止まっている絵が変わらない', pg.evaluate("(()=>{const w=__world.walk();w.freeze();const a=w.still();let s=0;for(let i=0;i<6;i++)s+=w.still()!==a;return s})()") == 0)
        pg.reload(); pg.wait_for_function("__world.walk()?.stats.started", timeout=90000); pg.wait_for_timeout(1500); ok(f'地面 {tag} 開き直しても同じ高さ', pg.evaluate("M=>__world.walk().floor(M)", k[0]) == k[3] and pg.evaluate("__world.store.land.size") == k[1]); ok(f'地面 {tag} エラーなし', not errs, errs[:3]); c.close()
    # 湖：ほとりに降りる、水を飲む、泳ぐ。湖を入れる前に建てた家は、島として残る
    c = b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True); pg = c.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
    pg.goto(URL); pg.wait_for_function("document.querySelector('#load')?.hidden", timeout=60000); 
    # 地球の画面：場所のカードの高さと、降りた所の高さが同じ。湖は湖と出る
    pg.evaluate("__world.earth.card({lat:-21.307510965,lon:-128.251036111})"); pg.wait_for_timeout(400); ok('カードの高さは歩く地形と同じ', '1,019 m' in pg.inner_text('#sheet'), pg.inner_text('#sheet')[:80])
    pg.evaluate("__world.earth.card({lat:-21.2,lon:-128.6})"); pg.wait_for_timeout(400); ok('湖を押すと湖と出る', '湖の岸に降りる' in pg.inner_text('#sheet') and '湖の深さ' in pg.inner_text('#sheet'), pg.inner_text('#sheet')[:120]); pg.wait_for_timeout(2500); pg.screenshot(path=f'{out}/lake-0.png'); pg.click('#sheet button[data-x]')
    pg.click('nav [data-t=adventure]'); pg.click('[data-w=lake]'); pg.wait_for_function("__world.walk()?.stats.started", timeout=60000); pg.wait_for_timeout(6000); pg.screenshot(path=f'{out}/lake-1.png'); ok('湖のほとりに降りる', '湖のほとり' in pg.inner_text('.where'))
    TO = "(m)=>{const w=__world.walk(),R=w.T.R,d=w.dir,f=w.look,p=[0,1,2].map(i=>d[i]+f[i]*m/R),n=Math.hypot(...p);w.wokeAt=1e9;w.dir=p.map(v=>v/n)}"
    for _ in range(40):
        if pg.evaluate("__world.walk().T.sample(__world.walk().dir).kind") == 'lake': break
        pg.evaluate(TO, 2)
    pg.evaluate("__world.walk().camp.body.water=1"); pg.wait_for_timeout(1500); pg.click('[data-a=drink]'); pg.wait_for_timeout(4000); ok('湖の水を飲む', pg.evaluate("__world.walk().camp.body.water>1.05"), pg.evaluate("__world.walk().camp.body.water"))
    # 足りない材料を探す：光の柱と、方角と距離。着いて拾うと消える
    pg.evaluate("__world.store.change(h=>{h.items.stone=1;return[]})"); pg.click('[data-a=bag]'); pg.click('[data-tab=make]'); pg.evaluate("document.querySelector('[data-seek=flint]').scrollIntoView({block:'center'})"); pg.wait_for_timeout(300); pg.screenshot(path=f'{out}/seek-1.png'); pg.click('[data-seek=flint]'); pg.wait_for_timeout(400)
    pg.evaluate("(()=>{const w=__world.walk(),d=w.dir,t=w.sought.at;window.look0=w.look;const n=Math.hypot(...t),m=t.map((v,i)=>v/n-d[i]),k=m.reduce((a,v,i)=>a+v*d[i],0),u=m.map((v,i)=>v-k*d[i]),l=Math.hypot(...u);w.look=u.map(v=>v/l);w.face=w.look})()"); pg.wait_for_timeout(1500); pg.screenshot(path=f'{out}/seek-2.png'); r = pg.evaluate(FIT); ok('探す 収まり', not r, r[:4]); ok('探す：チャートまでの距離が出る', pg.is_visible('.seek') and ' m' in pg.inner_text('.seek'), pg.inner_text('.seek').replace('\n', ' '))
    pg.evaluate("(()=>{const w=__world.walk(),t=w.sought.at,n=Math.hypot(...t),R=w.T.R,p=t.map((v,i)=>v/n-w.look[i]*1.1/R),l=Math.hypot(...p);window.from0=w.dir;w.dir=p.map(v=>v/l)})()"); pg.wait_for_function("(()=>{const b=document.querySelector('[data-a=act]');return !b.hidden&&b.textContent.includes('青い石')})()", timeout=30000); pg.wait_for_timeout(800); pg.screenshot(path=f'{out}/seek-3.png')
    for _ in range(2): pg.click('[data-a=act]'); pg.wait_for_timeout(2200)
    ok('チャートを拾うと、案内が消える', pg.evaluate("__world.store.bag.flint") == 2 and not pg.is_visible('.seek'), pg.evaluate("__world.store.bag.flint")); pg.evaluate("__world.store.change(h=>{delete h.items.stone;delete h.items.flint;return[]}).then(()=>{const w=__world.walk();w.dir=from0;w.look=look0;w.face=look0})"); pg.wait_for_timeout(1000)
    pg.click('[data-a=bag]'); pg.click('[data-tab=make]'); pg.wait_for_timeout(500); pg.evaluate("document.querySelector('[data-make=cord]').scrollIntoView({block:'center'})"); pg.wait_for_timeout(300); pg.screenshot(path=f'{out}/cord-1.png'); ok('足りない材料の手に入れ方が出る', 'イラクサ' in pg.inner_text('#sheet')); r = pg.evaluate(FIT); ok('作る一覧 収まり', not r, r[:4])
    pg.evaluate("__world.store.change(h=>{Object.assign(h.items,{dry_grass:4,bark:1,flake:1});return[]})"); pg.click('[data-tab=have]'); pg.click('[data-tab=make]'); pg.click('[data-make=cord_grass]'); pg.wait_for_timeout(500); pg.click('[data-make=cord_bark]'); pg.wait_for_timeout(500); pg.evaluate("document.querySelector('[data-make=cord]').scrollIntoView({block:'center'})"); pg.screenshot(path=f'{out}/cord-2.png'); ok('枯れ草と樹皮から、ひもを作る', pg.evaluate("__world.store.bag.cord") == 2); pg.click('#sheet button[data-x]'); pg.wait_for_timeout(400)
    pg.evaluate(TO, 80); pg.wait_for_timeout(2500); ok('湖で泳ぐ', pg.evaluate("__world.walk().stats.swim") and '湖' in pg.inner_text('.where')); pg.screenshot(path=f'{out}/lake-2.png')
    pg.evaluate("(()=>{const w=__world.walk();window.at=w.dir;const d=w.dir,q=180/Math.PI,p={lat:Math.asin(d[1])*q,lon:Math.atan2(d[0],d[2])*q};return w.camp.op(()=>true,(b,f,l)=>{l.push({id:1,kind:'shelter',lat:p.lat,lon:p.lon,rot:0})})})()"); pg.wait_for_timeout(500)
    pg.go_back(); pg.wait_for_timeout(500); pg.goto(URL + '#walk-lake'); pg.reload(); pg.wait_for_function("__world.walk()?.stats.started", timeout=90000); pg.evaluate("(()=>{const w=__world.walk(),p=w.camp.houses[0],q=Math.PI/180;w.wokeAt=1e9;w.dir=[Math.sin(p.lon*q)*Math.cos(p.lat*q),Math.sin(p.lat*q),Math.cos(p.lon*q)*Math.cos(p.lat*q)];const R=w.T.R,m=[0,1,2].map(i=>w.dir[i]-w.look[i]*7/R),n=Math.hypot(...m);w.dir=m.map(v=>v/n)})()"); pg.wait_for_timeout(9000); pg.screenshot(path=f'{out}/lake-3.png')
    ok('湖の中になる家は、島として残る', pg.evaluate("(()=>{const w=__world.walk(),s=w.T.sample(w.dir);return w.T.keep.length===1&&s.kind==='land'&&!w.stats.swim})()")); 
    # 柵をぐるりと閉じて、中で動物を飼う。連れている動物が、柵の外へ出なくなる
    pg.evaluate("(()=>{const w=__world.walk(),R=w.T.R,q=180/Math.PI,h=w.camp.houses[0],f=w.yard.frame(h),at=(x,z)=>{const m=[0,1,2].map(i=>f.d[i]+f.x[i]*x/R+f.z[i]*z/R),n=Math.hypot(...m);return m.map(v=>v/n)},put=(l,x,z,rot)=>{const d=at(x,z);l.push({id:l.length+1,kind:'fence',lat:Math.asin(d[1])*q,lon:Math.atan2(d[0],d[2])*q,rot})};window.FAT=at;return w.camp.op(h=>{h.items.cord=5;h.items.dry_grass=12;return true},(b,_,l)=>{for(const s of [-1,1]){put(l,9.05,s*2.1,0);put(l,11.15,s*2.1,0);put(l,10.1+s*2.1,-1.05,90);put(l,10.1+s*2.1,1.05,90)}})})()")
    pg.evaluate("(async()=>{const w=__world.walk();for(const x of ['rabbit','guineafowl'])await w.camp.capture(x);const d=FAT(10.1,0.6),t=FAT(10.1,-1);w.dir=d;const m=t.map((v,i)=>v-d[i]),k=m.reduce((a,v,i)=>a+v*d[i],0),u=m.map((v,i)=>v-k*d[i]),n=Math.hypot(...u);w.look=u.map(v=>v/n);w.face=w.look;w.wokeAt=1e9})()"); pg.wait_for_selector('[data-a=pen]:not([hidden])', timeout=30000); pg.wait_for_timeout(1500); pg.screenshot(path=f'{out}/fence-1.png'); ok('閉じた柵で、飼うボタンが出る', '柵の中で飼う' in pg.inner_text('[data-a=pen]'), pg.inner_text('[data-a=pen]'))
    pg.click('[data-a=pen]'); pg.wait_for_selector('#sheet [data-f]', timeout=8000); pg.wait_for_timeout(500); pg.screenshot(path=f'{out}/fence-2.png'); r = pg.evaluate(FIT); ok('柵の中の動物 収まり', not r, r[:4]); pg.click('#sheet [data-f]'); pg.wait_for_timeout(700); pg.click('#sheet button[data-x]')
    pg.evaluate("(()=>{const w=__world.walk();w.dir=FAT(10.1,6)})()"); IN = "(()=>{const w=__world.walk(),h=w.camp.houses.find(h=>h.pen),o=w.yard.fold(h.pen);return h.herd.length===2&&w.camp.led.length===0&&h.herd.every(k=>w.yard.inFold(o,w.pets.where('k'+k.id)))})()"; inside = []
    for _ in range(12): pg.wait_for_timeout(1500); inside.append(pg.evaluate(IN))
    pg.screenshot(path=f'{out}/fence-3.png'); ok('離れても、動物は柵の中にいる', all(inside), inside); 
    ok('湖 エラーなし', not errs, errs[:3]); c.close()
    c = b.new_context(viewport={'width': 390, 'height': 844}); pg = c.new_page(); pg.route('**/earth-data.bin', lambda r: r.abort()); pg.goto(URL); pg.wait_for_selector('#load button'); ok('通信できないときの案内', True); pg.unroute('**/earth-data.bin'); pg.click('#load button'); pg.wait_for_function("document.querySelector('#load')?.hidden", timeout=60000); ok('もう一度で表示', True); c.close()
    b.close()
print('NG:', bad) if bad else print('すべて OK'); sys.exit(bool(bad))
