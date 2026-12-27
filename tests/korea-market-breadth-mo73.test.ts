import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {KOREA_BREADTH_SOURCE,fetchMarketBreadth,marketBreadthSentence,parseMarketBreadth} from '../src/operations/market-breadth.js';
import {attachMarketBreadthNotice,type InternalSourceAuditEntry} from '../src/operations/internal-live-daily.js';
import {renderKoreaEditorialArticle} from '../src/publishers/editorial-article.js';
import type {KoreaMarketDailyViewModel} from '../src/intelligence/daily-masters.js';

// MO-73 (#97 12/11·12/17): top '코스피 마감' posts led with the rise/fall tally ('지수는 올랐는데 내린 종목 378개');
// ours named only the search-top stocks. Fixture: Naver KOSPI integration read 12/27 for the 12/24 session (KOSPI +0.44%).
const fixture=JSON.parse(readFileSync('tests/fixtures/naver-kospi-integration-20261224.json','utf8')) as Record<string,unknown>;
const view=()=>JSON.parse(readFileSync('tests/fixtures/korea-view-20261211.json','utf8')) as KoreaMarketDailyViewModel;
const fetcherOf=(body:unknown,status=200):typeof fetch=>(async()=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}})) as typeof fetch;

test('a session-dated tally is parsed from upDownStockInfo', () => {
  const result=parseMarketBreadth(fixture,'2026-12-24');
  assert.equal(result.status,'PASS');
  assert.deepEqual(result.breadth,{date:'2026-12-24',rise:368,fall:490,steady:50,upper:0,lower:0});
});
test('another day, a missing block or a partial tally is NOT_USED, never a guess', () => {
  assert.equal(parseMarketBreadth(fixture,'2026-12-23').error,'BIZDATE_MISMATCH:20261224');
  assert.equal(parseMarketBreadth({dealTrendInfo:{bizdate:'20261224'}},'2026-12-24').error,'NO_UP_DOWN_INFO');
  assert.equal(parseMarketBreadth({upDownStockInfo:{riseCount:'1',fallCount:'1',steadyCount:'1'}},'2026-12-24').error,'NO_BIZDATE');
  assert.equal(parseMarketBreadth({dealTrendInfo:{bizdate:'20261224'},upDownStockInfo:{riseCount:'12',fallCount:'9',steadyCount:'1'}},'2026-12-24').error,'IMPLAUSIBLE_TOTAL:22');
  assert.equal(parseMarketBreadth({dealTrendInfo:{bizdate:'20261224'},upDownStockInfo:{riseCount:'-',fallCount:'490',steadyCount:'50'}},'2026-12-24').error,'INVALID_COUNTS');
  assert.equal(parseMarketBreadth(null,'2026-12-24').status,'NOT_USED');
});
test('the sentence leads with the gap when the index and the breadth disagree', () => {
  const breadth=parseMarketBreadth(fixture,'2026-12-24').breadth!;
  assert.equal(marketBreadthSentence(breadth,'UP'),'코스피는 올랐지만 유가증권시장에서는 내린 종목이 490개로 오른 종목 368개보다 많았다(보합 50개).');
  assert.equal(marketBreadthSentence(breadth,'DOWN'),'유가증권시장에서는 368개 종목이 오르고 490개 종목이 내렸다(보합 50개).');
  assert.equal(marketBreadthSentence({...breadth,rise:600,fall:250,upper:2},'DOWN'),'코스피는 내렸지만 유가증권시장에서는 오른 종목이 600개로 내린 종목 250개보다 많았다(보합 50개, 상한가 2개).');
  assert.equal(marketBreadthSentence(breadth,null),'유가증권시장에서는 368개 종목이 오르고 490개 종목이 내렸다(보합 50개).');
});
test('fetch failures are NOT_USED with the reason', async () => {
  assert.equal((await fetchMarketBreadth('2026-12-24',fetcherOf({},503))).error,'HTTP_503');
  const thrown=(async()=>{throw new Error('network down')}) as unknown as typeof fetch;
  assert.equal((await fetchMarketBreadth('2026-12-24',thrown)).error,'network down');
});
test('the Korea close prints the tally after the lead, lists the source and its PASS row', async () => {
  const v=view();v.sessionDate='2026-12-24';
  const kospi=v.indexMetrics.find(metric=>/KOSPI|코스피/i.test(metric.label));assert.ok(kospi);kospi.direction='UP';
  const audit:InternalSourceAuditEntry[]=[],sources=v.sources.length;
  await attachMarketBreadthNotice(v,audit,'2026-12-24T08:10:00Z',fetcherOf(fixture));
  assert.equal(v.marketBreadthNotice,'코스피는 올랐지만 유가증권시장에서는 내린 종목이 490개로 오른 종목 368개보다 많았다(보합 50개).');
  assert.equal(audit.length,1);assert.equal(audit[0]?.sourceId,'naver:kospi:breadth');assert.equal(audit[0]?.status,'PASS');assert.equal(audit[0]?.referenceDate,'2026-12-24');
  assert.equal(v.sources.length,sources+1);assert.equal(v.sources.at(-1)?.url,KOREA_BREADTH_SOURCE.url);
  const html=renderKoreaEditorialArticle(v).html;
  const lead=html.indexOf('data-section="editorial-lead"'),breadth=html.indexOf('data-section="korea-breadth"');
  assert.ok(lead>=0&&breadth>lead,'tally comes after the lead');
  assert.match(html,/내린 종목이 490개로 오른 종목 368개보다 많았다/);
});
test('a stale tally (holiday or not yet updated) changes nothing but the NOT_USED row', async () => {
  const v=view();v.sessionDate='2026-12-23';const sources=v.sources.length,before=renderKoreaEditorialArticle(v).html;
  const audit:InternalSourceAuditEntry[]=[];
  await attachMarketBreadthNotice(v,audit,'2026-12-23T08:10:00Z',fetcherOf(fixture));
  assert.equal(v.marketBreadthNotice,undefined);assert.equal(v.sources.length,sources);
  assert.equal(audit[0]?.status,'NOT_USED');assert.equal(audit[0]?.error,'BIZDATE_MISMATCH:20261224');
  assert.equal(renderKoreaEditorialArticle(v).html,before);
});
