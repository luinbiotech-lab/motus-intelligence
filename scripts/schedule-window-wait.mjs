#!/usr/bin/env node
/**
 * MOT-104: prints how many seconds a scheduled production run should wait before the gate job starts, 0 for none.
 * GitHub starts schedules hours late (Nov-Dec: 39-1,422 minutes), so a run is scheduled early and waits for its window.
 *
 * Korea (12/24): from 12/17 to 12/24 GitHub started the 10:25 KST schedule on every trading day between 15:46 and
 * 16:38 KST. That is after the 15:30 close but before the 16:40 KST evening window (KOREA_EVENING_FROM in
 * src/operations/internal-live-daily.ts), so the run skipped as KOREA_MORNING_EDITION_RETIRED. Now a Korea run that
 * starts on a KRX trading day between the close and the window waits for the window.
 *
 * AI (12/24): the 12:30 KST cron arrives 6-7 hours late, after the 12:33 dispatch has published. The 06:47 KST AI cron
 * waits until 12:30 KST, so the gate job collects and publishes at the 12:30 slot. A run waits only if its cron last
 * fired on the same KST day: a stale 12:30 run from the day before never waits. The wait is capped at
 * MAX_WAIT_SECONDS, which fits GitHub's 6-hour job limit.
 *
 * Dependency-free so it runs before `npm ci`. Any doubt (unknown category, unreadable clock or cron) prints 0, which
 * means no wait. Usage: node scripts/schedule-window-wait.mjs --category korea|ai --cron "<cron>" [--now ISO]
 */
import {pathToFileURL} from 'node:url';

export const KOREA_CLOSE='15:30';
export const KOREA_EVENING_FROM='16:40';
export const AI_PUBLISH_FROM='12:30';
export const MAX_WAIT_SECONDS=350*60;
/** KRX weekday market holidays; kept identical to KOREA_HOLIDAYS in src/operations/market-calendar.ts by a test. */
export const KRX_WEEKDAY_HOLIDAYS=new Set(['2026-01-01','2026-02-16','2026-02-17','2026-02-18','2026-03-02','2026-05-01','2026-05-05','2026-05-25','2026-06-03','2026-08-17','2026-09-24','2026-09-25','2026-09-28','2026-10-05','2026-10-09','2026-12-25','2026-12-31','2027-01-01','2027-02-08','2027-02-09','2027-03-01','2027-05-03','2027-05-05','2027-05-13','2027-07-19','2027-08-16','2027-09-14','2027-09-15','2027-09-16','2027-10-04','2027-10-11','2027-12-27','2027-12-31']);

const KST_OFFSET_MS=9*3600e3;
const minutes=clock=>{const [h,m]=clock.split(':').map(Number);return h*60+m};
const kstParts=nowMs=>{const kst=new Date(nowMs+KST_OFFSET_MS);return {kst,date:kst.toISOString().slice(0,10),weekday:kst.getUTCDay()>=1&&kst.getUTCDay()<=5,minute:kst.getUTCHours()*60+kst.getUTCMinutes()}};
function secondsUntil(nowMs,kst,clock){
  const from=minutes(clock),target=Date.UTC(kst.getUTCFullYear(),kst.getUTCMonth(),kst.getUTCDate(),Math.floor(from/60),from%60)-KST_OFFSET_MS;
  return Math.min(MAX_WAIT_SECONDS,Math.max(0,Math.ceil((target-nowMs)/1000)));
}

export function koreaEveningWaitSeconds(nowMs){
  if(!Number.isFinite(nowMs))return 0;
  const {kst,date,weekday,minute}=kstParts(nowMs);
  if(!weekday||KRX_WEEKDAY_HOLIDAYS.has(date))return 0;
  if(minute<minutes(KOREA_CLOSE)||minute>=minutes(KOREA_EVENING_FROM))return 0;
  return secondsUntil(nowMs,kst,KOREA_EVENING_FROM);
}

/** KST date of the cron's last firing at or before now, as in the workflow's RUN_DATE step ('M H * * D', UTC). */
export function lastFiringKstDate(cron,nowMs){
  const match=/^(\d{1,2})\s+(\d{1,2})\s+\*\s+\*\s+\S+$/.exec(String(cron??'').trim());if(!match||!Number.isFinite(nowMs))return null;
  const now=new Date(nowMs);let fired=Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate(),Number(match[2]),Number(match[1]));
  if(fired>nowMs)fired-=86400e3;
  return new Date(fired+KST_OFFSET_MS).toISOString().slice(0,10);
}

export function aiWindowWaitSeconds(nowMs,cron){
  if(!Number.isFinite(nowMs))return 0;
  const {kst,date,weekday,minute}=kstParts(nowMs);
  if(!weekday||minute>=minutes(AI_PUBLISH_FROM)||lastFiringKstDate(cron,nowMs)!==date)return 0;
  return secondsUntil(nowMs,kst,AI_PUBLISH_FROM);
}

export function scheduleWaitSeconds(category,nowMs,cron){
  if(category==='korea')return koreaEveningWaitSeconds(nowMs);
  if(category==='ai')return aiWindowWaitSeconds(nowMs,cron);
  return 0;
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const arg=flag=>{const index=process.argv.indexOf(flag);return index>=0?process.argv[index+1]:undefined};
  const override=arg('--now')??process.env.MOTUS_WAIT_NOW,now=override?Date.parse(override):Date.now();
  let seconds=0;try{seconds=scheduleWaitSeconds(arg('--category'),now,arg('--cron'))}catch{seconds=0}
  console.log(String(Number.isInteger(seconds)&&seconds>0?seconds:0));
}
