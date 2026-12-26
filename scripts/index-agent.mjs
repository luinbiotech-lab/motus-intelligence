// 2026-12-26 (루치오 "작업이 없으면 시스템을 고도화하고 에이전트화"): the daily MOTUS index loop as one step —
// measure (today's capture) → classify each inspected URL by cause → decide the action per cause → check the effect against
// the 12/24 baseline and the previous capture. Read-only: it writes index-agent.json/.md next to the capture and acts only
// through the automatic paths that already exist (Bing resubmission by sitemap lastmod, bing-backlog.mjs). Google has no
// official recrawl/index request API for these pages, so Google causes become a task list for the article room, never a call.
// Usage: node scripts/index-agent.mjs <data/traffic dir> <date> [baseline=2026-12-24]
import {readdirSync,writeFileSync,existsSync} from 'node:fs';
import {read,metrics,compare,table} from './traffic-compare.mjs';
export const BASELINE='2026-12-24';
// Redirect-error verdicts from before the 12/11 site-wide recovery are stale (MOT-035, motus-handoff 12/13).
const RECOVERED_AT='2026-12-11T03:02:00Z';
// The renderer fix (#315) went live at FIX_AT; a post whose sitemap lastmod is later was re-rendered (32 republishes or the
// 61-post link fix — the sitemap cannot tell them apart). 12/31 judgement compares changed vs unchanged posts (coordinator 12/26).
export const FIX_AT='2026-12-24T07:14:00Z';
const POST_URL=/\/\d{4}\/\d{2}\/[^/]+\.html$/;
export function split(urls,changedSet,sitemapState='PASS'){
 if(sitemapState!=='PASS')return {state:'NOT_TESTED',sitemapState};
 urls=urls.filter(u=>POST_URL.test(String(u.url)));
 const group=list=>({count:list.length,indexed:list.filter(u=>u.cause==='INDEXED').length,
  crawledAfterFix:list.filter(u=>Number.isFinite(Date.parse(u.lastCrawlTime??''))&&Date.parse(u.lastCrawlTime)>Date.parse(FIX_AT)).length,
  measured:list.filter(u=>!['NOT_MEASURED','INSPECTION_ERROR'].includes(u.cause)).length,
  byCause:list.reduce((a,u)=>{a[u.cause]=(a[u.cause]??0)+1;return a},{})});
 return {state:'MEASURED',sitemapState,rule:`posts only; changed = sitemap lastmod after ${FIX_AT} (republished, link-fixed or first published after the fix)`,changed:group(urls.filter(u=>changedSet.has(u.url))),unchanged:group(urls.filter(u=>!changedSet.has(u.url)))};
}
export function classify(i){
 if(i.error)return i.error==='SKIPPED_TIME_BUDGET'?'NOT_MEASURED':'INSPECTION_ERROR';
 if(i.verdict==='PASS')return 'INDEXED';
 const c=String(i.coverageState??''),crawled=typeof i.lastCrawlTime==='string'?Date.parse(i.lastCrawlTime):NaN;
 if(c==='리디렉션 오류'||i.pageFetchState==='REDIRECT_ERROR')return !Number.isFinite(crawled)?'OTHER':crawled<Date.parse(RECOVERED_AT)?'STALE_REDIRECT_VERDICT':'REDIRECT_ERROR';
 if(c.includes('크롤링됨'))return 'CRAWLED_NOT_INDEXED';
 if(c.includes('발견됨'))return 'DISCOVERED_NOT_CRAWLED';
 if(c.includes('알려지지 않은'))return 'UNKNOWN_TO_GOOGLE';
 return 'OTHER';
}
export const ACTIONS={
 INDEXED:'유지',
 CRAWLED_NOT_INDEXED:'품질 판정: 기사 방에 본문 보강 대상(반복 문장·얇은 본문·링크 과다) 전달, 재발행되면 Bing 자동 재제출',
 DISCOVERED_NOT_CRAWLED:'크롤 수요 부족: 내부 링크·외부 링크(네이버 요약) 우선, Bing은 자동 제출됨',
 UNKNOWN_TO_GOOGLE:'사이트맵 반영 대기: 사이트맵 다운로드 시각 확인',
 STALE_REDIRECT_VERDICT:'12/11 이전 옛 판정: 재크롤 대기(재발행되면 lastmod로 Bing 재제출)',
 REDIRECT_ERROR:'새 리디렉션 오류: 원인 조사 필요(12/11 이후 재발)',
 NOT_MEASURED:'다음 실행에서 측정',INSPECTION_ERROR:'검사 오류: 다음 실행 재시도',OTHER:'수동 확인',
};
// 국내증시 overlap experiment (MOTUS room 12/26): only 국내증시 cuts repeated paragraphs from 12/28; 미국·AI·주간 stay as
// they are (AI gets ending-only rewording #363, not an overlap variable). Index rate per category for posts published from
// EXPERIMENT_START that are at least 7 days old on the capture date.
export const EXPERIMENT_START='2026-12-28',CATEGORIES=['국내증시','미국증시','AI 인텔리전스','주간 증시'];
// Upper bound: inspected 'recent' posts cover about 20 days, after which only indexed posts stay (carried) — a survivor bias.
export function byCategory(urls,labels,date,minAgeDays=7,maxAgeDays=14){
 if(labels?.state!=='PASS')return {state:'NOT_TESTED',reason:labels?.state??'NO_LABELS'};
 const day=Date.parse(`${date}T00:00:00+09:00`),cut=day-minAgeDays*86400_000,start=Math.max(Date.parse(`${EXPERIMENT_START}T00:00:00+09:00`),day-maxAgeDays*86400_000);
 const inWindow=p=>{const t=Date.parse(p?.published??'');return t>=start&&t<=cut};
 const catOf=p=>CATEGORIES.find(c=>p.labels.includes(c))??'기타';
 const out={};
 // expected = every cohort post in the window (from the feed), so posts missing from the inspection set show up.
 for(const p of Object.values(labels.posts??{}))if(inWindow(p)){const g=(out[catOf(p)]??={expected:0,count:0,measured:0,indexed:0});g.expected++}
 for(const u of urls){const p=labels.posts?.[u.url];if(!p||!inWindow(p))continue;
  const g=(out[catOf(p)]??={expected:0,count:0,measured:0,indexed:0});
  g.count++;if(!['NOT_MEASURED','INSPECTION_ERROR'].includes(u.cause))g.measured++;if(u.cause==='INDEXED')g.indexed++}
 return {state:Object.keys(out).length?'MEASURED':'NOT_TESTED',reason:Object.keys(out).length?null:'NO_POSTS_OLD_ENOUGH',experimentStart:EXPERIMENT_START,minAgeDays,maxAgeDays,byCategory:out};
}
export function run({input,naver,bing,base,prev,labels,date}){
 const ix=input?.indexStatus?.state==='PASS'?input.indexStatus:null;
 const sample=ix?.inspections??[],seen=new Set(sample.map(i=>i.url));
 const rows=[...sample,...(ix?.recrawlSinceFix?.republished?.rows??[]).filter(r=>!seen.has(r.url))];
 const urls=rows.map(i=>({url:i.url,source:i.source,cause:classify(i),coverageState:i.coverageState??null,lastCrawlTime:i.lastCrawlTime??null}));
 const byCause=urls.reduce((a,u)=>{a[u.cause]=(a[u.cause]??0)+1;return a},{});
 const today=metrics({input,naver,bing});
 const vsBase=base?compare(base,today):null,vsPrev=prev?compare(prev,today):null;
 const d=(rs,k)=>rs?.find(r=>r.metric===k)?.delta??null;
 const idx=d(vsBase,'commonIndexed'),views=d(vsBase,'views7d');
 const effect=ix?(idx===null?'NOT_TESTED':idx>0?'IMPROVING':idx<0?'WORSE':'FLAT'):'NOT_TESTED';
 const rep=ix?.recrawlSinceFix?.republished;
 const changedVsUnchanged=ix&&rep?split(urls,new Set((rep.rows??[]).map(r=>r.url)),rep.sitemapState??'PASS'):null;
 return {state:ix?'MEASURED':'NOT_TESTED',effect,commonIndexedDelta:idx,views7dDelta:views,
  republished:rep?{count:rep.count??null,crawledAfterRepublish:rep.crawledAfterRepublish??null,indexed:rep.indexed??null}:null,
  changedVsUnchanged,experiment:byCategory(urls,labels,date??input?.date??null),byCause,actions:Object.fromEntries(Object.keys(byCause).map(k=>[k,ACTIONS[k]])),
  tasksForArticleRoom:urls.filter(u=>u.cause==='CRAWLED_NOT_INDEXED').map(u=>u.url),newRedirectErrors:urls.filter(u=>u.cause==='REDIRECT_ERROR').map(u=>u.url),
  urls,vsBase,vsPrev};
}
export function markdown(r,date,baseDate,prevDate){
 return [`# MOTUS 색인 에이전트 ${date}`,'',`- 판정: **${r.effect}** (기준선 ${baseDate} 대비 공통 URL 색인 변화 ${r.commonIndexedDelta??'데이터 미연결'})`,`- 참고: 7일 조회 변화 ${r.views7dDelta??'데이터 미연결'}(판정에 쓰지 않음)`,
  `- 재발행 글(수정 효과): ${r.republished?`${r.republished.count}편 중 재발행 뒤 크롤 ${r.republished.crawledAfterRepublish}, 색인 ${r.republished.indexed}`:'데이터 미연결'}`,
  `- 바꾼 글 vs 안 바꾼 글: ${r.changedVsUnchanged?.state==='NOT_TESTED'?`NOT_TESTED(사이트맵 ${r.changedVsUnchanged.sitemapState})`:r.changedVsUnchanged?['changed','unchanged'].map(k=>{const g=r.changedVsUnchanged[k];return `${k==='changed'?'바꾼 글':'안 바꾼 글'} ${g.count}편(측정 ${g.measured}) 색인 ${g.indexed}·수정 뒤 크롤 ${g.crawledAfterFix}`}).join(' / ')+' (바꾼 글에 수정 뒤 새로 발행된 글 포함)':'데이터 미연결'}`,
  `- 국내증시 겹침 시험(${EXPERIMENT_START}~, 발행 7~14일): ${r.experiment?.state==='MEASURED'?Object.entries(r.experiment.byCategory).map(([k,g])=>`${k} ${g.indexed}/${g.measured}(대상 ${g.expected})`).join(' · '):`NOT_TESTED(${r.experiment?.reason??'-'})`}`,
  `- 원인별: ${Object.entries(r.byCause).map(([k,v])=>`${k} ${v}`).join(', ')||'데이터 미연결'}`,'','## 원인별 조치',...Object.entries(r.actions).map(([k,v])=>`- ${k}: ${v}`),
  '',`## 기준선 ${baseDate} 대비`,r.vsBase?table(r.vsBase,baseDate,date):'데이터 미연결','',`## 전날 ${prevDate??'-'} 대비`,r.vsPrev?table(r.vsPrev,prevDate,date):'데이터 미연결',''].join('\n');
}
if(import.meta.url===`file://${process.argv[1]}`){
 const [dir,date,baseDate=BASELINE]=process.argv.slice(2);
 if(!dir||!date){console.log('usage: node scripts/index-agent.mjs <dir> <date> [baseline]');process.exit(2)}
 const load=d=>d?{labels:read(dir,d,'post-labels.json'),input:read(dir,d,'traffic-input.json'),naver:read(dir,d,'naver-presence.json'),bing:read(dir,d,'bing-stats.json')}:null;
 const prevDate=existsSync(dir)?readdirSync(dir).filter(n=>/^\d{4}-\d{2}-\d{2}$/.test(n)&&n<date).sort().at(-1)??null:null;
 const m=x=>x&&x.input?metrics(x):null;
 const r=run({...load(date),date,base:m(load(baseDate)),prev:m(load(prevDate))});
 writeFileSync(`${dir}/${date}/index-agent.json`,JSON.stringify(r,null,1)+'\n');writeFileSync(`${dir}/${date}/index-agent.md`,markdown(r,date,baseDate,prevDate));
 console.log(`index-agent ${date}: ${r.state} effect ${r.effect} causes ${JSON.stringify(r.byCause)}`);
}
