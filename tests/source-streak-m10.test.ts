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
