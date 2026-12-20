import test from 'node:test';
import assert from 'node:assert/strict';
import {supersede,RepositoryInternalDailyBuilder,type InternalSourceAuditEntry} from '../src/operations/internal-live-daily.js';

const entry=(sourceId:string,status:InternalSourceAuditEntry['status']):InternalSourceAuditEntry=>({sourceId,category:'US_MARKET',url:'u',status,recordCount:0,collectedAt:'t',error:null});

test('Clark M10: earlier failures for the same value become SUPERSEDED once one passes; other ids and earlier runs untouched', () => {
  const audit=[entry('yahoo-us:dxy','FAILED'),entry('fred:sp500','FAILED'),entry('yahoo-us:dxy:query2','FAILED'),entry('yahoo-us:sox','FAILED')];
  supersede(audit,1,id=>id.startsWith('yahoo-us:dxy'),'https://x');
  assert.deepEqual(audit.map(item=>item.status),['FAILED','FAILED','SUPERSEDED','FAILED']);
  assert.match(audit[2]!.detail??'',/supersededBy=https:\/\/x/);
});

test('Clark M10: DXY next-day bar on Yahoo is not read as the session close; the session bar passes', async () => {
  const day=86400;const base=Date.parse('2026-06-01T20:00:00Z')/1000;
  const timestamps:number[]=[],closes:number[]=[];
  for(let i=0;i<200;i++){const t=base+i*day;const d=new Date(t*1000).toISOString().slice(0,10);if(d>'2026-12-10')break;timestamps.push(t);closes.push(100+i/100)}
  timestamps.push(Date.parse('2026-12-11T05:30:00Z')/1000);closes.push(99);
  const body={chart:{result:[{meta:{exchangeTimezoneName:'America/New_York'},timestamp:timestamps,indicators:{quote:[{close:closes}]}}]}};
  const fetcher=(async()=>new Response(JSON.stringify(body))) as unknown as typeof fetch;
  const builder=new RepositoryInternalDailyBuilder(fetcher) as unknown as {yahooUsIndex:(...args:unknown[])=>Promise<{points:Array<{date:string}>}>};
  const audit:InternalSourceAuditEntry[]=[];
  const result=await builder.yahooUsIndex('DX-Y.NYB','DXY','dxy','2026-12-10T23:42:00Z',audit,'2026-12-10');
  assert.equal(result.points.at(-1)?.date,'2026-12-10');
  assert.deepEqual(audit.map(item=>[item.sourceId,item.status]),[['yahoo-us:dxy','PASS']]);
});

// 12/19: yahoo-us:dxy(:query2) FAILED in the ~10:00 KST re-runs on 12/16~12/18 (got the day before the expected session),
// while the first run of each day passed. After the 20:00 ET reopen the expected session's bar is stamped "now" (next UTC day).
const dxyBody=(lastIso:string)=>{const day=86400,base=Date.parse('2026-06-01T20:00:00Z')/1000,timestamps:number[]=[],closes:number[]=[];
  for(let i=0;i<200;i++){const t=base+i*day;if(new Date(t*1000).toISOString().slice(0,10)>'2026-12-09')break;timestamps.push(t);closes.push(100+i/100)}
  timestamps.push(Date.parse(lastIso)/1000);closes.push(99);
  return {chart:{result:[{timestamp:timestamps,indicators:{quote:[{close:closes}]}}]}}};
const runDxy=async(lastIso:string)=>{const fetcher=(async()=>new Response(JSON.stringify(dxyBody(lastIso)))) as unknown as typeof fetch;
  const builder=new RepositoryInternalDailyBuilder(fetcher) as unknown as {yahooUsIndex:(...args:unknown[])=>Promise<unknown>};const audit:InternalSourceAuditEntry[]=[];
  await assert.rejects(()=>builder.yahooUsIndex('DX-Y.NYB','DXY','dxy','2026-12-11T01:57:00Z',audit,'2026-12-10'));return audit};

test('Clark M10 12/19: the expected session bar stamped after the 20:00 ET reopen is refused as NOT_USED, not FAILED', async () => {
  const audit=await runDxy('2026-12-11T01:57:00Z');
  assert.deepEqual(audit.map(item=>[item.sourceId,item.status]),[['yahoo-us:dxy','NOT_USED'],['yahoo-us:dxy:query2','NOT_USED']]);
  assert.match(audit[0]!.error??'',/^YAHOO_US_DXY_LIVE_BAR_AFTER_REOPEN:2026-12-11T01:57:00\.000Z$/);
});
test('Clark M10 12/19: a last bar that belongs to the next New York day with no session bar stays FAILED and records the stamp', async () => {
  const audit=await runDxy('2026-12-11T05:30:00Z');
  assert.deepEqual(audit.map(item=>item.status),['FAILED','FAILED']);
  assert.match(audit[0]!.error??'',/^YAHOO_US_DXY_SESSION_MISMATCH:2026-12-09:2026-12-10:last=2026-12-11T05:30:00\.000Z$/);
});
