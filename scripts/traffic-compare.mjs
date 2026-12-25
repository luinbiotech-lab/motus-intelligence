// 2026-12-25: one table that compares a traffic day with the 12/24 baseline (MOTUS 유입·색인 판정, first use 12/31).
// Reads only ops-data captures: data/traffic/<date>/{traffic-input,naver-presence,bing-stats}.json. A missing file, a
// failed collector or a missing field is shown as null ("데이터 미연결"), never as 0.
// Usage: node scripts/traffic-compare.mjs <dir> <base> <date>
// Notes for reading the table: Search Console rows are sums over that capture's rolling window (shown with its range and
// last data date), not one day. The URL Inspection sample rolls with the newest posts, so compare 'common*' (URLs
// inspected on both days) and 'fixed*' (the fixed sample) rather than the whole-sample coverage.
import {readFileSync,existsSync} from 'node:fs';
export const read=(dir,date,name)=>{const p=`${dir}/${date}/${name}`;if(!existsSync(p))return null;
 try{return JSON.parse(readFileSync(p,'utf8'))}catch{console.error(`traffic-compare: ${p} is not valid JSON (shown as 데이터 미연결)`);return null}};
const num=v=>Number.isFinite(v)?v:null;
const tally=list=>list.reduce((a,i)=>{const k=String(i.coverageState??i.error??'UNKNOWN');a[k]=(a[k]??0)+1;return a},{});
export function metrics({input,naver,bing}){
 const ix=input?.indexStatus?.state==='PASS'?input.indexStatus:null,ins=Array.isArray(ix?.inspections)?ix.inspections:null;
 const sc=input?.searchConsole?.state==='PASS'&&Array.isArray(input.searchConsole.pages)?input.searchConsole:null;
 const pv=input?.pageviews?.state==='PASS'?input.pageviews:null;
 const bg=bing?.state==='MEASURED'?bing:null;
 const nv=s=>s&&Number.isFinite(s.measured)&&s.measured>0?s:null;
 const rep=ix?.recrawlSinceFix?.republished;const fixed=ins?ins.filter(i=>i.source==='fixed'):null;
 return {
  views7d:num(pv?.sevenDays),views30d:num(pv?.thirtyDays),
  sampleInspected:ins?ins.length:null,sampleIndexed:ins?num(ix.indexed):null,sampleCoverage:ins?tally(ins):null,
  fixedInspected:fixed?fixed.length:null,fixedIndexed:fixed?fixed.filter(i=>i.verdict==='PASS').length:null,fixedCoverage:fixed?tally(fixed):null,
  recrawledSinceFix:num(ix?.recrawlSinceFix?.recrawled),
  republished:rep?{count:num(rep.count),crawledAfterRepublish:num(rep.crawledAfterRepublish),indexed:num(rep.indexed)}:null,
  scWindow:sc?`${(sc.range??[]).join('~')} (last data ${sc.lastDataDate??'?'})`:null,
  scClicksWindow:sc?sc.pages.reduce((s,p)=>s+(num(p.clicks)??0),0):null,scImpressionsWindow:sc?sc.pages.reduce((s,p)=>s+(num(p.impressions)??0),0):null,
  bingCrawlDate:bg?.summary?.crawlDate??null,bingInIndex:num(bg?.summary?.inIndex),bingImpressions7d:num(bg?.summary?.impressions7d),bingClicks7d:num(bg?.summary?.clicks7d),
  naverMeasured:num(nv(naver?.summary)?.measured),naverWebFound:num(nv(naver?.summary)?.siteFound),naverBlogFound:num(nv(naver?.summary)?.naverBlogFound),
  specNaverWebFound:num(nv(naver?.others?.spec?.summary)?.siteFound),aiNaverWebFound:num(nv(naver?.others?.ai?.summary)?.siteFound),
  _verdicts:ins?Object.fromEntries(ins.filter(i=>i.verdict).map(i=>[i.url,i.verdict])):null,
 };
}
export function compare(base,day){
 const rows=[];
 for(const k of Object.keys(day)){if(k.startsWith('_'))continue;const a=base[k]??null,b=day[k]??null;
  rows.push({metric:k,base:a,day:b,delta:typeof a==='number'&&typeof b==='number'?b-a:null});}
 if(base._verdicts&&day._verdicts){const common=Object.keys(base._verdicts).filter(u=>u in day._verdicts);
  const ix=v=>common.filter(u=>v[u]==='PASS').length;
  rows.push({metric:'commonUrls',base:common.length,day:common.length,delta:0},{metric:'commonIndexed',base:ix(base._verdicts),day:ix(day._verdicts),delta:ix(day._verdicts)-ix(base._verdicts)});}
 else rows.push({metric:'commonIndexed',base:null,day:null,delta:null});
 return rows;
}
const show=v=>v===null||v===undefined?'데이터 미연결':typeof v==='object'?JSON.stringify(v):String(v);
export function table(rows,base,date){
 return [`| 지표 | ${base} | ${date} | 변화 |`,'|---|---|---|---|',...rows.map(r=>`| ${r.metric} | ${show(r.base)} | ${show(r.day)} | ${r.delta===null?'-':(r.delta>0?'+':'')+r.delta} |`)].join('\n');
}
if(import.meta.url===`file://${process.argv[1]}`){
 const [dir,base,date]=process.argv.slice(2);
 if(!dir||!base||!date){console.log('usage: node scripts/traffic-compare.mjs <dir> <base> <date>');process.exit(2)}
 const m=d=>metrics({input:read(dir,d,'traffic-input.json'),naver:read(dir,d,'naver-presence.json'),bing:read(dir,d,'bing-stats.json')});
 console.log(table(compare(m(base),m(date)),base,date));
}
