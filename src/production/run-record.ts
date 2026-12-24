import {appendFile,mkdir,readFile,readdir,stat} from 'node:fs/promises';
import {join} from 'node:path';

/** One line per production workflow run, persisted through ops-data (jsonl is union-merged). */
export interface RunRecord {
  runId:string;attempt:string;event:string;schedule:string|null;category:string;operationDate:string;
  scheduledKst:string|null;startedAt:string;delayMinutes:number|null;state:string;reason:string;publicPostUrl:string|null;
  /** MOT-104 (#325 review): when the schedule run arrived, before any planned window wait; delayMinutes is measured from it. */
  arrivedAt?:string;
  /** Planned wait for the publication window (schedule-window-wait), in minutes; absent when the run did not wait. */
  waitMinutes?:number;
}

/** UTC cron "M H * * dow" → the KST clock time it targets, e.g. '17 21 * * 0-4' → '06:17'. */
export function scheduledKstTime(cron:string|null|undefined):string|null {
  const match=(cron??'').trim().match(/^(\d{1,2})\s+(\d{1,2})\s+\*\s+\*\s+\S+$/);if(!match)return null;
  const minute=Number(match[1]),hour=(Number(match[2])+9)%24;if(minute>59||hour>23)return null;
  return `${String(hour).padStart(2,'0')}:${String(minute).padStart(2,'0')}`;
}

/** Minutes between the KST target time and the actual start (KST); a start before the target wraps to the previous day's target. */
export function delayMinutes(scheduledKst:string|null,startedAt:string):number|null {
  if(!scheduledKst)return null;const instant=Date.parse(startedAt);if(!Number.isFinite(instant))return null;
  const kst=new Date(instant+9*3600000),started=kst.getUTCHours()*60+kst.getUTCMinutes(),[h,m]=scheduledKst.split(':').map(Number) as [number,number],target=h*60+m;
  return (started-target+1440)%1440;
}

/** Planned wait from RUN_WAITED_SECONDS: whole minutes, or 0 when missing or not a non-negative integer. */
export function waitMinutesFrom(seconds:string|undefined):number {
  const value=(seconds??'').trim();if(!/^\d+$/.test(value))return 0;return Math.round(Number(value)/60);
}

export async function appendRunRecord(categoryRoot:string,record:RunRecord):Promise<void> {
  await mkdir(categoryRoot,{recursive:true});await appendFile(join(categoryRoot,'runs.jsonl'),JSON.stringify(record)+'\n','utf8');
}

export async function readRunRecords(categoryRoot:string):Promise<RunRecord[]> {
  try{return (await readFile(join(categoryRoot,'runs.jsonl'),'utf8')).split(/\r?\n/).filter(Boolean).map(line=>JSON.parse(line) as RunRecord)}catch{return []}
}

/** The outcome this run produced: a newer latest-run file (written beside an existing PUBLISHED outcome) wins. */
export async function currentRunOutcome(categoryRoot:string,startedAt:string):Promise<{state:string;reason:string;publicPostUrl:string|null}> {
  const read=async(name:string)=>{try{const path=join(categoryRoot,name),info=await stat(path);return {value:JSON.parse(await readFile(path,'utf8')) as Record<string,unknown>,mtime:info.mtimeMs}}catch{return null}};
  const latest=await read('auto-publish-latest-run.json'),main=await read('auto-publish.json'),started=Date.parse(startedAt);
  const pick=latest&&(!Number.isFinite(started)||latest.mtime>=started)?latest.value:main?.value;
  if(!pick)return {state:'NOT_RUN',reason:'no publication outcome file',publicPostUrl:null};
  const gate=pick.gate as {reasons?:unknown}|undefined,reasons=Array.isArray(gate?.reasons)?gate!.reasons as string[]:[];
  const reason=String(pick.reasonCode??pick.reason??pick.error??reasons.join('; ')??'');
  let state=String(pick.state??'UNKNOWN');
  // MOT-044 (12/21·12/23): a correction republish left auto-publish state PUBLISHED, so runs.jsonl showed two PUBLISHED rows for
  // one new post (12/23 korea: 08:11Z publish + 10:54Z republish). A run whose only ledger event since it started is REPUBLISHED
  // is recorded as REPUBLISHED, so 'PUBLISHED rows = new posts' holds.
  if(state==='PUBLISHED'&&Number.isFinite(started)){
    const since=(await readLedgerEvents(categoryRoot)).filter(entry=>Date.parse(String(entry.at??''))>=started).map(entry=>entry.event);
    if(since.includes('REPUBLISHED')&&!since.includes('PUBLISHED'))state='REPUBLISHED';
  }
  return {state,reason:reason.slice(0,300),publicPostUrl:typeof pick.publicPostUrl==='string'?pick.publicPostUrl:null};
}

const CATEGORIES=[['us','미국증시'],['ai','AI 인텔리전스'],['korea','국내증시']] as const;

/** One-glance daily status across categories, built from the (hydrated) operations tree. */
export async function buildDailyStatus(operationsRoot:string,date:string,generatedAt:string):Promise<string> {
  const rows:string[]=[];
  for(const [dir,label] of CATEGORIES){
    const root=join(operationsRoot,date,dir),runs=await readRunRecords(root),ledger=await readLedgerEvents(root),published=ledger.filter(entry=>entry.event==='PUBLISHED').at(-1);
    let state='미실행',reason='',url='';
    if(published){state='발행';url=published.publicPostUrl??''}
    else{const outcome=await outcomeFile(root);if(outcome){state=koreanState(String(outcome.state??''));reason=String(outcome.reasonCode??outcome.reason??outcome.error??(outcome.gate as {reasons?:string[]}|undefined)?.reasons?.join('; ')??'')}}
    rows.push(`| ${label} | ${state} | ${escapeCell(reason).slice(0,160)} | ${url?`[링크](${url})`:''} | ${runs.length} | ${publishingRunCell(runs,Boolean(published))} |`);
  }
  const sitemap=await sitemapStatusLine(join(operationsRoot,'..','traffic'),date);
  return [`# MOTUS 일일 상태 ${date}`,'',`갱신: ${generatedAt}`,'','| 카테고리 | 상태 | 사유 | 글 | 실행 수 | 발행 실행 |','| --- | --- | --- | --- | --- | --- |',...rows,'','발행 실행은 실제로 글을 발행한 실행이다(예약이면 예정 시각 대비 지연, 수동이면 시작 시각 KST). 발행 뒤 SKIP된 예약 실행의 지연은 넣지 않는다(MOT-048). 미발행이면 첫 예약 실행의 지연을 적는다.','',sitemap,''].join('\n');
}

/**
 * The run that actually published, not the first run with a delay value: after a manual (or evening) publication the later
 * cron runs SKIP with ALREADY_PUBLISHED and their large delays used to be shown as if they were the publication delay (MOT-048).
 */
export function publishingRunCell(runs:RunRecord[],publishedInLedger:boolean):string {
  const publisher=runs.find(run=>run.state==='PUBLISHED');
  if(publisher){
    if(publisher.event==='schedule'&&publisher.scheduledKst&&typeof publisher.delayMinutes==='number')return `예약 ${publisher.scheduledKst} · ${publisher.delayMinutes}분 지연${publisher.waitMinutes?` · 발행 창 대기 ${publisher.waitMinutes}분`:''}`;
    const clock=kstClock(publisher.startedAt);return clock?`수동 ${clock} 시작`:'수동';
  }
  if(publishedInLedger)return '발행 실행 기록 없음';
  const firstScheduled=runs.find(run=>run.event==='schedule'&&typeof run.delayMinutes==='number');
  return firstScheduled?`미발행 · 첫 예약 ${firstScheduled.scheduledKst} ${firstScheduled.delayMinutes}분 지연`:'';
}
function kstClock(iso:string):string|null {
  const instant=Date.parse(iso);if(!Number.isFinite(instant))return null;const kst=new Date(instant+9*3600000);
  return `${String(kst.getUTCHours()).padStart(2,'0')}:${String(kst.getUTCMinutes()).padStart(2,'0')}`;
}

async function readLedgerEvents(root:string):Promise<Array<{event?:string;at?:string;publicPostUrl?:string|null}>> {
  try{return (await readFile(join(root,'publish-ledger.jsonl'),'utf8')).split(/\r?\n/).filter(Boolean).map(line=>JSON.parse(line) as {event?:string;at?:string;publicPostUrl?:string|null})}catch{return []}
}
async function outcomeFile(root:string):Promise<Record<string,unknown>|null> {
  for(const name of ['auto-publish-latest-run.json','auto-publish.json']){try{return JSON.parse(await readFile(join(root,name),'utf8')) as Record<string,unknown>}catch{}}
  return null;
}
function koreanState(state:string):string {return state==='SKIP'?'SKIP':state==='FAILED'?'실패':state==='PUBLISHED'?'발행':state==='REPUBLISHED'?'재발행':state==='AUTO_PUBLISH_READY'?'발행 가능(시뮬레이션)':state?'HOLD':'미실행'}
function escapeCell(value:string):string {return value.replace(/\|/g,'/').replace(/\s+/g,' ').trim()}

/**
 * MO-9: Google sitemap download age from the latest traffic capture on or before the date (data/traffic/<date>/).
 * Older than 48 hours at capture time is a warning; a missing capture or field is written as not measured.
 */
export async function sitemapStatusLine(trafficRoot:string,date:string):Promise<string> {
  let folders:string[]=[];
  try{folders=(await readdir(trafficRoot)).filter(name=>/^\d{4}-\d{2}-\d{2}$/.test(name)&&name<=date).sort().reverse().slice(0,3)}catch{/* none */}
  for(const folder of folders){
    try{
      const input=JSON.parse(await readFile(join(trafficRoot,folder,'traffic-input.json'),'utf8')) as {collectedAt?:string;indexStatus?:{state?:string;sitemaps?:unknown}};
      if(input.indexStatus?.state!=='PASS')continue;
      const f=sitemapFreshness(input.indexStatus.sitemaps,input.collectedAt??'');
      if(f.state==='UNKNOWN')return `구글 사이트맵: 측정 안 됨(${folder} 수집에 마지막 다운로드 시각 없음)`;
      const kst=(iso:string)=>new Date(Date.parse(iso)+9*3600000).toISOString().slice(5,16).replace('T',' ').replace('-','/');
      return f.state==='STALE'
        ?`**경고: 구글 사이트맵을 ${f.hours}시간째 다시 내려받지 않았다** (마지막 ${kst(f.lastDownloaded!)} KST, 기준 ${f.maxHours}시간, ${folder} 수집 ${kst(f.checkedAt)} KST 기준)`
        :`구글 사이트맵: 정상(마지막 다운로드 ${kst(f.lastDownloaded!)} KST, ${folder} 수집 기준 ${f.hours}시간 전)`;
    }catch{/* next */}
  }
  return '구글 사이트맵: 측정 안 됨(최근 3일 traffic-input 없음)';
}

/**
 * Sitemap freshness (MO-9, MOT-035 follow-up): Google's last sitemap download older than maxHours is a warning.
 * Kept here (no imports) because the ops-data persist tool ships run-record.js alone (motus-*-production.yml).
 */
export interface SitemapFreshness {state:'FRESH'|'STALE'|'UNKNOWN';lastDownloaded:string|null;hours:number|null;maxHours:number;checkedAt:string}
export function sitemapFreshness(sitemaps:unknown,checkedAt:string,maxHours=48):SitemapFreshness {
  const checked=Date.parse(checkedAt);
  const times=(Array.isArray(sitemaps)?sitemaps:[]).map(item=>typeof (item as {lastDownloaded?:unknown})?.lastDownloaded==='string'?(item as {lastDownloaded:string}).lastDownloaded:'').filter(value=>Number.isFinite(Date.parse(value))).sort((a,b)=>Date.parse(a)-Date.parse(b));
  const last=times.at(-1)??null;
  if(!last||!Number.isFinite(checked))return {state:'UNKNOWN',lastDownloaded:last,hours:null,maxHours,checkedAt};
  const hours=Math.round((checked-Date.parse(last))/360000)/10;
  return {state:hours>maxHours?'STALE':'FRESH',lastDownloaded:last,hours,maxHours,checkedAt};
}
