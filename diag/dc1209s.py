import urllib.request,json
out={}
for ua in ['MOTUS-Internal-Collector/1.0','Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36']:
  for u in ['https://rc.kbsec.com/today/index.able','https://rc.kbsec.com/']:
    try:
      r=urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':ua}),timeout=25);b=r.read().decode('utf-8','ignore');out[ua[:12]+' '+u]=[r.status,r.geturl(),len(b),b[:600]]
    except Exception as e: out[ua[:12]+' '+u]=[str(e)[:200]]
json.dump(out,open('sector.json','w'),ensure_ascii=False,indent=1)
