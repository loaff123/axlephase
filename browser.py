"""Black box subpath tests. Use --live after deployment, with the same staged files."""
import argparse
import re
from contextlib import contextmanager
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import shutil
import subprocess
import threading
from urllib.parse import urljoin
from urllib.request import urlopen
from playwright.sync_api import sync_playwright
from release import ROOT, WEB


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


@contextmanager
def serve(path, live):
    if live:
        yield 'https://loaff123.github.io/axlephase/'
        return
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(Quiet, directory=path)) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            yield f'http://127.0.0.1:{server.server_port}/axlephase/'
        finally:
            server.shutdown()


def run(browser, base, width, height, folder, axe):
    page = browser.new_page(viewport=dict(width=width, height=height), has_touch=width<=390)
    page.set_default_timeout(8000)
    errors, hits, scans = [], set(), []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text) if m.type in ('warning','error') else None)
    page.on('requestfailed', lambda r: errors.append((r.url,r.failure)))
    page.on('response',lambda r:hits.add(r.url) if r.ok or r.status==304 else errors.append(r.status))
    loc=page.locator

    def layout():
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')

    def audit(stage):
        if not axe:
            return
        if not page.evaluate("typeof axe === 'object'"):
            page.add_script_tag(path=axe)
        result=page.evaluate("""async () => {
          const a=await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}})
          return {pass:a.passes.length, review:a.incomplete.flatMap(v=>v.nodes.map(n=>[v.id,n.target[0],n.failureSummary])),
            violations:a.violations.map(v=>[v.id,v.nodes.slice(0,2).map(n=>[n.target,n.failureSummary])])}
        }""")
        review=result.pop('review')
        for rule,target,reason in review:
            assert (stage,rule)==('editor','color-contrast') and target in ('#rules','#data'),target
            # Verify the textarea's opaque colours and hit-test across its surface.
            assert loc(target).evaluate("""e=>{
              e.scrollIntoView({block:'center'})
              const s=getComputedStyle(e),r=e.getBoundingClientRect()
              return s.color===(e.id==='rules'?'rgb(95, 88, 107)':'rgb(18, 47, 41)') && s.backgroundColor==='rgb(255, 255, 255)'
               && [.05,.5,.95].every(i=>[.05,.5,.95].every(j=>
                 document.elementFromPoint(r.left+i*r.width,r.top+j*r.height)===e))
            }""")
            result.setdefault('checkedSeparately',[]).append([rule,target])
        assert not result['violations'],(width,stage,result)
        scans.append([stage,result])

    def save(sel):
        with page.expect_download() as info:
            loc(sel).click()
        return info.value.path().read_bytes()

    def load(data):
        loc('#file').set_input_files(dict(name='input.json',mimeType='application/json',buffer=data))

    page.goto(base,wait_until='networkidle')
    assert loc('html').get_attribute('lang')=='en'
    assert '451.416' in loc('#peak').inner_text()
    assert {base,*[base+f for f in WEB if f.endswith(('.mjs','.css'))]}<=hits,hits
    def shots(lang):
        page.evaluate("window.scrollTo(0,0)")
        page.mouse.move(0,0)
        layout()
        page.screenshot(animations="disabled",path=folder/f'{width}{lang}.jpg',quality=68,full_page=True)
    shots('')
    audit('default')
    assert save('#csv')==subprocess.check_output(['node','cli.mjs','demo','--csv'],cwd=ROOT)
    raw=save('#save')
    assert json.loads(raw)==json.loads((ROOT/'examples/demo.json').read_bytes())
    assert '1,343,751' in loc('#rate').inner_text()
    assert loc('#ranges').text_content()=='609375 – 1953125'
    loc('#chosen').press('Enter')
    assert '435' in loc('#moment').inner_text()
    loc('#worst').press('Space')
    assert '415.887' in loc('#moment').inner_text()
    assert loc('#place').inner_text()=='3.166155 m'
    loc('#snap').click()
    assert loc('#origin').input_value()=='609375'
    assert 'Meets target' in loc('#loss').inner_text()
    loc('#phase').press('ArrowLeft')
    assert 'Below target' in loc('#loss').inner_text()
    loc('#target').select_option(label='100')
    assert loc('#ranges').text_content()=='1281250 – 1281250'
    assert loc('#bar span').bounding_box()['width']>=1
    loc('#reject').click()
    assert loc('#origin').input_value()=='3166155'
    loc('#target').select_option(label='95')
    loc('#lang').click()
    assert loc('html').get_attribute('lang')=='zh-CN'
    shots('-zh')
    audit('worst')
    loc('#position').press('Home')
    assert loc('#place').inner_text()=='-8 m'
    loc('#position').press('End')
    assert loc('#place').inner_text()=='16 m'
    loc('#halve').click()
    assert loc('#step').input_value()=='2000' and loc('#origin').input_value()=='1166155'
    loc('#preset').select_option('single')
    loc('#step').fill('10000')
    assert loc('#csv').is_disabled()
    loc('#step').press('Enter')
    assert loc('#csv').is_enabled()
    assert '100%' in loc('#worst').inner_text()
    loc('#origin').fill('5000000')
    loc('#origin').press('Enter')
    assert loc('#moment').inner_text()=='200 kN·m'
    loc('#preset').select_option('convoy')
    assert '5 ' in loc('#summary').inner_text()
    loc('#edit').click()
    layout()
    audit('editor')
    loc('#data').fill('0,20\n0,50')
    loc('#commit').click()
    assert 'offset' in loc('#invalid').inner_text()
    loc('#data').fill('0,50')
    loc('#span').fill('500')
    loc('#commit').click()
    assert loc('#step').input_value()=='500'
    assert '6.25' in loc('#peak').inner_text()
    load(b'{')
    page.wait_for_function("document.querySelector('#alert').textContent.includes('JSON')")
    assert loc('#csv').is_disabled() and loc('#results').is_hidden()
    loc('#restore').click()
    assert '6.25' in loc('#peak').inner_text()
    load(raw)
    page.wait_for_function("document.querySelector('#peak').textContent.includes('451.416')")
    assert save('#save')==raw
    stress=subprocess.check_output(['node','benchmark.mjs','--case','361'],cwd=ROOT)
    load(stress)
    page.wait_for_function("document.querySelector('#summary').textContent.includes('24 ')")
    loc('#worst').click()
    loc('#details').click()
    layout()
    assert loc('#loads span').count()==24
    assert save('#csv')==subprocess.check_output(['node','cli.mjs','-','--csv'],input=stress,cwd=ROOT)
    page.reload(wait_until='networkidle')
    assert '451.416' in loc('#peak').inner_text() and loc('html').get_attribute('lang')=='en'
    assert not errors and all(s.startswith(base) for s in hits),(errors,hits)
    print(json.dumps(dict(width=width, height=height, scans=scans, errors=errors,
                          resources=sorted(s[len(base):] for s in hits))),flush=True)
    page.close()
if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('output',type=Path)
    parser.add_argument('--live',action='store_true')
    parser.add_argument('--axe',type=Path)
    args=parser.parse_args()
    args.output.mkdir(exist_ok=True,parents=True)
    target=args.output/'stage'/'axlephase'
    target.mkdir(exist_ok=True,parents=True)
    for f in WEB:
        shutil.copyfile(ROOT/f,target/f)
    assert sorted(p.name for p in target.iterdir())==sorted(WEB)
    with serve(target.parent,args.live) as base,sync_playwright() as pw:
        b=pw.chromium.launch(executable_path=shutil.which('chromium'))
        print('Chromium',b.version,'live' if args.live else 'staged')
        for f in WEB:
            if f=='.nojekyll':
                continue
            with urlopen(urljoin(base, '' if f=='index.html' else f),timeout=20) as r:
                assert r.status==200 and r.read()==(ROOT/f).read_bytes(),(f,r.status)
        for w,h in [(1366,900),(390,844),(320,740),(768,1024)]:
            run(b,base,w,h,args.output,args.axe)
        b.close()
