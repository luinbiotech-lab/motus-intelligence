import urllib.request,json
UA='Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)'
def get(u):
    try:
        r=urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':UA,'Referer':'https://m.stock.naver.com/'}),timeout=25);return r.status,r.read().decode('utf-8','ignore')
    except Exception as e: return str(e)[:120],''
out={}
s,t=get('https://m.stock.naver.com/api/stocks/industry?page=1&pageSize=3');out['list']=[s,t[:1500]]
try: no=json.loads(t)['groups'][0]['no']
except Exception: no=298
for u in [f'https://m.stock.naver.com/api/stocks/industry/{no}?page=1&pageSize=3',f'https://m.stock.naver.com/api/stocks/industry/{no}',f'https://m.stock.naver.com/api/stocks/industry/{no}/total?page=1&pageSize=3']:
    s,t=get(u);out[u]=[s,t[:2500]]
s,t=get('https://m.stock.naver.com/api/index/KOSPI/basic');out['kospi']=[s,t[:800]]
s,t=get('https://finance.naver.com/sise/sise_group.naver?type=upjong');out['pc_upjong']=[s,t[:200]]
json.dump(out,open('sector.json','w'),ensure_ascii=False,indent=1)
