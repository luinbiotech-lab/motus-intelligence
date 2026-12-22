export type MarketSessionState='REGULAR'|'EARLY_CLOSE'|'HOLIDAY'|'NOT_COMPLETED';
export interface MarketSession {market:'US'|'KOREA';date:string;state:MarketSessionState;closeLocal:string;sourceUrl:string;reason:string}

const NYSE_SOURCE='https://www.nyse.com/trade/hours-calendars';
export const KRX_SOURCE='https://global.krx.co.kr/contents/GLB/06/0602/0602020204/GLB0602020204T1.jsp';
// One verified table per calendar year. A year that is not listed fails closed (<market>_CALENDAR_YEAR_UNVERIFIED).
// 2026: NYSE/KRX official calendars. 2027 (MOT-038, 2026-12-18):
//  - NYSE: ICE "NYSE Group Announces 2025, 2026 and 2027 Holiday and Early Closings Calendar" (holidays + 11/26 13:00 early close; no 2027 Christmas Eve early close).
//  - KRX: 2026-12-17 KRX year-end notice (2026-12-31 closed, 2027-01-04 first session opens 10:00, close unchanged 15:30)
//    + 우주항공청 「2027년 월력요항」(2026-06-29) public and substitute holidays on weekdays, plus the KRX 12/31 year-end closing.
const US_HOLIDAYS:Record<string,ReadonlySet<string>>={
  '2026':new Set(['2026-01-01','2026-01-19','2026-02-16','2026-04-03','2026-05-25','2026-06-19','2026-07-03','2026-09-07','2026-11-26','2026-12-25']),
  '2027':new Set(['2027-01-01','2027-01-18','2027-02-15','2027-03-26','2027-05-31','2027-06-18','2027-07-05','2027-09-06','2027-11-25','2027-12-24']),
};
const US_EARLY:Record<string,ReadonlySet<string>>={
  '2026':new Set(['2026-11-27','2026-12-24']),
  '2027':new Set(['2027-11-26']),
};
const KOREA_HOLIDAYS:Record<string,ReadonlySet<string>>={
  '2026':new Set(['2026-01-01','2026-02-16','2026-02-17','2026-02-18','2026-03-02','2026-05-01','2026-05-05','2026-05-25','2026-06-03','2026-08-17','2026-09-24','2026-09-25','2026-09-28','2026-10-05','2026-10-09','2026-12-25','2026-12-31']),
  '2027':new Set(['2027-01-01','2027-02-08','2027-02-09','2027-03-01','2027-05-03','2027-05-05','2027-05-13','2027-07-19','2027-08-16','2027-09-14','2027-09-15','2027-09-16','2027-10-04','2027-10-11','2027-12-27','2027-12-31']),
};

/** KRX market holidays (weekdays) of the verified calendar years, sorted (MO-98: the weekly schedule table reads the same list). */
export function koreaMarketHolidays():string[] {return Object.values(KOREA_HOLIDAYS).flatMap(set=>[...set]).sort()}
/** First and last date of the verified KRX calendar years. */
export function koreaHolidayCoverage():{from:string;to:string} {const years=Object.keys(KOREA_HOLIDAYS).sort();return {from:`${years[0]}-01-01`,to:`${years[years.length-1]}-12-31`}}

export function marketSession(market:'US'|'KOREA',date:string):MarketSession {
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date))throw new Error('market session date must be YYYY-MM-DD');
  const year=date.slice(0,4),holidays=(market==='US'?US_HOLIDAYS:KOREA_HOLIDAYS)[year],early=US_EARLY[year];
  if(!holidays||market==='US'&&!early)throw new Error(`${market}_CALENDAR_YEAR_UNVERIFIED`);
  const weekend=[0,6].includes(new Date(date+'T12:00:00Z').getUTCDay());
  if(market==='US'){if(weekend||holidays.has(date))return {market,date,state:'HOLIDAY',closeLocal:'',sourceUrl:NYSE_SOURCE,reason:weekend?'WEEKEND':'NYSE_OFFICIAL_HOLIDAY'};const isEarly=early!.has(date);return {market,date,state:isEarly?'EARLY_CLOSE':'REGULAR',closeLocal:isEarly?'13:00':'16:00',sourceUrl:NYSE_SOURCE,reason:isEarly?'NYSE_OFFICIAL_EARLY_CLOSE':'NYSE_REGULAR_SESSION'}}
  if(weekend||holidays.has(date))return {market,date,state:'HOLIDAY',closeLocal:'',sourceUrl:KRX_SOURCE,reason:weekend?'WEEKEND':'KRX_HOLIDAY_RULE'};
  return {market,date,state:'REGULAR',closeLocal:'15:30',sourceUrl:KRX_SOURCE,reason:'KRX_REGULAR_SESSION'};
}

export function latestCompletedSession(market:'US'|'KOREA',at:string):MarketSession {
  const zone=market==='US'?'America/New_York':'Asia/Seoul',local=localParts(at,zone);let date=local.date;
  for(let count=0;count<14;count++){const session=marketSession(market,date);if(session.state!=='HOLIDAY'&&(date<local.date||date===local.date&&local.time>=session.closeLocal))return session;date=previous(date)}
  throw new Error(`${market}_COMPLETED_SESSION_NOT_FOUND`);
}

/** The first trading session strictly after `date` (weekends, holidays skipped; the calendar year must be verified). */
export function nextSessionDate(market:'US'|'KOREA',date:string):string {
  let next=date;
  for(let count=0;count<14;count++){const value=new Date(next+'T12:00:00Z');value.setUTCDate(value.getUTCDate()+1);next=value.toISOString().slice(0,10);if(marketSession(market,next).state!=='HOLIDAY')return next}
  throw new Error(`${market}_NEXT_SESSION_NOT_FOUND`);
}

export function isCompletedSession(session:MarketSession,at:string):boolean {
  if(session.state==='HOLIDAY'||!session.closeLocal)return false;
  const zone=session.market==='US'?'America/New_York':'Asia/Seoul',local=localParts(at,zone);
  return session.date<local.date||session.date===local.date&&local.time>=session.closeLocal;
}

function localParts(value:string,zone:string){const parts=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(value)),get=(type:string)=>parts.find(part=>part.type===type)?.value??'';return {date:`${get('year')}-${get('month')}-${get('day')}`,time:`${get('hour')}:${get('minute')}`}}
function previous(date:string){const value=new Date(date+'T12:00:00Z');value.setUTCDate(value.getUTCDate()-1);return value.toISOString().slice(0,10)}
