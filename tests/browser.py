"""Run with Python Playwright and Chromium. No analytics or ad requests."""
from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
from threading import Thread
from playwright.sync_api import sync_playwright
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

def check(browser, root, width):
    page = browser.new_page(viewport={'width':width,'height':868}, reduced_motion='reduce')
    page.set_default_timeout(5000)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    cache = {}
    def intercept(route):
        url = route.request.url
        if url.startswith(root):
            return route.continue_()
        if url.startswith('https://cdn.jsdelivr.net/npm/bootstrap@'):
            if url not in cache:
                cache[url] = route.fetch()
            return route.fulfill(response=cache[url])
        route.abort()
    page.route('**/*',intercept)
    def visit(path):
        r=page.goto(root+path)
        assert r.status == 200, path
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1'), path
        assert not errors,(path,errors)
    def shot(name):
        if '--screens' in sys.argv:
            page.screenshot(path=str(ROOT/'tests'/f'{name}{width}.png'))
    def has(text):
        contents=page.locator('#report').inner_text()
        assert text in contents,(text,contents[:200])
        assert not re.search(r'NaN|Infinity|undefined',contents)
    pages=re.findall(r'<loc>https://[^/]+/(.*?)</loc>', (ROOT/'sitemap.xml').read_text(encoding='utf8'))
    assert len(pages)==18
    for file in pages:
        visit(file)
        assert page.locator('h1').count()==1, file
        assert page.locator('.navbar').evaluate('e=>getComputedStyle(e).position')=='fixed'
        if file=='table.html': assert page.locator('.table-rate tbody tr').count()==110
        if file=='': shot('home')
    visit('404.html')
    assert page.locator('script[src*="adsbygoogle"]').count()==0
    print(width,'18 pages + 404 checked',flush=True)
    for file,key,text in [('breakeven','point','5억 3,587만 원'),('ltv-strategy','ltv','3,737만 원'),
                          ('compare-rate','rate','2,119만 원'),('term-20-vs-30','term','418,817원'),
                          ('invest-difference','invest','412,544원'),('settlement-examples','settle1','4,000만 원')]:
        visit(file+'.html')
        page.locator('.case-panel a.btn').first.click()
        page.wait_for_url('**/index.html?case='+key)
        has(text)
        if key=='ltv': shot('ltv')
        page.locator('#caseInfo a').click()
        page.wait_for_url('**/'+file+'.html#'+key)
    for i,fee in enumerate(['4,000','10,200','6,300','3,000','4,800','0','6,400'],1):
        visit('index.html?case=settle'+str(i))
        has(fee+'만 원' if i!=6 else '정산금은 0원')
    visit('?case=ltv')
    page.locator('[data-use="30"]').click()
    assert page.input_value('#loanAmount')=='12,000'
    has('2,000만 원')
    visit('?case=home')
    has('6억 6,860만 원')
    page.locator('[data-view=ltv]').click()
    page.locator('[data-view=compare]').click()
    assert page.input_value('#loanAmount')=='27,000'
    shot('compare')
    page.locator('[for=required]').click()
    assert page.locator('.ratio-row').count()==5
    page.locator('[data-view=compare]').click()
    has('가상 비교')
    page.locator('[for=choice]').click()
    assert '가상 비교' not in page.locator('#report').inner_text()
    assert page.input_value('#purchasePrice')=='45,000'
    page.fill('#loanAmount','32000')
    assert page.is_hidden('#resultBox')
    page.locator('button[type=submit]').click()
    assert page.is_visible('.field-error')
    page.locator('[data-ltv="60"]').click()
    page.fill('#normalRate','0')
    page.locator('button[type=submit]').click()
    has('역전이 없습니다')
    assert 'price=' not in page.url
    page.locator('[for=required]').click()
    page.fill('#loanAmount','')
    page.fill('#normalRate','')
    page.locator('button[type=submit]').click()
    has('자기자금')
    assert page.input_value('#loanAmount')=='13,500'
    visit('?price=45000&ltv=60&kids=1&years=10&sell=60000')
    has('2,264만 원')
    assert 'price=' not in page.url
    for bad in ['loan=41000','loan=32000','ltv=80','ltv=60&kids=4','loan=NaN','ltv=60&normal=-1','ltv=60&normal=1&normal=2','loan=30000&ltv=60']:
        visit('?price=45000&'+bad+'&years=10&sell=60000')
        assert page.is_hidden('#resultBox') and page.is_visible('.field-error'),bad
    visit('?case=settle7')
    page.evaluate("Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>window.copied=text}})")
    page.click('#share')
    url=page.evaluate('window.copied')
    assert '#calc=' in url and 'basis=56000' in url
    visit(url[len(root):])
    has('6,400만 원')
    assert 'basis=' not in page.url
    page.fill('#basis','')
    page.locator('button[type=submit]').click()
    has('4,000만 원')
    page.evaluate("url=>location.href=url",url)
    page.wait_for_function("document.querySelector('#basis').value==='56,000'")
    has('6,400만 원')
    visit('?price=80000&ltv=70&years=10&sell=90000&join=required')
    assert page.locator('.ratio-row').count()==3
    has('50·60·70% 신청')
    assert not errors, errors
    page.close()
    print(width,'articles, calculations, mode changes, validation and links passed',flush=True)

if __name__=='__main__':
    with ThreadingHTTPServer(('127.0.0.1',0),partial(QuietHandler,directory=str(ROOT))) as server:
        Thread(target=server.serve_forever,daemon=True).start()
        try:
            with sync_playwright() as pw:
                browser=pw.chromium.launch()
                for width in (390,1366,320):
                    check(browser,f'http://127.0.0.1:{server.server_port}/',width)
                browser.close()
        finally:
            server.shutdown()
