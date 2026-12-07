import urllib.request,urllib.parse,json,re,time,html
UA='Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
def get(u):
    try:
        r=urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':UA,'Accept-Language':'ko-KR,ko','Referer':'https://m.naver.com/'}),timeout=25);return r.status,r.read().decode('utf-8','ignore')
    except Exception as e: return str(e)[:80],''
def clean(t):
    t=re.sub(r'<script.*?</script>|<style.*?</style>','',t,flags=re.S);return html.unescape(re.sub(r'\n\s*\n+','\n',re.sub(r'<[^>]+>','\n',t)))
out={}
s,t=get('https://search.naver.com/search.naver?ssc=tab.news.all&sort=1&query='+urllib.parse.quote('주간 증시 전망 FOMC 브로드컴'))
news=re.findall(r'https://n\.news\.naver\.com/(?:mnews/)?article/(\d{3})/(\d+)',t);seen=[]
[seen.append(f'https://n.news.naver.com/article/{a}/{b}') for a,b in news if f'https://n.news.naver.com/article/{a}/{b}' not in seen]
out['news']=seen[:10]
for i,u in enumerate(seen[:3]):
    time.sleep(3); s,t=get(u); open(f'news{i}.txt','w').write(u+'\n'+clean(t)[:9000])
time.sleep(3);s,t=get('https://search.naver.com/search.naver?ssc=tab.blog.all&query='+urllib.parse.quote('이번주 증시 일정 FOMC 브로드컴 CPI'))
ls=re.findall(r'blog\.naver\.com/([A-Za-z0-9_\-]+)/(\d{9,})',t);bl=[]
[bl.append((a,b)) for a,b in ls if (a,b) not in bl]
out['blogs']=[f'https://blog.naver.com/{a}/{b}' for a,b in bl[:5]]
for i,(a,b) in enumerate(bl[:3]):
    time.sleep(3); s,t=get(f'https://m.blog.naver.com/PostView.naver?blogId={a}&logNo={b}')
    mm=re.search(r'class="se-main-container"(.*?)<div class="(?:post_footer|wrap_postcomment)',t,re.S)
    open(f'blog{i}.txt','w').write(f'{a}/{b}\n'+clean(mm.group(1) if mm else t)[:9000])
json.dump(out,open('r.json','w'),ensure_ascii=False,indent=1)
