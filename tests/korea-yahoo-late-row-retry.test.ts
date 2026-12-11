import test from 'node:test';
import assert from 'node:assert/strict';
import {YahooKoreaSecondarySourceAdapter,sameEveningAfterClose} from '../src/operations/korea-official.js';

// MO-41 (2026-12-03): 11/25·11/26·11/27 국내 저녁판 17:10 KST 첫 실행이 YAHOO_FINANCE_KOSDAQ_ROW_MISSING으로 HOLD,
// 1~2시간 뒤 실행은 같은 세션을 발행했다. 같은 날 저녁(15:30 KST 이후) 실행에서 행이 아직 없을 때만 실행 안에서 제한된 횟수만 재조회한다.

const session='2026-11-25';
const sessionStamp=Date.parse('2026-11-24T15:00:00Z')/1000; // 2026-11-25 00:00 KST
const previousStamp=Date.parse('2026-11-23T15:00:00Z')/1000;

function yahoo(kosdaqReadyAfterCalls:number,counter:{kosdaq:number}){
  return (async(input:string|URL)=>{
    const url=String(input);
    if(url.includes('%5EKS11'))return new Response(JSON.stringify({chart:{result:[{meta:{exchangeTimezoneName:'Asia/Seoul',regularMarketTime:Date.parse('2026-11-25T06:31:00Z')/1000,regularMarketPrice:4697.51},timestamp:[previousStamp,sessionStamp],indicators:{quote:[{close:[4650,4697.51]}]}}]}}));
    counter.kosdaq++;
    const ready=counter.kosdaq>kosdaqReadyAfterCalls;
    // 행이 없을 때는 시세 시각도 장중(15:20 KST)이라 meta 종가 대체도 쓸 수 없는 상태를 재현한다.
    return new Response(JSON.stringify({chart:{result:[{meta:{exchangeTimezoneName:'Asia/Seoul',regularMarketTime:Date.parse(ready?'2026-11-25T06:31:00Z':'2026-11-25T06:20:00Z')/1000,regularMarketPrice:ready?901.2:899},timestamp:ready?[previousStamp,sessionStamp]:[previousStamp],indicators:{quote:[{close:ready?[890,901.2]:[890]}]}}]}}));
  }) as typeof fetch;
}

test('MO-41: same-evening run re-queries a missing KOSDAQ row and passes once Yahoo fills it',async()=>{
  const counter={kosdaq:0},sleeps:number[]=[];
  const adapter=new YahooKoreaSecondarySourceAdapter(yahoo(2,counter),{lateRowDelayMs:90000,sleep:async ms=>{sleeps.push(ms)}});
  const result=await adapter.fetch(session,'2026-11-25T08:11:38Z'); // 17:11 KST
  assert.equal(result.requiredProviderAvailable,true);
  assert.equal(result.reasonCode,null);
  assert.deepEqual(result.observations.map(x=>[x.field,x.value]),[['KOSPI',4697.51],['KOSDAQ',901.2]]);
  assert.deepEqual(sleeps,[90000]);
  const kosdaq=result.audit.filter(x=>x.sourceId.includes('kosdaq'));
  assert.deepEqual(kosdaq.map(x=>[x.status,x.attempt]),[['SUPERSEDED',1],['SUPERSEDED',1],['PASS',2]]);
  assert.match(kosdaq[0]!.detail??'',/^lastRow=2026-11-24;quoteTime=2026-11-25 15:20 KST;quotePrice=present;supersededBy=https:\/\/query1\.finance\.yahoo\.com\//);
});

test('MO-41: retries are bounded and the run still fails closed with the same reason code',async()=>{
  const counter={kosdaq:0},sleeps:number[]=[];
  const result=await new YahooKoreaSecondarySourceAdapter(yahoo(99,counter),{sleep:async ms=>{sleeps.push(ms)}}).fetch(session,'2026-11-25T08:11:38Z');
  assert.equal(result.requiredProviderAvailable,false);
  assert.equal(result.reasonCode,'YAHOO_FINANCE_KOSDAQ_ROW_MISSING');
  assert.deepEqual(sleeps,[90000,90000]);
  assert.equal(counter.kosdaq,6); // 3회 × query1·query2
  assert.equal(result.observations.some(x=>x.field==='KOSDAQ'),false);
});

test('MO-41: no re-query for a next-day or intraday run, nor after an HTTP failure',async()=>{
  const sleeps:number[]=[],sleep=async(ms:number)=>{sleeps.push(ms)};
  await new YahooKoreaSecondarySourceAdapter(yahoo(99,{kosdaq:0}),{sleep}).fetch(session,'2026-11-25T21:18:00Z'); // 다음 날 06:18 KST
  await new YahooKoreaSecondarySourceAdapter(yahoo(99,{kosdaq:0}),{sleep}).fetch(session,'2026-11-25T05:10:00Z'); // 장중 14:10 KST
  const http=(async()=>new Response('{}',{status:404})) as typeof fetch;
  const failed=await new YahooKoreaSecondarySourceAdapter(http,{sleep}).fetch(session,'2026-11-25T08:11:38Z');
  assert.equal(failed.reasonCode,'YAHOO_FINANCE_HTTP_404');
  assert.deepEqual(sleeps,[]);
  assert.equal(sameEveningAfterClose('2026-11-25T06:30:00Z',session),true);
  assert.equal(sameEveningAfterClose('2026-11-25T06:29:00Z',session),false);
  assert.equal(sameEveningAfterClose('2026-11-25T15:00:00Z',session),false);
});
