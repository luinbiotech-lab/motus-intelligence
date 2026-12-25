// 2026-12-25: one table that compares a traffic day with the 12/24 baseline (MOTUS 유입·색인 판정, first use 12/31).
// Reads only ops-data captures: data/traffic/<date>/{traffic-input,naver-presence,bing-stats}.json. A missing file or
// field is shown as null ("데이터 미연결"), never as 0. Usage: node scripts/traffic-compare.mjs <dir> <base> <date>
import {readFileSync,existsSync} from 'node:fs';
const read=(dir,date,name)=>{const p=`${dir}/${date}/${name}`;try{return existsSync(p)?JSON.parse(readFileSync(p,'utf8')):null}catch{return null}};
const num=v=>Number.isFinite(v)?v:null;
export function metrics({input,naver,bing}){
 const ix=input?.indexStatus,ins=Array.isArray(ix?.inspections)?ix.inspections:null;
 const cov=ins?ins.reduce((a,i)=>{const k=String(i.coverageState??i.error??'UNKNOWN');a[k]=(a[k]??0)+1;return a},{}):null;
 const sc=input?.searchConsole,pages=Array.isArray(sc?.pages)?sc.pages:null;
 const rep=ix?.recrawlSinceFix?.republished;
 return {
  views7d:num(input?.pageviews?.sevenDays),views30d:num(input?.pageviews?.thirtyDays),
  sampleInspected:ins?ins.length:null,sampleIndexed:num(ix?.indexed),sampleCoverage:cov,
  recrawledSinceFix:num(ix?.recrawlSinceFix?.recrawled),
  republished:rep?{count:num(rep.count),crawledAfterRepublish:num(rep.crawledAfterRepublish),indexed:num(rep.indexed)}:null,
  scClicks:pages?pages.reduce((s,p)=>s+(p.clicks??0),0):null,scImpressions:pages?pages.reduce((s,p)=>s+(p.impressions??0),0):null,
  bingInIndex:num(bing?.summary?.inIndex),bingImpressions7d:num(bing?.summary?.impressions7d),bingClicks7d:num(bing?.summary?.clicks7d),
  naverWebFound:num(naver?.summary?.siteFound),naverBlogFound:num(naver?.summary?.naverBlogFound),
  specNaverWebFound:num(naver?.others?.spec?.summary?.siteFound),aiNaverWebFound:num(naver?.others?.ai?.summary?.siteFound),
 };
}
export function compare(base,day){
 const rows=[];for(const k of Object.keys(day)){const a=base[k],b=day[k];
  if(typeof a==='number'||typeof b==='number')rows.push({metric:k,base:a??null,day:b??null,delta:typeof a==='number'&&typeof b==='number'?b-a:null});
  else rows.push({metric:k,base:a??null,day:b??null,delta:null});}
 return rows;
}
const show=v=>v===null||v===undefined?'데이터 미연결':typeof v==='object'?JSON.stringify(v):String(v);
export function table(rows,base,date){
 return [`| 지표 | ${base} | ${date} | 변화 |`,'|---|---|---|---|',...rows.map(r=>`| ${r.metric} | ${show(r.base)} | ${show(r.day)} | ${r.delta===null?'-':(r.delta>0?'+':'')+r.delta} |`)].join('\n');
}
if(import.meta.url===`file://${process.argv[1]}`){
 const [dir='data/traffic',base='2026-12-24',date]=process.argv.slice(2);
 if(!date){console.log('usage: node scripts/traffic-compare.mjs <dir> <base> <date>');process.exit(2)}
 const m=d=>metrics({input:read(dir,d,'traffic-input.json'),naver:read(dir,d,'naver-presence.json'),bing:read(dir,d,'bing-stats.json')});
 console.log(table(compare(m(base),m(date)),base,date));
}
