import {BOK_MPC_DATES} from './official-schedule.js';
import {fetchWithTransientRetry,type RetryOptions} from './http-retry.js';

/**
 * MO-55 (ledger, 12/06~): on a BOK 금통위 decision day the Korea evening close said nothing about the decision (11/26: the
 * base rate went 3.00%→3.25% and the article named the meeting 0 times). This reads the decision from the official BOK
 * ECOS series 722Y001 / item 0101000 (한국은행 기준금리, daily) — the same ECOS key the run already uses for USD/KRW. Only a
 * row dated the decision day itself is used, compared with the latest earlier row; anything else prints nothing.
 */
export const BOK_BASE_RATE_SOURCE={label:'한국은행 기준금리 추이',url:'https://www.bok.or.kr/portal/singl/baseRate/list.do?dataSeCd=01&menuNo=200643'};
const ECOS_ENDPOINT='https://ecos.bok.or.kr/api/StatisticSearch';
const STAT='722Y001',ITEM='0101000';

export interface BokBaseRateDecision {date:string;previous:number;current:number}
export interface BokBaseRateResult {decision:BokBaseRateDecision|null;status:'PASS'|'NOT_USED';recordCount:number;error:string|null}

export function isBokMpcDate(date:string):boolean {return BOK_MPC_DATES.includes(date.slice(0,10))}

/** ECOS StatisticSearch JSON → the decision on `date`, or null without a row for that day and an earlier one. */
export function parseBokBaseRate(body:unknown,date:string):BokBaseRateDecision|null {
  const rows=(body as {StatisticSearch?:{row?:Array<{TIME?:unknown;DATA_VALUE?:unknown;ITEM_CODE1?:unknown}>}})?.StatisticSearch?.row;
  if(!Array.isArray(rows))return null;
  const compact=date.slice(0,10).replaceAll('-','');
  const points=rows.filter(row=>row.ITEM_CODE1===undefined||row.ITEM_CODE1===ITEM)
    .map(row=>({time:String(row.TIME??''),value:Number(String(row.DATA_VALUE??'').trim())}))
    .filter(point=>/^\d{8}$/.test(point.time)&&Number.isFinite(point.value)&&point.value>0&&point.value<20)
    .sort((a,b)=>a.time.localeCompare(b.time));
  const today=points.find(point=>point.time===compact),before=points.filter(point=>point.time<compact).at(-1);
  if(!today||!before)return null;
  return {date:date.slice(0,10),previous:before.value,current:today.value};
}

const rate=(value:number)=>value.toFixed(2);
/** '한국은행 금융통화위원회는 이날 기준금리를 연 3.00%에서 3.25%로 0.25%포인트 인상했다.' / '…연 3.00%로 동결했다.' */
export function bokRateDecisionSentence(decision:BokBaseRateDecision):string {
  const diff=Math.round((decision.current-decision.previous)*100)/100;
  if(diff===0)return `한국은행 금융통화위원회는 이날 기준금리를 연 ${rate(decision.current)}%로 동결했다.`;
  return `한국은행 금융통화위원회는 이날 기준금리를 연 ${rate(decision.previous)}%에서 ${rate(decision.current)}%로 ${Math.abs(diff).toFixed(2)}%포인트 ${diff>0?'인상':'인하'}했다.`;
}

function compactDaysBefore(date:string,days:number):string {
  const at=new Date(`${date.slice(0,10)}T00:00:00Z`);at.setUTCDate(at.getUTCDate()-days);return at.toISOString().slice(0,10).replaceAll('-','');
}

/** Never records the key: errors are fixed codes or the HTTP status. Not a decision day → no request. */
export async function fetchBokBaseRateDecision(date:string,fetcher:typeof fetch,environment:NodeJS.ProcessEnv,retry:RetryOptions={}):Promise<BokBaseRateResult|null> {
  if(!isBokMpcDate(date))return null;
  const key=environment.BOK_ECOS_API_KEY?.trim();
  if(!key)return {decision:null,status:'NOT_USED',recordCount:0,error:'BOK_ECOS_API_KEY_MISSING'};
  const compact=date.slice(0,10).replaceAll('-','');
  const url=`${ECOS_ENDPOINT}/${encodeURIComponent(key)}/json/kr/1/40/${STAT}/D/${compactDaysBefore(date,21)}/${compact}/${ITEM}`;
  try{
    const response=await fetchWithTransientRetry(fetcher,url,()=>({headers:{accept:'application/json','user-agent':'MOTUS-Internal-Collector/1.0'},signal:AbortSignal.timeout(20000)}),retry);
    if(!response.ok)return {decision:null,status:'NOT_USED',recordCount:0,error:'BOK_ECOS_HTTP_'+response.status};
    const body=await response.json() as unknown,rows=(body as {StatisticSearch?:{row?:unknown[]}})?.StatisticSearch?.row,decision=parseBokBaseRate(body,date);
    const count=Array.isArray(rows)?rows.length:0;
    // ECOS answers {RESULT:{CODE:'INFO-200'}} with no rows when the day is not published yet: not used, nothing printed.
    if(!decision)return {decision:null,status:'NOT_USED',recordCount:count,error:'BOK_BASE_RATE_DAY_NOT_PUBLISHED'};
    // Until it is seen whether ECOS fills the day's row with the old rate before the decision is entered, an unchanged
    // value cannot be told from a hold, so only a changed rate is used (a pre-filled row must never read as '동결').
    if(decision.current===decision.previous)return {decision:null,status:'NOT_USED',recordCount:count,error:'BOK_BASE_RATE_UNCHANGED_UNCONFIRMED'};
    return {decision,status:'PASS',recordCount:count,error:null};
  }catch{
    return {decision:null,status:'NOT_USED',recordCount:0,error:'BOK_ECOS_REQUEST_FAILED'};
  }
}
