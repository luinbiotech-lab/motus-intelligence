/** Helpers for the daily traffic analysis input (owner request 2026-11-04). */
export interface ContentFeatures {textLength:number;imageCount:number;chartCount:number;headingCount:number;tableCount:number;linkCount:number}
/**
 * Section headings. Naver SmartEditor bodies have no <h2>-<h4>: writers mark sections with quotation components or
 * large-font paragraphs (MOT-037, read-only probe of five 11/7 competitor posts: se-quotation 0-6, se-fs-fs24 0-7,
 * <h1-4> only in the page chrome). Those are counted for SmartEditor bodies; other HTML counts h1-h4/role=heading.
 */
export function headingCount(html:string):number {
  if(!/se-component\b/.test(html))return (html.match(/<h[1-4]\b|role="heading"/gi)??[]).length;
  const quotations=(html.match(/se-component se-quotation\b/g)??[]).length;
  const largeParagraphs=html.split(/se-text-paragraph\b/).slice(1).filter(part=>/se-fs-fs(?:2[4-9]|[3-9]\d)\b/.test(part.split(/<\/p>/)[0]??'')).length;
  return quotations+largeParagraphs;
}

/** Plain features of an article body (HTML). */
export function contentFeatures(html:string):ContentFeatures {
  const text=html.replace(/<(script|style)[\s\S]*?<\/\1>/gi,' ').replace(/<[^>]+>/g,' ').replace(/&[a-z#0-9]+;/gi,' ').replace(/\s+/g,' ').trim();
  return {textLength:text.length,imageCount:(html.match(/<img\b/gi)??[]).length,chartCount:(html.match(/<svg\b/gi)??[]).length,headingCount:headingCount(html),tableCount:(html.match(/<table\b/gi)??[]).length,linkCount:(html.match(/<a\s[^>]*href=/gi)??[]).length};
}
/**
 * MO-86 (traffic analysis 12/15·12/17): AI headlines read '<회사>가 공개한 …', '<회사>의 <파트너>와의 …', so the search
 * keyword came out with particles and a verb ('메타가 공개한 신규', '구글의 Farm Bureau와의') — DataLab had no series for it
 * and the Naver competitor search matched unrelated posts. Particles come off the end of a word and the announcing verb is
 * dropped; nouns that merely end in the same syllable ('주가', '전문가', '회의', '효과', '디스플레이') are kept.
 */
const ANNOUNCE_VERB=/^(?:(?:공개|발표|출시|투자|인수|도입|확대|추진|제시|강조)한|내놓은|선보인|밝힌|꼽은|짚은)$/;
// 2026-12-22 (#279 review): '<제품> 공개, …' titles left a bare announcing noun in the keyword ('OpenAI Voyager 공개').
const BARE_ANNOUNCE=/^(?:공개|발표|출시)$/;
const KEEP_ENDING=/(?:주의|효과|결과|성과)$/;
function stripParticle(word:string,next:string|undefined):string {
  if(KEEP_ENDING.test(word))return word;
  const long=/^(.+?)(와의|과의|에서|으로)$/.exec(word);if(long&&long[1]!.length>=2)return long[1]!;
  const short=/^(.+?)(의|은|는|을|를|와|과)$/.exec(word);if(short&&short[1]!.length>=2)return short[1]!;
  // '이/가' ends many nouns ('주가', '전문가', '디스플레이'): only after a Latin name ('오픈AI가') or before the announcing verb.
  const subject=/^(.+?)(이|가)$/.exec(word);
  if(subject&&(/[A-Za-z0-9]$/.test(subject[1]!)||(subject[1]!.length>=2&&next!==undefined&&ANNOUNCE_VERB.test(next))))return subject[1]!;
  return word;
}
/** The headline's first words without figures (search phrase candidates). */
function headlineWords(title:string):string[] {
  const words=(title.split(/…|\.\.\.|,|·/)[0]??'').replace(/\[[^\]]*\]/g,' ').replace(/[\d.,]+%?|[▲▼+\-−%()]/g,' ').split(/\s+/).filter(Boolean);
  return words.map((word,index)=>stripParticle(word,words[index+1])).filter(word=>word.length>=2&&!ANNOUNCE_VERB.test(word)&&!/^(급락해|급등해|상승해|하락해|마감|기록)$/.test(word)&&!BARE_ANNOUNCE.test(word));
}
function categoryPhrase(labels:string[]):string|null {
  return labels.some(label=>/국내증시/.test(label))?'코스피 마감':labels.some(label=>/미국증시/.test(label))?'뉴욕증시 마감':labels.some(label=>/AI/.test(label))?'AI 뉴스':labels.some(label=>/주간/.test(label))?'주간 증시 전망':null;
}
/** Search keywords for an article: the category's market phrase and the headline's first words without figures. */
export function articleKeywords(title:string,labels:string[]):string[] {
  // Weekly outlook (owner 2026-11-16, MOT-051): the title's first words are not a search phrase; use the phrases people type.
  if(labels.some(label=>/주간/.test(label)))return ['주간 증시 전망','이번주 증시 전망'];
  const head=headlineWords(title).slice(0,3).join(' ').trim();
  return [...new Set([categoryPhrase(labels),head].filter((item):item is string=>Boolean(item&&item.length>=2)))];
}
/**
 * Fallback keywords for DataLab when a keyword's series comes back empty (too little volume; MOT-045, ledger MO-7):
 * shorter headline heads ('AMD 급락' → 'AMD'), then the first word with '주가' for company headlines. Primary keywords excluded.
 */
export function articleKeywordFallbacks(title:string,labels:string[]):string[] {
  const primary=articleKeywords(title,labels);
  const words=headlineWords(title);
  const candidates=labels.some(label=>/주간/.test(label))?['주간 증시','증시 전망']:[words.slice(0,2).join(' '),words[0]??'',words[0]&&!/증시|코스피|코스닥|지수|마감/.test(words[0])?`${words[0]} 주가`:''];
  return [...new Set(candidates.map(item=>item.trim()).filter(item=>item.length>=2&&!primary.includes(item)))];
}
export interface DatalabSeries {keyword:string;series:Array<[string,number]>;fallbackFor?:string;emptyFallback?:string|null}
/**
 * MO-110 (12/24, 12/31): DataLab sometimes answers HTTP 400 for keywords that worked minutes earlier, and the
 * collector kept only "HTTP 400", so the cause stayed unknown. A failed reply now keeps the status, the first 200
 * characters of the response body (credential values masked, whitespace collapsed) and how many attempts were made.
 * The request is tried once more after a short wait; a second failure is reported, never turned into a series.
 */
export interface DatalabFailure {error:string;status:number;detail:string|null;attempts:number}
export type DatalabReply={ok:true;results:DatalabSeries[]}|{ok:false;status:number;body:string};
export function datalabErrorDetail(body:string,secrets:string[]):string|null {
  let text=String(body??'');
  for(const secret of secrets)if(secret&&secret.length>=4)text=text.split(secret).join('***');
  text=text.replace(/\s+/g,' ').trim();
  return text?text.slice(0,200):null;
}
/** MO-110: the run-level DataLab state is PARTIAL when any article's reply is an error, so the summary line shows it. */
export function datalabRunState(replies:unknown[]):{state:'PASS'|'PARTIAL';failed:number} {
  const failed=replies.filter(reply=>!!reply&&!Array.isArray(reply)&&typeof (reply as {error?:unknown}).error==='string').length;
  return {state:failed?'PARTIAL':'PASS',failed};
}
export async function datalabWithRetry(call:()=>Promise<DatalabReply>,secrets:string[],wait:()=>Promise<void>=async()=>{await new Promise(resolve=>setTimeout(resolve,2000))}):Promise<DatalabSeries[]|DatalabFailure> {
  // A thrown call (timeout, network, bad JSON) is a failure of that attempt, never an abort of the whole collection.
  // When an HTTP error was seen, it is the one reported; a throw alone reports status 0 with its message.
  let http:{status:number;body:string}|null=null;let thrown:string|null=null;
  for(let attempt=1;attempt<=2;attempt++){
    try{
      const reply=await call();
      if(reply.ok)return reply.results;
      http=reply;
    }catch(error){thrown=error instanceof Error?`${error.name}: ${error.message}`:String(error)}
    if(attempt===1)await wait();
  }
  if(http)return {error:`HTTP ${http.status}`,status:http.status,detail:datalabErrorDetail(http.body,secrets),attempts:2};
  return {error:'REQUEST_FAILED',status:0,detail:datalabErrorDetail(thrown??'',secrets),attempts:2};
}
/**
 * Replace empty DataLab series with fallback keywords. `query` gets the replacement keywords in one call (≤5 groups).
 * Empty entries stay in the result (so the report can say which keyword had no signal) and name their replacement.
 */
export async function fillEmptyDatalabSeries(results:DatalabSeries[],fallbacks:string[],query:(keywords:string[])=>Promise<DatalabSeries[]>):Promise<DatalabSeries[]> {
  const empty=results.filter(item=>!item.series.length);
  const tried=new Set(results.map(item=>item.keyword));
  const pool=fallbacks.filter(item=>!tried.has(item));
  if(!empty.length||!pool.length)return results.map(item=>item.series.length?item:{...item,emptyFallback:null});
  const replies=await query(pool.slice(0,5));
  const byKeyword=new Map(replies.map(item=>[item.keyword,item]));
  const usable=pool.filter(keyword=>byKeyword.get(keyword)?.series.length);
  const out:DatalabSeries[]=[];
  for(const item of results){
    if(item.series.length){out.push(item);continue}
    const next=usable.shift()??null;
    out.push({...item,emptyFallback:next});
    if(next)out.push({...byKeyword.get(next)!,fallbackFor:item.keyword});
  }
  return out;
}


/**
 * MO-37 (11/26): the collector runs on a GitHub runner; Google sometimes answers its fetches with the bot-check page
 * (302 → www.google.com/sorry/… → 429). That is a block on the collector, not what Googlebot sees, so such a chain is
 * RATE_LIMITED (not measured) and must be left out of every redirect-chain and canonical judgement.
 */
export type ChainHop={status:number;location:string|null};
export type ChainMeasurement='MEASURED'|'RATE_LIMITED';
export function isGoogleBotCheck(location:string|null,base?:string):boolean {
  if(!location)return false;
  try{const url=new URL(location,base);return /(^|\.)google\.[a-z.]+$/i.test(url.hostname)&&/^\/sorry(\/|$)/i.test(url.pathname)}catch{return false}
}
export function chainMeasurement(hops:readonly ChainHop[],start?:string):{measurement:ChainMeasurement;reason?:string} {
  let current=start;
  for(const hop of hops){
    if(isGoogleBotCheck(hop.location,current))return {measurement:'RATE_LIMITED',reason:'GOOGLE_SORRY_REDIRECT'};
    if(current&&isGoogleBotCheck(current))return {measurement:'RATE_LIMITED',reason:'GOOGLE_SORRY_REDIRECT'};
    if(hop.status===429)return {measurement:'RATE_LIMITED',reason:'HTTP_429'};
    if(hop.location){try{current=new URL(hop.location,current).href}catch{/* keep */}}
  }
  return {measurement:'MEASURED'};
}
/** Counts per measurement, so the report can say "14건 중 n건 측정 안 됨" without reading every chain. */
export function chainSummary(chains:ReadonlyArray<{measurement?:ChainMeasurement;error?:string}>):{total:number;measured:number;rateLimited:number;errors:number} {
  return {total:chains.length,measured:chains.filter(chain=>chain.measurement==='MEASURED').length,rateLimited:chains.filter(chain=>chain.measurement==='RATE_LIMITED').length,errors:chains.filter(chain=>chain.error!==undefined).length};
}

/**
 * One page key for Search Console rows and feed URLs (MOT-050): Blogger serves phones `?m=1`, and rows can come as
 * http, with a fragment or another query. Lower-cased host, https, no query or fragment.
 */
export function normalizeBlogUrl(url:string):string {
  try{const parsed=new URL(url);return `https://${parsed.host.toLowerCase()}${parsed.pathname}`}catch{return url.split(/[?#]/)[0]??url}
}
export interface SearchConsoleRow {keys?:string[];clicks?:number;impressions?:number;ctr?:number;position?:number}
export interface SearchConsolePage {page:string;clicks:number;impressions:number;ctr:number|null;position:number|null;dates:string[];variants:string[]}
/**
 * Per-page totals of page×date rows (MOT-050: rows not matching a D-1 article were dropped, so a PASS could not say
 * which pages were shown). Variants (`?m=1`, http) are merged; position is the impression-weighted average. Top `limit`
 * by impressions, then clicks. Only measured rows are used; a page without impressions has ctr/position null.
 */
export function searchConsolePages(rows:SearchConsoleRow[],limit=20):SearchConsolePage[] {
  const pages=new Map<string,{clicks:number;impressions:number;weighted:number;dates:Set<string>;variants:Set<string>}>();
  for(const row of rows){
    const raw=row.keys?.[0];if(!raw)continue;
    const key=normalizeBlogUrl(raw),entry=pages.get(key)??{clicks:0,impressions:0,weighted:0,dates:new Set<string>(),variants:new Set<string>()};
    const impressions=row.impressions??0;
    entry.clicks+=row.clicks??0;entry.impressions+=impressions;entry.weighted+=(row.position??0)*impressions;
    if(row.keys?.[1])entry.dates.add(row.keys[1]);entry.variants.add(raw);pages.set(key,entry);
  }
  return [...pages].map(([page,e])=>({page,clicks:e.clicks,impressions:e.impressions,ctr:e.impressions?e.clicks/e.impressions:null,position:e.impressions?Math.round(e.weighted/e.impressions*10)/10:null,dates:[...e.dates].sort(),variants:[...e.variants].sort()}))
    .sort((a,b)=>b.impressions-a.impressions||b.clicks-a.clicks||a.page.localeCompare(b.page)).slice(0,limit);
}

/**
 * URL Inspection retry (MO-21, MOT-057). 11/20: three 30-second timeouts used up the 6-minute budget and 7 more URLs
 * were SKIPPED_TIME_BUDGET; 11/22: one URL got HTTP 500. Before this change there was no retry (one attempt per URL).
 * The call is read-only, so a transient failure (timeout, network error, HTTP 5xx) is retried once, only while the
 * time budget still has room. 4xx (including 429 quota) is not retried: the same request would fail the same way.
 */
export type InspectionAttempt = Error | {ok:boolean;status:number};
export function isRetryableInspectionFailure(result:InspectionAttempt):boolean {
  if(result instanceof Error)return true;
  return !result.ok&&result.status>=500;
}
export async function inspectWithRetry<T extends InspectionAttempt>(attempt:()=>Promise<T>,deadline:number,now:()=>number=Date.now):Promise<{result:T;attempts:number}> {
  const first=await attempt();
  if(!isRetryableInspectionFailure(first)||now()>deadline)return {result:first,attempts:1};
  return {result:await attempt(),attempts:2};
}

/** Why an inspection was not measured, as a short fixed reason. */
export function inspectionFailureReason(error:string):string {
  if(error==='SKIPPED_TIME_BUDGET')return 'SKIPPED_TIME_BUDGET';
  if(/timeout|aborted/i.test(error))return 'TIMEOUT';
  const status=error.match(/^HTTP (\d{3})/)?.[1];
  if(status)return status.startsWith('5')?'HTTP_5XX':status==='429'?'HTTP_429':'HTTP_4XX';
  return 'OTHER';
}

/** Counts of measured and unmeasured inspections, so the report states the gap instead of reading it as a change. */
export function summarizeInspections(inspections:Array<{error?:string;attempts?:number;verdict?:unknown}>):{total:number;measured:number;unmeasured:number;byReason:Record<string,number>;retried:number;recoveredByRetry:number} {
  const byReason:Record<string,number>={};let measured=0,retried=0,recovered=0;
  for(const item of inspections){
    if((item.attempts??1)>1){retried++;if(!item.error)recovered++}
    if(item.error){const reason=inspectionFailureReason(item.error);byReason[reason]=(byReason[reason]??0)+1}else measured++;
  }
  return {total:inspections.length,measured,unmeasured:inspections.length-measured,byReason,retried,recoveredByRetry:recovered};
}

/** rel=canonical href in either attribute order (Blogger writes href before rel; the old pattern read null on every page). */
export function canonicalHref(html:string):string|null {
  for(const tag of html.match(/<link\b[^>]*>/gi)??[]){if(/\brel=['"]canonical['"]/i.test(tag))return tag.match(/\bhref=['"]([^'"]+)['"]/i)?.[1]??null}
  return null;
}

/** MOT-040: the day's capture closest to the scheduled 13:40 KST run (see traffic-daily-cli). */
export type Capture={capturedAt:string;allTime:number};
export function anchorOf(input:{pageviews?:{capturedAt?:string;allTime?:number;anchor?:Partial<Capture>}}|null|undefined):Capture|null {
  const anchor=input?.pageviews?.anchor;
  if(anchor?.capturedAt&&typeof anchor.allTime==='number')return {capturedAt:anchor.capturedAt,allTime:anchor.allTime};
  const pageviews=input?.pageviews;
  return pageviews?.capturedAt&&typeof pageviews.allTime==='number'?{capturedAt:pageviews.capturedAt,allTime:pageviews.allTime}:null;
}
export function closerToSchedule(day:string,a:Capture|null,b:Capture):Capture {
  const target=Date.parse(`${day}T04:40:00Z`),distance=(item:Capture)=>Math.abs(Date.parse(item.capturedAt)-target);
  return a&&distance(a)<=distance(b)?a:b;
}
