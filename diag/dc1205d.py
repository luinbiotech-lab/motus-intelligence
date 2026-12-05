import urllib.request,json,time
UA='Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
U=['https://stock.naver.com/api/domestic/market/upjong/list?startIdx=0&pageSize=100&sortType=changeRate',
'https://m.stock.naver.com/api/stocks/industry?page=1&pageSize=100',
'https://m.stock.naver.com/api/stocks/industry/list?page=1&pageSize=100',
'https://m.stock.naver.com/api/industry/list?page=1&pageSize=100',
'https://m.stock.naver.com/front-api/industry/list?page=1&pageSize=100',
'https://stock.naver.com/api/domestic/market/upjong?startIdx=0&pageSize=100&sortType=changeRate',
'https://stock.naver.com/api/domestic/upjong/list?startIdx=0&pageSize=100',
'https://m.stock.naver.com/api/index/KOSPI/basic',
'https://m.stock.naver.com/api/index/KOSPI/integration',
'https://m.stock.naver.com/api/index/KOSDAQ/integration',
'https://finance.naver.com/sise/sise_group.naver?type=upjong']
out=[]
for u in U:
    time.sleep(2)
    try:
        r=urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':UA,'Referer':'https://m.stock.naver.com/'}),timeout=20);b=r.read()
        try: t=b.decode('utf-8')
        except: t=b.decode('euc-kr','ignore')
        out.append({'u':u,'s':r.status,'ct':r.headers.get('content-type'),'body':t[:3000]})
    except Exception as e: out.append({'u':u,'s':str(e)[:100]})
json.dump(out,open('probe.json','w'),ensure_ascii=False,indent=1)
