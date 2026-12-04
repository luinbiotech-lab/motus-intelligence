import urllib.request,urllib.parse,json,re,time,os,html
UA='Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
def get(u,ua=UA):
    try:
        r=urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':ua,'Accept-Language':'ko-KR,ko'}),timeout=25)
        return r.status,r.read().decode('utf-8','ignore')
    except Exception as e: return str(e)[:80],''
out={}
s,t=get('https://motusnova.blogspot.com/feeds/posts/default?alt=json&max-results=12')
posts=[]
if t:
    for e in json.loads(t)['feed']['entry']:
        link=[l['href'] for l in e['link'] if l['rel']=='alternate'][0]
        posts.append({'title':e['title']['$t'],'url':link,'published':e['published']['$t'],'comments':e.get('thr$total',{}).get('$t')})
out['posts']=posts
s,t=get('https://motusnova.blogspot.com/feeds/comments/default?alt=json'); out['comments_feed']=[s, len(json.loads(t)['feed'].get('entry',[])) if t else None]
kr=[p for p in posts if '12-4' in p['url'] or '12월 4일' in p['title']]
out['kr']=kr
if kr:
    time.sleep(5); s,t=get(kr[0]['url']+'?m=1')
    open('motus.html','w').write(t); out['motus_status']=s
    body=re.sub(r'<script.*?</script>|<style.*?</style>','',t,flags=re.S)
    m=re.search(r"class='post-body[^>]*>(.*?)<div class='post-footer",body,re.S) or re.search(r'post-body[^>]*>(.*)',body,re.S)
    txt=re.sub(r'<[^>]+>','\n',m.group(1) if m else body); txt=html.unescape(re.sub(r'\n\s*\n+','\n',txt))
    open('motus.txt','w').write(txt[:12000])
    out['motus_elems']={k:bool(re.search(v,t)) for k,v in {'comments_section':r"id='comments'",'comment_iframe':r'comment-editor|blogger.com/comment','share':r'share-button|sharing','subscribe_feed':r'feeds/posts/default','follow':r'Followers|FollowByEmail'}.items()}
for name,q in [('blog','12월 4일 코스피 마감'),('news','코스피 마감 12월 4일')]:
    time.sleep(3)
    tab='ssc=tab.blog.all' if name=='blog' else 'ssc=tab.news.all'
    s,t=get('https://search.naver.com/search.naver?'+tab+'&query='+urllib.parse.quote(q))
    links=re.findall(r'href="(https://(?:blog\.naver\.com/[\w_]+/\d+|n\.news\.naver\.com/[^"]+|www\.yna\.co\.kr/view/[^"]+|news\.mt\.co\.kr/[^"]+|www\.mt\.co\.kr/[^"]+))"',t)
    seen=[];[seen.append(l) for l in links if l not in seen]
    out['naver_'+name]=[s,seen[:12]]
json.dump(out,open('r.json','w'),ensure_ascii=False,indent=1)
# fetch top 3 blogs and yna/mt
def text_of(u,fn):
    s,t=get(u)
    if 'blog.naver.com' in u:
        m=re.search(r'<iframe[^>]+id="mainFrame"[^>]+src="([^"]+)"',t)
        if m: s,t=get('https://blog.naver.com'+html.unescape(m.group(1)))
    t2=re.sub(r'<script.*?</script>|<style.*?</style>','',t,flags=re.S)
    txt=html.unescape(re.sub(r'\n\s*\n+','\n',re.sub(r'<[^>]+>','\n',t2)))
    open(fn,'w').write(f'{u}\n{s}\n'+txt[:15000])
for i,u in enumerate(out['naver_blog'][1][:3]): time.sleep(3); text_of(u,f'blog{i}.txt')
news=out['naver_news'][1]
yna=[u for u in news if 'yna.co.kr' in u][:1] or [u for u in news if 'n.news.naver.com' in u][:1]
mt=[u for u in news if 'mt.co.kr' in u][:1] or [u for u in news if 'n.news.naver.com' in u][1:2]
for i,u in enumerate(yna+mt): time.sleep(3); text_of(u,f'news{i}.txt')
