/**
 * Official market schedules the Forex Factory feed does not carry (MO-29, MOT-058):
 * - Bank of Korea monetary policy (통화정책방향 결정) meetings,
 * - NYSE holidays and early closes,
 * - KRX KOSPI200 derivatives expiry (옵션 만기, quarterly 선물·옵션 동시만기) and the KOSPI200 periodic rebalance (MO-57),
 * - KRX market holidays (국내 증시 휴장, MO-98) from the same verified list market-calendar.ts uses for the daily runs.
 *
 * Both are published once a year by the institution, so they are kept here as dated tables with their source.
 * A week outside the covered range is reported as NOT covered (never guessed): the caller writes a FAILED audit row
 * so the gap is visible in evidence.json, and the table is simply missing those rows.
 */
import {josa} from './ai-generic-synthesis.js';
import {KRX_SOURCE,koreaHolidayCoverage,koreaMarketHolidays,nextSessionDate} from './market-calendar.js';

/** BOK 금통위 통화정책방향 결정회의 dates (KST calendar dates). */
export const BOK_MPC_SOURCE={label:'한국은행 통화정책방향 결정회의 일정',url:'https://www.bok.or.kr/portal/singl/crncyPolicyDrcMtg/listYear.do?menuNo=200755'};
/**
 * Verified dates. 2026: 10/22 (KDI 경제정보센터 게재 한국은행 보도자료 「통화정책방향」), 11/26 (SBS Biz 2026-10-29 「한은, 내년 첫 금리
 * 결정 1월 14일…금통위 일정 확정」 '11월 26일 올해 마지막 금통위'). 2027: same SBS Biz article (한국은행 발표 8회).
 * Earlier 2026 meetings are not listed because they were not verified and are in the past.
 */
export const BOK_MPC_DATES:readonly string[]=['2026-10-22','2026-11-26','2027-01-14','2027-02-25','2027-04-09','2027-05-27','2027-07-15','2027-08-26','2027-10-15','2027-11-25'];
/** Inclusive KST date range in which BOK_MPC_DATES is complete. */
export const BOK_MPC_COVERAGE={from:'2026-10-01',to:'2027-12-31'};

/** NYSE Group, 2025-12-23 「NYSE Group Announces 2026, 2027 and 2028 Holiday and Early Closings Calendar」. */
export const NYSE_CALENDAR_SOURCE={label:'NYSE 휴장·조기 마감 일정',url:'https://ir.theice.com/press/news-details/2025/NYSE-Group-Announces-2026-2027-and-2028-Holiday-and-Early-Closings-Calendar/default.aspx'};
export const NYSE_HOLIDAYS:ReadonlyArray<readonly [string,string]>=[
  ['2026-01-01','새해 첫날'],['2026-01-19','마틴 루서 킹 데이'],['2026-02-16','대통령의 날'],['2026-04-03','성금요일'],['2026-05-25','메모리얼 데이'],['2026-06-19','준틴스'],['2026-07-03','독립기념일 대체'],['2026-09-07','노동절'],['2026-11-26','추수감사절'],['2026-12-25','성탄절'],
  ['2027-01-01','새해 첫날'],['2027-01-18','마틴 루서 킹 데이'],['2027-02-15','대통령의 날'],['2027-03-26','성금요일'],['2027-05-31','메모리얼 데이'],['2027-06-18','준틴스 대체'],['2027-07-05','독립기념일 대체'],['2027-09-06','노동절'],['2027-11-25','추수감사절'],['2027-12-24','성탄절 대체'],
  ['2028-01-17','마틴 루서 킹 데이'],['2028-02-21','대통령의 날'],['2028-04-14','성금요일'],['2028-05-29','메모리얼 데이'],['2028-06-19','준틴스'],['2028-07-04','독립기념일'],['2028-09-04','노동절'],['2028-11-23','추수감사절'],['2028-12-25','성탄절'],
];
/** Early closes at 13:00 ET (options 13:15). */
export const NYSE_EARLY_CLOSES:ReadonlyArray<readonly [string,string]>=[
  ['2026-11-27','추수감사절 다음 날'],['2026-12-24','성탄절 전날'],['2027-11-26','추수감사절 다음 날'],['2028-07-03','독립기념일 전날'],['2028-11-24','추수감사절 다음 날'],
];
export const NYSE_COVERAGE={from:'2026-01-01',to:'2028-12-31'};

/**
 * KRX: KOSPI200 monthly options' last trading day is the second Thursday of the contract month (KRX KOSPI 200 Options
 * product page). March·June·September·December are also the KOSPI200 futures' months, so those days are 선물·옵션 동시만기.
 * KRX gives no holiday rule for the monthly contract, so the table only covers months whose second Thursday was checked
 * against the Korean public holidays (2026: none of 11/12·12/10; 2027: 1/14·2/11·3/11·4/8 — 설 연휴 2/6~2/9). 2027-05-13 is
 * 부처님오신날 on a second Thursday and is NOT guessed: May 2027 is outside the coverage until the KRX notice is checked.
 */
export const KRX_DERIVATIVES_SOURCE={label:'한국거래소 KOSPI200 옵션 상품 명세(최종거래일: 결제월 두 번째 목요일)',url:'https://global.krx.co.kr/contents/GLB/02/0201/0201040202/GLB0201040202.jsp'};
export const KRX_DERIVATIVES_COVERAGE={from:'2026-11-01',to:'2027-04-30'};
/**
 * KOSPI200 periodic rebalance (정기변경) effective dates, from KRX's announcement as reported: 2026-12-11 (머니투데이방송
 * 2026-11-18 「효성·대덕전자 코스피200 편입…내달 11일 적용」). The review runs twice a year (June·December), so no other
 * rebalance falls inside the coverage; the June 2027 date is added only once KRX announces it.
 */
export const KOSPI200_REBALANCE_SOURCE={label:'머니투데이방송 보도(한국거래소 코스피200 정기변경 발표, 2026-11-18)',url:'https://news.mtn.co.kr/article/2026111816262536506'};
export const KOSPI200_REBALANCE_DATES:readonly string[]=['2026-12-11'];
export const KOSPI200_REBALANCE_COVERAGE={from:'2026-11-18',to:'2027-04-30'};
/**
 * MO-98: the 12/21~25 weekly showed only the NYSE 12/25 holiday, not the KRX one. The dates are market-calendar.ts
 * KOREA_HOLIDAYS (one list, no second copy). Names are given only where the reason is certain; any other date reads
 * '국내 증시 휴장' without a reason rather than a guessed one.
 */
export const KRX_HOLIDAY_SOURCE={label:'한국거래소 휴장일 안내',url:KRX_SOURCE};
export const KRX_HOLIDAY_NAMES:Readonly<Record<string,string>>={
  '2026-12-25':'성탄절','2026-12-31':'연말 휴장','2027-01-01':'새해 첫날','2027-02-08':'설 연휴','2027-02-09':'설 연휴',
  '2027-03-01':'삼일절','2027-05-05':'어린이날','2027-09-14':'추석 연휴','2027-09-15':'추석 연휴','2027-09-16':'추석 연휴','2027-12-31':'연말 휴장',
};
const QUARTERLY_MONTHS=new Set([3,6,9,12]);
/** Second Thursday of a month (YYYY-MM), as YYYY-MM-DD. */
export function secondThursday(month:string):string {
  const first=new Date(`${month}-01T00:00:00Z`).getUTCDay(),day=1+((4-first+7)%7)+7;
  return `${month}-${String(day).padStart(2,'0')}`;
}

export interface OfficialScheduleItem {
  /** Calendar date in the institution's own zone (KST for BOK, ET for NYSE). */
  date:string;
  kind:'BOK_MPC'|'NYSE_HOLIDAY'|'NYSE_EARLY_CLOSE'|'KRX_EXPIRY'|'KOSPI200_REBALANCE'|'KRX_HOLIDAY';
  koreanTitle:string;
  /** For an early close: the 13:00 ET close in KST, e.g. '11/28(토) 03:00'. */
  kstClose:string|null;
}
export type OfficialScheduleSource='BOK_MPC'|'NYSE'|'KRX';
export interface OfficialSchedule {items:OfficialScheduleItem[];uncovered:Array<{source:OfficialScheduleSource;from:string;to:string}>}

const inRange=(date:string,range:{from:string;to:string})=>date>=range.from&&date<=range.to;
const WEEKDAY=['일','월','화','수','목','금','토'];
export const shortKstDay=(date:string)=>{const d=new Date(`${date}T00:00:00Z`);return `${Number(date.slice(5,7))}/${Number(date.slice(8,10))}(${WEEKDAY[d.getUTCDay()]})`};

/** Offset of America/New_York from UTC in hours on that date at 13:00 local (−5 standard, −4 daylight). */
export function newYorkOffsetHours(date:string):number {
  // Try both offsets and keep the one whose instant reads back as 13:00 in New York.
  for(const offset of [-4,-5]){
    const instant=new Date(Date.parse(`${date}T13:00:00Z`)-offset*3600000);
    const hour=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',hour:'2-digit',hourCycle:'h23'}).format(instant);
    if(Number(hour)===13)return offset;
  }
  throw new Error(`NEW_YORK_OFFSET_UNRESOLVED ${date}`);
}
/** 13:00 ET on that date, in KST ('11/28(토) 03:00'). */
export function earlyCloseKst(date:string):string {
  const instant=Date.parse(`${date}T13:00:00Z`)-newYorkOffsetHours(date)*3600000,kst=new Date(instant+9*3600000).toISOString();
  return `${shortKstDay(kst.slice(0,10))} ${kst.slice(11,16)}`;
}

/** Official schedule items whose date falls in [from, to] (inclusive), plus the parts of that range no table covers. */
export function officialSchedule(from:string,to:string):OfficialSchedule {
  const items:OfficialScheduleItem[]=[],uncovered:OfficialSchedule['uncovered']=[];
  const check=(source:OfficialScheduleSource,range:{from:string;to:string})=>{
    if(from<range.from)uncovered.push({source,from,to:to<range.from?to:prevDay(range.from)});
    if(to>range.to)uncovered.push({source,from:from>range.to?from:nextDay(range.to),to});
  };
  check('BOK_MPC',BOK_MPC_COVERAGE);check('NYSE',NYSE_COVERAGE);
  // One KRX audit: the narrower of the two KRX tables decides what is covered.
  check('KRX',{from:KRX_DERIVATIVES_COVERAGE.from>KOSPI200_REBALANCE_COVERAGE.from?KRX_DERIVATIVES_COVERAGE.from:KOSPI200_REBALANCE_COVERAGE.from,to:KRX_DERIVATIVES_COVERAGE.to<KOSPI200_REBALANCE_COVERAGE.to?KRX_DERIVATIVES_COVERAGE.to:KOSPI200_REBALANCE_COVERAGE.to});
  for(const date of BOK_MPC_DATES)if(date>=from&&date<=to&&inRange(date,BOK_MPC_COVERAGE))items.push({date,kind:'BOK_MPC',koreanTitle:'한은 금통위 기준금리 결정',kstClose:null});
  for(const [date,name] of NYSE_HOLIDAYS)if(date>=from&&date<=to)items.push({date,kind:'NYSE_HOLIDAY',koreanTitle:`뉴욕증시 휴장(${name})`,kstClose:null});
  for(const [date,name] of NYSE_EARLY_CLOSES)if(date>=from&&date<=to)items.push({date,kind:'NYSE_EARLY_CLOSE',koreanTitle:`뉴욕증시 조기 마감(${name}, 현지 13:00)`,kstClose:earlyCloseKst(date)});
  for(let month=from.slice(0,7);month<=to.slice(0,7);month=nextMonth(month)){
    const date=secondThursday(month);
    if(date<from||date>to||!inRange(date,KRX_DERIVATIVES_COVERAGE))continue;
    items.push({date,kind:'KRX_EXPIRY',koreanTitle:QUARTERLY_MONTHS.has(Number(month.slice(5,7)))?'코스피200 선물·옵션 동시만기':'코스피200 옵션 만기',kstClose:null});
  }
  for(const date of KOSPI200_REBALANCE_DATES)if(date>=from&&date<=to&&inRange(date,KOSPI200_REBALANCE_COVERAGE))items.push({date,kind:'KOSPI200_REBALANCE',koreanTitle:'코스피200 정기변경 적용',kstClose:null});
  const krxHolidays=koreaHolidayCoverage();
  for(const date of koreaMarketHolidays())if(date>=from&&date<=to&&inRange(date,krxHolidays)){const name=KRX_HOLIDAY_NAMES[date];items.push({date,kind:'KRX_HOLIDAY',koreanTitle:name?`국내 증시 휴장(${name})`:'국내 증시 휴장',kstClose:null})}
  items.sort((a,b)=>a.date.localeCompare(b.date)||a.kind.localeCompare(b.kind));
  return {items,uncovered};
}
function nextMonth(month:string):string {const y=Number(month.slice(0,4)),m=Number(month.slice(5,7));return m===12?`${y+1}-01`:`${y}-${String(m+1).padStart(2,'0')}`}
function nextDay(date:string):string {return new Date(Date.parse(`${date}T00:00:00Z`)+86400000).toISOString().slice(0,10)}
function prevDay(date:string):string {return new Date(Date.parse(`${date}T00:00:00Z`)-86400000).toISOString().slice(0,10)}

const longKstDay=(date:string)=>{const d=new Date(`${date}T00:00:00Z`);return `${d.getUTCMonth()+1}월 ${d.getUTCDate()}일(${WEEKDAY[d.getUTCDay()]})`};
/** '로' after a vowel or ㄹ (성탄절로, 설 연휴로), '으로' after any other final consonant. */
const ro=(word:string)=>{const code=word.charCodeAt(word.length-1)-0xac00;if(code<0||code>11171)return word+'로';const jong=code%28;return word+(jong===0||jong===8?'로':'으로')};
/**
 * MO-55 (traffic analysis #97, 12/25): the 12/24 Korea close said nothing about the 12/25 holiday, while the top
 * '코스피 마감' post opened with '성탄절 휴장 하루 전'. When the next Korean session is not the next weekday, the evening
 * close says which weekdays the market is shut and when it reopens. The dates are market-calendar.ts KOREA_HOLIDAYS (the
 * list the daily runs already SKIP on); a reason is printed only when KRX_HOLIDAY_NAMES gives one for every closed day.
 * Returns null when nothing is closed before the next session, or when the calendar year is not verified.
 */
export function koreaHolidayNotice(sessionDate:string):string|null {
  let next:string;
  try{next=nextSessionDate('KOREA',sessionDate)}catch{return null}
  const coverage=koreaHolidayCoverage(),holidays=new Set(koreaMarketHolidays());
  const closed:string[]=[];
  for(let date=nextDay(sessionDate);date<next;date=nextDay(date)){
    const weekday=new Date(`${date}T00:00:00Z`).getUTCDay();
    if(weekday===0||weekday===6)continue;
    if(!inRange(date,coverage)||!holidays.has(date))return null;
    closed.push(date);
  }
  if(!closed.length)return null;
  const names=closed.map(date=>KRX_HOLIDAY_NAMES[date]??null),known=names.every(Boolean)?[...new Set(names as string[])].map(name=>name==='연말 휴장'?'연말 휴장일':name):[];
  // '2월 8일(월)·9일(화)', and a run of three or more as '9월 14일(화)~16일(목)'; the month is said again only when it changes.
  const tail=(date:string,prev:string)=>date.slice(0,7)===prev.slice(0,7)?longKstDay(date).replace(/^\d+월 /,''):longKstDay(date);
  const consecutive=closed.every((date,index)=>index===0||date===nextDay(closed[index-1]!));
  const days=closed.length>=3&&consecutive?`${longKstDay(closed[0]!)}~${tail(closed.at(-1)!,closed[0]!)}`:closed.map((date,index)=>index===0?longKstDay(date):tail(date,closed[index-1]!)).join('·');
  const subject=closed.length===1?josa(days,'은','는'):'';
  const reason=known.length?`${ro(known.join('·'))} `:'';
  return closed.length===1?`${subject} ${reason}국내 증시가 휴장하며, 다음 거래일은 ${longKstDay(next)}이다.`:`국내 증시는 ${days} ${reason}휴장하며, 다음 거래일은 ${longKstDay(next)}이다.`;
}
