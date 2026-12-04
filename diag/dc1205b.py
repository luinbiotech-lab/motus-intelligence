import urllib.request,urllib.parse,json,re,time,html
UA='Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
def get(u):
    try:
        r=urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':UA,'Accept-Language':'ko-KR,ko'}),timeout=25);return r.status,r.read().decode('utf-8','ignore')
    except Exception as e: return str(e)[:80],''
def clean(t):
    t=re.sub(r'<script.*?</script>|<style.*?</style>','',t,flags=re.S);return html.unescape(re.sub(r'\n\s*\n+','\n',re.sub(r'<[^>]+>','\n',t)))
out={}
s,t=get('https://motusnova.blogspot.com/feeds/posts/default?alt=json&max-results=12')
for e in json.loads(t)['feed']['entry']:
    link=[l['href'] for l in e['link'] if l['rel']=='alternate'][0]
    if '12-4-501' in link: open('motus-kr.txt','w').write(link+'\n'+e['title']['$t']+'\n'+clean(e['content']['$t']))
for q in ['12월 4일 코스피 마감','코스피 마감 5.01% 급락']:
    time.sleep(3); s,t=get('https://search.naver.com/search.naver?ssc=tab.blog.all&query='+urllib.parse.quote(q))
    open('nblog-raw.html','w').write(t)
    ls=re.findall(r'(?:m\.)?blog\.naver\.com/([A-Za-z0-9_\-]+)/(\d{9,})',t)
    seen=[];[seen.append(f'https://blog.naver.com/{a}/{b}') for a,b in ls if f'https://blog.naver.com/{a}/{b}' not in seen]
    out.setdefault('blog',{})[q]=[s,seen[:10]]
    if seen: break
blogs=list(out['blog'].values())[-1][1][:3]
for i,u in enumerate(blogs):
    time.sleep(3); s,t=get(u); m=re.search(r'id="mainFrame"[^>]+src="([^"]+)"',t)
    if m: s,t=get('https://blog.naver.com'+html.unescape(m.group(1)))
    open(f'blog{i}.txt','w').write(u+'\n'+str(s)+'\n'+clean(t)[:15000])
time.sleep(3); s,t=get('https://search.naver.com/search.naver?ssc=tab.news.all&query='+urllib.parse.quote('머니투데이 코스피 마감 12월 4일'))
mt=re.findall(r'https://n\.news\.naver\.com/(?:mnews/)?article/008/\d+',t); out['mt']=mt[:3]
if mt: time.sleep(3); s,t=get(mt[0]); open('mt.txt','w').write(mt[0]+'\n'+clean(t)[:15000])
json.dump(out,open('r2.json','w'),ensure_ascii=False,indent=1)
