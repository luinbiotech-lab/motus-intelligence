/**
 * MOTUS weekly market review: the week that just ended and the week ahead.
 *
 * Every number comes from a collected source (Yahoo Finance daily closes, the Forex Factory economic calendar),
 * every interpretation is a named broker's own sentence quoted verbatim from the weekly report it published on
 * Naver Pay Securities' research board, and the week's own MOTUS daily articles are linked by their published
 * titles. Nothing here invents a cause, a forecast or a schedule.
 */
import {josa} from './ai-generic-synthesis.js';
import {BOK_MPC_SOURCE,KOSPI200_REBALANCE_SOURCE,KRX_DERIVATIVES_SOURCE,KRX_HOLIDAY_SOURCE,NYSE_CALENDAR_SOURCE,newYorkOffsetHours,officialSchedule} from './official-schedule.js';
import {koreanDateLabel} from './broker-briefs.js';
import {KOREA_LARGE_CAPS,US_KOREAN_NAMES,US_MEGACAPS,signedPct} from './market-attention.js';
import {listNaverResearch,naverResearchDetail,naverResearchPageUrl,summaryText,type NaverResearchCategory,type NaverResearchItem} from './naver-research.js';

const DAY=86400000;
const UA='Mozilla/5.0 (compatible; MOTUS-MarketCollector/1.0; +https://motusnova.blogspot.com)';
const WEEKDAY=['일','월','화','수','목','금','토'];

export interface WeekWindow {runDate:string;weekStart:string;weekEnd:string;nextStart:string;nextEnd:string}
export interface WeeklyQuote {symbol:string;label:string;group:'US_INDEX'|'KOREA_INDEX'|'MACRO'|'US_STOCK'|'KOREA_STOCK';unit:'index'|'yield'|'fx'|'price';weekClose:number;weekCloseDate:string;priorClose:number;priorCloseDate:string;changePct:number;changeBp:number|null;daily:Array<{date:string;close:number}>}
export interface WeeklyBrokerQuote {broker:string;title:string;date:string;url:string;sentence:string;kind:'review'|'outlook'}
export interface CalendarEvent {at:string;kstLabel:string;country:string;countryLabel:string;title:string;koreanTitle:string|null;group:string|null;impact:'High'|'Medium';forecast:string;previous:string;
  /** Absent = Forex Factory. BOK·NYSE·KRX rows come from the institutions' published schedules (official-schedule.ts). */
  source?:'BOK'|'NYSE'|'KRX'}
export interface MotusWeekPost {title:string;url:string;publishedAt:string;category:'US_MARKET'|'KOREA_MARKET'|'AI_INTELLIGENCE'|'DAILY_REPORT'|'OTHER'}
export interface WeeklyAudit {sourceId:string;url:string;status:'PASS'|'FAILED';count:number;error:string|null}
/** A large-cap US earnings release in the previewed week (Nasdaq earnings calendar; the date is the company's expected date). */
export interface EarningsEvent {date:string;symbol:string;name:string;koreanName:string|null;marketCapUsd:number;timing:'BMO'|'AMC'|'UNKNOWN';kstLabel:string;fiscalQuarter:string}
export interface KoreaFlows {date:string;foreign:number;institution:number;individual:number;url:string}
export interface WeeklyEvidence {window:WeekWindow;quotes:WeeklyQuote[];broker:WeeklyBrokerQuote[];calendar:CalendarEvent[];calendarCoversNextWeek:boolean;posts:MotusWeekPost[];audit:WeeklyAudit[];collectedAt:string;
  /** MO-95 shadow rows from a second calendar, collected only while Forex Factory is not on next week. Never printed. */
  calendarShadow?:CalendarShadow[];
  /** MO-99 trace of the broker-research lists as this run saw them. Never printed. */
  researchTrace?:ResearchTrace;
  /** Three months of daily closes for the PDF charts, by symbol (exchange dates, up to the week's end). */
  charts?:Record<string,Array<{date:string;close:number}>>;
  /** KOSPI investor net buying (100 million won) on the week's last Korean session. */
  flows?:KoreaFlows|null;
  /** US earnings of companies worth at least EARNINGS_MIN_CAP in the previewed week; absent or empty when not collected. */
  earnings?:EarningsEvent[]}
export interface WeeklyParagraph {text:string;source?:{label:string;url:string}}
export interface WeeklySection {key:string;title:string;intro?:string;paragraphs?:WeeklyParagraph[];table?:{headers:string[];rows:string[][];note?:string};links?:Array<{label:string;url:string;meta:string}>}
export interface WeeklyArticle {publicationId:string;weekStart:string;weekEnd:string;title:string;subtitle:string;lead:string;sections:WeeklySection[];sources:Array<{label:string;url:string}>;readiness:'READY'|'HOLD';reasons:string[];heroImage?:{url:string;alt:string;width:number;height:number}}

const dateOf=(ms:number)=>new Date(ms).toISOString().slice(0,10);
const at0=(date:string)=>Date.parse(date+'T00:00:00Z');
const addDays=(date:string,days:number)=>dateOf(at0(date)+days*DAY);
export const shortDate=(date:string)=>{const [,m,d]=date.split('-');return `${Number(m)}/${Number(d)}`};
export const dayLabel=(date:string)=>`${koreanDateLabel(date)}(${WEEKDAY[new Date(at0(date)).getUTCDay()]})`;
export const shortDayLabel=(date:string)=>`${shortDate(date)}(${WEEKDAY[new Date(at0(date)).getUTCDay()]})`;

/**
 * The completed Monday–Friday week a run reviews and the week it previews. A run on a weekday reviews the
 * previous full week (the current one is not finished); a weekend run reviews the week that just ended.
 */
export function weekWindow(runDate:string):WeekWindow {
  const weekday=new Date(at0(runDate)).getUTCDay(); // 0 Sunday
  const back=weekday===0?6:weekday===6?5:weekday+6;
  const weekStart=addDays(runDate,-back);
  return {runDate,weekStart,weekEnd:addDays(weekStart,4),nextStart:addDays(weekStart,7),nextEnd:addDays(weekStart,11)};
}

export const WEEKLY_INSTRUMENTS:Array<{symbol:string;label:string;group:WeeklyQuote['group'];unit:WeeklyQuote['unit']}>=[
  {symbol:'^GSPC',label:'S&P 500',group:'US_INDEX',unit:'index'},
  {symbol:'^IXIC',label:'나스닥',group:'US_INDEX',unit:'index'},
  {symbol:'^DJI',label:'다우존스',group:'US_INDEX',unit:'index'},
  {symbol:'^RUT',label:'러셀 2000',group:'US_INDEX',unit:'index'},
  {symbol:'^SOX',label:'필라델피아 반도체',group:'US_INDEX',unit:'index'},
  {symbol:'^KS11',label:'코스피',group:'KOREA_INDEX',unit:'index'},
  {symbol:'^KQ11',label:'코스닥',group:'KOREA_INDEX',unit:'index'},
  {symbol:'^TNX',label:'미국 10년물 국채금리',group:'MACRO',unit:'yield'},
  {symbol:'KRW=X',label:'원·달러 환율',group:'MACRO',unit:'fx'},
  {symbol:'DX-Y.NYB',label:'달러인덱스',group:'MACRO',unit:'index'},
  {symbol:'CL=F',label:'WTI 유가',group:'MACRO',unit:'price'},
  {symbol:'GC=F',label:'금',group:'MACRO',unit:'price'},
];
export {KOREA_LARGE_CAPS} from './market-attention.js';

interface SparkSeries {symbol:string;response?:Array<{meta?:{exchangeTimezoneName?:string;regularMarketPrice?:number;regularMarketTime?:number};timestamp?:number[];indicators?:{quote?:Array<{close?:Array<number|null>}>}}>}
const localDate=(seconds:number,zone:string)=>new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(seconds*1000));

/** Daily closes by the exchange's own calendar date; a weekend snapshot's null final close takes the regular-market price of that same session. */
export function sparkCloses(series:SparkSeries):Array<{date:string;close:number}> {
  const body=series.response?.[0],zone=body?.meta?.exchangeTimezoneName??'America/New_York',stamps=body?.timestamp??[],closes=body?.indicators?.quote?.[0]?.close??[];
  const byDate=new Map<string,number>();
  stamps.forEach((stamp,index)=>{const date=localDate(stamp,zone);let close=closes[index];
    if((close===null||close===undefined)&&index===stamps.length-1&&body?.meta?.regularMarketTime&&localDate(body.meta.regularMarketTime,zone)===date)close=body.meta.regularMarketPrice??null;
    if(typeof close==='number'&&Number.isFinite(close)&&close>0)byDate.set(date,close)});
  return [...byDate.entries()].sort((a,b)=>a[0].localeCompare(b[0])).map(([date,close])=>({date,close}));
}

/** The week's last close against the last close before the week began; null when either side is missing. */
export function weeklyQuote(spec:{symbol:string;label:string;group:WeeklyQuote['group'];unit:WeeklyQuote['unit']},closes:Array<{date:string;close:number}>,window:WeekWindow):WeeklyQuote|null {
  const inWeek=closes.filter(item=>item.date>=window.weekStart&&item.date<=window.weekEnd),prior=closes.filter(item=>item.date<window.weekStart).at(-1),last=inWeek.at(-1);
  if(!last||!prior||inWeek.length<2)return null;
  // A week whose last close is not Thursday or Friday is not complete enough to call a weekly result.
  if(last.date<addDays(window.weekEnd,-1))return null;
  const changePct=(last.close-prior.close)/prior.close*100;
  return {...spec,weekClose:last.close,weekCloseDate:last.date,priorClose:prior.close,priorCloseDate:prior.date,changePct,changeBp:spec.unit==='yield'?Math.round((last.close-prior.close)*100):null,daily:inWeek};
}

/**
 * Within one market every quote must end on that market's last session of the week: a stock or index whose final
 * bar is missing (a provider gap) is dropped instead of being reported on an earlier day. A market-wide holiday
 * moves the whole market's last session and is kept.
 */
export function completeWeek(quotes:WeeklyQuote[]):WeeklyQuote[] {
  const market=(quote:WeeklyQuote)=>quote.group==='US_INDEX'||quote.group==='US_STOCK'?'US':quote.group==='KOREA_INDEX'||quote.group==='KOREA_STOCK'?'KR':null;
  const latest=new Map<string,string>();
  for(const quote of quotes){const key=market(quote);if(key&&(latest.get(key)??'')<quote.weekCloseDate)latest.set(key,quote.weekCloseDate)}
  return quotes.filter(quote=>{const key=market(quote);return !key||quote.weekCloseDate===latest.get(key)});
}
async function getJson<T>(fetcher:typeof fetch,url:string,timeout=20000,headers:Record<string,string>={}):Promise<T>{
  const response=await fetcher(url,{headers:{'user-agent':UA,accept:'application/json',...headers},signal:AbortSignal.timeout(timeout)});
  if(!response.ok)throw new Error('HTTP_'+response.status);
  return await response.json() as T;
}
const errText=(error:unknown)=>error instanceof Error?error.message.slice(0,120):'FETCH_FAILED';
export const sparkUrl=(symbols:string[],host='query1.finance.yahoo.com')=>`https://${host}/v7/finance/spark?symbols=${symbols.map(encodeURIComponent).join(',')}&range=1mo&interval=1d`;

export async function collectWeeklyQuotes(window:WeekWindow,fetcher:typeof fetch,audit:WeeklyAudit[]):Promise<WeeklyQuote[]> {
  const specs=[...WEEKLY_INSTRUMENTS,...US_MEGACAPS.map(symbol=>({symbol,label:US_KOREAN_NAMES[symbol]??symbol,group:'US_STOCK' as const,unit:'price' as const})),...Object.entries(KOREA_LARGE_CAPS).map(([symbol,label])=>({symbol,label,group:'KOREA_STOCK' as const,unit:'price' as const}))];
  const quotes:WeeklyQuote[]=[];
  for(let i=0;i<specs.length;i+=15){
    const batch=specs.slice(i,i+15);let body:{spark?:{result?:SparkSeries[]}}|null=null,used='';
    for(const host of ['query1.finance.yahoo.com','query2.finance.yahoo.com']){used=sparkUrl(batch.map(item=>item.symbol),host);try{body=await getJson(fetcher,used);const count=(body as {spark?:{result?:SparkSeries[]}}).spark?.result?.length??0;audit.push({sourceId:'yahoo:spark:'+i,url:used,status:'PASS',count,error:null});break}catch(error){audit.push({sourceId:'yahoo:spark:'+i,url:used,status:'FAILED',count:0,error:errText(error)})}}
    for(const series of body?.spark?.result??[]){const spec=batch.find(item=>item.symbol===series.symbol);if(!spec)continue;const quote=weeklyQuote(spec,sparkCloses(series),window);if(quote)quotes.push(quote)}
  }
  const order=new Map(specs.map((spec,index)=>[spec.symbol,index]));
  return completeWeek(quotes).sort((a,b)=>(order.get(a.symbol)??0)-(order.get(b.symbol)??0));
}

/* ---------------- Broker weekly reports ---------------- */

const WEEKLY_TITLE=/주간|weekly|위클리|다음\s?주|week/i;
const NOT_MARKET_WEEKLY=/china|중국|japan|일본|헬스케어|healthcare|산업재|에너지|energy|소비재|platform|IT\s?H\/W|ETF|commodity|원자재|파생|펀드|fund|quant|퀀트|theme|신흥국|defense|carbon|ESG|크레딧|credit|채권|EPS|bitcoin|비트코인|전망과 전략|년 (?:주식|경제|금융)|20\d\d년/i;
/** Weekly market, strategy and macro notes; sector, country and product weeklies and annual outlooks are not the week's market call. */
export function isWeeklyMarketReport(item:Pick<NaverResearchItem,'title'>):boolean {return WEEKLY_TITLE.test(item.title)&&!NOT_MARKET_WEEKLY.test(item.title)}

const AHEAD=/다음\s?주|차주|주초|주중|주 후반|주후반|앞두고|예정돼|예정된|예정이다|\d{1,2}월\s?\d{1,2}일\s?(?:미국|발표|예정)/;
const MARKET=/KOSPI|KOSDAQ|코스피|코스닥|S&P|나스닥|다우|증시|주식시장|금융시장|경기지표|고용|물가|중간선거|업종|외국인|기관|반도체|금리|달러|환율|연준|FOMC|실적/;
const MOVE=/상승|하락|반등|급락|급등|강세|약세|순매수|순매도|등락|마감|부진|호조|이탈|회복|돌파|하회|상회|유입|유출|\d+(?:\.\d+)?\s?%/;
const PREDICATE=/(?:다|음|함|임|됨|전망|예상|기대|우려|지속|확대|축소|부각|유입|등락|상승|하락|반등|강세|약세|마감|기록|작용|필요|주목|확인|유지|전환|가능성|부담|요인|관건)\.?$/;
/** Whole sentences of a broker summary: bullet lines as they are, prose split at sentence ends; bold headings are not sentences. */
export function summarySentences(html:string):string[] {
  const out:string[]=[];
  for(const raw of summaryText(html.replace(/<(strong|b|h\d)\b[^>]*>[\s\S]*?<\/\1>/gi,'')).split('\n')){
    const line=raw.replace(/^[-•ㆍ·▪]\s*/,'').trim();if(!line)continue;
    const parts=/^[-•ㆍ·▪]/.test(raw.trim())?[line]:line.split(/(?<=(?:다|음|함|임|됨)\.)\s+/);
    for(const part of parts){const text=part.replace(/\s+/g,' ').trim();if(text.length>=25&&text.length<=160&&PREDICATE.test(text)&&!/\s:\s|^[^가-힣]*$/.test(text))out.push(text)}
  }
  return out;
}
/** One review and one outlook sentence per report: the review must be about the market's move, the outlook about what comes next. */
export function pickBrokerSentences(sentences:string[]):{review:string|null;outlook:string|null} {
  const usable=sentences.filter(text=>!/\d{1,2}\/\d{1,2}\s?~|\d{1,2}월\s?\d{1,2}일\s?~|본 자료|투자 판단|Compliance|무단/i.test(text));
  const outlook=usable.find(text=>AHEAD.test(text)&&MARKET.test(text))??null;
  const score=(text:string)=>(MARKET.test(text)?2:0)+(MOVE.test(text)?2:0)+(/주간|금주|이번\s?주|한\s?주/.test(text)?1:0)-(text.length>150?1:0);
  const review=usable.filter(text=>text!==outlook&&MARKET.test(text)&&MOVE.test(text)&&!/^다음\s?주/.test(text)).sort((a,b)=>score(b)-score(a))[0]??null;
  return {review,outlook};
}

/**
 * MO-84 (12/14, 루인 review): Naver's research detail `content` is often only the opening of a weekly note — the 12/11
 * 유안타 「반등의 조건 (12월 3주)」 summary ended with last week's sector lines, while the note's own page-2 summary
 * carried the week-ahead call. When the summary gives no outlook, the attached PDF's first pages are read and one
 * sentence that names next week ('다음 주'·'차주') and a market subject and states a view is quoted verbatim.
 * '앞두고' alone is not enough here: in a PDF review it usually describes last week ('…이벤트를 앞두고 매물이 출회됐습니다').
 * Nothing is paraphrased, combined or completed; a PDF that yields no such sentence adds nothing.
 */
// Review 52cafdc: in a note written on Friday '이번 주' is the week that just ended, so only '다음 주'·'차주' name the week ahead,
// and a sentence that reports a finished move in the past tense ('…2.1% 하락했습니다') is a review, not an outlook.
const PDF_NEXT_WEEK=/다음\s?주|차주/;
// 2026-12-22 (#276 review note): Yuanta-style terse endings report the same finished move ('…2.1% 하락함.', '…약세 마감함.',
// '…하락하였음.'). A view in the same terse style ('…주목할 필요 있음.', '…상승 예상됨.') does not end in a finished-move verb.
const PDF_PAST=/(?:했|였|됐|었|졌|웠)(?:습니다|다|음)\.$|(?:하락|상승|마감|기록|반등|반락|급락|급등|순매도|순매수|약세|강세)함\.$/;
const PDF_VIEW=/전망|예상|예정|남아|가능성|주목|관건|변수|조건|유지합니다|유지한다/;
const PDF_BOILERPLATE=/본 자료|투자 판단|투자판단|Compliance|무단|작성자|당사|금융투자분석사|조사분석|Yuanta Research/i;
/** Sentences of a broker PDF's text (pdftotext output): wrapped lines are joined into paragraphs at bullets and blank lines. */
export function pdfSummarySentences(text:string):string[] {
  const paragraphs:string[]=[];let current='';
  for(const raw of text.replace(/\f/g,'\n\n').split('\n')){
    const line=raw.trim();
    if(!line){if(current)paragraphs.push(current);current='';continue}
    if(/^[•ㆍ·▪■□◆◇▶►-]\s*/.test(line)){if(current)paragraphs.push(current);current=line.replace(/^[•ㆍ·▪■□◆◇▶►-]\s*/,'');continue}
    current=current?`${current} ${line}`:line;
  }
  if(current)paragraphs.push(current);
  const out:string[]=[];
  for(const paragraph of paragraphs){
    for(const part of paragraph.replace(/\s+/g,' ').split(/(?<=(?:다|음|함|임|됨)\.)\s+/)){
      const sentence=part.trim();
      if(sentence.length>=25&&sentence.length<=160&&/(?:다|음|함|임|됨)\.$/.test(sentence)&&!PDF_BOILERPLATE.test(sentence))out.push(sentence);
    }
  }
  return out;
}
/** The week-ahead sentence of a broker PDF, or null. */
export function pickPdfOutlook(sentences:string[]):string|null {
  return sentences.find(text=>PDF_NEXT_WEEK.test(text)&&!PDF_PAST.test(text)&&MARKET.test(text)&&PDF_VIEW.test(text)&&!/\d{1,2}\/\d{1,2}\s?~|\d{1,2}월\s?\d{1,2}일\s?~/.test(text))??null;
}
/** Text of the first pages of a PDF, via poppler's pdftotext (installed by the weekly workflow). Throws when unavailable. */
export async function pdftotextPages(bytes:Uint8Array,lastPage=3):Promise<string> {
  const [{execFile},{mkdtemp,writeFile,rm},{tmpdir},{join}]=await Promise.all([import('node:child_process'),import('node:fs/promises'),import('node:os'),import('node:path')]);
  const dir=await mkdtemp(join(tmpdir(),'motus-pdf-'));const file=join(dir,'note.pdf');
  try{
    await writeFile(file,bytes);
    return await new Promise<string>((resolve,reject)=>execFile('pdftotext',['-q','-enc','UTF-8','-f','1','-l',String(lastPage),file,'-'],{maxBuffer:4*1024*1024,timeout:20000},(error,stdout)=>error?reject(new Error(error.code==='ENOENT'?'PDFTOTEXT_UNAVAILABLE':'PDFTOTEXT_FAILED')):resolve(stdout)));
  }finally{await rm(dir,{recursive:true,force:true})}
}
export type PdfTextReader=(bytes:Uint8Array)=>Promise<string>;
async function pdfOutlook(url:string,fetcher:typeof fetch,readPdf:PdfTextReader,audit:WeeklyAudit[],sourceId:string):Promise<string|null> {
  try{
    const response=await fetcher(url,{headers:{'user-agent':UA},signal:AbortSignal.timeout(20000)});
    if(!response.ok)throw new Error('HTTP_'+response.status);
    const outlook=pickPdfOutlook(pdfSummarySentences(await readPdf(new Uint8Array(await response.arrayBuffer()))));
    audit.push({sourceId,url,status:'PASS',count:outlook?1:0,error:null});
    return outlook;
  }catch(error){audit.push({sourceId,url,status:'FAILED',count:0,error:errText(error)});return null}
}

/**
 * MO-99 (12/14·12/21·12/28 weekly posts had no Korean outlook): what the lists held when the run read them. The 12/28
 * Naver lists show 키움 Kiwoom Weekly, 신한 Weekly Guide Book and 유진 주간 증시 브리핑 dated Monday (12/21, 12/28), after the
 * Sunday post; whether they were posted after the Monday 07:33 refresh could not be told afterwards. The newest item of each
 * list and every weekly-titled note in the window, with what became of it, are kept so the next week answers that.
 */
export type ResearchVerdict='USED'|'EXCLUDED_TOPIC'|'SAME_SERIES'|'NO_SENTENCE'|'DETAIL_FAILED'|'NOT_REACHED';
export interface ResearchTrace {
  window:{from:string;to:string};
  lists:Array<{category:NaverResearchCategory;count:number;newestWriteDate:string|null;newestResearchId:number|null}>;
  candidates:Array<{category:NaverResearchCategory;researchId:number;writeDate:string;broker:string;title:string;verdict:ResearchVerdict}>;
}
export async function collectWeeklyResearch(window:WeekWindow,fetcher:typeof fetch,audit:WeeklyAudit[],limit=8,readPdf:PdfTextReader=pdftotextPages,trace?:ResearchTrace):Promise<WeeklyBrokerQuote[]> {
  const from=addDays(window.weekEnd,-2),to=window.runDate,found:Array<{item:NaverResearchItem;category:NaverResearchCategory}>=[];
  if(trace){trace.window={from,to};trace.lists=[];trace.candidates=[]}
  const mark=(category:NaverResearchCategory,item:NaverResearchItem,verdict:ResearchVerdict)=>{if(!trace)return;const row=trace.candidates.find(value=>value.category===category&&value.researchId===item.researchId);if(row)row.verdict=verdict;else trace.candidates.push({category,researchId:item.researchId,writeDate:item.writeDate,broker:item.brokerName,title:item.title,verdict})};
  for(const category of ['market','invest','economy'] as const){
    try{const items=await listNaverResearch(fetcher,category,100);audit.push({sourceId:'naver-research:'+category,url:`https://m.stock.naver.com/api/research/${category}`,status:'PASS',count:items.length,error:null});
      if(trace){const newest=[...items].sort((a,b)=>b.writeDate.localeCompare(a.writeDate)||b.researchId-a.researchId)[0];trace.lists.push({category,count:items.length,newestWriteDate:newest?.writeDate??null,newestResearchId:newest?.researchId??null})}
      for(const item of items){if(item.writeDate<from||item.writeDate>to)continue;
        if(isWeeklyMarketReport(item)){found.push({item,category});mark(category,item,'NOT_REACHED')}
        else if(WEEKLY_TITLE.test(item.title))mark(category,item,'EXCLUDED_TOPIC')}}
    catch(error){audit.push({sourceId:'naver-research:'+category,url:`https://m.stock.naver.com/api/research/${category}`,status:'FAILED',count:0,error:errText(error)})}
  }
  found.sort((a,b)=>b.item.writeDate.localeCompare(a.item.writeDate)||b.item.researchId-a.item.researchId);
  const quotes:WeeklyBrokerQuote[]=[],brokers=new Set<string>();
  for(const {item,category} of found){
    if(quotes.filter(q=>q.kind==='review').length+quotes.filter(q=>q.kind==='outlook').length>=limit*2)break;
    // One note per broker and series keeps a single house from filling the section.
    const series=item.brokerName+'|'+item.title.replace(/[\d().\s\-_/]+/g,'').slice(0,8);if(brokers.has(series)){mark(category,item,'SAME_SERIES');continue}
    try{const detail=await naverResearchDetail(fetcher,category,item.researchId);audit.push({sourceId:'naver-research:'+category+':'+item.researchId,url:naverResearchPageUrl(category,item.researchId),status:'PASS',count:1,error:null});
      const pick=pickBrokerSentences(summarySentences(detail.content));
      // MO-84: no week-ahead line in the summary → the note's own PDF (its first pages) may carry it.
      const pdfUrl=detail.attachUrl&&/\.pdf(?:$|\?)/i.test(detail.attachUrl)?detail.attachUrl:null;
      const outlook=pick.outlook??(pdfUrl?await pdfOutlook(pdfUrl,fetcher,readPdf,audit,'naver-research-pdf:'+category+':'+item.researchId):null);
      if(!pick.review&&!outlook){mark(category,item,'NO_SENTENCE');continue}brokers.add(series);mark(category,item,'USED');
      const base={broker:item.brokerName,title:item.title,date:item.writeDate,url:detail.attachUrl??naverResearchPageUrl(category,item.researchId)};
      if(pick.review)quotes.push({...base,sentence:pick.review,kind:'review'});
      if(outlook)quotes.push({...base,sentence:outlook,kind:'outlook'});
    }catch(error){mark(category,item,'DETAIL_FAILED');audit.push({sourceId:'naver-research:'+category+':'+item.researchId,url:naverResearchPageUrl(category,item.researchId),status:'FAILED',count:0,error:errText(error)})}
  }
  return quotes;
}

/* ---------------- Economic calendar (Forex Factory weekly feed) ---------------- */

export const FF_THIS_WEEK='https://nfs.faireconomy.media/ff_calendar_thisweek.json';
export const FF_CALENDAR_PAGE='https://www.forexfactory.com/calendar';
const COUNTRY:Record<string,string>={USD:'미국',CNY:'중국',JPY:'일본',EUR:'유로존',GBP:'영국',AUD:'호주',CAD:'캐나다'};
const EVENT_NAMES:Array<[RegExp,string,string]>=[
  [/Congressional Elections|Midterm Elections/i,'중간선거(상·하원 선거)','중간선거'],[/^Presidential Election/i,'대통령 선거','대선'],
  [/^BOE Gov .* Speaks/i,'영란은행 총재 발언',''],[/^BOJ Gov .* Speaks/i,'일본은행 총재 발언',''],[/^ECB President .* Speaks/i,'ECB 총재 발언',''],[/^Monetary Policy Summary/i,'영란은행 통화정책 요약',''],[/^MPC Official Bank Rate Votes/i,'영란은행 금리 결정 투표',''],[/^BOJ Outlook Report/i,'일본은행 경제전망 보고서',''],[/^Main Refinancing Rate/i,'ECB 기준금리 결정','ECB'],[/^ECB Press Conference/i,'ECB 기자회견','ECB'],
  [/^Non-Farm Employment Change/i,'비농업 고용','고용보고서'],[/^Unemployment Rate/i,'실업률','고용보고서'],[/^Average Hourly Earnings/i,'평균 시간당 임금','고용보고서'],
  [/^ADP Non-Farm Employment Change/i,'ADP 민간 고용','ADP 고용'],[/^JOLTS Job Openings/i,'JOLTS 구인건수','구인건수'],[/^Unemployment Claims/i,'신규 실업수당 청구건수','실업수당'],
  [/^ISM Manufacturing PMI/i,'ISM 제조업 PMI','ISM 지수'],[/^ISM Services PMI/i,'ISM 서비스업 PMI','ISM 지수'],[/^ISM Manufacturing Prices/i,'ISM 제조업 가격지수','ISM 지수'],[/^ISM Services Prices/i,'ISM 서비스업 가격지수','ISM 지수'],
  [/^Final Manufacturing PMI/i,'S&P 글로벌 제조업 PMI(확정)',''],[/^Final Services PMI/i,'S&P 글로벌 서비스업 PMI(확정)',''],[/^Flash Manufacturing PMI/i,'제조업 PMI(예비)',''],[/^Flash Services PMI/i,'서비스업 PMI(예비)',''],
  [/^Core CPI/i,'근원 소비자물가(CPI)','CPI'],[/^CPI/i,'소비자물가(CPI)','CPI'],[/^Core PPI/i,'근원 생산자물가(PPI)','PPI'],[/^PPI/i,'생산자물가(PPI)','PPI'],
  [/^Core PCE Price Index/i,'근원 PCE 물가','PCE 물가'],[/^PCE Price Index/i,'PCE 물가','PCE 물가'],[/GDP Price Index/i,'GDP 물가지수',''],[/^Advance GDP/i,'국내총생산(GDP, 속보치)','GDP'],[/^Prelim GDP/i,'국내총생산(GDP, 잠정치)','GDP'],[/^Final GDP/i,'국내총생산(GDP, 확정치)','GDP'],[/GDP/i,'국내총생산(GDP)','GDP'],
  [/^Federal Funds Rate/i,'FOMC 기준금리 결정','FOMC'],[/^FOMC Statement/i,'FOMC 성명','FOMC'],[/^FOMC Press Conference/i,'FOMC 기자회견','FOMC'],[/^FOMC Economic Projections/i,'FOMC 경제전망(점도표)','FOMC'],[/^FOMC Meeting Minutes/i,'FOMC 의사록','FOMC 의사록'],
  [/^Fed Chair .* Speaks/i,'연준 의장 발언','연준 의장 발언'],[/^FOMC Member (.+) Speaks/i,'연준 위원 발언',''],
  [/^Core Retail Sales/i,'근원 소매판매','소매판매'],[/^Retail Sales/i,'소매판매','소매판매'],
  [/^Prelim UoM Consumer Sentiment/i,'미시간대 소비자심리지수(예비)','소비심리'],[/^Revised UoM Consumer Sentiment/i,'미시간대 소비자심리지수(확정)',''],[/UoM Inflation Expectations/i,'미시간대 기대인플레이션',''],[/^CB Consumer Confidence/i,'콘퍼런스보드 소비자신뢰지수','소비심리'],
  [/^Trade Balance/i,'무역수지',''],[/^Crude Oil Inventories/i,'원유 재고',''],[/^Durable Goods Orders/i,'내구재 주문',''],[/^Core Durable Goods Orders/i,'근원 내구재 주문',''],[/^Factory Orders/i,'공장 주문',''],
  [/^Prelim Nonfarm Productivity/i,'비농업 생산성(예비)',''],[/^Prelim Unit Labor Costs/i,'단위노동비용(예비)',''],[/^Empire State Manufacturing/i,'뉴욕 제조업지수',''],[/^Philly Fed Manufacturing/i,'필라델피아 제조업지수',''],
  [/^Building Permits/i,'건축 허가',''],[/^Housing Starts/i,'주택 착공',''],[/^Existing Home Sales/i,'기존주택 판매',''],[/^New Home Sales/i,'신규주택 판매',''],[/^Pending Home Sales/i,'잠정주택 판매',''],
  [/^(\d+)-y Bond Auction/i,'$1년물 국채 입찰',''],[/^Treasury Currency Report/i,'재무부 환율보고서',''],
  [/^Caixin Manufacturing PMI/i,'차이신 제조업 PMI','차이신 PMI'],[/^Caixin Services PMI/i,'차이신 서비스업 PMI','차이신 PMI'],[/^Manufacturing PMI/i,'제조업 PMI',''],[/^Non-Manufacturing PMI/i,'비제조업 PMI',''],
  [/^BOJ Policy Rate/i,'일본은행 기준금리 결정','일본은행'],[/^Main Refinancing Rate/i,'ECB 기준금리 결정','ECB'],[/^Official Bank Rate/i,'영란은행 기준금리 결정','영란은행'],[/^Cash Rate/i,'호주중앙은행 기준금리 결정','호주중앙은행'],
  [/^Monetary Policy Statement/i,'통화정책 성명',''],[/^BOE Monetary Policy Report/i,'영란은행 통화정책 보고서',''],[/^Overnight Rate/i,'캐나다중앙은행 기준금리 결정',''],
];
/** Clark M5 (12/7): CPI m/m and y/y printed as two identical '소비자물가(CPI)' rows; the basis is now named. */
// q/q is left unnamed: U.S. GDP q/q is an annualised rate, so '전분기비' would misstate it.
const BASIS:Record<string,string>={m:'전월비',y:'전년비'};
function withBasis(name:string,suffix:string|undefined):string {
  const basis=suffix?BASIS[suffix[0]!.toLowerCase()]:undefined;
  if(!basis)return name;
  return name.endsWith(')')?`${name.slice(0,-1)}·${basis})`:`${name}(${basis})`;
}
export function koreanEventName(title:string):{name:string|null;group:string|null} {
  const suffix=title.trim().match(/\s([mqy])\/[mqy]$/i)?.[1];
  const clean=title.replace(/\s+[mqy]\/[mqy]$/i,'').trim();
  for(const [pattern,name,group] of EVENT_NAMES){const match=clean.match(pattern);if(match)return {name:withBasis(name.replace('$1',match[1]??''),suffix),group:group||null}}
  return {name:null,group:null};
}
const KEPT=new Set(['USD','CNY','JPY','EUR','GBP']);
/** U.S. high- and medium-impact releases and the high-impact ones of the economies that move Korean markets, in KST. */
export function parseForexFactory(body:unknown,window:WeekWindow):{events:CalendarEvent[];coversNextWeek:boolean} {
  if(!Array.isArray(body))return {events:[],coversNextWeek:false};
  const events:CalendarEvent[]=[];let covers=false;
  for(const raw of body as Array<Record<string,unknown>>){
    const title=String(raw.title??'').trim(),country=String(raw.country??''),impact=String(raw.impact??''),when=Date.parse(String(raw.date??''));
    if(!title||!Number.isFinite(when))continue;
    const local=String(raw.date).slice(0,10),kst=new Date(when+9*3600000),kstDate=kst.toISOString().slice(0,10),hh=kst.toISOString().slice(11,16);
    if(local>=window.nextStart&&local<=window.nextEnd)covers=true;
    // Next week in Korean time: Monday 00:00 KST through the Friday U.S. session (early Saturday KST).
    if(kstDate<window.nextStart||kstDate>addDays(window.nextEnd,1))continue;
    if(!KEPT.has(country)||!(impact==='High'||(impact==='Medium'&&country==='USD')))continue;
    const named=koreanEventName(title);
    // Other economies are shown only for their headline decisions (rate decisions); speeches and reports crowd the table.
    if(country!=='USD'&&!named.group)continue;
    const election=named.group==='중간선거'||named.group==='대선';
    // A release with no fixed time (00:00 local in the feed's own zone) is shown by date only.
    const allDay=/T00:00:00/.test(String(raw.date));
    events.push({at:election||allDay?new Date(Date.parse(local+'T00:00:00+09:00')).toISOString():new Date(when).toISOString(),kstLabel:election?`${shortDayLabel(local)} 미국 현지`:allDay?shortDayLabel(local):`${shortDayLabel(kstDate)} ${hh}`,country,countryLabel:COUNTRY[country]??country,title,koreanTitle:named.name,group:named.group,impact:impact as 'High'|'Medium',forecast:String(raw.forecast??'').trim(),previous:String(raw.previous??'').trim()});
  }
  events.sort((a,b)=>a.at.localeCompare(b.at));
  return {events,coversNextWeek:covers};
}
/**
 * Adds the next week's BOK 금통위 and NYSE holidays/early closes (MO-29): Forex Factory carries neither.
 * A next week outside the verified tables gets a FAILED audit row (SCHEDULE_NOT_COVERED) instead of a guess.
 */
export function withOfficialSchedule(events:CalendarEvent[],window:WeekWindow,audit:WeeklyAudit[]):CalendarEvent[] {
  const schedule=officialSchedule(window.nextStart,window.nextEnd),out=[...events];
  for(const item of schedule.items){
    // KRX rows: expiry is the 15:20 KST close of the second Thursday; the rebalance applies from that day's open (09:00).
    if(item.kind==='KRX_EXPIRY'||item.kind==='KOSPI200_REBALANCE'){const expiry=item.kind==='KRX_EXPIRY';out.push({at:new Date(Date.parse(`${item.date}T${expiry?'15:20':'09:00'}:00+09:00`)).toISOString(),kstLabel:shortDayLabel(item.date),country:'KRW',countryLabel:'한국',title:expiry?'KOSPI200 Derivatives Expiry':'KOSPI200 Rebalance',koreanTitle:item.koreanTitle,group:null,impact:'Medium',forecast:'',previous:'',source:'KRX'});continue}
    // MO-98: a KRX holiday sorts at that day's 09:00 KST open and is shown by date only.
    if(item.kind==='KRX_HOLIDAY'){out.push({at:new Date(Date.parse(`${item.date}T09:00:00+09:00`)).toISOString(),kstLabel:shortDayLabel(item.date),country:'KRW',countryLabel:'한국',title:'KRX Holiday',koreanTitle:item.koreanTitle,group:null,impact:'Medium',forecast:'',previous:'',source:'KRX'});continue}
    if(item.kind==='BOK_MPC'){out.push({at:new Date(Date.parse(`${item.date}T00:00:00+09:00`)).toISOString(),kstLabel:shortDayLabel(item.date),country:'KRW',countryLabel:'한국',title:'BOK Monetary Policy Decision',koreanTitle:item.koreanTitle,group:'한은 금통위',impact:'High',forecast:'',previous:'',source:'BOK'});continue}
    // NYSE dates are New York dates. Holidays sort at that day's 09:30 ET open; early closes at 13:00 ET.
    const offset=newYorkOffsetHours(item.date),at=(hhmm:string)=>new Date(Date.parse(`${item.date}T${hhmm}:00Z`)-offset*3600000).toISOString();
    out.push({at:item.kind==='NYSE_HOLIDAY'?at('09:30'):at('13:00'),kstLabel:item.kind==='NYSE_HOLIDAY'?`${shortDayLabel(item.date)} 미국 현지`:item.kstClose!,country:'USD',countryLabel:'미국',title:item.kind==='NYSE_HOLIDAY'?'NYSE Holiday':'NYSE Early Close',koreanTitle:item.koreanTitle,group:null,impact:'Medium',forecast:'',previous:'',source:'NYSE'});
  }
  const kindsOf={BOK_MPC:['BOK_MPC'],NYSE:['NYSE_HOLIDAY','NYSE_EARLY_CLOSE'],KRX:['KRX_EXPIRY','KOSPI200_REBALANCE','KRX_HOLIDAY']} as const;
  for(const [source,info,id] of [['BOK_MPC',BOK_MPC_SOURCE,'bok:mpc-schedule'],['NYSE',NYSE_CALENDAR_SOURCE,'nyse:holiday-calendar'],['KRX',KRX_DERIVATIVES_SOURCE,'krx:derivatives-schedule']] as const){
    const kinds:readonly string[]=kindsOf[source];
    const gap=schedule.uncovered.filter(item=>item.source===source),count=schedule.items.filter(item=>kinds.includes(item.kind)).length;
    audit.push({sourceId:id,url:info.url,status:gap.length?'FAILED':'PASS',count,error:gap.length?`SCHEDULE_NOT_COVERED ${gap.map(item=>`${item.from}~${item.to}`).join(',')}`:null});
  }
  return out.sort((a,b)=>a.at.localeCompare(b.at));
}
/**
 * MOTUS 12/14: search demand for '주간 증시 전망' peaks Saturday–Sunday daytime (DataLab 12/5–6, 12/12–13), but the
 * this-week feed only rolls to the next week late on Sunday, so the weekly post went out at 20:39 KST.
 * When the this-week feed is still on the current week, the next-week feed is tried; it is used only if it covers
 * the next week, and every attempt is audited. If it is missing or stale, the gate holds exactly as before.
 */
export const FF_NEXT_WEEK='https://nfs.faireconomy.media/ff_calendar_nextweek.json';
async function calendarFeed(url:string,sourceId:string,window:WeekWindow,fetcher:typeof fetch,audit:WeeklyAudit[]):Promise<{events:CalendarEvent[];coversNextWeek:boolean}> {
  try{const body=await getJson<unknown>(fetcher,url);const parsed=parseForexFactory(body,window);audit.push({sourceId,url,status:parsed.coversNextWeek?'PASS':'FAILED',count:parsed.events.length,error:parsed.coversNextWeek?null:'FEED_NOT_YET_ON_NEXT_WEEK'});return parsed}
  catch(error){audit.push({sourceId,url,status:'FAILED',count:0,error:errText(error)});return {events:[],coversNextWeek:false}}
}
export async function collectCalendar(window:WeekWindow,fetcher:typeof fetch,audit:WeeklyAudit[]):Promise<{events:CalendarEvent[];coversNextWeek:boolean}> {
  const thisWeek=await calendarFeed(FF_THIS_WEEK,'forexfactory:thisweek',window,fetcher,audit);
  if(thisWeek.coversNextWeek)return thisWeek;
  const nextWeek=await calendarFeed(FF_NEXT_WEEK,'forexfactory:nextweek',window,fetcher,audit);
  return nextWeek.coversNextWeek?nextWeek:thisWeek;
}

/**
 * MO-95: Sunday morning runs HOLD because Forex Factory rolls to next week only in the Korean afternoon. Before Nasdaq's
 * economic calendar can stand in, its real rows (date meaning, time zone, names) have to be seen on a Sunday morning, so
 * for now they are only stored in evidence.json. They do not count toward calendarCoversNextWeek and are never printed.
 */
export const NASDAQ_ECONOMIC='https://api.nasdaq.com/api/calendar/economicevents?date=';
export interface CalendarShadow {date:string;status:'PASS'|'FAILED';count:number;rows:unknown[];error:string|null}
export async function collectCalendarShadow(window:WeekWindow,fetcher:typeof fetch):Promise<CalendarShadow[]> {
  const days:string[]=[];for(let day=window.nextStart;day<=window.nextEnd;day=addDays(day,1))days.push(day);
  return Promise.all(days.map(async(date):Promise<CalendarShadow>=>{
    try{const body=await getJson<{data?:{rows?:unknown[]|null}|null}>(fetcher,NASDAQ_ECONOMIC+date,8000,{'user-agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36'}),rows=Array.isArray(body.data?.rows)?body.data.rows:[];
      return {date,status:'PASS',count:rows.length,rows:rows.slice(0,150),error:null}}
    catch(error){return {date,status:'FAILED',count:0,rows:[],error:errText(error)}}
  }));
}

/* ---------------- The week's MOTUS daily articles ---------------- */

export const MOTUS_FEED='https://motusnova.blogspot.com/feeds/posts/default?alt=json&max-results=40';
export function parseMotusFeed(body:unknown,window:WeekWindow):MotusWeekPost[] {
  const entries=(body as {feed?:{entry?:Array<{title?:{$t?:string};published?:{$t?:string};link?:Array<{rel?:string;href?:string}>;category?:Array<{term?:string}>}>}})?.feed?.entry??[];
  const from=Date.parse(window.weekStart+'T00:00:00+09:00'),to=Date.parse(addDays(window.weekEnd,1)+'T23:59:59+09:00'),posts:MotusWeekPost[]=[];
  for(const entry of entries){
    const title=entry.title?.$t?.trim()??'',published=entry.published?.$t??'',url=entry.link?.find(link=>link.rel==='alternate')?.href??'',terms=(entry.category??[]).map(item=>item.term??'').join(' ');
    const time=Date.parse(published);if(!title||!/^https:\/\/motusnova\.blogspot\.com\/\d{4}\/\d{2}\/[^?#]+\.html$/.test(url)||!Number.isFinite(time)||time<from||time>to)continue;
    if(/주간|weekly/i.test(terms+' '+title))continue;
    // Clark M5 (12/13): the 12/7 weekly listed '[데일리 리포트] … 국내 증시·미국 증시·AI 핵심 정리' as 'AI 인텔리전스' because
    // the title words were matched before the post's own label. The Blogger category label decides; the words are a fallback
    // for posts published before the labels were settled.
    const labels=(entry.category??[]).map(item=>item.term??''),text=terms+' '+title;
    const category:MotusWeekPost['category']=labels.includes('리포트')||/^\[데일리 리포트\]/.test(title)?'DAILY_REPORT':labels.some(term=>term.startsWith('AI 인텔리전스'))?'AI_INTELLIGENCE':labels.some(term=>term.startsWith('미국증시'))?'US_MARKET':labels.some(term=>term.startsWith('국내증시'))?'KOREA_MARKET'
      :/AI|인공지능/.test(text)?'AI_INTELLIGENCE':/미국|뉴욕|나스닥|S&P|다우|us-market/i.test(text)?'US_MARKET':/국내|코스피|코스닥|korea/i.test(text)?'KOREA_MARKET':'OTHER';
    posts.push({title,url,publishedAt:new Date(time).toISOString(),category});
  }
  return posts.sort((a,b)=>a.publishedAt.localeCompare(b.publishedAt));
}
export async function collectMotusPosts(window:WeekWindow,fetcher:typeof fetch,audit:WeeklyAudit[]):Promise<MotusWeekPost[]> {
  try{const posts=parseMotusFeed(await getJson<unknown>(fetcher,MOTUS_FEED),window);audit.push({sourceId:'motus:feed',url:MOTUS_FEED,status:'PASS',count:posts.length,error:null});return posts}
  catch(error){audit.push({sourceId:'motus:feed',url:MOTUS_FEED,status:'FAILED',count:0,error:errText(error)});return []}
}

export const CHART_SYMBOLS=['^GSPC','^IXIC','^KS11','^KQ11','^TNX','KRW=X','XLK','XLC','XLY','XLF','XLV','XLI','XLE','XLB','XLP','XLU','XLRE'];
export async function collectWeeklyCharts(window:WeekWindow,fetcher:typeof fetch,audit:WeeklyAudit[]):Promise<Record<string,Array<{date:string;close:number}>>> {
  const charts:Record<string,Array<{date:string;close:number}>>={};
  for(let i=0;i<CHART_SYMBOLS.length;i+=17){
    const batch=CHART_SYMBOLS.slice(i,i+17);let body:{spark?:{result?:SparkSeries[]}}|null=null;
    for(const host of ['query1.finance.yahoo.com','query2.finance.yahoo.com']){const url=sparkUrl(batch,host).replace('range=1mo','range=3mo');try{body=await getJson(fetcher,url);audit.push({sourceId:'yahoo:spark-3mo',url,status:'PASS',count:(body as {spark?:{result?:SparkSeries[]}}).spark?.result?.length??0,error:null});break}catch(error){audit.push({sourceId:'yahoo:spark-3mo',url,status:'FAILED',count:0,error:errText(error)})}}
    for(const series of body?.spark?.result??[])charts[series.symbol]=sparkCloses(series).filter(item=>item.date<=window.weekEnd);
  }
  return charts;
}
export const NAVER_KOSPI_FLOWS='https://m.stock.naver.com/api/index/KOSPI/trend';
/** KOSPI investor net buying for the week's last Korean session; another day's figures are not reported. */
export async function collectKoreaFlows(window:WeekWindow,fetcher:typeof fetch,audit:WeeklyAudit[],lastSession:string|null):Promise<KoreaFlows|null> {
  try{const body=await getJson<{bizdate?:string;personalValue?:string;foreignValue?:string;institutionalValue?:string}>(fetcher,NAVER_KOSPI_FLOWS);
    const raw=body.bizdate??'',date=/^\d{8}$/.test(raw)?`${raw.slice(0,4)}-${raw.slice(4,6)}-${raw.slice(6)}`:'',num=(value?:string)=>Number(String(value??'').replace(/,/g,''));
    const flows={date,foreign:num(body.foreignValue),institution:num(body.institutionalValue),individual:num(body.personalValue),url:NAVER_KOSPI_FLOWS};
    if(!date||(lastSession&&date!==lastSession)||date<window.weekStart||date>window.weekEnd||![flows.foreign,flows.institution,flows.individual].every(Number.isFinite)){audit.push({sourceId:'naver:kospi-flows',url:NAVER_KOSPI_FLOWS,status:'FAILED',count:0,error:'FLOWS_NOT_ON_LAST_SESSION:'+date});return null}
    audit.push({sourceId:'naver:kospi-flows',url:NAVER_KOSPI_FLOWS,status:'PASS',count:1,error:null});return flows}
  catch(error){audit.push({sourceId:'naver:kospi-flows',url:NAVER_KOSPI_FLOWS,status:'FAILED',count:0,error:errText(error)});return null}
}

/*
 * Earnings (owner 2026-11-16, traffic review: every top-ranked '주간 증시 전망' post led with the week's big earnings,
 * which the economic calendar does not carry). Nasdaq's public earnings calendar, one request per previewed weekday;
 * only companies worth at least EARNINGS_MIN_CAP are kept. A failure leaves the list empty and never blocks.
 */
export const NASDAQ_EARNINGS='https://api.nasdaq.com/api/calendar/earnings?date=';
export const NASDAQ_EARNINGS_PAGE='https://www.nasdaq.com/market-activity/earnings';
export const EARNINGS_MIN_CAP=100e9;
const money=(value:unknown)=>{const n=Number(String(value??'').replace(/[$,\s]/g,''));return Number.isFinite(n)?n:0};
export function earningsKstLabel(date:string,timing:EarningsEvent['timing']):string {
  return timing==='AMC'?`${shortDayLabel(addDays(date,1))} 오전 (미국 ${shortDate(date)} 장 마감 후)`:timing==='BMO'?`${shortDayLabel(date)} 밤 (미국 장 시작 전)`:`미국 ${shortDayLabel(date)} (발표 시각 미정)`;
}
export function parseNasdaqEarnings(body:unknown,date:string,minCap=EARNINGS_MIN_CAP):EarningsEvent[] {
  const rows=(body as {data?:{rows?:Array<Record<string,unknown>>|null}}|null)?.data?.rows??[];
  const out:EarningsEvent[]=[];
  for(const row of Array.isArray(rows)?rows:[]){
    const symbol=String(row.symbol??'').trim().toUpperCase(),name=String(row.name??'').trim(),cap=money(row.marketCap);
    if(!/^[A-Z.]{1,6}$/.test(symbol)||!name||cap<minCap)continue;
    const time=String(row.time??''),timing:EarningsEvent['timing']=/after/i.test(time)?'AMC':/pre-market/i.test(time)?'BMO':'UNKNOWN';
    out.push({date,symbol,name,koreanName:US_KOREAN_NAMES[symbol]??null,marketCapUsd:cap,timing,kstLabel:earningsKstLabel(date,timing),fiscalQuarter:String(row.fiscalQuarterEnding??'').trim()});
  }
  return out;
}
/*
 * MO-45 (traffic review 11/30): the title used to pick the largest market cap only, so 'Royal Bank Of Canada' led the
 * 11/30~12/4 weekly title over Salesforce and Marvell. Companies Korean readers know (a US_KOREAN_NAMES entry) come
 * first, then market cap; with none known the order is market cap as before. English names drop the legal suffix,
 * a trailing '(The)' and title-cased 'Of/And' so the table and title read as names, not Nasdaq rows.
 */
export function earningsName(item:EarningsEvent):string {
  if(item.koreanName)return item.koreanName;
  let name=item.name.trim().replace(/\s*\(The\)\s*$/i,'').replace(/^The\s+/i,'');
  name=name.replace(/,?\s+(Inc|Corp|Corporation|Ltd|Limited|Co|Company|Holdings|plc)\.?$/i,'').trim();
  return name.replace(/(?<=\S)\s(Of|And|The|For)(?=\s)/g,(match,word:string)=>' '+word.toLowerCase());
}
export function titleEarnings(earnings:readonly EarningsEvent[]):EarningsEvent[] {
  const known=(item:EarningsEvent)=>item.koreanName?1:0;
  return [...earnings].sort((a,b)=>known(b)-known(a)||b.marketCapUsd-a.marketCapUsd);
}
/*
 * MO-82 (12/14 traffic review): the 12/14~12/18 weekly title named only 마이크론, while Oracle reported first
 * (Korea 12/15 morning) and the top Naver posts for '이번주 증시 전망'·'주간 증시 전망' named '오라클·마이크론'.
 * The title now names up to two companies when both are names Korean readers know (US_KOREAN_NAMES), in the
 * Korean-time order of the earnings table; an unknown second name is never added. One title item:
 * '오라클·마이크론 실적'. weeklyTitle still drops trailing items when the title runs over WEEKLY_TITLE_MAX.
 */
export function titleEarningsNames(ranked:readonly EarningsEvent[]):string[] {
  const first=ranked[0];if(!first)return [];
  const second=ranked[1];
  const picked=first.koreanName&&second?.koreanName?earningsTableOrder([first,second]):[first];
  return [picked.map(earningsName).join('·')];
}
/*
 * 12/13 weekly draft: the earnings table listed Micron (Korea 12/18 morning) above Accenture (Korea 12/17 night)
 * because both are US 12/17 and the tie broke on market cap. Rows now follow the Korean-time order the first column
 * shows: US date, then before the open, time unknown, after the close; market cap only breaks a remaining tie.
 */
const TIMING_ORDER:Record<EarningsEvent['timing'],number>={BMO:0,UNKNOWN:1,AMC:2};
export function earningsTableOrder(earnings:readonly EarningsEvent[]):EarningsEvent[] {
  return [...earnings].sort((a,b)=>a.date.localeCompare(b.date)||TIMING_ORDER[a.timing]-TIMING_ORDER[b.timing]||b.marketCapUsd-a.marketCapUsd);
}
const MONTHS:Record<string,number>={jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,oct:10,nov:11,dec:12};
/** Nasdaq's 'Nov/2026' fiscal-quarter label in Korean ('2026년 11월 마감'); anything else is kept as given. */
export function fiscalQuarterLabel(value:string):string {
  const match=/^([A-Za-z]{3})\/(\d{4})$/.exec(value.trim()),month=match?MONTHS[match[1]!.toLowerCase()]:undefined;
  return match&&month?`${match[2]}년 ${month}월 마감`:value.trim()||'-';
}
export async function collectEarnings(window:WeekWindow,fetcher:typeof fetch,audit:WeeklyAudit[]):Promise<EarningsEvent[]> {
  const out:EarningsEvent[]=[];
  for(let day=window.nextStart;day<=window.nextEnd;day=addDays(day,1)){
    const url=NASDAQ_EARNINGS+day;
    try{const body=await getJson<unknown>(fetcher,url,20000,{'user-agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36'});const rows=parseNasdaqEarnings(body,day);out.push(...rows);audit.push({sourceId:'nasdaq:earnings:'+day,url,status:'PASS',count:rows.length,error:null})}
    catch(error){audit.push({sourceId:'nasdaq:earnings:'+day,url,status:'FAILED',count:0,error:errText(error)})}
  }
  return out.sort((a,b)=>a.date.localeCompare(b.date)||b.marketCapUsd-a.marketCapUsd);
}

export async function collectWeeklyEvidence(runDate:string,fetcher:typeof fetch=fetch,collectedAt=new Date().toISOString()):Promise<WeeklyEvidence> {
  const window=weekWindow(runDate),audit:WeeklyAudit[]=[],researchTrace:ResearchTrace={window:{from:'',to:''},lists:[],candidates:[]};
  const [quotes,broker,calendar,posts,charts,earnings]=await Promise.all([collectWeeklyQuotes(window,fetcher,audit),collectWeeklyResearch(window,fetcher,audit,8,pdftotextPages,researchTrace),collectCalendar(window,fetcher,audit),collectMotusPosts(window,fetcher,audit),collectWeeklyCharts(window,fetcher,audit),collectEarnings(window,fetcher,audit)]);
  const kospi=quotes.find(item=>item.symbol==='^KS11'),flows=await collectKoreaFlows(window,fetcher,audit,kospi?.weekCloseDate??null);
  const calendarShadow=calendar.coversNextWeek?undefined:await collectCalendarShadow(window,fetcher);
  return {...(calendarShadow?{calendarShadow}:{}),researchTrace,window,quotes,broker,calendar:withOfficialSchedule(calendar.events,window,audit),calendarCoversNextWeek:calendar.coversNextWeek,posts,audit,collectedAt,charts,flows,earnings};
}

/* ---------------- Article ---------------- */

const quote=(value:string)=>`“${value.replace(/[“"]/g,'‘').replace(/[”]/g,'’').replace(/\s+/g,' ').trim().replace(/[.。]$/,'')}”`;
function said(text:string):string {const char=text.replace(/[”’\s]+$/,'').slice(-1),code=char.charCodeAt(0)-0xac00;return `${text}${char==='다'?'고':code>=0&&code<11172&&code%28!==0?'이라고':'라고'}`}
const fmt=(value:number,digits=2)=>new Intl.NumberFormat('en-US',{minimumFractionDigits:digits,maximumFractionDigits:digits}).format(value);
const move=(pct:number)=>Math.abs(pct)<0.005?'보합':pct>0?'상승':'하락';
const titlePct=(pct:number)=>Math.abs(pct)<0.005?'보합':`${Math.abs(pct)<0.1?Math.abs(pct).toFixed(2):Math.abs(pct).toFixed(1)}% ${move(pct)}`;
export function weekRangeLabel(window:WeekWindow):string {const [,m1,d1]=window.weekStart.split('-'),[,m2,d2]=window.weekEnd.split('-');return m1===m2?`${Number(m1)}월 ${Number(d1)}~${Number(d2)}일`:`${Number(m1)}월 ${Number(d1)}일~${Number(m2)}월 ${Number(d2)}일`}
function valueText(quote:WeeklyQuote):string {return quote.unit==='yield'?`${fmt(quote.weekClose)}%`:quote.unit==='fx'?`${fmt(quote.weekClose)}원`:quote.unit==='price'&&(quote.group==='KOREA_STOCK')?`${fmt(quote.weekClose,0)}원`:quote.unit==='price'&&quote.group==='US_STOCK'?`$${fmt(quote.weekClose)}`:quote.unit==='price'?`$${fmt(quote.weekClose)}`:fmt(quote.weekClose)}
function changeText(quote:WeeklyQuote):string {return quote.unit==='yield'?`${quote.changeBp!>0?'+':''}${quote.changeBp}bp`:signedPct(quote.changePct)}

/** “미국 고용보고서와 ISM 지수”: the country is said once and the particle follows the first name's final syllable. */
export function joinEvents(names:string[]):string {if(names.length<2)return names[0]??'';const [first,second]=names as [string,string];const rest=first.startsWith('미국 ')&&second.startsWith('미국 ')?second.slice(3):second;return `${josa(first,'과','와')} ${rest}`}
/** Next week's headline releases, one per group in time order (e.g. 고용보고서, ISM 지수). */
export function headlineEvents(events:CalendarEvent[],limit=2):string[] {
  const out:CalendarEvent[]=[],add=(list:CalendarEvent[])=>{for(const event of list)if(event.group&&!out.some(item=>item.group===event.group))out.push(event)};
  add(events.filter(event=>event.country==='USD'&&event.impact==='High'));
  add(events.filter(event=>event.country==='USD'&&event.impact==='Medium'&&/^(?:ISM 지수|FOMC|CPI|PCE 물가|소매판매|GDP)$/.test(event.group??'')));
  add(events.filter(event=>event.country!=='USD'&&event.impact==='High'));
  return out.slice(0,limit).map(event=>/^(?:FOMC|ECB|일본은행|영란은행|호주중앙은행|한은 금통위)/.test(event.group!)?event.group!:`${event.countryLabel} ${event.group}`);
}

/**
 * Outlook-first weekly title (owner 2026-11-16): the search phrase and the week's dates lead, then the week's
 * biggest earnings and economic releases, then last week's result. Example:
 * "주간 증시 전망(11/16~11/20)｜엔비디아 실적·미국 소매판매 주목…지난주 S&P 500 2.5% 상승·코스피 4.6% 상승".
 */
export const WEEKLY_TITLE_MAX=78;
export const capText=(usd:number)=>usd>=1e12?`${(usd/1e12).toFixed(1)}조 달러`:`${fmt(usd/1e8,0)}억 달러`;
export function weeklyTitle(input:{nextStart:string;nextEnd:string;earnings:string[];headline:string[];usLead?:WeeklyQuote|undefined;kospi?:WeeklyQuote|undefined}):string {
  const head=`주간 증시 전망(${shortDate(input.nextStart)}~${shortDate(input.nextEnd)})`;
  const tail=input.usLead&&input.kospi?`…지난주 ${input.usLead.label} ${titlePct(input.usLead.changePct)}·코스피 ${titlePct(input.kospi.changePct)}`:'';
  const items=[...input.earnings.map(name=>`${name} 실적`),...input.headline.map((item,index)=>index>0||input.earnings.length?item.replace(/^미국 /,''):item)];
  for(let n=Math.min(items.length,3);n>=0;n--){
    const focus=n?`｜${items.slice(0,n).join('·')} 주목`:'｜주요 일정';
    const title=head+focus+tail;if(title.length<=WEEKLY_TITLE_MAX||n===0)return title.length<=WEEKLY_TITLE_MAX?title:head+focus;
  }
  return head;
}

/** At most 20 rows; BOK·NYSE·KRX rows are always kept (a holiday cut off by the cap is the miss MO-29 fixes). */
export function calendarRows(events:CalendarEvent[],limit=20):CalendarEvent[] {
  const official=events.filter(item=>item.source),rest=events.filter(item=>!item.source).slice(0,Math.max(0,limit-official.length));
  return [...official,...rest].sort((a,b)=>a.at.localeCompare(b.at));
}
/** Table note: names only the sources actually in the table. */
export function calendarNote(events:CalendarEvent[]):string {
  const parts=['★는 시장 영향이 큰 일정.'];
  if(events.some(item=>!item.source))parts.push('예상치는 Forex Factory 집계 기준이다.');
  if(events.some(item=>item.source==='BOK'))parts.push('금통위 날짜는 한국은행 발표 일정 기준이다.');
  if(events.some(item=>item.source==='NYSE'))parts.push('휴장·조기 마감은 NYSE 공식 일정 기준이다.');
  const krx=events.filter(item=>item.source==='KRX'),krxHoliday=krx.some(item=>item.title==='KRX Holiday'),krxOther=krx.some(item=>item.title!=='KRX Holiday');
  if(krxOther)parts.push('만기·정기변경은 한국거래소 규정·발표 기준이다.');
  if(krxHoliday)parts.push('국내 휴장은 한국거래소 휴장일 기준이다.');
  parts.push('일정은 발표 기관 사정에 따라 바뀔 수 있다.');
  return parts.join(' ');
}
export function buildWeeklyArticle(evidence:WeeklyEvidence,options:{requireCalendar:boolean}={requireCalendar:true}):WeeklyArticle {
  const {window}=evidence,reasons:string[]=[],find=(label:string)=>evidence.quotes.find(item=>item.label===label);
  const sp=find('S&P 500'),nasdaq=find('나스닥'),dow=find('다우존스'),kospi=find('코스피'),kosdaq=find('코스닥'),tenYear=find('미국 10년물 국채금리'),krw=find('원·달러 환율');
  if(!sp||!nasdaq||!dow)reasons.push('WEEKLY_US_INDEX_MISSING');
  if(!kospi||!kosdaq)reasons.push('WEEKLY_KOREA_INDEX_MISSING');
  const reviews=evidence.broker.filter(item=>item.kind==='review'),outlooks=evidence.broker.filter(item=>item.kind==='outlook');
  if(!evidence.broker.length)reasons.push('WEEKLY_BROKER_NOTES_MISSING');
  if(options.requireCalendar&&!evidence.calendarCoversNextWeek)reasons.push('WEEKLY_CALENDAR_NOT_ON_NEXT_WEEK');
  if(!evidence.calendar.length&&!outlooks.length)reasons.push('WEEKLY_NEXT_WEEK_EVIDENCE_MISSING');
  const range=weekRangeLabel(window),nextRange=weekRangeLabel({...window,weekStart:window.nextStart,weekEnd:window.nextEnd});
  const usLead=[sp,nasdaq,dow].filter((item):item is WeeklyQuote=>Boolean(item)).sort((a,b)=>Math.abs(b.changePct)-Math.abs(a.changePct))[0];
  const headline=headlineEvents(evidence.calendar),earnings=(evidence.earnings??[]).slice();
  const bigEarnings=titleEarnings(earnings);
  const titleInput={nextStart:window.nextStart,nextEnd:window.nextEnd,headline,usLead,kospi},pair=titleEarningsNames(bigEarnings);
  const withPair=weeklyTitle({...titleInput,earnings:pair});
  // A pair that no longer fits must not cost the title its earnings item: fall back to the single top name.
  const title=pair[0]?.includes('·')&&!withPair.includes(' 실적')?weeklyTitle({...titleInput,earnings:bigEarnings.slice(0,1).map(earningsName)}):withPair;
  const subtitle=`${nextRange} 이번 주 증시 일정${earnings.length?'·실적 발표':''}·증권가 전망과 지난주(${range}) 결산`;
  // Outlook first (owner 2026-11-16): readers search for the week ahead on Sunday and Monday morning; the review follows.
  const leadParts:string[]=[];
  const earningsPart=bigEarnings.length?`${bigEarnings.slice(0,2).map(earningsName).join('·')} 실적 발표`:'';
  const eventsPart=earningsPart?headline.map((item,index)=>index&&headline[0]!.startsWith('미국 ')?item.replace(/^미국 /,''):item).join('·'):joinEvents(headline);
  const ahead=earningsPart&&eventsPart?`${josa(earningsPart,'과','와')} ${eventsPart}`:earningsPart||eventsPart;
  if(ahead)leadParts.push(`이번 주(${nextRange})에는 ${josa(ahead,'이','가')} 예정돼 있다.`);
  if(sp&&nasdaq&&dow)leadParts.push(`지난주(${range}) 뉴욕증시는 S&P 500 ${signedPct(sp.changePct)}, 나스닥 ${signedPct(nasdaq.changePct)}, 다우존스 ${signedPct(dow.changePct)}로 마감했다.`);
  if(kospi&&kosdaq)leadParts.push(`국내 증시는 코스피가 주간 ${signedPct(kospi.changePct)}(${fmt(kospi.weekClose)}), 코스닥이 ${signedPct(kosdaq.changePct)}(${fmt(kosdaq.weekClose)})를 기록했다.`);
  // Clark M6 (12/7): the top posts led with Friday's 5% KOSPI fall; a weekly gain hid it. A last-session move of 3% or more is named.
  const lastDay=kospi?.daily.at(-1),dayBefore=kospi?.daily.at(-2);
  // Review MINOR: contrast word only when the day runs against the week; the sentence needs the weekly KOSPI line before it.
  if(kospi&&kosdaq&&lastDay&&dayBefore){const move=(lastDay.close-dayBefore.close)/dayBefore.close*100;const lead=Math.sign(move)!==Math.sign(kospi.changePct)?'다만':'특히';if(Math.abs(move)>=3)leadParts.push(`${lead} 코스피는 주 마지막 거래일인 ${koreanDateLabel(lastDay.date)} 하루에만 ${Math.abs(move).toFixed(2)}% ${move<0?'내렸다':'올랐다'}.`)}
  if(tenYear){const bp=tenYear.changeBp!,rate=`미국 10년물 국채금리는 ${fmt(tenYear.weekClose)}%로 한 주 사이 ${bp===0?'보합이었다':`${Math.abs(bp)}bp ${bp>0?'올랐다':'내렸다'}`}.`;leadParts.push(krw?`${rate} 원·달러 환율은 ${fmt(krw.weekClose)}원으로 주간 ${Math.abs(krw.changePct).toFixed(2)}% ${krw.changePct>0?'올랐다(원화 약세)':krw.changePct<0?'내렸다(원화 강세)':'보합이었다'}.`:rate)}
  const sections:WeeklySection[]=[];
  const cite=(item:WeeklyBrokerQuote,verb:string)=>({text:`${josa(item.broker,'은','는')} ${koreanDateLabel(item.date)} 「${item.title}」에서 ${said(quote(item.sentence))} ${verb}.`,source:{label:`${item.broker} ${item.title} (${koreanDateLabel(item.date)})`,url:item.url}});
  // 1) The week ahead: economic calendar.
  if(evidence.calendar.length)sections.push({key:'weekly-calendar',title:`이번 주 주요 일정 (${nextRange})`,table:{headers:['한국시간','일정','예상 / 이전'],rows:calendarRows(evidence.calendar).map(item=>[item.kstLabel,`${item.countryLabel} ${item.koreanTitle??item.title}${item.impact==='High'?' ★':''}`,item.forecast||item.previous?`${item.forecast||'-'} / ${item.previous||'-'}`:'-']),note:calendarNote(evidence.calendar)}});
  // 2) The week ahead: large-cap earnings.
  if(earnings.length)sections.push({key:'weekly-earnings',title:`이번 주 주요 실적 발표 (${nextRange})`,intro:`시가총액 ${capText(EARNINGS_MIN_CAP)} 이상 미국 기업의 실적 발표 예정일이다.`,table:{headers:['한국시간','기업','시가총액','분기'],rows:earningsTableOrder(earnings).slice(0,12).map(item=>[item.kstLabel,`${earningsName(item)}(${item.symbol})`,capText(item.marketCapUsd),fiscalQuarterLabel(item.fiscalQuarter)]),note:'발표일·시각은 Nasdaq 실적 캘린더의 회사 예정 기준이며 바뀔 수 있다. 한국시간은 미국 장 마감 후 발표를 다음 날 오전으로 표기했다.'}});
  // 3) The week ahead: what brokers say to watch.
  if(outlooks.length)sections.push({key:'weekly-broker-outlook',title:'증권가가 꼽은 이번 주 변수',paragraphs:outlooks.slice(0,5).map(item=>cite(item,'짚었다'))});
  // 4) Last week in numbers.
  const indexRows=evidence.quotes.filter(item=>item.group==='US_INDEX'||item.group==='KOREA_INDEX'||item.group==='MACRO');
  if(indexRows.length)sections.push({key:'weekly-scoreboard',title:`지난주 성적표: 지수·금리·환율 (${range})`,table:{headers:['구분','주간 종가','주간 등락'],rows:indexRows.map(item=>[item.label,valueText(item),changeText(item)]),note:`주간 등락은 직전 주 마지막 거래일(${[...new Set(indexRows.map(item=>dayLabel(item.priorCloseDate)))].join('·')}) 종가 대비 이번 주 마지막 거래일 종가 기준. 금리는 bp(0.01%p), 유가·금은 근월물 선물 가격.`}});
  // 5) Large caps.
  const movers=(group:'US_STOCK'|'KOREA_STOCK')=>{const rows=evidence.quotes.filter(item=>item.group===group).sort((a,b)=>b.changePct-a.changePct);return rows.length>=4?rows:[]};
  const us=movers('US_STOCK'),kr=movers('KOREA_STOCK'),pick=(rows:WeeklyQuote[])=>[...rows.slice(0,3),...rows.slice(-3).filter(item=>!rows.slice(0,3).includes(item))];
  if(us.length||kr.length)sections.push({key:'weekly-large-caps',title:'지난주 대형주 등락',intro:'미국 시가총액 상위 기술주와 국내 시가총액 상위 종목 가운데 지난주 가장 많이 오르고 내린 종목이다.',table:{headers:['시장','종목','주간 종가','주간 등락'],rows:[...pick(us).map(item=>['미국',`${item.label}(${item.symbol})`,valueText(item),signedPct(item.changePct)]),...pick(kr).map(item=>['국내',item.label,valueText(item),signedPct(item.changePct)])]}});
  // 6) Brokers on last week.
  if(reviews.length)sections.push({key:'weekly-broker-review',title:'증권가가 본 지난주',intro:'증권사가 지난주 말 공개한 주간 리포트의 요약문을 그대로 인용했다.',paragraphs:reviews.slice(0,5).map(item=>cite(item,'진단했다'))});
  // 7) What happened, day by day, through last week's own articles.
  // Review a37d777: a daily report repeats that day's own articles, so the list of daily articles leaves it out.
  const posts=evidence.posts.filter(item=>item.category!=='OTHER'&&item.category!=='DAILY_REPORT');
  if(posts.length)sections.push({key:'weekly-daily',title:'지난주 시장을 움직인 장면',intro:'MOTUS가 지난주 발행한 데일리 기사 제목으로 한 주를 되짚었다. 제목을 누르면 그날의 원인 분석과 증권가 해석을 볼 수 있다.',links:posts.map(item=>({label:item.title,url:item.url,meta:`${dayLabel(new Date(Date.parse(item.publishedAt)+9*3600000).toISOString().slice(0,10))} · ${item.category==='US_MARKET'?'미국증시':item.category==='KOREA_MARKET'?'국내증시':'AI 인텔리전스'}`}))});
  const sourceList:Array<[string,{label:string;url:string}]>=[...evidence.broker.map(item=>[item.url,{label:`${item.broker} ${item.title} (${koreanDateLabel(item.date)})`,url:item.url}] as [string,{label:string;url:string}]),['yahoo',{label:'Yahoo Finance 일별 종가 (지수·금리·환율·종목)',url:'https://finance.yahoo.com/markets/'}]];
  if(evidence.calendar.some(item=>!item.source))sourceList.push(['ff',{label:'Forex Factory 경제 캘린더',url:FF_CALENDAR_PAGE}]);
  if(evidence.calendar.some(item=>item.source==='BOK'))sourceList.push(['bok',BOK_MPC_SOURCE]);
  if(evidence.calendar.some(item=>item.source==='NYSE'))sourceList.push(['nyse',NYSE_CALENDAR_SOURCE]);
  if(evidence.calendar.some(item=>item.koreanTitle?.includes('만기')&&item.source==='KRX'))sourceList.push(['krx',KRX_DERIVATIVES_SOURCE]);
  if(evidence.calendar.some(item=>item.koreanTitle?.includes('정기변경')&&item.source==='KRX'))sourceList.push(['krx-rebalance',KOSPI200_REBALANCE_SOURCE]);
  if(evidence.calendar.some(item=>item.title==='KRX Holiday'&&item.source==='KRX'))sourceList.push(['krx-holiday',KRX_HOLIDAY_SOURCE]);
  if(earnings.length)sourceList.push(['nasdaq',{label:'Nasdaq 실적 발표 캘린더',url:NASDAQ_EARNINGS_PAGE}]);
  const sources=[...new Map(sourceList).values()];
  return {publicationId:`motus-weekly-${window.weekStart}`,weekStart:window.weekStart,weekEnd:window.weekEnd,title,subtitle,lead:leadParts.join(' '),sections,sources,readiness:reasons.length?'HOLD':'READY',reasons};
}
