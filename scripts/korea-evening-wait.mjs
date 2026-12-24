#!/usr/bin/env node
/**
 * MOT-104 (12/24): prints how many seconds a scheduled Korea run should wait before it starts, 0 for none.
 *
 * GitHub starts the Korea schedules hours late. From 12/17 to 12/24 the 10:25 KST schedule started every trading day
 * between 15:46 and 16:38 KST: after the 15:30 close but before the 16:40 KST evening window
 * (KOREA_EVENING_FROM, src/operations/internal-live-daily.ts), so it skipped as KOREA_MORNING_EDITION_RETIRED and only
 * the 17:10 dispatch from outside the repository published. A run that starts on a weekday between the close and the
 * window now waits for the window and then runs unchanged (same gates, same evening edition).
 *
 * Dependency-free so it runs before `npm ci`. KRX holidays that fall on a weekday are not known here: such a run
 * waits and then skips as KOREA_OPERATION_DATE_HOLIDAY, as it does today. Any doubt prints 0 (no wait).
 * Usage: node scripts/korea-evening-wait.mjs [--now ISO]   (MOTUS_WAIT_NOW=ISO is the same override)
 */
import {pathToFileURL} from 'node:url';

export const KOREA_CLOSE='15:30';
export const KOREA_EVENING_FROM='16:40';
const KST_OFFSET_MS=9*3600e3;
const minutes=clock=>{const [h,m]=clock.split(':').map(Number);return h*60+m};

export function koreaEveningWaitSeconds(nowMs){
  if(!Number.isFinite(nowMs))return 0;
  const kst=new Date(nowMs+KST_OFFSET_MS),day=kst.getUTCDay(),minute=kst.getUTCHours()*60+kst.getUTCMinutes();
  if(day===0||day===6)return 0;
  if(minute<minutes(KOREA_CLOSE)||minute>=minutes(KOREA_EVENING_FROM))return 0;
  const from=minutes(KOREA_EVENING_FROM),target=Date.UTC(kst.getUTCFullYear(),kst.getUTCMonth(),kst.getUTCDate(),Math.floor(from/60),from%60)-KST_OFFSET_MS;
  return Math.max(0,Math.ceil((target-nowMs)/1000));
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const index=process.argv.indexOf('--now'),override=index>=0?process.argv[index+1]:process.env.MOTUS_WAIT_NOW;
  const now=override?Date.parse(override):Date.now();
  console.log(String(koreaEveningWaitSeconds(now)));
}
