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
/** '12월 15일(화) 22시 30분' in Korea time. */
export function kstWhen(iso:string):string {const d=kst(iso),m=d.getUTCMinutes();return `${d.getUTCMonth()+1}월 ${d.getUTCDate()}일(${WEEKDAY[d.getUTCDay()]}) ${d.getUTCHours()}시${m?` ${m}분`:''}`}
const label=(event:CalendarEvent)=>`${event.countryLabel} ${event.group??(event.koreanTitle??'').replace(/\s*\([^)]*\)\s*$/,'')}`.trim();
/** High-impact Forex Factory releases with a Korean name, after `fromIso` and up to `toIso`, one per country+group, earliest two. */
export function pickNextSchedule(events:CalendarEvent[],fromIso:string,toIso:string,limit=2):NextScheduleItem[] {
  const from=Date.parse(fromIso),to=Date.parse(toIso),seen=new Set<string>(),out:NextScheduleItem[]=[];
  if(!Number.isFinite(from)||!Number.isFinite(to))return out;
  for(const event of [...events].sort((a,b)=>a.at.localeCompare(b.at))){
    const at=Date.parse(event.at);
    if(!Number.isFinite(at)||at<=from||at>to||event.impact!=='High'||event.source||!event.koreanTitle||!event.countryLabel)continue;
    const text=label(event);if(seen.has(text))continue;seen.add(text);out.push({at:new Date(at).toISOString(),label:text});
    if(out.length>=limit)break;
  }
  return out;
}
/** Reads the newest weekly evidence that has a calendar; any read or shape problem means "no schedule", never an error. */
export function loadNextSchedule(root:string,fromIso:string,toIso:string):NextScheduleItem[] {
  try{
    const dir=join(root,'data','weekly');if(!existsSync(dir))return [];
    for(const week of readdirSync(dir).filter(name=>/^\d{4}-\d{2}-\d{2}$/.test(name)).sort().reverse().slice(0,3)){
      const file=join(dir,week,'evidence.json');if(!existsSync(file))continue;
      let calendar:CalendarEvent[]|undefined;try{calendar=(JSON.parse(readFileSync(file,'utf8')) as {calendar?:CalendarEvent[]}).calendar}catch{continue}
      if(!Array.isArray(calendar))continue;
      const picked=pickNextSchedule(calendar,fromIso,toIso);if(picked.length)return picked;
    }
  }catch{/* no schedule */}
  return [];
}
/** '12월 15일(화) 22시 30분에는 미국 PPI 발표가 예정돼 있다.' Two releases at the same time share the time. */
export function scheduleClosing(items:NextScheduleItem[]|undefined):string|null {
  const [a,b]=items??[];if(!a)return null;
  if(!b)return `${kstWhen(a.at)}에는 ${a.label} 발표가 예정돼 있다.`;
  return a.at===b.at?`${kstWhen(a.at)}에는 ${josa(a.label,'과','와')} ${b.label} 발표가 예정돼 있다.`:`${kstWhen(a.at)}에는 ${a.label}, ${kstWhen(b.at)}에는 ${b.label} 발표가 예정돼 있다.`;
}
