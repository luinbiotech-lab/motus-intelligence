/**
 * MO-73 (luin-intelligence-os backlog, 12/11; Luchio 12/22 'other sites: keep the sentences that are needed', 12/27
 * '벤치마킹에 따라 변경해'): the Korea evening close states how many stocks rose and fell.
 *
 * Benchmark (naver blog search '코스피 마감', ops-data traffic 12/03~12/17):
 * - on days the index and the tally disagreed the top posts put it in the title: #1 '코스피 마감, 지수는 올랐는데 내린
 *   종목 378개 (12/10)', #5 '1.71% 올랐는데 380종목은 내렸다, 왜?', #3 '지수는 웃었는데 562개 종목은 울었다' (12/16);
 * - they give KOSDAQ too (12/9 #3: a 코스피·코스닥 상승 종목·하락 종목 table);
 * - on same-direction days they still say so ('지수 방향과 종목 수 방향이 같았습니다. 오른 종목이 411개, 내린 종목이 323개').
 *
 * Source: Naver Pay 증권 index integration (the same Naver API family the Korea close already reads). upDownStockInfo
 * is used only when dealTrendInfo.bizdate is the session date and the counts look like a whole-market tally; otherwise
 * the row is NOT_USED and nothing is printed, so this optional line can never hold the article.
 */
export type BreadthMarket='KOSPI'|'KOSDAQ';
export const KOREA_BREADTH_SOURCES:Record<BreadthMarket,{label:string;url:string}>={
  KOSPI:{label:'네이버페이 증권 코스피 등락 종목 수',url:'https://m.stock.naver.com/api/index/KOSPI/integration'},
  KOSDAQ:{label:'네이버페이 증권 코스닥 등락 종목 수',url:'https://m.stock.naver.com/api/index/KOSDAQ/integration'}
};
/** Kept for callers that name the KOSPI source directly. */
export const KOREA_BREADTH_SOURCE=KOREA_BREADTH_SOURCES.KOSPI;

export interface MarketBreadth {market:BreadthMarket;date:string;rise:number;fall:number;steady:number;upper:number;lower:number}
export interface MarketBreadthResult {status:'PASS'|'NOT_USED';breadth:MarketBreadth|null;recordCount:number;error:string|null}
export type IndexDirection='UP'|'DOWN'|'FLAT'|null;

/** KOSPI lists roughly 950 issues, KOSDAQ roughly 1,750; a tally far outside this is a partial or wrong payload. */
const TOTAL_RANGE:Record<BreadthMarket,[number,number]>={KOSPI:[500,1500],KOSDAQ:[1000,2500]};
/** A title is changed only when the gap is plain to a reader (12/24: 490 vs 368), not on a near tie. */
export const TITLE_GAP_MIN=50;

function count(value:unknown):number|null {
  if(typeof value==='number')return Number.isInteger(value)&&value>=0?value:null;
  if(typeof value!=='string'||!/^\d{1,3}(?:,\d{3})*$|^\d+$/.test(value.trim()))return null;
  return Number(value.replace(/,/g,''));
}

export function parseMarketBreadth(payload:unknown,date:string,market:BreadthMarket='KOSPI'):MarketBreadthResult {
  const notUsed=(error:string):MarketBreadthResult=>({status:'NOT_USED',breadth:null,recordCount:0,error});
  if(!payload||typeof payload!=='object')return notUsed('INVALID_PAYLOAD');
  const record=payload as Record<string,unknown>,deal=record.dealTrendInfo as Record<string,unknown>|undefined,info=record.upDownStockInfo as Record<string,unknown>|undefined;
  const bizdate=typeof deal?.bizdate==='string'?deal.bizdate:null;
  if(!bizdate)return notUsed('NO_BIZDATE');
  if(bizdate!==date.replace(/-/g,''))return notUsed(`BIZDATE_MISMATCH:${bizdate}`);
  if(!info)return notUsed('NO_UP_DOWN_INFO');
  const rise=count(info.riseCount),fall=count(info.fallCount),steady=count(info.steadyCount),upper=count(info.upperCount)??0,lower=count(info.lowerCount)??0;
  if(rise===null||fall===null||steady===null)return notUsed('INVALID_COUNTS');
  const total=rise+fall+steady,[min,max]=TOTAL_RANGE[market];
  if(total<min||total>max)return notUsed(`IMPLAUSIBLE_TOTAL:${total}`);
  return {status:'PASS',breadth:{market,date,rise,fall,steady,upper,lower},recordCount:1,error:null};
}

export async function fetchMarketBreadth(date:string,fetcher:typeof fetch,market:BreadthMarket='KOSPI',timeoutMs=8000):Promise<MarketBreadthResult> {
  try{
    const response=await fetcher(KOREA_BREADTH_SOURCES[market].url,{headers:{accept:'application/json','user-agent':'Mozilla/5.0 MOTUS'},signal:AbortSignal.timeout(timeoutMs)});
    if(!response||!response.ok)return {status:'NOT_USED',breadth:null,recordCount:0,error:`HTTP_${response?.status??'NONE'}`};
    return parseMarketBreadth(await response.json(),date,market);
  }catch(error){
    return {status:'NOT_USED',breadth:null,recordCount:0,error:(error instanceof Error?error.message:String(error)).slice(0,200)};
  }
}

/** 'UP' when the index rose but more stocks fell, 'DOWN' for the reverse, else null. */
export function breadthDivergence(breadth:MarketBreadth,direction:IndexDirection,minGap=0):'UP'|'DOWN'|null {
  if(direction==='UP'&&breadth.fall-breadth.rise>minGap)return 'UP';
  if(direction==='DOWN'&&breadth.rise-breadth.fall>minGap)return 'DOWN';
  return null;
}

function tail(breadth:MarketBreadth):string {
  const extra=[breadth.upper>0?`상한가 ${breadth.upper}개`:null,breadth.lower>0?`하한가 ${breadth.lower}개`:null].filter(Boolean).join('·');
  return `(보합 ${breadth.steady}개${extra?`, ${extra}`:''})`;
}

/**
 * One sentence for KOSPI (and a KOSDAQ clause when its tally is valid). A disagreement with the index goes first; a
 * same-direction day says the tally agreed. No cause is claimed.
 */
export function marketBreadthSentence(kospi:MarketBreadth,indexDirection:IndexDirection,kosdaq:MarketBreadth|null=null,kosdaqDirection:IndexDirection=null):string {
  const gap=breadthDivergence(kospi,indexDirection);
  let first:string;
  if(gap==='UP')first=`코스피는 올랐지만 유가증권시장에서는 내린 종목이 ${kospi.fall}개로 오른 종목 ${kospi.rise}개보다 많았다${tail(kospi)}.`;
  else if(gap==='DOWN')first=`코스피는 내렸지만 유가증권시장에서는 오른 종목이 ${kospi.rise}개로 내린 종목 ${kospi.fall}개보다 많았다${tail(kospi)}.`;
  else if(indexDirection==='UP'&&kospi.rise>kospi.fall)first=`종목 수도 지수와 같은 방향이었다. 유가증권시장에서 오른 종목은 ${kospi.rise}개로 내린 종목 ${kospi.fall}개보다 많았다${tail(kospi)}.`;
  else if(indexDirection==='DOWN'&&kospi.fall>kospi.rise)first=`종목 수도 지수와 같은 방향이었다. 유가증권시장에서 내린 종목은 ${kospi.fall}개로 오른 종목 ${kospi.rise}개보다 많았다${tail(kospi)}.`;
  else first=`유가증권시장에서는 ${kospi.rise}개 종목이 오르고 ${kospi.fall}개 종목이 내렸다${tail(kospi)}.`;
  if(!kosdaq)return first;
  const kgap=breadthDivergence(kosdaq,kosdaqDirection);
  // '도' only when KOSPI showed the same split; otherwise it would say KOSPI rose too.
  const second=kgap==='UP'?`코스닥${gap==='UP'?'도 지수는':'은 지수가'} 올랐지만 내린 종목이 ${kosdaq.fall}개로 오른 종목 ${kosdaq.rise}개보다 많았다${tail(kosdaq)}.`
    :kgap==='DOWN'?`코스닥은 지수가 내렸지만 오른 종목이 ${kosdaq.rise}개로 내린 종목 ${kosdaq.fall}개보다 많았다${tail(kosdaq)}.`
    :`코스닥에서는 ${kosdaq.rise}개 종목이 오르고 ${kosdaq.fall}개 종목이 내렸다${tail(kosdaq)}.`;
  return `${first} ${second}`;
}

/**
 * Benchmark title hook: on a clear KOSPI disagreement the part after '…' (the top-stock focus) becomes the tally,
 * '…내린 종목 490개, 오른 종목보다 많아'. A foreign-flow focus (the day's driver, 12/16 benchmark) is kept, and so is any
 * title that would pass 65 characters or that does not have the '코스피 마감, …' shape.
 */
export function breadthTitle(title:string,kospi:MarketBreadth,indexDirection:IndexDirection,maxLength=65):string {
  const gap=breadthDivergence(kospi,indexDirection,TITLE_GAP_MIN);
  const cut=title.lastIndexOf('…');
  if(!gap||cut<0||!title.includes('코스피 마감, '))return title;
  const focus=title.slice(cut+1);
  if(/외국인|기관|개인|순매수|순매도/.test(focus))return title;
  const hook=gap==='UP'?`내린 종목 ${kospi.fall}개, 오른 종목보다 많아`:`오른 종목 ${kospi.rise}개, 내린 종목보다 많아`;
  const next=`${title.slice(0,cut)}…${hook}`;
  return next.length<=maxLength?next:title;
}
