#!/usr/bin/env python3
"""Works on a clone of mondalsubrata008/fellowships (branch main).

  python3 fellowships.py report SITE            list every programme with its status and dates
  python3 fellowships.py build  SITE YYYY-MM-DD rebuild the page after assets/opportunities-data.js was edited
  python3 fellowships.py check  SITE            test the built page; exit code 1 if anything is wrong

It never commits or pushes. Needs: pip install playwright (with a Chromium).
"""
import http.server, json, re, sys, threading
from playwright.sync_api import sync_playwright

NEW = 'https://fellowships.drsubrata.com/'
ALLOWED = {'dest': {'uk','ie','de','fr','at','eur','jp','asia','na','row'}, 'field': {'life','phys','soc'}}

def serve(site):
    class H(http.server.SimpleHTTPRequestHandler):
        def log_message(s, *a): pass
        def end_headers(s):
            s.send_header('Cache-Control', 'no-store'); super().end_headers()
        def __init__(s, *a, **k): super().__init__(*a, directory=site, **k)
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return f'http://127.0.0.1:{srv.server_address[1]}/'

def one(s, a, b):
    assert s.count(a) == 1, f'expected once, found {s.count(a)}: {a[:70]!r}'
    return s.replace(a, b)

def rd(p): return open(p, encoding='utf-8').read()
def wr(p, s): open(p, 'w', encoding='utf-8').write(s)

DATA = "async()=>{const m=await import('/assets/opportunities-data.js?r='+Math.random());return JSON.parse(JSON.stringify({ITEMS:m.ITEMS,MORE:m.MORE,CHECKED:m.CHECKED}))}"

def report(site):
    base = serve(site)
    with sync_playwright() as p:
        b = p.chromium.launch(); g = b.new_page(); g.goto(base); g.wait_for_selector('.op-row')
        d = g.evaluate(DATA)
        st = g.evaluate("Object.fromEntries([...document.querySelectorAll('.op-row')].map(r=>[r.id,r.querySelector('.op-date').className.replace('op-date ','')+' | '+r.querySelector('.op-date').innerText.replace(/\\s+/g,' ')]))")
        b.close()
    print('CHECKED', d['CHECKED'], '| programmes', len(d['ITEMS']), '| not confirmed', len(d['MORE']))
    for i, x in enumerate(d['ITEMS']):
        print(json.dumps({'n': i + 1, 'id': x['id'], 'name': x['name'], 'org': x['org'], 'shown': st.get(x['id']), 'opens': x.get('opens'), 'closes': x.get('closes'), 'conf': x.get('conf'), 'url': x['url']}, ensure_ascii=False))
    for x in d['MORE']: print(json.dumps({'not_confirmed': x['name'], 'place': x['place'], 'when': x['when'], 'until': x['until']}, ensure_ascii=False))

def build(site, day):
    assert re.fullmatch(r'\d{4}-\d\d-\d\d', day), 'date must be YYYY-MM-DD'
    fi, fj, fd, fs = (f'{site}/{f}' for f in ('index.html', 'assets/opportunities.js', 'assets/opportunities-data.js', 'sitemap.xml'))
    d = rd(fd); d, n = re.subn(r'export const CHECKED = "[\d-]+";', f'export const CHECKED = "{day}";', d); assert n == 1; wr(fd, d)
    t = rd(fi); j = rd(fj)
    v = int(re.search(r'opportunities\.js\?v=(\d+)', t).group(1)) + 1
    t = re.sub(r'opportunities\.js\?v=\d+', f'opportunities.js?v={v}', t)
    j, n = re.subn(r'opportunities-data\.js\?v=\d+', f'opportunities-data.js?v={v}', j); assert n == 1
    wr(fj, j)
    base = serve(site); ids = ('op-list', 'op-tabs', 'op-count', 'op-checked')
    grab = "ids=>Object.fromEntries(ids.map(i=>[i,document.getElementById(i).innerHTML]))"
    with sync_playwright() as p:
        b = p.chromium.launch()
        g = b.new_context(java_script_enabled=True).new_page()
        # Stored version, before the page script runs
        g.route('**/*.js*', lambda r: r.abort()); g.goto(base); old = g.evaluate(grab, list(ids)); g.close()
        g = b.new_page(); errs = []; g.on('pageerror', lambda e: errs.append(str(e))); g.goto(base); g.wait_for_function("document.getElementById('op-list').children.length>0"); g.wait_for_timeout(500)
        assert not errs, errs
        new = g.evaluate(grab, list(ids)); rows = g.evaluate("[...document.querySelectorAll('.op-row')].map(r=>[r.id,r.querySelector('h3').textContent])")
        b.close()
    # Day counts are worked out in the visitor's browser, so the stored page leaves them out
    new['op-list'] = re.sub(r'<span>(?:\d+ days? left|last day|in \d+ days?|today)</span>', '', new['op-list'])
    for i in ids:
        m = re.search(r'<[a-z0-9]+[^>]*\bid="' + i + r'"[^>]*>', t); assert m, i
        assert t.startswith(old[i], m.end()), f'stored {i} not found'
        t = t[:m.end()] + new[i] + t[m.end() + len(old[i]):]
    m = re.search(r'(<script type="application/ld\+json">)(.*?)(</script>)', t, re.S); ld = json.loads(m.group(2))
    c = [x for x in ld['@graph'] if x['@type'] == 'CollectionPage'][0]
    c['dateModified'] = day; c['mainEntity']['numberOfItems'] = len(rows)
    c['mainEntity']['itemListElement'] = [{'@type': 'ListItem', 'position': k + 1, 'name': n, 'url': NEW + '#' + a} for k, (a, n) in enumerate(rows)]
    t = t[:m.start(2)] + json.dumps(ld, ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/') + t[m.end(2):]
    wr(fi, t)
    s, n = re.subn(r'<lastmod>[^<]*</lastmod>', f'<lastmod>{day}</lastmod>', rd(fs)); assert n == 1; wr(fs, s)
    print('built', len(rows), 'programmes, version', v)

def check(site):
    bad = []
    def ok(c, msg):
        print('ok  ' if c else 'FAIL', msg)
        if not c: bad.append(msg)
    base = serve(site); host = base.split('/')[2]; t = rd(site + '/index.html')
    with sync_playwright() as p:
        b = p.chromium.launch(); c = b.new_context(viewport={'width': 1280, 'height': 800}, accept_downloads=True); g = c.new_page(); msgs = []; hosts = set()
        g.on('console', lambda m: msgs.append(m.text)); g.on('pageerror', lambda e: msgs.append(str(e))); g.on('request', lambda r: hosts.add(r.url.split('/')[2]))
        g.goto(base); g.wait_for_selector('.op-row'); g.wait_for_timeout(1000)
        d = g.evaluate(DATA); I = d['ITEMS']; ids = [x['id'] for x in I]
        ok(len(set(ids)) == len(ids), f'{len(ids)} programmes, no repeated id')
        ok(len({x['url'] for x in I}) >= len(ids) - 6, 'links are not duplicated')
        for x in I:
            e = []
            if not re.fullmatch(r'[a-z0-9][a-z0-9-]*', x['id']): e.append('id')
            if not x['url'].startswith('https://'): e.append('link')
            for k in ('name', 'org', 'place', 'text', 'tz'):
                if not x.get(k): e.append('no ' + k)
            for k in ('opens', 'closes'):
                if x.get(k) and not re.fullmatch(r'\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(Z|[+-]\d\d:\d\d)', x[k]): e.append(k)
            if not (x.get('opens') or x.get('closes') or x.get('rolling') or x.get('expected') or x.get('approx')): e.append('no date')
            if x.get('expected') and not x.get('sort'): e.append('expected without sort')
            if x.get('nat', {}).get('mode') not in ('any', 'only', 'except'): e.append('nat')
            for k, al in ALLOWED.items():
                if not x.get(k) or not set(x[k]) <= al: e.append(k)
            if 'student' not in x: e.append('no student')
            if not x.get('tags'): e.append('no tags')
            if e: ok(False, x['id'] + ': ' + ', '.join(e))
        for x in d['MORE']:
            if not (re.fullmatch(r'\d{4}-\d\d-\d\d', x['until']) and set(x['dest']) <= ALLOWED['dest'] and set(x['field']) <= ALLOWED['field']): ok(False, 'not confirmed: ' + x['name'])
        ok(g.locator('.op-row').count() == len(I), 'every programme is shown')
        ok(len(re.findall(r'<article class="op-row"', t)) == len(I), 'every programme is in the stored page')
        ok(g.evaluate("[...document.querySelectorAll('#op-about a[href^=\"#\"]')].every(a=>document.getElementById(a.getAttribute('href').slice(1)))"), 'links in the About text work')
        g.select_option('#f-dest', 'jp'); n = g.locator('.op-row').count(); ok(0 < n < len(I), f'filter works ({n} for Japan)'); g.click('#op-reset')
        with g.expect_download() as dl: g.locator('.op-cal').first.click()
        ok(dl.value.suggested_filename.endswith('.ics'), 'calendar file works')
        ok(hosts == {host}, 'no outside addresses contacted'); ok(not msgs, f'no errors {msgs[:3]}')
        ok(not c.cookies() and g.evaluate('localStorage.length+sessionStorage.length') == 0, 'no cookies or storage')
        ok('default-src \'none\'; script-src \'self\'; style-src \'self\'' in t and not re.search(r'<script(?![^>]*(src=|ld\+json))', t) and ' style="' not in t, 'security rules in place')
        q = b.new_page(viewport={'width': 390, 'height': 800}); q.goto(base); q.wait_for_timeout(800); ok(q.evaluate('document.documentElement.scrollWidth') == 390, 'fits a phone')
        b.close()
    print('RESULT', 'FAILED: ' + '; '.join(bad) if bad else 'all checks passed'); sys.exit(1 if bad else 0)

if __name__ == '__main__':
    a = sys.argv[1:]
    if len(a) == 2 and a[0] == 'report': report(a[1])
    elif len(a) == 3 and a[0] == 'build': build(a[1], a[2])
    elif len(a) == 2 and a[0] == 'check': check(a[1])
    else: sys.exit(__doc__)
