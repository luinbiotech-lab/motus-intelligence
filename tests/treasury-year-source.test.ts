import test from 'node:test';import assert from 'node:assert/strict';
import {RepositoryInternalDailyBuilder} from '../src/operations/internal-live-daily.js';

const entry=(date:string,value:number)=>`<entry><d:NEW_DATE>${date}T00:00:00</d:NEW_DATE><d:BC_10YEAR>${value}</d:BC_10YEAR></entry>`;
const lastYear=entry('2026-12-29',4.5)+entry('2026-12-30',4.52)+entry('2026-12-31',4.55);
async function collect(currentYear:{status:number;body:string}){
 const fetcher=(async(input:unknown)=>String(input).endsWith('=2027')?new Response(currentYear.body,{status:currentYear.status}):new Response(lastYear,{status:200})) as typeof fetch;
 const audit:Array<{url:string;status:string}>=[],builder=new RepositoryInternalDailyBuilder(fetcher,{}) as unknown as {treasuryTenYear(at:string,audit:unknown[]):Promise<{url:string;points:Array<{date:string}>}>};
 return {series:await builder.treasuryTenYear('2027-01-01T01:40:00Z',audit),audit};
}
for(const [name,currentYear] of [['404',{status:404,body:''}],['200 with no observations',{status:200,body:'<feed></feed>'}]] as const){
 test('new-year treasury page '+name+': the cited url is the one that served the data and passed the audit',async()=>{
  const {series,audit}=await collect(currentYear);
  assert.equal(series.points.at(-1)!.date,'2026-12-31');
  assert.ok(series.url.endsWith('field_tdr_date_value=2026'));
  assert.equal(audit.find(row=>row.url===series.url)?.status,'PASS');
 });
}
