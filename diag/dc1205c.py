import urllib.request,re,html,time
UA='Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
def get(u):
    try:
        r=urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':UA,'Accept-Language':'ko-KR,ko','Referer':'https://m.naver.com/'}),timeout=25);return r.status,r.read().decode('utf-8','ignore')
    except Exception as e: return str(e)[:80],''
def clean(t):
    t=re.sub(r'<script.*?</script>|<style.*?</style>','',t,flags=re.S);return html.unescape(re.sub(r'\n\s*\n+','\n',re.sub(r'<[^>]+>','\n',t)))
for i,(b,n) in enumerate([('053_bring','224504181554'),('sengsat','224504122443'),('gurigari','224504111626')]):
    time.sleep(3); s,t=get(f'https://m.blog.naver.com/PostView.naver?blogId={b}&logNo={n}')
    m=re.search(r'class="se-main-container"(.*?)<div class="(?:post_footer|wrap_postcomment)',t,re.S)
    open(f'blogc{i}.txt','w').write(f'{b}/{n} {s}\n'+clean(m.group(1) if m else t)[:12000])
time.sleep(3); s,t=get('https://n.news.naver.com/article/008/0005061747'); open('mtc.txt','w').write(str(s)+'\n'+clean(t)[:12000])
