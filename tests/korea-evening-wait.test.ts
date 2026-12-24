import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {execFileSync} from 'node:child_process';
import {KOREA_EVENING_FROM,koreaEveningWindow,koreaPublicationSlot} from '../src/operations/internal-live-daily.js';
import {marketSession} from '../src/operations/market-calendar.js';

// MOT-104 (12/24): the 10:25 KST Korea schedule started 15:46-16:38 KST every trading day 12/17-12/24 and skipped
// (KOREA_MORNING_EDITION_RETIRED) because it was before the 16:40 window. It now waits for the window instead.
const SCRIPT='scripts/korea-evening-wait.mjs';
const waitAt=(iso:string)=>Number(execFileSync(process.execPath,[SCRIPT,'--now',iso],{encoding:'utf8'}).trim());

test('the wait script uses the production evening window and the KRX close',async()=>{
 const script=await readFile(SCRIPT,'utf8');
 assert.match(script,new RegExp(`KOREA_EVENING_FROM='${KOREA_EVENING_FROM}'`));
 assert.match(script,new RegExp(`KOREA_CLOSE='${marketSession('KOREA','2026-12-24').closeLocal}'`));
});

test('a weekday start between the 15:30 close and 16:40 KST waits exactly until 16:40 KST',()=>{
 // Run 51536534079 (12/24, 10:25 KST cron) started 07:30:51Z = 16:30:51 KST.
 assert.equal(waitAt('2026-12-24T07:30:51Z'),549);
 // 12/18 15:46 KST, the earliest start of that week.
 assert.equal(waitAt('2026-12-18T06:46:00Z'),54*60);
 // Right at the close: 70 minutes, the longest wait.
 assert.equal(waitAt('2026-12-23T06:30:00Z'),70*60);
 // After waiting, the run is the evening edition and takes the next trading day's slot, as a 16:40 start would.
 assert.equal(koreaEveningWindow('2026-12-24T07:40:00Z','2026-12-24'),true);
 assert.deepEqual(koreaPublicationSlot('2026-12-24T07:40:00Z','2026-12-24'),{evening:true,slotDate:'2026-12-28'});
});

test('no wait before the close, inside the window, on weekends or for an unreadable clock',()=>{
 assert.equal(waitAt('2026-12-24T06:29:59Z'),0); // 15:29:59 KST, market still open
 assert.equal(waitAt('2026-12-24T07:40:00Z'),0); // 16:40 KST, already in the window
 assert.equal(waitAt('2026-12-24T11:54:00Z'),0); // 20:54 KST
 assert.equal(waitAt('2026-12-24T01:30:00Z'),0); // 10:30 KST morning start: skips as before
 assert.equal(waitAt('2026-12-26T07:00:00Z'),0); // Saturday 16:00 KST
 assert.equal(waitAt('2026-12-27T07:00:00Z'),0); // Sunday 16:00 KST
 assert.equal(waitAt('not-a-date'),0);
});

test('the wait job runs only for Korea schedules, before the gate, and can never block the gate',async()=>{
 const workflow=await readFile('.github/workflows/motus-daily-production.yml','utf8');
 const job=workflow.slice(workflow.indexOf('  korea-evening-wait:'),workflow.indexOf('  verified-production-gate:'));
 assert.ok(job.length>0&&workflow.indexOf('  korea-evening-wait:')<workflow.indexOf('  verified-production-gate:'));
 // The job's cron list is exactly the set of crons the category step maps to korea.
 const listed=JSON.parse(/fromJSON\('(\[[^']+\])'\)/.exec(job)?.[1]??'[]') as string[];
 const koreaCase=/\n\s*((?:"[^"]+"\|?)+)\) CATEGORY=korea ;;/.exec(workflow)?.[1]??'';
 const mapped=[...koreaCase.matchAll(/"([^"]+)"/g)].map(match=>match[1]);
 assert.deepEqual([...listed].sort(),[...mapped].sort());
 assert.ok(mapped.length>=6);
 assert.match(job,/github\.event_name == 'schedule'/);
 assert.match(job,/continue-on-error: true/);
 assert.match(job,/node scripts\/korea-evening-wait\.mjs\)" \|\| WAIT=0/);
 // The gate waits for it but runs whatever its result (skipped for every other run, failed or timed out).
 const gate=workflow.slice(workflow.indexOf('  verified-production-gate:'),workflow.indexOf('    env:',workflow.indexOf('  verified-production-gate:')));
 assert.match(gate,/needs: korea-evening-wait/);
 assert.match(gate,/if: \$\{\{ !cancelled\(\) \}\}/);
 assert.match(gate,/timeout-minutes: 30/);
 // ops-data is hydrated by the gate job, i.e. after the wait, never before it.
 assert.ok(workflow.indexOf('Hydrate canonical operations state from ops-data')>workflow.indexOf('  verified-production-gate:'));
});
