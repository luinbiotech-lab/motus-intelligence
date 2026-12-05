import urllib.request,urllib.parse,json,re,time,html
UA='Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
def get(u):
    try:
        r=urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':UA,'Accept-Language':'ko-KR,ko','Referer':'https://m.naver.com/'}),timeout=25);return r.status,r.read().decode('utf-8','ignore')
    except Exception as e: return str(e)[:80],''
def clean(t):
    t=re.sub(r'<script.*?</script>|<style.*?</style>','',t,flags=re.S);return html.unescape(re.sub(r'\n\s*\n+','\n',re.sub(r'<[^>]+>','\n',t)))
out={}
s,t=get('https://motusnova.blogspot.com/feeds/posts/default?alt=json&max-results=5')
for e in json.loads(t)['feed']['entry']:
    link=[l['href'] for l in e['link'] if l['rel']=='alternate'][0]
    out.setdefault('feed',[]).append([e['published']['$t'],e['title']['$t'],link])
    if '12-4-3-24-94' in link: open('motus-us.txt','w').write(link+'\n'+e['title']['$t']+'\n'+clean(e['content']['$t']))
time.sleep(3);s,t=get('https://search.naver.com/search.naver?ssc=tab.news.all&query='+urllib.parse.quote('뉴욕증시 마감 오라클 연합뉴스 12월 4일'))
news=re.findall(r'https://n\.news\.naver\.com/(?:mnews/)?article/(\d{3})/(\d+)',t);seen=[]
[seen.append(f'https://n.news.naver.com/article/{a}/{b}') for a,b in news if f'https://n.news.naver.com/article/{a}/{b}' not in seen]
out['news']=seen[:10]
y=[u for u in seen if '/001/' in u][:1]; m=[u for u in seen if '/008/' in u][:1]
for name,u in [('yna',y),('mt',m)]:
    if u: time.sleep(3); s,t=get(u[0]); open(name+'.txt','w').write(u[0]+'\n'+clean(t)[:12000])
time.sleep(3);s,t=get('https://search.naver.com/search.naver?ssc=tab.blog.all&query='+urllib.parse.quote('12월 4일 뉴욕증시 마감'))
ls=re.findall(r'blog\.naver\.com/([A-Za-z0-9_\-]+)/(\d{9,})',t);bl=[]
[bl.append((a,b)) for a,b in ls if (a,b) not in bl]
out['blogs']=[f'https://blog.naver.com/{a}/{b}' for a,b in bl[:5]]
for i,(a,b) in enumerate(bl[:3]):
    time.sleep(3); s,t=get(f'https://m.blog.naver.com/PostView.naver?blogId={a}&logNo={b}')
    mm=re.search(r'class="se-main-container"(.*?)<div class="(?:post_footer|wrap_postcomment)',t,re.S)
    open(f'blog{i}.txt','w').write(f'{a}/{b}\n'+clean(mm.group(1) if mm else t)[:10000])
json.dump(out,open('r.json','w'),ensure_ascii=False,indent=1)
