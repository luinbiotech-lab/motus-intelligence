import test from 'node:test';
import assert from 'node:assert/strict';
import { RepositoryInternalDailyBuilder } from '../src/operations/internal-live-daily.js';

// MOT-066: sector rows come from the industry list (no per-row date); they count only when KOSPI basic says CLOSE.
type Builder={koreaSectors(url:string,at:string,audit:unknown[]):Promise<{date:string;metrics:{label:string}[]}>};
const industry={stockListSortType:'INDUSTRY',groups:[{no:298,name:'가정용기기와용품',totalCount:20,changeRate:'2.97',riseCount:7,fallCount:12,steadyCount:1},{no:322,name:'비철금속',totalCount:40,changeRate:'2.53',riseCount:13,fallCount:25,steadyCount:2}]};
function builder(status:string,tradedAt='2026-12-04T20:15:00+09:00'){
 const fetcher=(async(input:RequestInfo|URL)=>{const url=String(input);
  if(url.includes('/stocks/industry'))return new Response(JSON.stringify(industry));
  if(url.includes('/index/KOSPI/basic'))return new Response(JSON.stringify({localTradedAt:tradedAt,marketStatus:status,closePrice:'5,241.55'}));
  return new Response('{}',{status:404});}) as typeof fetch;
 return new RepositoryInternalDailyBuilder(fetcher,{}) as unknown as Builder;
}
test('industry list is dated by the closed KOSPI quote',async()=>{
 const audit:unknown[]=[];const r=await builder('CLOSE').koreaSectors('https://m.stock.naver.com/api/stocks/industry?page=1&pageSize=100','2026-12-04T09:00:00Z',audit);
 assert.equal(r.date,'2026-12-04');assert.deepEqual(r.metrics.map(m=>m.label),['가정용기기와용품','비철금속']);
});
test('industry list while the market is open is not attributed to a session',async()=>{
 await assert.rejects(builder('OPEN').koreaSectors('https://m.stock.naver.com/api/stocks/industry?page=1&pageSize=100','2026-12-04T03:00:00Z',[]),/KOREA_SECTOR_MARKET_NOT_CLOSED/);
});
test('industry list with an undated clock fails closed',async()=>{
 await assert.rejects(builder('CLOSE','').koreaSectors('https://m.stock.naver.com/api/stocks/industry?page=1&pageSize=100','2026-12-04T09:00:00Z',[]),/KOREA_SECTOR_INCOMPLETE/);
});

test('optional DXY is credited to the provider that served it, not always Twelve Data (review of #167)',async()=>{
 const {usProviderSource}=await import('../src/operations/internal-live-daily.js');
 const yahoo=usProviderSource('DXY','https://query2.finance.yahoo.com/v8/finance/chart/DX-Y.NYB?interval=1d');
 assert.match(JSON.stringify(yahoo),/Yahoo Finance DXY/);assert.doesNotMatch(JSON.stringify(yahoo),/Twelve Data/);
 const twelve=usProviderSource('DXY','https://api.twelvedata.com/time_series?symbol=DXY&interval=1day');
 assert.match(JSON.stringify(twelve),/Twelve Data DXY/);
});
