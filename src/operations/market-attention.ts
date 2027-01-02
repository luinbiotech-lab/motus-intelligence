/**
 * Search-ranking and market-attention signals used to choose what the article leads with.
 * - Korea: Naver Pay Securities "검색 상위" (most-searched stocks) ranking. Prices for the covered session are
 *   read from each stock's own daily price history, never from the live quote shown next to the ranking.
 * - U.S.: Yahoo Finance trending tickers (what investors are looking up) plus large-cap most-active stocks and
 *   SPDR sector ETFs, each with the change for the covered session computed from daily closes.
 */
/**
 * `basis` says what `close`/`changePct` are (Luin DISAGREE 2026-12-02, MOT-060): KRX_REGULAR_CLOSE is the exchange's
 * 15:30 regular-session close read after the session closed; INTEGRATED_DAILY is Naver's daily row, which keeps moving
 * with Nextrade after-hours trades and is only a figure at `observedAt`. Units built before this field have no basis.
 */
export interface KoreaSearchStock {rank:number;name:string;code:string;close:number;changePct:number;date:string;url:string;basis?:'KRX_REGULAR_CLOSE'|'INTEGRATED_DAILY';exchange?:'KRX'|'KRX+NXT';observedAt?:string;sourceName?:string;nxtPrice?:number|null}
export interface USAttentionStock {symbol:string;name:string;koreanName:string|null;changePct:number;close:number;date:string;trendingRank:number|null;mostActiveRank:number|null;marketCap:number|null;bigMover?:boolean;inNews?:boolean}
export interface SectorMove {symbol:string;label:string;changePct:number;date:string}
export interface AttentionAudit {sourceId:string;url:string;status:'PASS'|'FAILED';count:number;error:string|null;/** MO-113: per-symbol daily bars behind each printed change, so two runs' numbers for one session can be compared. */bars?:string[]}

const UA='Mozilla/5.0 (compatible; MOTUS-MarketCollector/1.0; +https://motusnova.blogspot.com)';
export const NAVER_SEARCH_TOP='https://m.stock.naver.com/api/stocks/searchTop/all?page=1&pageSize=20';
export const naverStockPriceUrl=(code:string)=>`https://m.stock.naver.com/api/stock/${code}/price?pageSize=5&page=1`;
export const YAHOO_TRENDING='https://query1.finance.yahoo.com/v1/finance/trending/US?count=20';
export const YAHOO_MOST_ACTIVE='https://query1.finance.yahoo.com/v1/finance/screener/predefined/saved?scrIds=most_actives&count=25';
export const yahooSparkUrl=(symbols:string[])=>`https://query1.finance.yahoo.com/v7/finance/spark?symbols=${symbols.map(encodeURIComponent).join(',')}&range=5d&interval=1d`;

export const SECTOR_ETFS:Record<string,string>={XLK:'기술',XLC:'커뮤니케이션',XLY:'경기소비재',XLF:'금융',XLV:'헬스케어',XLI:'산업재',XLE:'에너지',XLB:'소재',XLP:'필수소비재',XLU:'유틸리티',XLRE:'부동산'};
export const US_KOREAN_NAMES:Record<string,string>={AAPL:'애플',MSFT:'마이크로소프트',NVDA:'엔비디아',GOOGL:'알파벳',GOOG:'알파벳',AMZN:'아마존',META:'메타',TSLA:'테슬라',AVGO:'브로드컴',ORCL:'오라클',AMD:'AMD',INTC:'인텔',NFLX:'넷플릭스',CRM:'세일즈포스',ADBE:'어도비',QCOM:'퀄컴',MU:'마이크론',TSM:'TSMC',ASML:'ASML',PLTR:'팔란티어',NOW:'서비스나우',IBM:'IBM',APP:'앱러빈',LULU:'룰루레몬',CSCO:'시스코',UBER:'우버',SHOP:'쇼피파이',PYPL:'페이팔',V:'비자',MA:'마스터카드',JPM:'JP모건',GS:'골드만삭스',MS:'모건스탠리',BAC:'뱅크오브아메리카',WFC:'웰스파고',C:'씨티그룹',BRK_B:'버크셔해서웨이',LLY:'일라이릴리',NVO:'노보노디스크',UNH:'유나이티드헬스',JNJ:'존슨앤드존슨',PFE:'화이자',MRK:'머크',ABBV:'애브비',XOM:'엑슨모빌',CVX:'셰브론',BA:'보잉',CAT:'캐터필러',GE:'GE에어로스페이스',F:'포드',GM:'GM',WMT:'월마트',COST:'코스트코',HD:'홈디포',KO:'코카콜라',PEP:'펩시코',MCD:'맥도날드',SBUX:'스타벅스',NKE:'나이키',DIS:'디즈니',T:'AT&T',VZ:'버라이즌',MRVL:'마벨테크놀로지',ARM:'Arm',SMCI:'슈퍼마이크로',DELL:'델',COIN:'코인베이스',MSTR:'스트래티지',RIVN:'리비안',LCID:'루시드',SNOW:'스노우플레이크',PANW:'팔로알토네트웍스',CRWD:'크라우드스트라이크',FTNT:'포티넷',ANET:'아리스타네트웍스',LITE:'루멘텀',SOFI:'소파이',HOOD:'로빈후드',SPCX:'스페이스X',SPOT:'스포티파이',ABNB:'에어비앤비',BABA:'알리바바',PDD:'PDD',NIO:'니오',SNDK:'샌디스크',RDDT:'레딧',WDC:'웨스턴디지털',STX:'씨게이트',CMG:'치폴레',UPS:'UPS',ENPH:'엔페이즈',ACN:'액센추어',FDX:'페덱스'};

async function json<T>(fetcher:typeof fetch,url:string):Promise<T>{
  const response=await fetcher(url,{headers:{'user-agent':UA,accept:'application/json'},signal:AbortSignal.timeout(15000)});
  if(!response.ok)throw new Error('ATTENTION_HTTP_'+response.status);
  return await response.json() as T;
}
const errorCode=(error:unknown)=>error instanceof Error&&/^ATTENTION_HTTP_\d{3}$/.test(error.message)?error.message:'ATTENTION_FETCH_FAILED';
/** Missing, null or blank provider fields are not numbers (Number('') would silently become 0). */
const num=(value:unknown)=>value===null||value===undefined||String(value).trim()===''?Number.NaN:Number(String(value).replace(/,/g,''));

/**
 * MOT-060 round 4 (2026-12-02 21:40 KST, CORRECTS round 3): Naver's realtime top-level price is NOT the KRX regular close
 * after 16:00 (Samsung showed 192,000 at 21:22 while the wire close was 195,500). Yahoo Finance's daily row for
 * '<code>.KS'/'.KQ' matched the wire closes on 12/1 (193,200 · 1,260,000, Yonhap) and 12/2 (195,500 · 1,291,000 ·
 * 995,000 · 48,700 · 273,500, Etoday/Wikitree). The change is computed from that row and the previous daily row.
 */
export const yahooKrxDailyUrl=(symbol:string)=>`https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?range=5d&interval=1d`;
interface YahooDaily {chart?:{result?:Array<{meta?:{exchangeTimezoneName?:string;regularMarketPrice?:number;regularMarketTime?:number};timestamp?:number[];indicators?:{quote?:Array<{close?:Array<number|null>}>}}>}}
export function krxRegularClose(body:YahooDaily,sessionDate:string):{close:number;changePct:number}|null{
  const result=body.chart?.result?.[0];if(!result||result.meta?.exchangeTimezoneName!=='Asia/Seoul')return null;
  const dates=(result.timestamp??[]).map(value=>nyDate(value,'Asia/Seoul')),closes=result.indicators?.quote?.[0]?.close??[];
  const at=dates.indexOf(sessionDate);
  // Yahoo can leave the latest daily row empty for a while; the quote price counts only when its time is the covered
  // date at or after the 15:30 KST close (the rule korea-official.ts uses for the indexes).
  const rmt=result.meta?.regularMarketTime,afterClose=typeof rmt==='number'&&nyDate(rmt,'Asia/Seoul')===sessionDate&&(rmt+9*3600)%86400>=15.5*3600;
  const rowClose=at>=0?closes[at]:null,close=typeof rowClose==='number'?rowClose:afterClose?result.meta?.regularMarketPrice??null:null;
  const prevIndex=at>=0?at-1:dates.filter(date=>date<sessionDate).length-1,prev=prevIndex>=0?closes[prevIndex]:null;
  if(typeof close!=='number'||!(close>0)||typeof prev!=='number'||!(prev>0))return null;
  const changePct=Math.round((close/prev-1)*10000)/100;
  return Math.abs(changePct)<=30.5?{close,changePct}:null;
}
const kstStamp=(date:Date)=>new Date(date.getTime()+9*3600e3).toISOString().replace(/\.\d{3}Z$/,'+09:00');

/**
 * Most-searched Korean stocks, each priced on the covered session. The KRX regular close is used when it can be proven
 * from Yahoo's daily row (MOT-060 round 4); otherwise the stock's own Naver daily row is used and marked INTEGRATED_DAILY with the time it was read.
 */
export async function collectKoreaSearchTop(sessionDate:string,fetcher:typeof fetch=fetch,limit=6,now:()=>Date=()=>new Date()):Promise<{stocks:KoreaSearchStock[];audit:AttentionAudit[]}>{
  const audit:AttentionAudit[]=[],stocks:KoreaSearchStock[]=[];
  try{
    const body=await json<{stocks?:Array<{stockName?:string;itemCode?:string;stockEndType?:string}>}>(fetcher,NAVER_SEARCH_TOP);
    const ranked=(body.stocks??[]).filter(item=>item.stockEndType==='stock'&&item.itemCode&&item.stockName&&!/우$|우B$|ETF|ETN|레버리지|인버스/.test(item.stockName));
    audit.push({sourceId:'naver:search-top',url:NAVER_SEARCH_TOP,status:'PASS',count:ranked.length,error:null});
    for(const [index,item] of ranked.slice(0,limit+2).entries()){
      if(stocks.length>=limit)break;
      let proven=false;
      for(const symbol of [`${item.itemCode}.KS`,`${item.itemCode}.KQ`]){
        const yahoo=yahooKrxDailyUrl(symbol);
        try{
          const krx=krxRegularClose(await json<YahooDaily>(fetcher,yahoo),sessionDate);if(!krx)continue;
          stocks.push({rank:index+1,name:item.stockName!,code:item.itemCode!,close:krx.close,changePct:krx.changePct,date:sessionDate,url:yahoo,basis:'KRX_REGULAR_CLOSE',exchange:'KRX',observedAt:kstStamp(now()),sourceName:'야후 파이낸스 일별 종가(한국거래소 정규장)'});
          audit.push({sourceId:'yahoo:krx-close:'+symbol,url:yahoo,status:'PASS',count:1,error:null});proven=true;break;
        }catch{/* the other suffix or the daily row below */}
      }
      if(proven)continue;
      audit.push({sourceId:'yahoo:krx-close:'+item.itemCode,url:yahooKrxDailyUrl(item.itemCode+'.KS'),status:'FAILED',count:0,error:'KRX_CLOSE_NOT_PROVEN'});
      const url=naverStockPriceUrl(item.itemCode!);
      try{
        const rows=await json<Array<{localTradedAt?:string;closePrice?:string;fluctuationsRatio?:string}>>(fetcher,url);
        const row=rows.find(entry=>entry.localTradedAt===sessionDate),close=num(row?.closePrice),change=num(row?.fluctuationsRatio);
        if(!row||!Number.isFinite(close)||close<=0||!Number.isFinite(change))throw new Error('ATTENTION_SESSION_ROW_MISSING');
        stocks.push({rank:index+1,name:item.stockName!,code:item.itemCode!,close,changePct:change,date:sessionDate,url,basis:'INTEGRATED_DAILY',exchange:'KRX+NXT',observedAt:kstStamp(now()),sourceName:'네이버페이 증권 일별 시세(넥스트레이드 포함)'});
        audit.push({sourceId:'naver:stock-price:'+item.itemCode,url,status:'PASS',count:1,error:null});
      }catch(error){audit.push({sourceId:'naver:stock-price:'+item.itemCode,url,status:'FAILED',count:0,error:error instanceof Error&&error.message==='ATTENTION_SESSION_ROW_MISSING'?error.message:errorCode(error)})}
    }
  }catch(error){audit.push({sourceId:'naver:search-top',url:NAVER_SEARCH_TOP,status:'FAILED',count:0,error:errorCode(error)})}
  return {stocks,audit};
}

/** The large caps the weekly article tracks (moved here from weekly-review so the daily Korea article can use them). */
export const KOREA_LARGE_CAPS:Record<string,string>={'005930.KS':'삼성전자','000660.KS':'SK하이닉스','373220.KS':'LG에너지솔루션','207940.KS':'삼성바이오로직스','005380.KS':'현대차','000270.KS':'기아','012450.KS':'한화에어로스페이스','105560.KS':'KB금융','035420.KS':'NAVER','329180.KS':'HD현대중공업','068270.KS':'셀트리온','034020.KS':'두산에너빌리티'};
/**
 * 12/22 length review (556 Korean characters vs ~1,500-2,000 in the top posts): the large caps' session, as facts. Only a
 * close proven as the KRX regular close from Yahoo's daily row is kept (MOT-060 round 4); a stock without one is left out.
 */
export async function collectKoreaLargeCaps(sessionDate:string,fetcher:typeof fetch=fetch,now:()=>Date=()=>new Date()):Promise<{stocks:KoreaSearchStock[];audit:AttentionAudit[]}>{
  const audit:AttentionAudit[]=[],stocks:KoreaSearchStock[]=[];
  let limited=0;
  for(const [index,[symbol,name]] of Object.entries(KOREA_LARGE_CAPS).entries()){
    const url=yahooKrxDailyUrl(symbol);
    // Review 50b91e1/54cf786: two 429s or timeouts in a row stop the loop so a slow or rate-limited Yahoo does not hold the 17:10 run.
    if(limited>=2){audit.push({sourceId:'yahoo:krx-largecap:'+symbol,url,status:'FAILED',count:0,error:'SKIPPED_AFTER_429_OR_TIMEOUT'});continue}
    try{
      const krx=krxRegularClose(await json<YahooDaily>(fetcher,url),sessionDate);
      if(!krx){audit.push({sourceId:'yahoo:krx-largecap:'+symbol,url,status:'FAILED',count:0,error:'KRX_CLOSE_NOT_PROVEN'});continue}
      stocks.push({rank:index+1,name,code:symbol.replace(/\.K[SQ]$/,''),close:krx.close,changePct:krx.changePct,date:sessionDate,url,basis:'KRX_REGULAR_CLOSE',exchange:'KRX',observedAt:kstStamp(now()),sourceName:'야후 파이낸스 일별 종가(한국거래소 정규장)'});
      audit.push({sourceId:'yahoo:krx-largecap:'+symbol,url,status:'PASS',count:1,error:null});
      limited=0;
    }catch(error){const code=errorCode(error),timedOut=error instanceof Error&&/TimeoutError|aborted/i.test(`${error.name} ${error.message}`);limited=code==='ATTENTION_HTTP_429'||timedOut?limited+1:0;audit.push({sourceId:'yahoo:krx-largecap:'+symbol,url,status:'FAILED',count:0,error:code})}
  }
  return {stocks,audit};
}

export const naverIndexPriceUrl=(index:'KOSPI'|'KOSDAQ')=>`https://m.stock.naver.com/api/index/${index}/price?pageSize=3&page=1`;
/** Open, high, low and close of each index on `sessionDate`, with the previous session's change (for '하락 전환'). */
export async function collectKoreaIndexSessions(sessionDate:string,fetcher:typeof fetch=fetch):Promise<{rows:import('../intelligence/daily-masters.js').IndexSessionRecord[];audit:AttentionAudit[]}>{
  const rows:import('../intelligence/daily-masters.js').IndexSessionRecord[]=[],audit:AttentionAudit[]=[];
  for(const index of ['KOSPI','KOSDAQ'] as const){
    const url=naverIndexPriceUrl(index);
    try{
      const list=await json<Array<{localTradedAt?:string;closePrice?:string;openPrice?:string;highPrice?:string;lowPrice?:string;fluctuationsRatio?:string}>>(fetcher,url);
      const at=list.findIndex(row=>row.localTradedAt===sessionDate),row=list[at],prev=at>=0?list[at+1]:undefined;
      const [open,high,low,close,change]=[row?.openPrice,row?.highPrice,row?.lowPrice,row?.closePrice,row?.fluctuationsRatio].map(num);
      if(!row||![open,high,low,close,change].every(Number.isFinite)||!(high!>=close!&&low!<=close!&&low!>0))throw new Error('ATTENTION_SESSION_ROW_MISSING');
      const prevChange=num(prev?.fluctuationsRatio),prevClose=num(prev?.closePrice);
      rows.push({index,tradeDate:sessionDate,open:open!,high:high!,low:low!,close:close!,changePct:change!,prevChangePct:Number.isFinite(prevChange)?prevChange:null,prevClose:Number.isFinite(prevClose)&&prevClose>0&&String(prev?.localTradedAt??'')<sessionDate&&/^\d{4}-\d{2}-\d{2}$/.test(String(prev?.localTradedAt??''))?prevClose:null,source:{name:`네이버페이 증권 ${index==='KOSPI'?'코스피':'코스닥'} 일별 시세`,url}});
      audit.push({sourceId:'naver:index-day:'+index,url,status:'PASS',count:1,error:null});
    }catch(error){audit.push({sourceId:'naver:index-day:'+index,url,status:'FAILED',count:0,error:error instanceof Error&&error.message==='ATTENTION_SESSION_ROW_MISSING'?error.message:errorCode(error)})}
  }
  return {rows,audit};
}

interface SparkResponse {spark?:{result?:Array<{symbol:string;response?:Array<{meta?:{shortName?:string;longName?:string;instrumentType?:string;exchangeTimezoneName?:string;regularMarketPrice?:number;regularMarketTime?:number};timestamp?:number[];indicators?:{quote?:Array<{close?:Array<number|null>}>}}>}>}}
function nyDate(seconds:number,zone='America/New_York'){return new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(seconds*1000))}

/** `instrumentType` is Yahoo's own class for the symbol (EQUITY, ETF, MUTUALFUND, …); null when Yahoo did not say. */
export interface SessionChange {name:string;close:number;changePct:number;instrumentType:string|null;/** MO-113: the bar the change is measured against, and where the close came from. */previousDate?:string;previousClose?:number;closeSource?:'bar'|'regular-market'}
/** Session change for each symbol from daily closes: the bar dated `sessionDate` against the bar before it. */
export async function sessionChanges(symbols:string[],sessionDate:string,fetcher:typeof fetch=fetch,fetched:string[]=[]):Promise<Map<string,SessionChange>>{
  const result=new Map<string,SessionChange>();
  for(let i=0;i<symbols.length;i+=20){
    const url=yahooSparkUrl(symbols.slice(i,i+20));const body=await json<SparkResponse>(fetcher,url);fetched.push(url);
    for(const item of body.spark?.result??[]){
      const response=item.response?.[0],stamps=response?.timestamp??[],closes=response?.indicators?.quote?.[0]?.close??[],zone=response?.meta?.exchangeTimezoneName??'America/New_York';
      const index=stamps.findIndex(stamp=>nyDate(stamp,zone)===sessionDate),previous=index>0?closes[index-1]:null;
      // Right after a session (and over the weekend) the daily bar's close can still be null; the regular-market price
      // stamped at or after that session's 16:00 close on the same New York date is the official close.
      const meta=response?.meta,closedAt=meta?.regularMarketTime,afterClose=typeof closedAt==='number'&&nyDate(closedAt,zone)===sessionDate&&Number(new Intl.DateTimeFormat('en-US',{timeZone:zone,hour:'numeric',hourCycle:'h23'}).format(new Date(closedAt*1000)))>=16;
      const close=index>0?(typeof closes[index]==='number'?closes[index]:afterClose&&typeof meta?.regularMarketPrice==='number'?meta.regularMarketPrice:null):null;
      if(typeof close!=='number'||typeof previous!=='number'||!(close>0)||!(previous>0))continue;
      result.set(item.symbol,{name:response?.meta?.shortName??response?.meta?.longName??item.symbol,close,changePct:(close-previous)/previous*100,instrumentType:response?.meta?.instrumentType??null,previousDate:nyDate(stamps[index-1]!,zone),previousClose:previous,closeSource:typeof closes[index]==='number'?'bar':'regular-market'});
    }
  }
  return result;
}

export async function collectUSAttention(sessionDate:string,fetcher:typeof fetch=fetch):Promise<{stocks:USAttentionStock[];sectors:SectorMove[];audit:AttentionAudit[];stockUrls:string[];sectorUrls:string[]}>{
  const audit:AttentionAudit[]=[];let trending:string[]=[],active:Array<{symbol:string;marketCap:number|null}>=[];
  try{const body=await json<{finance?:{result?:Array<{quotes?:Array<{symbol?:string}>}>}}>(fetcher,YAHOO_TRENDING);trending=(body.finance?.result?.[0]?.quotes??[]).map(item=>item.symbol??'').filter(symbol=>/^[A-Z][A-Z.\-]{0,5}$/.test(symbol));audit.push({sourceId:'yahoo:trending',url:YAHOO_TRENDING,status:'PASS',count:trending.length,error:null})}
  catch(error){audit.push({sourceId:'yahoo:trending',url:YAHOO_TRENDING,status:'FAILED',count:0,error:errorCode(error)})}
  try{const body=await json<{finance?:{result?:Array<{quotes?:Array<{symbol?:string;marketCap?:number;quoteType?:string}>}>}}>(fetcher,YAHOO_MOST_ACTIVE);active=(body.finance?.result?.[0]?.quotes??[]).filter(item=>item.quoteType==='EQUITY'&&item.symbol).map(item=>({symbol:item.symbol!,marketCap:typeof item.marketCap==='number'?item.marketCap:null}));audit.push({sourceId:'yahoo:most-active',url:YAHOO_MOST_ACTIVE,status:'PASS',count:active.length,error:null})}
  catch(error){audit.push({sourceId:'yahoo:most-active',url:YAHOO_MOST_ACTIVE,status:'FAILED',count:0,error:errorCode(error)})}
  // Collapse share classes (GOOG/GOOGL) so one company is not counted twice.
  const dedupe=(symbols:string[])=>{const seen=new Set<string>();return symbols.filter(symbol=>{const key=US_KOREAN_NAMES[symbol]??symbol;if(seen.has(key))return false;seen.add(key);return true})};
  const largeActive=active.filter(item=>(item.marketCap??0)>=20e9).map(item=>item.symbol);
  const symbols=dedupe([...trending.slice(0,12),...largeActive.slice(0,10)]),sectorSymbols=Object.keys(SECTOR_ETFS);
  let changes=new Map<string,SessionChange>(),sectorChanges=new Map<string,SessionChange>();
  const stockUrls:string[]=[],sectorUrls:string[]=[];
  try{if(symbols.length)changes=await sessionChanges(symbols,sessionDate,fetcher,stockUrls);for(const url of stockUrls)audit.push({sourceId:'yahoo:spark:stocks',url,status:'PASS',count:changes.size,error:null})}
  catch(error){audit.push({sourceId:'yahoo:spark:stocks',url:symbols.length?yahooSparkUrl(symbols.slice(0,20)):YAHOO_TRENDING,status:'FAILED',count:0,error:errorCode(error)})}
  try{sectorChanges=await sessionChanges(sectorSymbols,sessionDate,fetcher,sectorUrls);for(const url of sectorUrls)audit.push({sourceId:'yahoo:spark:sectors',url,status:'PASS',count:sectorChanges.size,error:null})}
  catch(error){audit.push({sourceId:'yahoo:spark:sectors',url:yahooSparkUrl(sectorSymbols),status:'FAILED',count:0,error:errorCode(error)})}
  // Trending symbols can be mutual funds or ETFs (MOT-094: FSELX's NAV fell 13.31% on its capital-gain distribution date and
  // was printed as a stock's '급락'). Only symbols Yahoo itself classes as EQUITY are stocks; an unstated class is excluded.
  const notEquity=symbols.flatMap(symbol=>{const change=changes.get(symbol);return change&&change.instrumentType!=='EQUITY'?[`${symbol}=${change.instrumentType??'UNKNOWN'}`]:[]});
  // Review 0b6bcc1: if Yahoo stops stating the class for every symbol, the stock list empties every day with no alarm.
  const typed=[...changes.values()].filter(change=>change.instrumentType);
  if(changes.size>=3&&!typed.length)audit.push({sourceId:'yahoo:spark:instrument-type',url:stockUrls[0]??YAHOO_TRENDING,status:'FAILED',count:0,error:'YAHOO_INSTRUMENT_TYPE_MISSING'});
  if(notEquity.length)audit.push({sourceId:'yahoo:trending:excluded-non-equity:'+notEquity.join(','),url:stockUrls[0]??YAHOO_TRENDING,status:'PASS',count:notEquity.length,error:null});
  const stocks:USAttentionStock[]=symbols.flatMap(symbol=>{const change=changes.get(symbol);if(!change||change.instrumentType!=='EQUITY')return [];const trendingIndex=trending.indexOf(symbol),activeIndex=largeActive.indexOf(symbol),cap=active.find(item=>item.symbol===symbol)?.marketCap??null;return [{symbol,name:change.name.replace(/,? Inc\.?$|,? Corporation$|,? Corp\.?$|,? Inc$/,'').trim(),koreanName:US_KOREAN_NAMES[symbol]??null,changePct:change.changePct,close:change.close,date:sessionDate,trendingRank:trendingIndex>=0?trendingIndex+1:null,mostActiveRank:activeIndex>=0?activeIndex+1:null,marketCap:cap}]});
  const sectors:SectorMove[]=sectorSymbols.flatMap(symbol=>{const change=sectorChanges.get(symbol);return change?[{symbol,label:SECTOR_ETFS[symbol]!,changePct:change.changePct,date:sessionDate}]:[]}).sort((a,b)=>b.changePct-a.changePct);
  return {stocks,sectors,audit,stockUrls,sectorUrls};
}

export function signedPct(value:number):string {return `${value>0?'+':value<0?'-':''}${Math.abs(value).toFixed(2)}%`}
export function absPct(value:number):string {return `${Math.abs(value).toFixed(2)}%`}
export function moveWord(value:number):string {const size=Math.abs(value);if(size<0.005)return '보합';if(value>0)return size>=5?'급등':'상승';return size>=5?'급락':'하락'}
export function displayName(stock:USAttentionStock):string {return stock.koreanName??stock.name}

/**
 * MO-113: one line per symbol — session bar, the bar it is compared with, and the change — e.g.
 * 'AMD 2026-12-23 487.62(bar) / 2026-12-22 504.95 = -3.43%'. Observation only: nothing printed changes.
 */
export function sparkBarEvidence(changes:Map<string,SessionChange>,sessionDate:string):string[] {
  return [...changes.entries()].map(([symbol,change])=>`${symbol} ${sessionDate} ${change.close.toFixed(2)}(${change.closeSource??'bar'}) / ${change.previousDate??'?'} ${typeof change.previousClose==='number'?change.previousClose.toFixed(2):'?'} = ${signedPct(change.changePct)}`);
}
export const AI_BELLWETHERS=['NVDA','MSFT','GOOGL','AMZN','META','AVGO','AMD','TSM','ORCL','PLTR'];
/** Latest completed U.S. session close-to-close change for AI bellwethers (the session is taken from the data itself). */
/** The largest U.S. companies: a big move in one of them is market news whether or not it trends. */
export const US_MEGACAPS=[...AI_BELLWETHERS.filter(symbol=>symbol!=='PLTR'),'AAPL','TSLA'];
export async function collectAIBellwethers(candidateSessions:string[],fetcher:typeof fetch=fetch,symbols:string[]=AI_BELLWETHERS):Promise<{stocks:USAttentionStock[];sessionDate:string|null;audit:AttentionAudit[];urls:string[]}>{
  const AI_BELLWETHERS_LIST=symbols;
  const audit:AttentionAudit[]=[],urls:string[]=[];
  for(const sessionDate of candidateSessions){
    try{
      const fetched:string[]=[];const changes=await sessionChanges(AI_BELLWETHERS_LIST,sessionDate,fetcher,fetched);
      if(changes.size<AI_BELLWETHERS_LIST.length-2)continue;
      const bars=sparkBarEvidence(changes,sessionDate);
      fetched.forEach((url,i)=>{audit.push({sourceId:'yahoo:spark:ai-bellwethers',url,status:'PASS',count:changes.size,error:null,...(i===0&&bars.length?{bars}:{})});urls.push(url)});
      return {stocks:AI_BELLWETHERS_LIST.flatMap(symbol=>{const change=changes.get(symbol);return change?[{symbol,name:change.name,koreanName:US_KOREAN_NAMES[symbol]??null,changePct:change.changePct,close:change.close,date:sessionDate,trendingRank:null,mostActiveRank:null,marketCap:null}]:[]}),sessionDate,audit,urls};
    }catch(error){audit.push({sourceId:'yahoo:spark:ai-bellwethers',url:yahooSparkUrl(AI_BELLWETHERS_LIST),status:'FAILED',count:0,error:errorCode(error)});break}
  }
  return {stocks:[],sessionDate:null,audit,urls};
}
