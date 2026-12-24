/**
 * Owner benchmark 2026-12-16 (KB 1분 브리핑, MTN 마감시황 end with what is scheduled next): the Korea close ends with the
 * dated, high-impact releases between this article and the next Korean close. The schedule is the one the weekly
 * article already collected (ops-data data/weekly/<monday>/evidence.json, Forex Factory calendar); nothing is fetched
 * here and nothing is written when no dated event falls in the window ('다음 거래일에는 …이 관심이다' filler is gone, #249).
 */
import {readdirSync,readFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import type {CalendarEvent} from './weekly-review.js';
import {josa} from './ai-generic-synthesis.js';

export interface NextScheduleItem {at:string;label:string}
const WEEKDAY=['일','월','화','수','목','금','토'];
const kst=(iso:string)=>new Date(Date.parse(iso)+9*3600_000);
/** Wire style clock: '오후 10시 30분', '오전 4시', '낮 12시', and '0시' for midnight (10:00 ET releases in winter). */
function kstClock(iso:string):string {const d=kst(iso),h=d.getUTCHours(),m=d.getUTCMinutes(),min=m?` ${m}분`:'';return h===0?`0시${min}`:h===12?`낮 12시${min}`:h<12?`오전 ${h}시${min}`:`오후 ${h-12}시${min}`}
const kstDay=(iso:string)=>{const d=kst(iso);return `${d.getUTCMonth()+1}월 ${d.getUTCDate()}일(${WEEKDAY[d.getUTCDay()]})`};
/** '12월 15일(화) 오후 10시 30분' in Korea time. */
export function kstWhen(iso:string):string {return `${kstDay(iso)} ${kstClock(iso)}`}
const DECISION=/기준금리 결정$/,SPOKEN=/발언|연설|기자회견|선거|대선/;
/**
 * The noun phrase the closing sentence carries, or null when the event is left out.
 * - A rate decision keeps its own name ('일본은행 기준금리 결정'): the name already says whose it is, and it is not a '발표'.
 * - Other rows of a central-bank meeting (statement, press conference, projections), speeches and elections are left out:
 *   the decision row stands for the meeting, and a speech or a vote is not a release.
 * - U.S. data uses its group ('미국 PPI 발표'); other economies use the release's own name ('영국 실업률 발표').
 */
function label(event:CalendarEvent):string|null {
  const name=(event.koreanTitle??'').trim(),group=event.group??'';
  if(!name||!event.countryLabel)return null;
  if(DECISION.test(name))return name;
  if(SPOKEN.test(name)||SPOKEN.test(group)||['FOMC','ECB','일본은행','영란은행','호주중앙은행'].includes(group))return null;
  if(group==='FOMC 의사록')return `${event.countryLabel} FOMC 의사록 공개`;
  const plain=name.replace(/\s*\([^)]*\)\s*$/,'').trim();
  return `${event.countryLabel} ${event.country==='USD'||!event.country?group||plain:plain} 발표`;
}
/** A release the feed gave no clock time for (all-day, tentative, election) is stored at 00:00 KST of its date; its label has no HH:MM. */
const timed=(event:CalendarEvent)=>/\b\d{1,2}:\d{2}\b/.test(event.kstLabel??'');
/** High-impact, clock-timed Forex Factory events with a Korean name, after `fromIso` and up to `toIso`, one per label, earliest two. */
export function pickNextSchedule(events:CalendarEvent[],fromIso:string,toIso:string,limit=2):NextScheduleItem[] {
  const from=Date.parse(fromIso),to=Date.parse(toIso),seen=new Set<string>(),out:NextScheduleItem[]=[];
  if(!Number.isFinite(from)||!Number.isFinite(to))return out;
  for(const event of [...events].sort((a,b)=>a.at.localeCompare(b.at))){
    const at=Date.parse(event.at);
    if(!Number.isFinite(at)||at<=from||at>to||event.impact!=='High'||event.source||!timed(event))continue;
    const text=label(event);if(!text||seen.has(text))continue;seen.add(text);out.push({at:new Date(at).toISOString(),label:text});
    if(out.length>=limit)break;
  }
  return out;
}
export interface LoadedSchedule {items:NextScheduleItem[];week:string;collectedAt:string|null}
/**
 * Reads the newest weekly evidence whose own audit shows the Forex Factory feed collected (PASS) and that has an event in the
 * window. Any read or shape problem means "no schedule", never an error. `week` and `collectedAt` are the provenance the
 * daily run writes into its source audit.
 */
export function loadNextSchedule(root:string,fromIso:string,toIso:string):LoadedSchedule|null {
  try{
    const dir=join(root,'data','weekly');if(!existsSync(dir))return null;
    for(const week of readdirSync(dir).filter(name=>/^\d{4}-\d{2}-\d{2}$/.test(name)).sort().reverse().slice(0,3)){
      const file=join(dir,week,'evidence.json');if(!existsSync(file))continue;
      let evidence:{calendar?:CalendarEvent[];collectedAt?:string;audit?:Array<{sourceId?:string;status?:string}>};try{evidence=JSON.parse(readFileSync(file,'utf8'))}catch{continue}
      if(!Array.isArray(evidence.calendar)||!Array.isArray(evidence.audit)||!evidence.audit.some(item=>String(item.sourceId).startsWith('forexfactory:')&&item.status==='PASS'))continue;
      const items=pickNextSchedule(evidence.calendar,fromIso,toIso);
      if(items.length)return {items,week,collectedAt:typeof evidence.collectedAt==='string'&&Number.isFinite(Date.parse(evidence.collectedAt))?evidence.collectedAt:null};
    }
  }catch{/* no schedule */}
  return null;
}
const SUFFIX=/ (발표|공개)$/;
/** '12월 15일(화) 오후 10시 30분에는 미국 PPI 발표가 예정돼 있다.' Two events at one time share the time; on one day the date is said once. */
export function scheduleClosing(items:NextScheduleItem[]|undefined):string|null {
  const [a,b]=items??[];if(!a)return null;
  if(!b)return `${kstWhen(a.at)}에는 ${josa(a.label,'이','가')} 예정돼 있다.`;
  // '미국 소매판매와 PPI 발표가': two releases at one time say '발표' once.
  const first=a.label.match(SUFFIX)?.[1]===b.label.match(SUFFIX)?.[1]?a.label.replace(SUFFIX,''):a.label;
  // 12/24 daily M5: '미국 PCE 물가와 미국 GDP 발표' → '미국 PCE 물가와 GDP 발표': one country at one time is said once.
  const country=a.label.split(' ')[0]!,second=b.label.startsWith(`${country} `)&&b.label.split(' ').length>1&&a.label.split(' ').length>1?b.label.slice(country.length+1):b.label;
  return a.at===b.at?`${kstWhen(a.at)}에는 ${josa(first,'과','와')} ${josa(second,'이','가')} 예정돼 있다.`:`${kstWhen(a.at)}에는 ${a.label}, ${kstDay(a.at)===kstDay(b.at)?kstClock(b.at):kstWhen(b.at)}에는 ${josa(b.label,'이','가')} 예정돼 있다.`;
}
