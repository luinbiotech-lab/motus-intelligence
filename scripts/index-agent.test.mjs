import test from 'node:test';import assert from 'node:assert/strict';
import {classify,run,markdown} from './index-agent.mjs';
import {metrics} from './traffic-compare.mjs';
test('index agent: causes, stale redirect verdicts, effect vs baseline', () => {
  assert.equal(classify({verdict:'PASS'}),'INDEXED');
  assert.equal(classify({coverageState:'리디렉션 오류',lastCrawlTime:'2026-11-05T14:36:45Z'}),'STALE_REDIRECT_VERDICT');
  assert.equal(classify({coverageState:'리디렉션 오류',lastCrawlTime:'2026-12-20T00:00:00Z'}),'REDIRECT_ERROR');
  assert.equal(classify({coverageState:'크롤링됨 - 현재 색인이 생성되지 않음'}),'CRAWLED_NOT_INDEXED');
  assert.equal(classify({coverageState:'발견됨 - 현재 색인이 생성되지 않음'}),'DISCOVERED_NOT_CRAWLED');
  assert.equal(classify({error:'SKIPPED_TIME_BUDGET'}),'NOT_MEASURED');
  const cap=(v,list,rep)=>({input:{pageviews:{state:'PASS',sevenDays:v},indexStatus:{state:'PASS',indexed:list.filter(i=>i.verdict==='PASS').length,inspections:list,recrawlSinceFix:rep?{republished:rep}:undefined}}});
  const base=metrics(cap(226,[{url:'a',verdict:'NEUTRAL',coverageState:'크롤링됨'},{url:'b',verdict:'PASS'}]));
  const today=cap(260,[{url:'a',verdict:'PASS'},{url:'b',verdict:'PASS'}],{count:2,crawledAfterRepublish:1,indexed:0,rows:[{url:'a',source:'recent'},{url:'r',source:'republished',coverageState:'크롤링됨 - x',verdict:'NEUTRAL'}]});
  const r=run({...today,base,prev:null});
  assert.equal(r.effect,'IMPROVING');assert.equal(r.commonIndexedDelta,1);assert.equal(r.views7dDelta,34);
  assert.deepEqual(r.byCause,{INDEXED:2,CRAWLED_NOT_INDEXED:1});assert.deepEqual(r.tasksForArticleRoom,['r']);
  assert.ok(markdown(r,'2026-12-31','2026-12-24',null).includes('IMPROVING'));
  assert.equal(run({input:{indexStatus:{state:'UNAVAILABLE'}},base}).effect,'NOT_TESTED');
});

test('changed vs unchanged split: changed = republished rows, crawl after the fix counted per group',async()=>{
  const {split}=await import('./index-agent.mjs');
  const urls=[{url:'a',cause:'INDEXED',lastCrawlTime:'2026-12-25T00:00:00Z'},{url:'b',cause:'CRAWLED_NOT_INDEXED',lastCrawlTime:'2026-12-20T00:00:00Z'},{url:'c',cause:'NOT_MEASURED',lastCrawlTime:null},{url:'d',cause:'CRAWLED_NOT_INDEXED',lastCrawlTime:'2026-12-26T00:00:00Z'}];
  const r=split(urls,new Set(['a','c']));
  assert.deepEqual([r.changed.count,r.changed.indexed,r.changed.crawledAfterFix,r.changed.measured],[2,1,1,1]);
  assert.deepEqual([r.unchanged.count,r.unchanged.indexed,r.unchanged.crawledAfterFix,r.unchanged.measured],[2,0,1,2]);
});
