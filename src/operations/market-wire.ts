/**
 * Korean news-wire market-close reports, used as core session commentary only when no broker morning brief
 * for the covered session has been published yet (the brief uploads often land after the morning run).
 * Only close reports published after the session's close and before the next morning are accepted, and a
 * report whose headline direction contradicts the verified index move is dropped.
 */
import type {AttentionAudit} from './market-attention.js';
import {NYSE_EARLY_CLOSES,newYorkOffsetHours} from './official-schedule.js';

export type WireRegion='US'|'KOREA';
export interface WireReport {publisher:string;title:string;url:string;publishedAt:string;sentence:string|null;feed:string}

export const WIRE_FEEDS:Array<{url:string;publisher:string}>=[
  {url:'https://www.yna.co.kr/rss/news.xml',publisher:'연합뉴스'},
  {url:'https://www.yna.co.kr/rss/market.xml',publisher:'연합뉴스'},
  {url:'https://news.einfomax.co.kr/rss/allArticle.xml',publisher:'연합인포맥스'},
  {url:'https://news.einfomax.co.kr/rss/S1N2.xml',publisher:'연합인포맥스'},
  {url:'https://www.newsis.com/RSS/economy.xml',publisher:'뉴시스'},
];
const UA='Mozilla/5.0 (compatible; MOTUS-MarketCollector/1.0; +https://motusnova.blogspot.com)';
const CAUSAL=/힘입|기대|우려|영향|때문|따른|따라|반영|부담|쇼크|실망|충격|투심|투자심리|미치면서|못 미치|하회|상회|웃돌|밑돌|에\s?(?:상승|하락|급등|급락|강세|약세|반등)|실적|FOMC|연준|금리|관세|지표|물가|고용|순매수|순매도|매수세|매도세/;
const UP=/상승|올라|오른|강세|반등|급등|상승세|뛰/;
const DOWN=/하락|내려|내린|약세|급락|반납|떨어|밀려|흔들/;

function decode(value:string):string {
  return value.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/<br\s*\/?>/gi,'\n').replace(/<[^>]+>/g,' ').replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&').replace(/[ \t]+/g,' ').trim();
}
const tag=(item:string,name:string)=>{const match=item.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`));return match?decode(match[1]!):''};

/** RFC 822 dates carry their zone; bare 'YYYY-MM-DD HH:MM:SS' dates (연합인포맥스) are Korean time. */
export function wireTime(value:string):number {
  const bare=value.trim().match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2})?)$/);
  return bare?Date.parse(`${bare[1]}T${bare[2]!.length===5?bare[2]+':00':bare[2]}+09:00`):Date.parse(value);
}

/**
 * Feed summaries are cut at a fixed length and end in a marker ('…', '..', '...'), e.g. 2026-11-30 연합뉴스
 * '…6% 이상 오르며 4..' (MOT-068). Such a fragment is not a quotable sentence, whatever its causal words.
 */
export function isTruncatedFragment(sentence:string):boolean {
  return /(?:\.{2,}|…|‥)\s*["'”’」』)\]]*\s*$/.test(sentence.trim());
}

/**
 * MO-34 (11/24·11/25): a bond close ('국고채 금리 혼조세…코스피 상승 속…', '[채권-마감] 금통위 대기 속 코스피 급락…')
 * names 코스피 in its headline, so the headline passed; its sentence ('국고채 금리가 25일 하락했다') became the cause of
 * a 6.16% KOSPI fall. A sentence about another market (bonds, rates, FX) never explains the Korea stock session.
 */
const OTHER_MARKET_SUBJECT=/국고채|국채|채권|회사채|금리(?:는|가|도)|원·달러|원-달러|달러-원|원달러|환율(?:은|이|도)|외환/;
const STOCK_SUBJECT=/코스피|코스닥|KOSPI|KOSDAQ|증시|주가|지수|증안펀드|주식시장|유가증권시장/;
/** A desk tag for another market ([채권-마감], [외환-마감]) or a first clause that leads with bonds/FX and not stocks. */
export function otherMarketHeadline(title:string):boolean {
  if(/^\s*\[(?:채권|외환|서환|달러|국채|뉴욕채권|뉴욕환시)/.test(title))return true;
  const head=title.split(/…|\.{3}/)[0]!;
  return /국고채|국채|채권|회사채|금리|환율|원·달러|원-달러|달러-원|외환/.test(head)&&!/코스피|코스닥|증시|KOSPI|KOSDAQ/.test(head);
}
export function otherMarketSentence(region:WireRegion,sentence:string):boolean {
  return region==='KOREA'&&OTHER_MARKET_SUBJECT.test(sentence)&&!STOCK_SUBJECT.test(sentence);
}
/** The first sentence of the summary that gives a reason for the move (pure index-level lines are skipped). */
/** A wire dateline and byline ('(서울=연합뉴스) 이지헌 기자 = '), which leads a paragraph, not a cause (MOT-103). */
export const WIRE_DATELINE=/^\([^)]*=[^)]*\)\s*(?:\S+\s+){0,2}(?:특파원|기자)\s*=\s*/;
export function causalSentence(description:string,region?:WireRegion):string|null {
  // MOT-103 review: the dateline also opens later paragraphs of a fetched article, so it is dropped from every sentence.
  const sentences=description.replace(/^\s*[[(][^\])]{0,40}[\])]\s*[^=]{0,30}=\s*/,'').split(/(?<=다\.)\s*|\n+/).map(item=>item.trim().replace(WIRE_DATELINE,'').trim()).filter(Boolean);
  for(const sentence of sentences){
    if(sentence.length<15||sentence.length>150)continue;
    const digits=(sentence.match(/\d/g)??[]).length/sentence.length;
    if(digits>0.12||/후속기사|무단 전재|저작권/.test(sentence)||isTruncatedFragment(sentence))continue;
    if(region&&otherMarketSentence(region,sentence))continue;
    if(CAUSAL.test(sentence))return sentence;
  }
  return null;
}

export function parseWireFeed(xml:string,feed:{url:string;publisher:string}):WireReport[] {
  return xml.split(/<item[\s>]/).slice(1).map(item=>{
    const title=tag(item,'title'),url=tag(item,'link'),published=wireTime(tag(item,'pubDate'));
    return {publisher:feed.publisher,title,url,publishedAt:Number.isFinite(published)?new Date(published).toISOString():'',sentence:causalSentence(tag(item,'description')),feed:feed.url};
  }).filter(item=>item.title&&/^https:\/\//.test(item.url)&&item.publishedAt);
}

const addDays=(date:string,days:number)=>new Date(Date.parse(date+'T00:00:00Z')+days*86400000).toISOString().slice(0,10);
/** U.S. daylight time runs from the second Sunday of March to the first Sunday of November. */
function usDaylight(date:string):boolean {
  const year=Number(date.slice(0,4)),sunday=(month:number,nth:number)=>{const first=new Date(Date.UTC(year,month,1)).getUTCDay();return new Date(Date.UTC(year,month,1+((7-first)%7)+(nth-1)*7)).toISOString().slice(0,10)};
  return date>=sunday(2,2)&&date<sunday(10,1);
}
/**
 * The U.S. regular close in UTC: 16:00 ET, or 13:00 ET on an NYSE early-close day (MO-43: on 11/27, the day after
 * Thanksgiving, the session closed at 13:00 ET and every close report landed before the 16:00 ET window opened).
 */
export function usCloseUtc(sessionDate:string):number {
  if(NYSE_EARLY_CLOSES.some(([date])=>date===sessionDate))return Date.parse(`${sessionDate}T13:00:00Z`)-newYorkOffsetHours(sessionDate)*3600000;
  return Date.parse(sessionDate+(usDaylight(sessionDate)?'T20:00:00Z':'T21:00:00Z'));
}
/** Close window in UTC: the U.S. close (16:00 ET, 13:00 ET on early-close days) to the next Korean noon; the Korea 15:30 KST close to Korean midnight (next-morning previews fall outside). */
export function wireWindow(region:WireRegion,sessionDate:string):[number,number] {
  return region==='US'?[usCloseUtc(sessionDate),Date.parse(addDays(sessionDate,1)+'T03:00:00Z')]:[Date.parse(sessionDate+'T06:30:00Z'),Date.parse(sessionDate+'T15:00:00Z')];
}

/** Close reports only: openings, intraday, flash, preview and question headlines are not explanations of the session. */
export function isCloseReport(region:WireRegion,title:string):boolean {
  // A desk tag for another market ([채권-마감], [외환-마감]) or a headline that leads with bonds/FX is that market's close.
  if(region==='KOREA'&&otherMarketHeadline(title))return false;
  if(/출발|개장|장중|오전|전망|주요공시|\[속보\]|1보|까\s*[?？]?$|[?？]/.test(title.replace(/\([^)]*\)\s*$/,'').trim()))return false;
  return region==='US'?/뉴욕증시|뉴욕 증시|미 증시|미국 증시/.test(title)&&!/코스피|코스닥|국내 증시|아시아/.test(title)&&/마감|하락|상승|혼조|일제히|급락|급등|↓|↑/.test(title):/코스피/.test(title)&&/마감|하락|상승|급락|급등|반납|↓|↑|내려|올라/.test(title)&&!/코스닥(?:만|은)/.test(title);
}

/** A headline that names only the opposite direction of the verified move is dropped. */
export function contradictsDirection(title:string,change:number|null):boolean {
  if(change===null||Math.abs(change)<0.005)return false;
  const head=title.replace(/\([^)]*\)/g,'');const up=UP.test(head)||/↑/.test(head),down=DOWN.test(head)||/↓/.test(head);
  return change>0?down&&!up:up&&!down;
}

/** Close reports of the session window that do not contradict the verified direction (one entry per URL). */
export function eligibleCloseReports(reports:WireReport[],region:WireRegion,sessionDate:string,change:number|null,now:number):WireReport[] {
  const [from,to]=wireWindow(region,sessionDate),end=Math.min(to,now);
  return [...new Map(reports.map(item=>[item.url,item])).values()].filter(item=>{const at=Date.parse(item.publishedAt);return at>=from&&at<=end&&isCloseReport(region,item.title)&&!contradictsDirection(item.title,change)});
}

/** The visible paragraphs of a news article page (scripts, styles and markup removed). */
export function articleText(html:string):string {
  const body=html.replace(/<(script|style|noscript|figure|figcaption)[\s\S]*?<\/\1>/gi,' ');
  const paragraphs=[...body.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)].map(match=>decode(match[1]!)).filter(text=>text.length>=15);
  return paragraphs.length?paragraphs.join('\n'):decode(body).slice(0,4000);
}

/**
 * Owner 2026-11-16 ("국내 시황 리포트가 없다는 건 말이 안 된다"): many wire close reports carry no summary in the feed
 * (연합뉴스 RSS has none), so a session with several close reports could still HOLD for want of a causal sentence.
 * For the latest eligible reports without a sentence, the article itself is read and its first causal sentence used.
 */
export async function fillSentencesFromArticles(reports:WireReport[],region:WireRegion,sessionDate:string,change:number|null,now:number,fetcher:typeof fetch,audit:AttentionAudit[],limit=4):Promise<void> {
  const missing=eligibleCloseReports(reports,region,sessionDate,change,now).filter(item=>!item.sentence).sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt)).slice(0,limit);
  await Promise.all(missing.map(async item=>{
    try{
      const response=await fetcher(item.url,{headers:{'user-agent':UA,accept:'text/html'},signal:AbortSignal.timeout(15000)});
      if(!response.ok)throw new Error('WIRE_ARTICLE_HTTP_'+response.status);
      const sentence=causalSentence(articleText(await response.text()),region);
      for(const report of reports)if(report.url===item.url)report.sentence=sentence;
    }catch(error){audit.push({sourceId:'wire:article:'+item.url.replace(/^https:\/\//,''),url:item.url,status:'FAILED',count:0,error:error instanceof Error&&/^WIRE_ARTICLE_HTTP_\d{3}$/.test(error.message)?error.message:'WIRE_ARTICLE_FETCH_FAILED'})}
  }));
}

/**
 * Why no close report was kept (MO-43: on 11/28 the wire left no audit row at all, so the HOLD had no visible cause).
 * Each parsed report (one per URL) is counted once, at the first check it fails: outside the session window
 * (or not yet published), not a close report, headline against the verified direction, or no causal sentence.
 */
export function wireMissSummary(reports:WireReport[],region:WireRegion,sessionDate:string,change:number|null,now:number):{parsed:number;outsideWindow:number;notCloseReport:number;oppositeDirection:number;noCause:number} {
  const [from,to]=wireWindow(region,sessionDate),end=Math.min(to,now),unique=[...new Map(reports.map(item=>[item.url,item])).values()];
  const summary={parsed:unique.length,outsideWindow:0,notCloseReport:0,oppositeDirection:0,noCause:0};
  for(const item of unique){
    const at=Date.parse(item.publishedAt);
    if(!(at>=from&&at<=end))summary.outsideWindow++;
    else if(!isCloseReport(region,item.title))summary.notCloseReport++;
    else if(contradictsDirection(item.title,change))summary.oppositeDirection++;
    else if(!item.sentence&&!CAUSAL.test(item.title))summary.noCause++;
  }
  return summary;
}

/** One close report per publisher, preferring a report with a causal summary sentence, then the latest. */
export function selectWireReports(reports:WireReport[],region:WireRegion,sessionDate:string,change:number|null,now:number):WireReport[] {
  const eligible=eligibleCloseReports(reports,region,sessionDate,change,now);
  const best=new Map<string,WireReport>();
  for(const item of eligible.sort((a,b)=>Number(Boolean(b.sentence))-Number(Boolean(a.sentence))||Date.parse(b.publishedAt)-Date.parse(a.publishedAt)))if(!best.has(item.publisher))best.set(item.publisher,item);
  return [...best.values()].filter(item=>item.sentence||CAUSAL.test(item.title)).slice(0,3);
}

async function fetchWireFeeds(fetcher:typeof fetch,audit:AttentionAudit[]):Promise<WireReport[]>{
  const all:WireReport[]=[];
  await Promise.all(WIRE_FEEDS.map(async feed=>{
    try{
      const response=await fetcher(feed.url,{headers:{'user-agent':UA,accept:'application/rss+xml, application/xml, text/xml'},signal:AbortSignal.timeout(15000)});
      if(!response.ok)throw new Error('WIRE_HTTP_'+response.status);
      all.push(...parseWireFeed(await response.text(),feed));
    }catch(error){audit.push({sourceId:'wire:'+feed.url.replace(/^https:\/\//,''),url:feed.url,status:'FAILED',count:0,error:error instanceof Error&&/^WIRE_HTTP_\d{3}$/.test(error.message)?error.message:'WIRE_FETCH_FAILED'})}
  }));
  return all;
}

export async function collectWireCloses(input:{region:WireRegion;sessionDate:string;change:number|null;fetcher:typeof fetch;now?:number}):Promise<{reports:WireReport[];events:WireReport[];audit:AttentionAudit[]}>{
  const audit:AttentionAudit[]=[];
  const all=await fetchWireFeeds(input.fetcher,audit);
  // Feed summaries are parsed once for both regions; a sentence about another market is read again from the article.
  for(const report of all)if(report.sentence&&otherMarketSentence(input.region,report.sentence))report.sentence=null;
  await fillSentencesFromArticles(all,input.region,input.sessionDate,input.change,input.now??Date.now(),input.fetcher,audit);
  const reports=selectWireReports(all,input.region,input.sessionDate,input.change,input.now??Date.now());
  for(const report of reports)audit.push({sourceId:'wire:report:'+report.url.replace(/^https:\/\//,''),url:report.url,status:'PASS',count:1,error:null});
  if(!reports.length){
    const miss=wireMissSummary(all,input.region,input.sessionDate,input.change,input.now??Date.now());
    audit.push({sourceId:`wire:none:${input.region}:${input.sessionDate}`,url:WIRE_FEEDS[0]!.url,status:'FAILED',count:miss.parsed,error:`WIRE_NO_CLOSE_REPORT parsed=${miss.parsed} outsideWindow=${miss.outsideWindow} notCloseReport=${miss.notCloseReport} oppositeDirection=${miss.oppositeDirection} noCause=${miss.noCause}`});
  }
  const events=input.region==='KOREA'?marketEventReports(all,input.sessionDate,input.now??Date.now()):[];
  for(const report of events)audit.push({sourceId:'wire:event:'+report.url.replace(/^https:\/\//,''),url:report.url,status:'PASS',count:1,error:null});
  return {reports,events,audit};
}

/**
 * MO-32 (#97 11/24·11/26·11/28): the Korea close article never named a sidecar or circuit breaker even on a -6% day,
 * while every top post put it in the title. A market-stabilisation measure is quoted only when a wire headline of the
 * session day (KST) itself reports it as triggered ('발동'); speculation ('가능성', '우려', '임박', questions) is not a fact.
 * One report per measure (매도/매수 사이드카, 서킷브레이커 × 코스피/코스닥), the earliest first.
 */
export const MARKET_EVENT=/사이드카|서킷\s?브레이커/;
/** #169 review: '뉴욕증시 서킷브레이커 발동' names 증시 too; a foreign market's measure is never a Korean intraday event. */
const FOREIGN_MARKET=/뉴욕|미국|美|나스닥|다우|S&P|유럽|일본|닛케이|중국|홍콩|대만/;
export function marketEventReports(reports:WireReport[],sessionDate:string,now:number):WireReport[]{
  const from=Date.parse(sessionDate+'T00:00:00+09:00'),to=Math.min(from+86400000,now);
  const byKey=new Map<string,WireReport>();
  const ordered=[...new Map(reports.map(item=>[item.url,item])).values()].filter(item=>{
    const at=Date.parse(item.publishedAt);
    return at>=from&&at<=to&&MARKET_EVENT.test(item.title)&&/발동/.test(item.title)&&!/가능|우려|임박|전망|[?？]/.test(item.title)&&(/코스피|코스닥|유가증권/.test(item.title)||(/증시/.test(item.title)&&!FOREIGN_MARKET.test(item.title)));
  }).sort((a,b)=>Date.parse(a.publishedAt)-Date.parse(b.publishedAt));
  for(const item of ordered){
    const kind=/서킷\s?브레이커/.test(item.title)?'cb':/매수\s?사이드카/.test(item.title)?'buy':/매도\s?사이드카/.test(item.title)?'sell':'sidecar';
    const market=/코스닥/.test(item.title)&&!/코스피/.test(item.title)?'kosdaq':/코스피|유가증권/.test(item.title)&&!/코스닥/.test(item.title)?'kospi':'both';
    if(!byKey.has(kind+':'+market))byKey.set(kind+':'+market,item);
  }
  return [...byKey.values()].slice(0,2);
}

/** Market-event headlines only, for runs where a broker brief already explains the session (no close-report fallback). Never throws. */
export async function collectWireEvents(input:{sessionDate:string;fetcher:typeof fetch;now?:number}):Promise<{events:WireReport[];audit:AttentionAudit[]}>{
  const audit:AttentionAudit[]=[];
  try{
    const events=marketEventReports(await fetchWireFeeds(input.fetcher,audit),input.sessionDate,input.now??Date.now());
    for(const report of events)audit.push({sourceId:'wire:event:'+report.url.replace(/^https:\/\//,''),url:report.url,status:'PASS',count:1,error:null});
    return {events,audit};
  }catch{return {events:[],audit}}
}
