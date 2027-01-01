import {fetchWithTransientRetry,type RetryOptions} from './http-retry.js';

/**
 * MO-55 (ledger, 12/06~): on a U.S. jobs-report day the U.S. close said nothing about the report (12/5 article for the
 * 12/4 release: 고용보고서 수치 0, the top '뉴욕증시' posts put '(11월 고용보고서)' in the title). This reads the headline
 * figures from the official BLS Public Data API on the release day only:
 * - CES0000000001 (total nonfarm employment, seasonally adjusted, thousands) → over-the-month change,
 * - LNS14000000 (unemployment rate, seasonally adjusted, %).
 * The reference month must be the one the release covers; anything else prints nothing (NOT_USED).
 */
export const BLS_EMPSIT_SOURCE={label:'미국 노동통계국(BLS) 고용상황 보고서',url:'https://www.bls.gov/news.release/empsit.nr0.htm'};
/** BLS 「Schedule of Releases for the Employment Situation」(https://www.bls.gov/schedule/news_release/empsit.htm, read 2026-12-28): release date (ET) → reference month. */
export const BLS_EMPSIT_RELEASES:Readonly<Record<string,string>>={
  '2026-11-06':'2026-10','2026-12-04':'2026-11','2027-01-08':'2026-12','2027-02-05':'2027-01','2027-03-05':'2027-02','2027-04-02':'2027-03',
  '2027-05-07':'2027-04','2027-06-04':'2027-05','2027-07-02':'2027-06','2027-08-06':'2027-07','2027-09-03':'2027-08','2027-10-08':'2027-09',
  '2027-11-05':'2027-10','2027-12-03':'2027-11',
};
const PAYROLLS='CES0000000001',UNEMPLOYMENT='LNS14000000';
const V1='https://api.bls.gov/publicAPI/v1/timeseries/data/',V2='https://api.bls.gov/publicAPI/v2/timeseries/data/';

export interface BlsEmploymentReport {releaseDate:string;referenceMonth:string;payrollChangeThousands:number;unemploymentRate:number;previousUnemploymentRate:number|null}
export interface BlsEmploymentResult {report:BlsEmploymentReport|null;status:'PASS'|'NOT_USED';recordCount:number;error:string|null}

export function blsReferenceMonth(sessionDate:string):string|null {return BLS_EMPSIT_RELEASES[sessionDate.slice(0,10)]??null}

type BlsPoint={year?:unknown;period?:unknown;value?:unknown};
/** BLS timeseries JSON → monthly points (M01..M12) of the one series, as 'YYYY-MM' → value. M13 (annual) and '-' are dropped. */
export function blsMonthly(body:unknown,seriesId:string):Map<string,number> {
  const out=new Map<string,number>(),conflicted=new Set<string>();
  const series=(body as {Results?:{series?:Array<{seriesID?:unknown;data?:BlsPoint[]}>}})?.Results?.series;
  if(!Array.isArray(series))return out;
  for(const item of series){
    if(item.seriesID!==seriesId||!Array.isArray(item.data))continue;
    for(const point of item.data){
      const year=String(point.year??''),period=String(point.period??''),raw=typeof point.value==='string'||typeof point.value==='number'?String(point.value).replaceAll(',','').trim():'';
      // LUIN 12/28 review: Number('') and Number(null) are 0, so blank, null or non-numeric values must be refused explicitly.
      if(!/^\d{4}$/.test(year)||!/^M(0[1-9]|1[0-2])$/.test(period)||!/^-?\d+(?:\.\d+)?$/.test(raw))continue;
      const month=`${year}-${period.slice(1)}`,value=Number(raw);
      // Two different values for one month: neither is trusted.
      if(out.has(month)&&out.get(month)!==value)conflicted.add(month);
      out.set(month,value);
    }
  }
  for(const month of conflicted)out.delete(month);
  return out;
}

function previousMonth(month:string):string {
  const [y,m]=month.split('-').map(Number) as [number,number];
  return m===1?`${y-1}-12`:`${y}-${String(m-1).padStart(2,'0')}`;
}

/** Both series → the report for `releaseDate`, or null when the reference month (or the month before it, for payrolls) is missing. */
export function parseBlsEmployment(payrolls:unknown,unemployment:unknown,releaseDate:string):BlsEmploymentReport|null {
  const reference=blsReferenceMonth(releaseDate);if(!reference)return null;
  const jobs=blsMonthly(payrolls,PAYROLLS),rate=blsMonthly(unemployment,UNEMPLOYMENT),before=previousMonth(reference);
  const now=jobs.get(reference),prior=jobs.get(before),current=rate.get(reference);
  if(now===undefined||prior===undefined||current===undefined)return null;
  const validRate=(value:number|undefined)=>value!==undefined&&value>0&&value<30;
  if(now<100000||prior<100000||!validRate(current))return null;
  // A missing or out-of-range previous rate drops only the comparison, never prints '전월(0.0%)'.
  const previous=rate.get(before);
  return {releaseDate:releaseDate.slice(0,10),referenceMonth:reference,payrollChangeThousands:Math.round(now-prior),unemploymentRate:current,previousUnemploymentRate:validRate(previous)?previous!:null};
}

/** 64 → '6만4천', 119 → '11만9천', 250 → '25만', 7 → '7천' (thousands of people). */
export function koreanThousands(thousands:number):string {
  const n=Math.abs(Math.round(thousands)),man=Math.floor(n/10),cheon=n%10;
  if(!man)return `${cheon}천`;
  return cheon?`${man}만${cheon}천`:`${man}만`;
}

/** '미국 노동부 노동통계국(BLS)이 이날 발표한 11월 고용보고서에서 비농업 일자리는 전월보다 6만4천 명 늘었고, 실업률은 4.6%로 전월(4.4%)보다 0.2%포인트 올랐다.' */
export function blsEmploymentSentence(report:BlsEmploymentReport):string {
  const month=Number(report.referenceMonth.slice(5,7)),change=report.payrollChangeThousands;
  const jobs=change===0?'비농업 일자리는 전월과 같았고':`비농업 일자리는 전월보다 ${koreanThousands(change)} 명 ${change>0?'늘었고':'줄었고'}`;
  const prev=report.previousUnemploymentRate,current=report.unemploymentRate.toFixed(1);
  let rate=`실업률은 ${current}%였다.`;
  if(prev!==null){
    const diff=Math.round((report.unemploymentRate-prev)*10)/10;
    rate=diff===0?`실업률은 ${current}%로 전월과 같았다.`:`실업률은 ${current}%로 전월(${prev.toFixed(1)}%)보다 ${Math.abs(diff).toFixed(1)}%포인트 ${diff>0?'올랐다':'내렸다'}.`;
  }
  return `미국 노동부 노동통계국(BLS)이 이날 발표한 ${month}월 고용보고서에서 ${jobs}, ${rate}`;
}

function blsUrl(seriesId:string,key:string|undefined):string {
  return key?`${V2}${seriesId}?registrationkey=${encodeURIComponent(key)}`:`${V1}${seriesId}`;
}

/**
 * Never records the key: errors are fixed codes or the HTTP status. Not a release day → no request.
 * Without BLS_API_KEY the keyless v1 API is used (daily request limit per address); a limit answer is NOT_USED.
 */
export async function fetchBlsEmployment(sessionDate:string,fetcher:typeof fetch,environment:NodeJS.ProcessEnv,retry:RetryOptions={}):Promise<BlsEmploymentResult|null> {
  const date=sessionDate.slice(0,10);if(!blsReferenceMonth(date))return null;
  const key=environment.BLS_API_KEY?.trim()||undefined;
  try{
    const bodies:unknown[]=[];let count=0;
    for(const id of [PAYROLLS,UNEMPLOYMENT]){
      const response=await fetchWithTransientRetry(fetcher,blsUrl(id,key),()=>({headers:{accept:'application/json','user-agent':'MOTUS-Internal-Collector/1.0'},signal:AbortSignal.timeout(20000)}),retry);
      if(!response.ok)return {report:null,status:'NOT_USED',recordCount:0,error:'BLS_HTTP_'+response.status};
      const body=await response.json() as {status?:unknown;message?:unknown;Results?:{series?:Array<{data?:unknown[]}>}};
      if(body?.status!=='REQUEST_SUCCEEDED'){
        const text=JSON.stringify(body?.message??'');
        return {report:null,status:'NOT_USED',recordCount:0,error:/threshold/i.test(text)?'BLS_DAILY_THRESHOLD':'BLS_REQUEST_NOT_PROCESSED'};
      }
      count+=(body.Results?.series??[]).reduce((sum,item)=>sum+(Array.isArray(item.data)?item.data.length:0),0);
      bodies.push(body);
    }
    const report=parseBlsEmployment(bodies[0],bodies[1],date);
    if(!report)return {report:null,status:'NOT_USED',recordCount:count,error:'BLS_REFERENCE_MONTH_NOT_PUBLISHED'};
    return {report,status:'PASS',recordCount:count,error:null};
  }catch{
    return {report:null,status:'NOT_USED',recordCount:0,error:'BLS_REQUEST_FAILED'};
  }
}
