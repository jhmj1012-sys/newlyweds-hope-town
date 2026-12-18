"""Static site checks. Run with python -X utf8 tests/site.py (beautifulsoup4)."""
from pathlib import Path
from urllib.parse import urlsplit, parse_qs, unquote
from xml.etree import ElementTree as ET
import json
import re
from bs4 import BeautifulSoup

root = Path(__file__).resolve().parents[1]
def read(path):
    return (root/path).read_text(encoding='utf-8')

domain = read('CNAME').strip()
urls = [el.text for el in ET.fromstring(read('sitemap.xml')).findall('.//{*}loc')]
assert len(set(urls)) == len(urls) == 18
assert 'Sitemap: https://'+domain+'/sitemap.xml' in read('robots.txt')
assert not re.search(r'^Disallow:\s*/',read('robots.txt'),re.M)
files = [urlsplit(url).path.strip('/') or 'index.html' for url in urls]
docs = {file:BeautifulSoup(read(file),'html.parser') for file in files+['404.html']}
assert docs['404.html'].select_one('meta[name=robots]')['content']=='noindex'
pub = read('ads.txt').strip().split(', ')[1]
assert re.fullmatch('pub-[0-9]+',pub)
titles, links, external, linked = set(),0,set(),set()
for file,doc in docs.items():
    assert doc.title and doc.title.text not in titles,file
    titles.add(doc.title.text)
    ids = [node['id'] for node in doc.select('[id]')]
    assert len(set(ids))==len(ids),file
    for tag in doc.select('script[type="application/ld+json"]'):
        json.loads(tag.string)
    for node in doc.select('a[href],script[src],img[src],link[rel=stylesheet],link[rel=icon]'):
        ref=node.get('href',node.get('src'))
        parts=urlsplit(ref)
        if parts.scheme or parts.netloc:
            if node.name=='a' and parts.scheme=='https': external.add(ref)
            continue
        dest=unquote(parts.path.lstrip('/') or ('index.html' if parts.path=='/' else file))
        assert (root/dest).is_file(),(file,ref)
        links+=1
        if dest in docs:
            linked.add(dest)
            if parts.fragment:
                assert docs[dest].find(id=unquote(parts.fragment)),(file,ref)
        if 'case' in parse_qs(parts.query):
            key=parse_qs(parts.query)['case'][0]
            assert dest=='index.html' and re.fullmatch('home|point|term|ltv|rate|invest|settle[1-7]',key),(file,ref)
    if file in ['404.html','privacy.html','contact.html','terms.html']:
        assert not doc.select('script[src*="adsbygoogle.js"]'),file
    else:
        assert len(doc.select('script[src*="adsbygoogle.js"]'))==1,file
    if file=='404.html': continue
    assert set(re.findall('ca-(pub-[0-9]+)',read(file)))=={pub},file
    assert len(doc.select('h1'))==1 and doc.select_one('meta[name=description]')['content'],file
    canonical=urlsplit(doc.select_one('link[rel=canonical]')['href'])
    assert canonical.netloc.encode('idna').decode()==domain and canonical.path==urlsplit(urls[files.index(file)]).path,file
    assert not doc.select('meta[name=robots][content*=noindex]'),file
assert not set(files)-linked,set(files)-linked
print(f'{len(files)} pages + 404, {links} local links/assets, {len(external)} external destinations. Canonical URLs, JSON-LD, ads and local targets OK.')
