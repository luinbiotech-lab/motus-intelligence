import test from 'node:test';
import assert from 'node:assert/strict';
import { RepositoryInternalDailyBuilder, KOREA_SECTOR_BY_DESIGN } from '../src/operations/internal-live-daily.js';

// MOT-066: sector rows come from the industry list (no per-row date); they count only when KOSPI basic says CLOSE.
type Builder={koreaSectors(url:string,at:string,audit:unknown[]):Promise<{date:string;metrics:{label:string}[]}>};
const industry:Record<string,unknown>={stockListSortType:'INDUSTRY',marketStatus:'CLOSE',groups:[{no:298,name:'가정용기기와용품',totalCount:20,changeRate:'2.97',riseCount:7,fallCount:12,steadyCount:1},{no:322,name:'비철금속',totalCount:40,changeRate:'2.53',riseCount:13,fallCount:25,steadyCount:2}]};
function builder(status:string,tradedAt='2026-12-04T20:15:00+09:00',rowStamp='2026-12-04T15:30:12+09:00',listStatus='CLOSE',rowStamp2?:string){
 const fetcher=(async(input:RequestInfo|URL)=>{const url=String(input);
  if(/\/stocks\/industry\/298\?/.test(url))return new Response(JSON.stringify({stocks:[{localTradedAt:rowStamp},{localTradedAt:rowStamp2??rowStamp}]}));
  if(url.includes('/stocks/industry?'))return new Response(JSON.stringify({...industry,marketStatus:listStatus}));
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

// Luin BLOCKING on bf1b9a5 (12/9): the list's own status and its rows' trade stamps must match the KOSPI session.
const URL_='https://m.stock.naver.com/api/stocks/industry?page=1&pageSize=100';
test('industry list that still says OPEN is not attributed to a session',async()=>{
 await assert.rejects(builder('CLOSE','2026-12-04T20:15:00+09:00','2026-12-04T15:31:19+09:00','OPEN').koreaSectors(URL_,'2026-12-04T09:00:00Z',[]),/KOREA_SECTOR_LIST_NOT_CLOSED/);
});
test('rows stamped on another day or before the close fail closed',async()=>{
 await assert.rejects(builder('CLOSE','2026-12-04T20:15:00+09:00','2026-12-03T15:30:00+09:00').koreaSectors(URL_,'2026-12-04T09:00:00Z',[]),/KOREA_SECTOR_ROWS_SESSION_MISMATCH/);
 await assert.rejects(builder('CLOSE','2026-12-04T20:15:00+09:00','2026-12-04T14:02:00+09:00').koreaSectors(URL_,'2026-12-04T09:00:00Z',[]),/KOREA_SECTOR_ROWS_SESSION_MISMATCH/);
});
test('review BLOCKER 12/9: an NXT after-market print (17:03, or 19:59 with the list CLOSE) is not the KRX session',async()=>{
 for(const stamp of ['2026-12-04T17:03:20+09:00','2026-12-04T19:59:58+09:00','2026-12-04T15:31:00+09:00']){
  const audit:Array<{sourceId:string;status:string;error:string|null}>=[];
  await assert.rejects(builder('CLOSE','2026-12-04T20:15:00+09:00',stamp).koreaSectors(URL_,'2026-12-04T11:00:00Z',audit),/KOREA_SECTOR_ROWS_AFTER_CLOSE/,stamp);
  // M10 (12/10): the designed exclusion keeps its own code (FAILED, no sector rows published).
  const entry=audit.find(item=>item.sourceId==='naver:sector')!;assert.equal(entry.status,'FAILED');assert.ok(KOREA_SECTOR_BY_DESIGN.has(entry.error??''));assert.match(entry.error??'',/KOREA_SECTOR_ROWS_AFTER_CLOSE/);
 }
 // One good row does not carry a group whose other row traded after the close.
 await assert.rejects(builder('CLOSE','2026-12-04T20:15:00+09:00','2026-12-04T15:30:05+09:00','CLOSE','2026-12-04T16:10:00+09:00').koreaSectors(URL_,'2026-12-04T11:00:00Z',[]),/KOREA_SECTOR_ROWS_AFTER_CLOSE/);
});

test('M10 (12/10): OPEN list is a designed exclusion; a stale or intraday row is a source fault',async()=>{
 const audit:Array<{sourceId:string;status:string;error:string|null}>=[];
 await assert.rejects(builder('CLOSE','2026-12-04T20:15:00+09:00','2026-12-04T15:31:19+09:00','OPEN').koreaSectors(URL_,'2026-12-04T09:00:00Z',audit),/KOREA_SECTOR_LIST_NOT_CLOSED/);
 assert.ok(KOREA_SECTOR_BY_DESIGN.has(audit.find(item=>item.sourceId==='naver:sector')!.error??''));
 for(const stamp of ['2026-12-03T15:30:00+09:00','2026-12-04T14:02:00+09:00']){
  const failed:Array<{sourceId:string;status:string;error:string|null}>=[];
  await assert.rejects(builder('CLOSE','2026-12-04T20:15:00+09:00',stamp).koreaSectors(URL_,'2026-12-04T11:00:00Z',failed),/KOREA_SECTOR_ROWS_SESSION_MISMATCH/,stamp);
  const entry=failed.find(item=>item.sourceId==='naver:sector')!;assert.equal(entry.status,'FAILED',stamp);assert.ok(!KOREA_SECTOR_BY_DESIGN.has(entry.error??''),stamp);
 }
});
