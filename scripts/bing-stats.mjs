// Owner 2026-12-16 "색인검색 성공률 확대시키자": every post is submitted to Bing (bing-backlog.mjs), so the daily traffic
// input also records what Bing did with them — pages in index, crawled pages, clicks and impressions (read-only
// Webmaster API). Writes data/traffic/<date>/bing-stats.json; never prints the key and never fails the run.
// Bing's "AI Performance" (Copilot citations) report has no API endpoint, so it is recorded as BLOCKED, not guessed.
import {writeFileSync,mkdirSync} from 'node:fs';
import {SITE} from './search-notify.mjs';
const API='https://ssl.bing.com/webmaster/api.svc/json/';
export const wcfDate=value=>{const m=/\/Date\((-?\d+)/.exec(String(value??''));return m?new Date(Number(m[1])).toISOString().slice(0,10):null};
async function call(method,key,fetch){
 const r=await fetch(`${API}${method}?siteUrl=${encodeURIComponent(SITE)}&apikey=${encodeURIComponent(key)}`,{signal:AbortSignal.timeout(20000)});
 if(!r.ok)throw Object.assign(Error(`BING_${method}_${r.status}`),{code:`BING_${method}_${r.status}`});
 const j=await r.json();return j?.d??j;
}
const rows=(list,fields)=>(Array.isArray(list)?list:[]).map(row=>({date:wcfDate(row.Date),...Object.fromEntries(fields.map(f=>[f,Number.isFinite(row[f])?row[f]:null]))}))
 .filter(row=>row.date).sort((a,b)=>a.date.localeCompare(b.date)).slice(-14);
export async function collect({key,fetch=globalThis.fetch,now=new Date()}){
 if(!key)return {state:'NOT_CONFIGURED',at:now.toISOString()};
 const out={state:'MEASURED',at:now.toISOString(),site:SITE,aiPerformance:{state:'BLOCKED',reason:'NO_API_ENDPOINT'},errors:[]};
 try{out.crawl=rows(await call('GetCrawlStats',key,fetch),['InIndex','CrawledPages','CrawlErrors','InLinks','Code2xx','Code301','Code302','Code4xx','Code5xx','BlockedByRobotsTxt'])}catch(e){out.errors.push(String(e.code??e.name??'ERROR'))}
 try{out.traffic=rows(await call('GetRankAndTrafficStats',key,fetch),['Clicks','Impressions'])}catch(e){out.errors.push(String(e.code??e.name??'ERROR'))}
 // 2026-12-25: which of our blogs this key can submit for (AI 브리핑 not yet known). Only Url and IsVerified are kept.
 try{const sites=await call('GetUserSites',key,fetch);out.userSites=(Array.isArray(sites)?sites:[]).map(x=>({url:String(x?.Url??''),verified:x?.IsVerified===true})).filter(x=>x.url)}catch(e){out.errors.push(String(e.code??e.name??'ERROR'))}
 if(!out.crawl&&!out.traffic)out.state='FAILED';
 const last=out.crawl?.at(-1);out.summary={inIndex:last?.InIndex??null,crawledPages:last?.CrawledPages??null,crawlDate:last?.date??null,
  clicks7d:out.traffic?out.traffic.slice(-7).reduce((s,r)=>s+(r.Clicks??0),0):null,impressions7d:out.traffic?out.traffic.slice(-7).reduce((s,r)=>s+(r.Impressions??0),0):null};
 return out;
}
if(import.meta.url===`file://${process.argv[1]}`){
 const [dir]=process.argv.slice(2);
 try{const r=await collect({key:process.env.BING_WEBMASTER_API_KEY});mkdirSync(dir,{recursive:true});writeFileSync(`${dir}/bing-stats.json`,JSON.stringify(r,null,1)+'\n');
  console.log(`bing-stats: ${r.state} inIndex ${r.summary?.inIndex??'-'} clicks7d ${r.summary?.clicks7d??'-'} impressions7d ${r.summary?.impressions7d??'-'} errors ${r.errors?.join(',')||'-'} sites ${r.userSites?.map(x=>x.url+(x.verified?'':'(unverified)')).join(' ')||'-'}`);
 }catch(e){console.log(`::warning title=Bing stats failed::${e.code??e.name??'ERROR'}`);}
}
