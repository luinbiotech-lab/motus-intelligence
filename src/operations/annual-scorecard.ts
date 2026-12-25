/**
 * Feature 2 (Clark order motus-intelligence#196): "2026 연간 증시 성적표". The body is built when the feature workflow runs
 * (right after the KRX close on the last 2026 session), from closes fetched in that run. Nothing is typed in by hand:
 * every figure in the article is a fetched close with its source and its date. Any missing core close, or a close that is
 * not for the expected date, holds the article (no partial table, no estimate).
 *
 * Core (HOLD when missing): KOSPI, KOSDAQ (2025 last close -> 2026 last close), S&P 500, Nasdaq, Dow Jones (2025 last
 * close -> latest completed NYSE session). Optional (row left out when missing or stale): USD/KRW from FRED DEXKOUS.
 */
import {fetchWithTransientRetry} from './http-retry.js';
import {parseFredCsv,parseYahooUsChart} from './internal-live-daily.js';
import {yahooClosedSession,KrxBokOfficialSourceAdapter,type KoreaOfficialSourceAdapter} from './korea-official.js';
import {latestCompletedSession,marketSession} from './market-calendar.js';
import {formatLevel} from './market-narrative.js';
import {featureHeroUrl} from './feature-post.js';

export interface ScorecardSpec {
  slug:string;year:number;
  /** Last KRX session of the previous year. KRX 2025: 12/31 year-end closing, so 2025-12-30 (KRX 2025 holiday notice). */
  koreaBaseDate:string;
  /** Last NYSE session of the previous year (2025-12-31 was a regular session; NYSE 2025 holiday calendar). */
  usBaseDate:string;
}
export const SCORECARD_2026:ScorecardSpec={slug:'2026-annual-market-scorecard',year:2026,koreaBaseDate:'2025-12-30',usBaseDate:'2025-12-31'};

export type ScorecardKey='kospi'|'kosdaq'|'sp500'|'nasdaq'|'dow'|'usdkrw';
export interface ScorecardClose {date:string;value:number}
export interface ScorecardRow {key:ScorecardKey;label:string;base:ScorecardClose;latest:ScorecardClose;changePct:number;
  /** Publisher of the base and latest close, shown in the article. */
  baseSource:string;latestSource:string;
  /** Human page for the reader (never a raw data endpoint, see feature-post RAW_ENDPOINT). */
  sourcePage:string;
  /** Second source that agreed with the base / latest close within the Korea cross-check tolerance. */
  baseCheck?:string;latestCheck?:string;dayChangePct?:number}
export interface ScorecardAudit {sourceId:string;url:string;status:'PASS'|'FAILED'|'NOT_USED';observedDate?:string;error?:string}
export interface ScorecardData {spec:ScorecardSpec;koreaFinalDate:string;usSessionDate:string;rows:ScorecardRow[];audit:ScorecardAudit[];builtAt:string}
export type ScorecardResult={state:'READY';data:ScorecardData}|{state:'HOLD';reasons:string[];audit:ScorecardAudit[]};

/** Last regular session of a calendar year from the verified calendar (market-calendar.ts). */
export function lastSessionOfYear(market:'US'|'KOREA',year:number):string {
  let date=`${year}-12-31`;
  for(let count=0;count<14;count++){if(marketSession(market,date).state!=='HOLIDAY')return date;const value=new Date(date+'T12:00:00Z');value.setUTCDate(value.getUTCDate()-1);date=value.toISOString().slice(0,10)}
  throw new Error(`${market}_LAST_SESSION_NOT_FOUND`);
}

const KOREA_TOLERANCE=0.05;// same tolerance as crossVerifyKoreaMarket
const YAHOO_HOSTS=['query1.finance.yahoo.com','query2.finance.yahoo.com'] as const;
const UA={accept:'application/json,text/csv','user-agent':'MOTUS-Internal-Collector/1.0'};
const KOREA_SPECS=[{key:'kospi',label:'코스피',naver:'KOSPI',yahoo:'^KS11'},{key:'kosdaq',label:'코스닥',naver:'KOSDAQ',yahoo:'^KQ11'}] as const;
const US_SPECS=[{key:'sp500',label:'S&P 500',fred:'SP500',yahoo:'^GSPC'},{key:'nasdaq',label:'나스닥',fred:'NASDAQCOM',yahoo:'^IXIC'},{key:'dow',label:'다우존스',fred:'DJIA',yahoo:'^DJI'}] as const;

const unix=(date:string)=>Math.floor(Date.parse(date+'T00:00:00Z')/1000);
const message=(error:unknown)=>error instanceof Error?error.message:String(error);
const pct=(latest:number,base:number)=>(latest-base)/base*100;

/** Yahoo daily chart of a Korean index as {date,value} in exchange time; the last row may come from the closed quote. */
export function parseYahooKoreaChart(body:unknown):ScorecardClose[] {
  const result=(body as {chart?:{result?:Array<{meta?:{exchangeTimezoneName?:string;regularMarketPrice?:number;regularMarketTime?:number};timestamp?:number[];indicators?:{quote?:Array<{close?:Array<number|null>}>}}>}}).chart?.result?.[0];
  const zone=result?.meta?.exchangeTimezoneName||'Asia/Seoul',stamps=result?.timestamp??[],closes=result?.indicators?.quote?.[0]?.close??[];
  const day=(value:number)=>new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(value*1000));
  const points=new Map<string,number>();
  stamps.forEach((stamp,index)=>{const value=closes[index];if(typeof stamp==='number'&&typeof value==='number'&&Number.isFinite(value)&&value>0)points.set(day(stamp),value)});
  // Yahoo often leaves the newest Korean row empty for hours after the close; the quote price is that close once its
  // time is past 15:30 KST (same rule as YahooKoreaSecondarySourceAdapter).
  const quoteDate=yahooClosedSession(result?.meta?.regularMarketTime,zone),quote=result?.meta?.regularMarketPrice;
  if(quoteDate&&!points.has(quoteDate)&&typeof quote==='number'&&Number.isFinite(quote)&&quote>0)points.set(quoteDate,quote);
  return [...points].map(([date,value])=>({date,value})).sort((a,b)=>a.date.localeCompare(b.date));
}
/** Naver index price rows ({localTradedAt, closePrice:'4,123.45', fluctuationsRatio:'0.52'}). */
export function parseNaverIndexRows(body:unknown):Array<ScorecardClose&{dayChangePct:number|null}> {
  if(!Array.isArray(body))return [];
  return body.flatMap((row:{localTradedAt?:unknown;closePrice?:unknown;fluctuationsRatio?:unknown})=>{
    const date=typeof row.localTradedAt==='string'?row.localTradedAt.slice(0,10):'',value=Number(String(row.closePrice??'').replaceAll(',','')),change=Number(row.fluctuationsRatio);
    return /^\d{4}-\d{2}-\d{2}$/.test(date)&&Number.isFinite(value)&&value>0?[{date,value,dayChangePct:Number.isFinite(change)?change:null}]:[];
  });
}
/** The base close must be the last close of the previous year and fall on the expected date. */
function baseClose(points:ScorecardClose[],year:number,expected:string):ScorecardClose|null {
  const last=[...points].reverse().find(point=>point.date<`${year}-01-01`);
  return last&&last.date===expected?{date:last.date,value:last.value}:null;
}

export interface ScorecardDeps {fetcher?:typeof fetch;environment?:NodeJS.ProcessEnv;krx?:KoreaOfficialSourceAdapter}

export async function collectAnnualScorecard(at:string,spec:ScorecardSpec=SCORECARD_2026,deps:ScorecardDeps={}):Promise<ScorecardResult> {
  const fetcher=deps.fetcher??fetch,environment=deps.environment??process.env,audit:ScorecardAudit[]=[],reasons:string[]=[],rows:ScorecardRow[]=[];
  const koreaFinalDate=lastSessionOfYear('KOREA',spec.year);
  const koreaNow=latestCompletedSession('KOREA',at).date;
  if(koreaNow!==koreaFinalDate)return {state:'HOLD',reasons:[`KOREA_FINAL_SESSION_MISMATCH:${koreaNow}:${koreaFinalDate}`],audit};
  const usSessionDate=latestCompletedSession('US',at).date;
  if(!usSessionDate.startsWith(String(spec.year)))return {state:'HOLD',reasons:[`US_SESSION_OUTSIDE_YEAR:${usSessionDate}`],audit};
  const get=async(url:string,sourceId:string):Promise<Response|null>=>{
    try{const response=await fetchWithTransientRetry(fetcher,url,()=>({headers:UA,signal:AbortSignal.timeout(20000)}));if(response.ok)return response;audit.push({sourceId,url,status:'FAILED',error:'HTTP_'+response.status})}
    catch(error){audit.push({sourceId,url,status:'FAILED',error:message(error)})}
    return null;
  };
  const period=`period1=${unix(`${spec.year-1}-12-15`)}&period2=${Math.floor(Date.parse(at)/1000)+86400}&interval=1d`;
  const yahoo=async(symbol:string,sourceId:string,parse:(body:unknown,url:string)=>ScorecardClose[]):Promise<{points:ScorecardClose[];url:string}|null>=>{
    for(const host of YAHOO_HOSTS){const url=`https://${host}/v8/finance/chart/${encodeURIComponent(symbol)}?${period}`,response=await get(url,sourceId+':'+host);if(!response)continue;
      try{const points=parse(await response.json(),url);if(points.length)return {points,url};audit.push({sourceId:sourceId+':'+host,url,status:'FAILED',error:'NO_ROWS'})}catch(error){audit.push({sourceId:sourceId+':'+host,url,status:'FAILED',error:message(error)})}}
    return null;
  };

  // Korea: the published final close is Naver's (as in the daily Korea article) and must agree with Yahoo; the base close
  // is Yahoo's (Naver's history endpoint serves ten rows), checked against KRX when KRX_AUTH_KEY is set.
  let krxBase:Map<string,number>|null=null;
  if(environment.KRX_AUTH_KEY?.trim()){
    const krx=deps.krx??new KrxBokOfficialSourceAdapter(fetcher,environment),result=await krx.fetch(spec.koreaBaseDate,at);
    const found=result.observations.filter(item=>item.provider==='KRX'&&item.observedDate===spec.koreaBaseDate);
    audit.push({sourceId:'krx:base',url:'https://data-dbg.krx.co.kr',status:found.length===2?'PASS':'FAILED',observedDate:spec.koreaBaseDate,...(found.length===2?{}:{error:result.reasonCode??'KRX_BASE_ROWS_MISSING'})});
    if(found.length===2)krxBase=new Map(found.map(item=>[item.field.toLowerCase(),item.value]));
  }else audit.push({sourceId:'krx:base',url:'https://data-dbg.krx.co.kr',status:'NOT_USED',error:'KRX_AUTH_KEY_MISSING'});
  for(const item of KOREA_SPECS){
    const id=item.key.toUpperCase();
    const naverUrl=`https://m.stock.naver.com/api/index/${item.naver}/price?pageSize=10&page=1`,naverResponse=await get(naverUrl,'naver:'+item.key);
    let naverRows:ReturnType<typeof parseNaverIndexRows>=[];try{if(naverResponse)naverRows=parseNaverIndexRows(await naverResponse.json())}catch(error){audit.push({sourceId:'naver:'+item.key,url:naverUrl,status:'FAILED',error:message(error)})}
    const naverFinal=naverRows.find(row=>row.date===koreaFinalDate);
    if(naverResponse)audit.push({sourceId:'naver:'+item.key,url:naverUrl,status:naverFinal?'PASS':'FAILED',...(naverFinal?{observedDate:naverFinal.date}:{error:'FINAL_ROW_MISSING:'+(naverRows[0]?.date??'none')})});
    const chart=await yahoo(item.yahoo,'yahoo:'+item.key,body=>parseYahooKoreaChart(body));
    const base=chart?baseClose(chart.points,spec.year,spec.koreaBaseDate):null,yahooFinal=chart?.points.find(point=>point.date===koreaFinalDate);
    if(chart)audit.push({sourceId:'yahoo:'+item.key,url:chart.url,status:base&&yahooFinal?'PASS':'FAILED',observedDate:chart.points.at(-1)?.date??'',...(base&&yahooFinal?{}:{error:(base?'':'BASE_MISSING;')+(yahooFinal?'':'FINAL_MISSING')})});
    if(!base){reasons.push(`${id}_BASE_CLOSE_MISSING:${spec.koreaBaseDate}`);continue}
    if(!naverFinal){reasons.push(`${id}_FINAL_CLOSE_MISSING:${koreaFinalDate}`);continue}
    if(!yahooFinal){reasons.push(`${id}_FINAL_CROSSCHECK_UNAVAILABLE:${koreaFinalDate}`);continue}
    if(Math.abs(yahooFinal.value-naverFinal.value)>KOREA_TOLERANCE){reasons.push(`${id}_FINAL_CROSSCHECK_MISMATCH:${naverFinal.value}:${yahooFinal.value}`);continue}
    const krxValue=krxBase?.get(item.key);
    if(krxValue!==undefined&&Math.abs(krxValue-base.value)>KOREA_TOLERANCE){reasons.push(`${id}_BASE_CROSSCHECK_MISMATCH:${base.value}:${krxValue}`);continue}
    rows.push({key:item.key,label:item.label,base,latest:{date:naverFinal.date,value:naverFinal.value},changePct:pct(naverFinal.value,base.value),baseSource:'Yahoo Finance',latestSource:'네이버금융',sourcePage:`https://m.stock.naver.com/domestic/index/${item.naver}/total`,latestCheck:'Yahoo Finance',...(krxValue!==undefined?{baseCheck:'한국거래소'}:{}),...(naverFinal.dayChangePct!==null?{dayChangePct:naverFinal.dayChangePct}:{})});
  }

  // U.S.: FRED first, Yahoo when FRED has not posted the latest session yet (as in the daily U.S. article). Both closes of a
  // row come from the same provider; every index must end on the same, expected session.
  for(const item of US_SPECS){
    const id=item.key.toUpperCase();let picked:{points:ScorecardClose[];url:string;publisher:string;page:string}|null=null;
    const fredUrl=`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${item.fred}&cosd=${spec.year-1}-12-01`,fredResponse=await get(fredUrl,'fred:'+item.key);
    if(fredResponse){try{const points=parseFredCsv(await fredResponse.text(),item.fred,fredUrl),ok=points.at(-1)?.date===usSessionDate&&baseClose(points,spec.year,spec.usBaseDate);audit.push({sourceId:'fred:'+item.key,url:fredUrl,status:ok?'PASS':'FAILED',observedDate:points.at(-1)?.date??'',...(ok?{}:{error:'FRED_STALE_OR_INCOMPLETE'})});if(ok)picked={points,url:fredUrl,publisher:'FRED(세인트루이스 연방준비은행)',page:`https://fred.stlouisfed.org/series/${item.fred}`}}catch(error){audit.push({sourceId:'fred:'+item.key,url:fredUrl,status:'FAILED',error:message(error)})}}
    if(!picked){const chart=await yahoo(item.yahoo,'yahoo:'+item.key,(body,url)=>parseYahooUsChart(body,item.yahoo,url).map(point=>({date:point.date,value:point.value})));
      if(chart){const ok=chart.points.at(-1)?.date===usSessionDate&&baseClose(chart.points,spec.year,spec.usBaseDate);audit.push({sourceId:'yahoo:'+item.key,url:chart.url,status:ok?'PASS':'FAILED',observedDate:chart.points.at(-1)?.date??'',...(ok?{}:{error:'SESSION_MISMATCH_OR_BASE_MISSING'})});picked={points:chart.points,url:chart.url,publisher:'Yahoo Finance',page:`https://finance.yahoo.com/quote/${encodeURIComponent(item.yahoo)}/history/`}}}
    const base=picked?baseClose(picked.points,spec.year,spec.usBaseDate):null,latest=picked?.points.at(-1);
    if(!picked||!base){reasons.push(`${id}_BASE_CLOSE_MISSING:${spec.usBaseDate}`);continue}
    if(!latest||latest.date!==usSessionDate){reasons.push(`${id}_SESSION_MISMATCH:${latest?.date??'none'}:${usSessionDate}`);continue}
    rows.push({key:item.key,label:item.label,base,latest:{date:latest.date,value:latest.value},changePct:pct(latest.value,base.value),baseSource:picked.publisher,latestSource:picked.publisher,sourcePage:picked.page});
  }

  // Optional USD/KRW: FRED DEXKOUS (Federal Reserve H.10, noon buying rate in New York) is published about a week late, so
  // it is shown with its own date, and only when that date is within ten days of the last KRX session.
  const fxUrl=`https://fred.stlouisfed.org/graph/fredgraph.csv?id=DEXKOUS&cosd=${spec.year-1}-12-01`,fxResponse=await get(fxUrl,'fred:usdkrw');
  if(fxResponse){try{const points=parseFredCsv(await fxResponse.text(),'DEXKOUS',fxUrl),base=baseClose(points,spec.year,spec.usBaseDate),latest=points.at(-1),lag=latest?(Date.parse(koreaFinalDate)-Date.parse(latest.date))/86400000:Infinity,ok=Boolean(base&&latest&&latest.date.startsWith(String(spec.year))&&lag>=-1&&lag<=10);
    audit.push({sourceId:'fred:usdkrw',url:fxUrl,status:ok?'PASS':'NOT_USED',observedDate:latest?.date??'',...(ok?{}:{error:base?'FX_STALE':'FX_BASE_MISSING'})});
    if(ok)rows.push({key:'usdkrw',label:'원/달러 환율',base:base!,latest:{date:latest!.date,value:latest!.value},changePct:pct(latest!.value,base!.value),baseSource:'FRED(미 연준 H.10)',latestSource:'FRED(미 연준 H.10)',sourcePage:'https://fred.stlouisfed.org/series/DEXKOUS'});
  }catch(error){audit.push({sourceId:'fred:usdkrw',url:fxUrl,status:'NOT_USED',error:message(error)})}}
  if(reasons.length)return {state:'HOLD',reasons,audit};
  return {state:'READY',data:{spec,koreaFinalDate,usSessionDate,rows,audit,builtAt:at}};
}

// ---------- rendering ----------
const md=(date:string)=>`${Number(date.slice(5,7))}월 ${Number(date.slice(8,10))}일`;
const ymd=(date:string)=>`${date.slice(0,4)}년 ${md(date)}`;
const weekday=(date:string)=>'일월화수목금토'[new Date(date+'T12:00:00Z').getUTCDay()];
/** 로/으로 after a number read in Korean: 0(영), 3(삼), 6(육) end in a consonant other than ㄹ. */
export function withRo(text:string):string {const last=text.replace(/[^0-9]/g,'').slice(-1);return text+('036'.includes(last)&&last!==''?'으로':'로')}
/** 이었다/였다 after a number: 0(영), 1(일), 3(삼), 6(육), 7(칠), 8(팔) end in a consonant. */
export function withWas(text:string):string {const last=text.replace(/[^0-9]/g,'').slice(-1);return text+('013678'.includes(last)&&last!==''?'이었다':'였다')}
const rate=(value:number)=>Math.abs(value).toFixed(2)+'%';
const signed=(value:number)=>(value>=0?'+':'-')+rate(value);
/** "1.23% 올랐다" / "1.23% 내렸다" / "보합이었다" (under 0.005%). */
const move=(value:number)=>Math.abs(value)<0.005?'보합이었다':`${rate(value)} ${value>0?'올랐다':'내렸다'}`;
const fx=(value:number)=>value.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
const esc=(text:string)=>text.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const P='font-size:17px;line-height:1.85;margin:0 0 1.25em;word-break:keep-all;letter-spacing:-.2px';
const H2='font-size:20px;line-height:1.5;margin:1.6em 0 .7em;font-weight:700;word-break:keep-all';
const TH='padding:8px 10px;border-bottom:2px solid #1a1a1a;text-align:left';
const TD='padding:8px 10px;border-bottom:1px solid #eee;vertical-align:top';
const TDR=TD+';text-align:right;white-space:nowrap';

export function scorecardTitle(spec:ScorecardSpec=SCORECARD_2026):string {return `${spec.year} 연간 증시 성적표…코스피·코스닥 한 해 등락률과 뉴욕증시 연초 대비 수익률`}

export function renderAnnualScorecard(data:ScorecardData,title=scorecardTitle(data.spec)):string {
  const {spec,koreaFinalDate,usSessionDate}=data,row=(key:ScorecardKey)=>data.rows.find(item=>item.key===key);
  const kospi=row('kospi')!,kosdaq=row('kosdaq')!,sp=row('sp500')!,nasdaq=row('nasdaq')!,dow=row('dow')!,won=row('usdkrw');
  const usLast=lastSessionOfYear('US',spec.year),usMore=usSessionDate<usLast;
  const deck=[`코스피 ${spec.year}년 ${rate(kospi.changePct)} ${kospi.changePct>=0?'상승':'하락'}, 코스닥 ${rate(kosdaq.changePct)} ${kosdaq.changePct>=0?'상승':'하락'}`,
    `뉴욕증시 S&P 500 연초 대비 ${signed(sp.changePct)}(${md(usSessionDate)} 현지시간 종가 기준)`];
  const ps:string[]=[];
  ps.push(`${spec.year}년 국내 증시가 ${md(koreaFinalDate)}(${weekday(koreaFinalDate)}) 거래를 끝으로 한 해를 마쳤다. 코스피는 이날 ${withRo(formatLevel(kospi.latest.value))} 장을 마쳐 ${spec.year-1}년 마지막 거래일(${md(kospi.base.date)}) 종가 ${formatLevel(kospi.base.value)}보다 ${move(kospi.changePct)}. 코스닥은 ${withRo(formatLevel(kosdaq.latest.value))} 마감해 1년 전 ${formatLevel(kosdaq.base.value)}보다 ${move(kosdaq.changePct)}.`);
  // "123.45포인트 올랐고" / "123.45포인트 내렸다" / "제자리였다"
  const points=(item:ScorecardRow,last:boolean)=>{const diff=item.latest.value-item.base.value;if(Math.abs(diff)<0.005)return last?'제자리였다':'제자리였고';return `${Math.abs(diff).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})}포인트 ${diff>0?(last?'올랐다':'올랐고'):(last?'내렸다':'내렸고')}`};
  const day=kospi.dayChangePct!==undefined&&kosdaq.dayChangePct!==undefined?` 폐장일 하루 등락률은 코스피 ${signed(kospi.dayChangePct)}, 코스닥 ${signed(kosdaq.dayChangePct)}였다.`:'';
  ps.push(`지수로 보면 코스피는 한 해 동안 ${points(kospi,false)}, 코스닥은 ${points(kosdaq,true)}.${day}`);
  const us:string[]=[],builtDate=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(data.builtAt));
  us.push(`뉴욕증시는 한국 시간 ${md(builtDate)} 기준으로 ${md(usSessionDate)}(현지시간) 거래까지 마쳤다. ${spec.year-1}년 마지막 거래일(${md(sp.base.date)}) 종가와 비교한 연초 대비 등락률은 S&P 500 ${signed(sp.changePct)}, 나스닥 ${signed(nasdaq.changePct)}, 다우존스 ${signed(dow.changePct)}다.`);
  us.push(`${md(usSessionDate)} 종가는 S&P 500 ${formatLevel(sp.latest.value)}, 나스닥 ${formatLevel(nasdaq.latest.value)}, 다우존스 ${withWas(formatLevel(dow.latest.value))}.${usMore?` 뉴욕증시는 ${md(usLast)}(현지시간)까지 거래하므로 ${spec.year}년 연간 수익률은 그날 종가로 확정된다.`:''}`);
  const wonDiff=won?won.latest.value-won.base.value:0;
  const wonText=won?`원/달러 환율은 미국 연방준비제도 H.10 통계(뉴욕 정오 매입률) 기준 ${md(won.latest.date)} 1달러당 ${fx(won.latest.value)}원으로, ${ymd(won.base.date)} ${fx(won.base.value)}원보다 ${Math.abs(wonDiff)<0.005?'변동이 없었다.':`${fx(Math.abs(wonDiff))}원 ${wonDiff>0?'올랐다. 원화 가치는 그만큼 낮아졌다.':'내렸다. 원화 가치는 그만큼 높아졌다.'}`}${won.latest.date<koreaFinalDate?` 이 통계는 1주일가량 늦게 공표돼 ${md(won.latest.date)} 값이 가장 최근 값이다.`:''}`:'';
  const tableRow=(item:ScorecardRow)=>{const level=item.key==='usdkrw'?fx:formatLevel;return `<tr><td style="${TD}">${esc(item.label)}</td><td style="${TDR}">${level(item.base.value)}<br><span style="color:#888;font-size:13px">${md(item.base.date)}</span></td><td style="${TDR}">${level(item.latest.value)}<br><span style="color:#888;font-size:13px">${md(item.latest.date)}</span></td><td style="${TDR}">${signed(item.changePct)}</td></tr>`};
  const checked=(name?:string)=>name?`(${esc(name)}와 대조)`:'';
  const sourceLine=(item:ScorecardRow)=>`${esc(item.label)}: ${item.baseSource===item.latestSource&&!item.baseCheck&&!item.latestCheck?`${esc(item.baseSource)} ${ymd(item.base.date)}·${ymd(item.latest.date)} ${item.key==='usdkrw'?'고시값':'종가'}`:`${ymd(item.base.date)} 종가 ${esc(item.baseSource)}${checked(item.baseCheck)}, ${ymd(item.latest.date)} 종가 ${esc(item.latestSource)}${checked(item.latestCheck)}`} (<a href="${esc(item.sourcePage)}" style="color:#777" rel="nofollow noopener noreferrer" target="_blank">${esc(item.label)} 시세</a>)`;
  const ordered=['kospi','kosdaq','sp500','nasdaq','dow','usdkrw'].map(key=>row(key as ScorecardKey)).filter((item):item is ScorecardRow=>Boolean(item));
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${esc(title)}</title></head><body>
<article data-product="motus-feature" data-feature="${spec.slug}" data-built-at="${esc(data.builtAt)}" style="max-width:720px;margin:0 auto;color:#1a1a1a;font-family:-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Noto Sans KR',sans-serif">
<figure style="margin:0 0 1.4em"><img src="${featureHeroUrl(spec.slug)}" alt="증시 특집: ${esc(title)}" width="1200" height="630" style="width:100%;height:auto;display:block"></figure>
<div style="font-size:16px;line-height:1.6;color:#444;word-break:keep-all;margin:0 0 1.4em">${deck.map(line=>`<p style="margin:0">${esc(line)}</p>`).join('')}</div>
${ps.map(text=>`<p style="${P}">${esc(text)}</p>`).join('\n')}
<h2 style="${H2}">뉴욕증시 3대 지수 연초 대비 등락률</h2>
${us.map(text=>`<p style="${P}">${esc(text)}</p>`).join('\n')}
${wonText?`<p style="${P}">${esc(wonText)}</p>\n`:''}<h2 style="${H2}">${spec.year}년 주요 지수 성적표</h2>
<table style="width:100%;border-collapse:collapse;font-size:15.5px;line-height:1.5;margin:0 0 1.4em">
<thead><tr><th style="${TH}">구분</th><th style="${TH};text-align:right">${spec.year-1}년 마지막 종가</th><th style="${TH};text-align:right">${spec.year}년 기준 종가</th><th style="${TH};text-align:right">등락률</th></tr></thead>
<tbody>
${ordered.map(tableRow).join('\n')}
</tbody></table>
<div style="font-size:13.5px;line-height:1.7;color:#666;border-top:1px solid #eee;padding-top:12px;margin-top:1.6em">
${ordered.map(item=>`<p style="margin:0 0 4px">${sourceLine(item)}</p>`).join('\n')}
<p style="margin:0">지수 등락률은 ${spec.year-1}년 마지막 거래일 종가 대비 기준일 종가로 계산했다. 국내 지수는 ${ymd(koreaFinalDate)} 종가, 뉴욕증시는 ${ymd(usSessionDate)}(현지시간) 종가 기준이다. 투자 판단의 책임은 투자자 본인에게 있다.</p>
</div>
</article>
</body></html>
`;
}
