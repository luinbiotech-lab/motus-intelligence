import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {execFileSync} from 'node:child_process';
import {KOREA_EVENING_FROM,koreaEveningWindow,koreaPublicationSlot} from '../src/operations/internal-live-daily.js';
import {koreaMarketHolidays,marketSession} from '../src/operations/market-calendar.js';
import {scheduledKstTime} from '../src/production/run-record.js';

// MOT-104 (12/24): GitHub starts schedules hours late, so runs that start before their publication window wait for it.
// Korea: the 10:25 KST cron started 15:46-16:38 KST every trading day 12/17-12/24 and skipped (morning edition retired).
// AI: the 12:30 KST cron arrives 6-7 hours late; a 06:47 KST cron now waits until 12:30 KST.
const SCRIPT='scripts/schedule-window-wait.mjs',WORKFLOW='.github/workflows/motus-daily-production.yml',AI_EARLY='47 21 * * 0-4',AI_NOON='30 3 * * 1-5';
const waitAt=(category:string,iso:string,cron='25 1 * * 1-5')=>Number(execFileSync(process.execPath,[SCRIPT,'--category',category,'--cron',cron,'--now',iso],{encoding:'utf8'}).trim());

test('the wait script uses the production evening window, the KRX close and the KRX holiday calendar',async()=>{
 const script=await readFile(SCRIPT,'utf8');
 assert.match(script,new RegExp(`KOREA_EVENING_FROM='${KOREA_EVENING_FROM}'`));
 assert.match(script,new RegExp(`KOREA_CLOSE='${marketSession('KOREA','2026-12-24').closeLocal}'`));
 assert.equal(scheduledKstTime(AI_NOON),/AI_PUBLISH_FROM='([^']+)'/.exec(script)?.[1]);
 const inlined=[...(/KRX_WEEKDAY_HOLIDAYS=new Set\(\[([^\]]*)\]\)/.exec(script)?.[1]??'').matchAll(/'(\d{4}-\d{2}-\d{2})'/g)].map(match=>match[1]);
 assert.deepEqual([...inlined].sort(),koreaMarketHolidays());
});

test('Korea: a trading-day start between the 15:30 close and 16:40 KST waits exactly until 16:40 KST',()=>{
 // Run 51536534079 (12/24, 10:25 KST cron) started 07:30:51Z = 16:30:51 KST.
 assert.equal(waitAt('korea','2026-12-24T07:30:51Z'),549);
 assert.equal(waitAt('korea','2026-12-18T06:46:00Z'),54*60); // 12/18 15:46 KST
 assert.equal(waitAt('korea','2026-12-23T06:30:00Z'),70*60); // right at the close
 // After waiting, the run is the evening edition and takes the next trading day's slot.
 assert.equal(koreaEveningWindow('2026-12-24T07:40:00Z','2026-12-24'),true);
 assert.deepEqual(koreaPublicationSlot('2026-12-24T07:40:00Z','2026-12-24'),{evening:true,slotDate:'2026-12-28'});
});

test('Korea: no wait before the close, inside the window, on weekends, on KRX holidays or for an unreadable clock',()=>{
 assert.equal(waitAt('korea','2026-12-24T06:29:59Z'),0); // 15:29:59 KST, market open
 assert.equal(waitAt('korea','2026-12-24T07:40:00Z'),0); // 16:40 KST
 assert.equal(waitAt('korea','2026-12-24T01:30:00Z'),0); // morning start: skips as before
 assert.equal(waitAt('korea','2026-12-26T07:00:00Z'),0); // Saturday
 assert.equal(waitAt('korea','2026-12-25T07:00:00Z'),0); // Friday 12/25, KRX holiday
 assert.equal(waitAt('korea','2026-12-31T07:00:00Z'),0); // Thursday 12/31, KRX year-end holiday
 assert.equal(waitAt('korea','not-a-date'),0);
});

test('AI: the 06:47 KST cron waits until 12:30 KST on weekdays, capped at 5h50m',()=>{
 assert.equal(scheduledKstTime(AI_EARLY),'06:47');
 // 12/23 delays of the 06:45 KST US cron (+241 min) applied to the AI cron: 10:48 KST -> 102 minutes.
 assert.equal(waitAt('ai','2026-12-23T01:48:00Z',AI_EARLY),102*60);
 // On time 06:47 KST Monday: 5h43m, inside the cap.
 assert.equal(waitAt('ai','2026-12-21T21:47:00Z',AI_EARLY),(12*60+30-(6*60+47))*60);
 // 00:10 KST: the 06:47 cron last fired the previous KST day, so no wait.
 assert.equal(waitAt('ai','2026-12-22T15:10:00Z',AI_EARLY),0);
 // The cap: a cron firing at 00:00 KST that starts at 00:10 KST would need 740 minutes; it waits 350.
 assert.equal(waitAt('ai','2026-12-22T15:10:00Z','0 15 * * 0-4'),350*60);
 assert.equal(waitAt('ai','2026-12-21T22:00:00Z',AI_EARLY),(12*60+30-7*60)*60);
 // A start at or after 12:30 KST runs at once.
 assert.equal(waitAt('ai','2026-12-23T03:30:00Z',AI_EARLY),0);
 assert.equal(waitAt('ai','2026-12-23T05:00:00Z',AI_EARLY),0);
});

test('AI: a stale 12:30 cron run from the previous day, weekends, other categories and bad input never wait',()=>{
 // 12/16 08:37 KST: the 12/15 12:30 run (+1207 min). It last fired the previous KST day, so it does not wait.
 assert.equal(waitAt('ai','2026-12-15T23:37:00Z',AI_NOON),0);
 assert.equal(waitAt('ai','2026-12-26T01:00:00Z',AI_EARLY),0); // Saturday KST
 assert.equal(waitAt('us','2026-12-23T01:48:00Z','45 21 * * 1-5'),0);
 assert.equal(waitAt('none','2026-12-23T01:48:00Z',AI_EARLY),0);
 assert.equal(waitAt('ai','2026-12-23T01:48:00Z','not a cron'),0);
 assert.equal(waitAt('ai','not-a-date',AI_EARLY),0);
});

/** Each category's schedule list as written in the wait job (job filter and case), concurrency group, CATEGORY step and LIVE_PUBLISH gate. */
function categoryLists(workflow:string){
 const section=(from:string,to:string)=>workflow.slice(workflow.indexOf(from),workflow.indexOf(to,workflow.indexOf(from)));
 const wait=section('  schedule-window-wait:','  verified-production-gate:'),gate=section('  verified-production-gate:','  persist-operations-state:');
 const assign=(text:string,pattern:RegExp)=>{const out:Record<string,string[]>={};let pending:string[]=[];for(const match of text.matchAll(pattern)){if(match[1])pending.push(match[1]);else{(out[match[2]!]??=[]).push(...pending);pending=[]}}for(const key of Object.keys(out))out[key]=[...new Set(out[key])].sort();return out};
 const caseLists=(text:string,variable:string)=>{const out:Record<string,string[]>={};for(const match of text.matchAll(new RegExp(`\\n\\s*((?:"[^"]+"\\|?)+)\\) ${variable}=(\\w+) ;;`,'g')))out[match[2]!]=[...match[1]!.matchAll(/"([^"]+)"/g)].map(item=>item[1]!).sort();return out};
 const group=/group: (motus-production-\$\{\{[^\n]*\}\})/.exec(workflow)?.[1]??'';
 const live=/\n\s*if \[\[ (\( "\$SCHEDULE"[^\n]*) \]\]; then\n\s*LIVE_PUBLISH=true/.exec(gate)?.[1]??'';
 return {
  waitFilter:[...(/contains\(fromJSON\('(\[[^']+\])'\), github\.event\.schedule\)/.exec(wait)?.[1]?JSON.parse(/contains\(fromJSON\('(\[[^']+\])'\), github\.event\.schedule\)/.exec(wait)![1]!) as string[]:[])].sort(),
  waitCase:caseLists(wait,'WAIT_CATEGORY'),
  concurrency:assign(group,/github\.event\.schedule == '([^']+)'|&& '(\w+)'/g),
  category:caseLists(gate,'CATEGORY'),
  livePublish:assign(live,/"\$SCHEDULE" == "([^"]+)"|"\$CATEGORY" == "(\w+)"/g),
  crons:[...workflow.matchAll(/- cron: '([^']+)'/g)].map(match=>match[1]!).sort(),
 };
}

test('every category lists the same crons in the concurrency group, CATEGORY, LIVE_PUBLISH and the wait job',async()=>{
 const lists=categoryLists(await readFile(WORKFLOW,'utf8'));
 for(const category of ['us','ai','korea']){
  assert.ok((lists.category[category]?.length??0)>0,category+' has crons');
  assert.deepEqual(lists.concurrency[category],lists.category[category],category+': concurrency vs CATEGORY');
  assert.deepEqual(lists.livePublish[category],lists.category[category],category+': LIVE_PUBLISH vs CATEGORY');
 }
 for(const category of ['ai','korea'])assert.deepEqual(lists.waitCase[category],lists.category[category],category+': wait job vs CATEGORY');
 assert.equal(lists.waitCase.us,undefined,'U.S. schedules never wait');
 assert.deepEqual(lists.waitFilter,[...lists.category.ai!,...lists.category.korea!].sort(),'wait job filter = AI + Korea crons');
 // Every cron in the schedule block belongs to exactly one category, and every mapped cron is scheduled.
 assert.deepEqual([...lists.category.us!,...lists.category.ai!,...lists.category.korea!].sort(),lists.crons);
 assert.ok(lists.category.ai!.includes(AI_EARLY)&&!lists.category.us!.includes(AI_EARLY));
});

test('the wait job runs before the gate, within GitHub limits, and can never block the gate',async()=>{
 const workflow=await readFile(WORKFLOW,'utf8');
 const job=workflow.slice(workflow.indexOf('  schedule-window-wait:'),workflow.indexOf('  verified-production-gate:'));
 assert.ok(job.length>0);
 assert.match(job,/github\.event_name == 'schedule'/);
 assert.match(job,/continue-on-error: true/);
 assert.match(job,/node scripts\/schedule-window-wait\.mjs --category "\$WAIT_CATEGORY" --cron "\$SCHEDULE"\)" \|\| WAIT=0/);
 const jobTimeout=Number(/\n    timeout-minutes: (\d+)/.exec(job)?.[1]),stepTimeout=Number(/\n        timeout-minutes: (\d+)/.exec(job)?.[1]);
 const script=await readFile(SCRIPT,'utf8'),cap=Number(/MAX_WAIT_SECONDS=(\d+)\*60/.exec(script)?.[1]);
 assert.equal(cap,350);assert.ok(cap<stepTimeout&&stepTimeout<jobTimeout&&jobTimeout<=360,'cap < step timeout < job timeout <= 360');
 const gate=workflow.slice(workflow.indexOf('  verified-production-gate:'),workflow.indexOf('    env:',workflow.indexOf('  verified-production-gate:')));
 assert.match(gate,/needs: schedule-window-wait/);
 assert.match(gate,/if: \$\{\{ !cancelled\(\) \}\}/);
 assert.match(gate,/timeout-minutes: 60/); // 30 + the AI rewrite trial wait (<= 30, 12/28-1/3)
 // ops-data hydration and data collection both happen in the gate job, i.e. after the wait.
 const gateStart=workflow.indexOf('  verified-production-gate:');
 assert.ok(workflow.indexOf('Hydrate canonical operations state from ops-data')>gateStart);
 assert.ok(workflow.indexOf('npm run motus:live --')>gateStart);
 // A scheduled AI run keeps the KST date of its cron's last firing (06:47 KST is the same day as the 12:30 start).
 assert.match(workflow,/"\$CATEGORY" == "ai" \|\| "\$CATEGORY" == "us" \) && -n "\$SCHEDULE"/);
});
