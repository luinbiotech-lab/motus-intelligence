import test from 'node:test';import assert from 'node:assert/strict';
import {RepositoryInternalDailyBuilder,parseCboeVixCsv,usProvider,type InternalSourceAuditEntry} from '../src/operations/internal-live-daily.js';
import {readerSourceUrl} from '../src/publishers/source-links.js';

// MOT-184: Yahoo ^VIX failed four days running and FRED VIXCLS is a day late.
const csv='DATE,OPEN,HIGH,LOW,CLOSE\n12/29/2026,18.100000,18.900000,17.800000,18.500000\n12/30/2026,18.500000,19.200000,18.200000,19.000000\n12/31/2026,19.000000,20.100000,18.700000,19.800000\n';
type Reader={cboeVix(at:string,audit:InternalSourceAuditEntry[],expectedDate:string):Promise<{url:string;points:Array<{date:string;value:number}>}>};
const reader=()=>new RepositoryInternalDailyBuilder((async()=>new Response(csv,{status:200})) as typeof fetch) as unknown as Reader;

test('the Cboe history file is read by its own dates and closes',()=>{
  assert.deepEqual(parseCboeVixCsv(csv,'u').map(point=>[point.date,point.value]),[['2026-12-29',18.5],['2026-12-30',19],['2026-12-31',19.8]]);
  assert.deepEqual(parseCboeVixCsv('<html>error</html>','u'),[]);
});

test('it is used only when the last row is the session date',async()=>{
  const audit:InternalSourceAuditEntry[]=[],series=await reader().cboeVix('2026-12-31T23:40:00Z',audit,'2026-12-31');
  assert.equal(series.points.at(-1)!.value,19.8);assert.equal(usProvider(series.url).publisher,'Cboe Global Markets');
  assert.equal(readerSourceUrl(series.url),'https://www.cboe.com/tradable-products/vix');
  const late:InternalSourceAuditEntry[]=[];
  await assert.rejects(()=>reader().cboeVix('2027-01-04T23:40:00Z',late,'2027-01-04'),/CBOE_VIX_SESSION_MISMATCH/);
  assert.equal(late.at(-1)!.status,'FAILED');assert.equal(late.at(-1)!.observedDate,'2026-12-31');
});
