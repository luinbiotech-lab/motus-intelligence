/**
 * MO-73 (luin-intelligence-os backlog, 12/11; Luchio 12/22 'other sites: keep the sentences that are needed'):
 * the Korea evening close states how many KOSPI stocks rose and fell. Top '코스피 마감' posts led with it on days the index
 * and the breadth disagreed ('지수는 올랐는데 내린 종목 378개', 12/10; '562개 종목은 울었다', 12/16), while ours only covered
 * the search-top names.
 *
 * Source: Naver Pay 증권 KOSPI integration (the same Naver API family the Korea close already reads). upDownStockInfo
 * is used only when dealTrendInfo.bizdate is the session date and the counts look like a whole-market tally; otherwise
 * the row is NOT_USED and nothing is printed, so this optional line can never hold the article.
 */
export const KOREA_BREADTH_SOURCE={label:'네이버페이 증권 코스피 등락 종목 수',url:'https://m.stock.naver.com/api/index/KOSPI/integration'} as const;

export interface MarketBreadth {date:string;rise:number;fall:number;steady:number;upper:number;lower:number}
export interface MarketBreadthResult {status:'PASS'|'NOT_USED';breadth:MarketBreadth|null;recordCount:number;error:string|null}

/** KOSPI lists roughly 950 issues; a tally far outside this is a partial or wrong payload, not the market. */
const MIN_TOTAL=500,MAX_TOTAL=1500;

function count(value:unknown):number|null {
  if(typeof value==='number')return Number.isInteger(value)&&value>=0?value:null;
  if(typeof value!=='string'||!/^\d{1,3}(?:,\d{3})*$|^\d+$/.test(value.trim()))return null;
  return Number(value.replace(/,/g,''));
}

export function parseMarketBreadth(payload:unknown,date:string):MarketBreadthResult {
  const notUsed=(error:string):MarketBreadthResult=>({status:'NOT_USED',breadth:null,recordCount:0,error});
  if(!payload||typeof payload!=='object')return notUsed('INVALID_PAYLOAD');
  const record=payload as Record<string,unknown>,deal=record.dealTrendInfo as Record<string,unknown>|undefined,info=record.upDownStockInfo as Record<string,unknown>|undefined;
  const bizdate=typeof deal?.bizdate==='string'?deal.bizdate:null;
  if(!bizdate)return notUsed('NO_BIZDATE');
  if(bizdate!==date.replace(/-/g,''))return notUsed(`BIZDATE_MISMATCH:${bizdate}`);
  if(!info)return notUsed('NO_UP_DOWN_INFO');
  const rise=count(info.riseCount),fall=count(info.fallCount),steady=count(info.steadyCount),upper=count(info.upperCount)??0,lower=count(info.lowerCount)??0;
  if(rise===null||fall===null||steady===null)return notUsed('INVALID_COUNTS');
  const total=rise+fall+steady;
  if(total<MIN_TOTAL||total>MAX_TOTAL)return notUsed(`IMPLAUSIBLE_TOTAL:${total}`);
  return {status:'PASS',breadth:{date,rise,fall,steady,upper,lower},recordCount:1,error:null};
}

export async function fetchMarketBreadth(date:string,fetcher:typeof fetch,timeoutMs=8000):Promise<MarketBreadthResult> {
  try{
    const response=await fetcher(KOREA_BREADTH_SOURCE.url,{headers:{accept:'application/json','user-agent':'Mozilla/5.0 MOTUS'},signal:AbortSignal.timeout(timeoutMs)});
    if(!response||!response.ok)return {status:'NOT_USED',breadth:null,recordCount:0,error:`HTTP_${response?.status??'NONE'}`};
    return parseMarketBreadth(await response.json(),date);
  }catch(error){
    return {status:'NOT_USED',breadth:null,recordCount:0,error:(error instanceof Error?error.message:String(error)).slice(0,200)};
  }
}

/**
 * One sentence. When the index and the breadth point opposite ways, that is the news and it goes first; otherwise the
 * tally is stated plainly. 상한가·하한가 are added only when there were any. No cause is claimed.
 */
export function marketBreadthSentence(breadth:MarketBreadth,indexDirection:'UP'|'DOWN'|'FLAT'|null):string {
  const extra=[breadth.upper>0?`상한가 ${breadth.upper}개`:null,breadth.lower>0?`하한가 ${breadth.lower}개`:null].filter(Boolean).join('·');
  const tail=`(보합 ${breadth.steady}개${extra?`, ${extra}`:''})`;
  if(indexDirection==='UP'&&breadth.fall>breadth.rise)return `코스피는 올랐지만 유가증권시장에서는 내린 종목이 ${breadth.fall}개로 오른 종목 ${breadth.rise}개보다 많았다${tail}.`;
  if(indexDirection==='DOWN'&&breadth.rise>breadth.fall)return `코스피는 내렸지만 유가증권시장에서는 오른 종목이 ${breadth.rise}개로 내린 종목 ${breadth.fall}개보다 많았다${tail}.`;
  return `유가증권시장에서는 ${breadth.rise}개 종목이 오르고 ${breadth.fall}개 종목이 내렸다${tail}.`;
}
