import {koreaPressText} from '../src/publishers/press-article.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {KOREA_BREADTH_SOURCES,breadthTitle,fetchMarketBreadth,marketBreadthSentence,parseMarketBreadth} from '../src/operations/market-breadth.js';
import {attachMarketBreadthNotice,type InternalSourceAuditEntry} from '../src/operations/internal-live-daily.js';
import {renderKoreaEditorialArticle} from '../src/publishers/editorial-article.js';
import type {KoreaMarketDailyViewModel} from '../src/intelligence/daily-masters.js';

// MO-73 (#97 12/11·12/17, benchmark 12/27): top '코스피 마감' posts lead with the rise/fall tally and, when it disagrees
// with the index, put it in the title ('지수는 올랐는데 내린 종목 378개'); they give KOSDAQ too. Ours named only the
// search-top stocks. Fixtures: Naver integration read 12/27 for the 12/24 session (KOSPI +0.44%, KOSDAQ down).
const kospiFixture=JSON.parse(readFileSync('tests/fixtures/naver-kospi-integration-20261224.json','utf8')) as Record<string,unknown>;
const kosdaqFixture=JSON.parse(readFileSync('tests/fixtures/naver-kosdaq-integration-20261224.json','utf8')) as Record<string,unknown>;
const view=()=>JSON.parse(readFileSync('tests/fixtures/korea-view-20261211.json','utf8')) as KoreaMarketDailyViewModel;
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}});
const fetcherOf=(kospi:unknown,kosdaq:unknown,status=200):typeof fetch=>(async(url:string|URL|Request)=>json(String(url).includes('KOSDAQ')?kosdaq:kospi,status)) as typeof fetch;
const kospi=()=>parseMarketBreadth(kospiFixture,'2026-12-24','KOSPI').breadth!;
const kosdaq=()=>parseMarketBreadth(kosdaqFixture,'2026-12-24','KOSDAQ').breadth!;
/** The 12/11 fixture view set up as the 12/24 session: KOSPI up, KOSDAQ down, the usual '…<top stock>' title. */
function view1224():KoreaMarketDailyViewModel {
  const v=view();v.sessionDate='2026-12-24';v.title='12월 24일 코스피 마감, 0.44% 올라 5,246.43…삼성전자 1.7% 상승';
  for(const metric of v.indexMetrics)metric.direction=/KOSPI|코스피/i.test(metric.label)?'UP':'DOWN';
  return v;
}

test('session-dated tallies are parsed per market', () => {
  assert.deepEqual(kospi(),{market:'KOSPI',date:'2026-12-24',rise:368,fall:490,steady:50,upper:0,lower:0});
  assert.deepEqual(kosdaq(),{market:'KOSDAQ',date:'2026-12-24',rise:728,fall:919,steady:101,upper:2,lower:0});
  // A KOSDAQ-sized tally is not a KOSPI tally.
  assert.equal(parseMarketBreadth(kosdaqFixture,'2026-12-24','KOSPI').error,'IMPLAUSIBLE_TOTAL:1748');
});
test('another day, a missing block or a partial tally is NOT_USED, never a guess', () => {
  assert.equal(parseMarketBreadth(kospiFixture,'2026-12-23').error,'BIZDATE_MISMATCH:20261224');
  assert.equal(parseMarketBreadth({dealTrendInfo:{bizdate:'20261224'}},'2026-12-24').error,'NO_UP_DOWN_INFO');
  assert.equal(parseMarketBreadth({upDownStockInfo:{riseCount:'1',fallCount:'1',steadyCount:'1'}},'2026-12-24').error,'NO_BIZDATE');
  assert.equal(parseMarketBreadth({dealTrendInfo:{bizdate:'20261224'},upDownStockInfo:{riseCount:'12',fallCount:'9',steadyCount:'1'}},'2026-12-24').error,'IMPLAUSIBLE_TOTAL:22');
  assert.equal(parseMarketBreadth({dealTrendInfo:{bizdate:'20261224'},upDownStockInfo:{riseCount:'-',fallCount:'490',steadyCount:'50'}},'2026-12-24').error,'INVALID_COUNTS');
  assert.equal(parseMarketBreadth(null,'2026-12-24').status,'NOT_USED');
});
test('the sentence: disagreement first, same direction said so, KOSDAQ as a second clause', () => {
  assert.equal(marketBreadthSentence(kospi(),'UP',kosdaq(),'DOWN'),'코스피는 올랐지만 유가증권시장에서는 내린 종목이 490개로 오른 종목 368개보다 많았다(보합 50개). 코스닥에서는 728개 종목이 오르고 919개 종목이 내렸다(보합 101개, 상한가 2개).');
  assert.equal(marketBreadthSentence(kospi(),'DOWN'),'종목 수도 지수와 같은 방향이었다. 유가증권시장에서 내린 종목은 490개로 오른 종목 368개보다 많았다(보합 50개).');
  assert.equal(marketBreadthSentence({...kospi(),rise:411,fall:323},'UP'),'종목 수도 지수와 같은 방향이었다. 유가증권시장에서 오른 종목은 411개로 내린 종목 323개보다 많았다(보합 50개).');
  assert.equal(marketBreadthSentence({...kospi(),rise:600,fall:250,upper:2},'DOWN'),'코스피는 내렸지만 유가증권시장에서는 오른 종목이 600개로 내린 종목 250개보다 많았다(보합 50개, 상한가 2개).');
  assert.equal(marketBreadthSentence(kospi(),'UP',kosdaq(),'UP'),'코스피는 올랐지만 유가증권시장에서는 내린 종목이 490개로 오른 종목 368개보다 많았다(보합 50개). 코스닥도 지수는 올랐지만 내린 종목이 919개로 오른 종목 728개보다 많았다(보합 101개, 상한가 2개).');
  assert.equal(marketBreadthSentence(kospi(),null),'유가증권시장에서는 368개 종목이 오르고 490개 종목이 내렸다(보합 50개).');
});
test('코스닥도 is written only when KOSPI showed the same split', () => {
  for(const direction of ['DOWN','FLAT','UP'] as const){
    const sentence=marketBreadthSentence(kospi(),direction,kosdaq(),'UP');
    assert.equal(sentence.includes('코스닥도 지수는 올랐지만'),direction==='UP');
    assert.equal(sentence.includes('코스닥은 지수가 올랐지만'),direction!=='UP');
  }
});

test('the title ends with the tally only on a clear KOSPI disagreement', () => {
  const title='12월 24일 코스피 마감, 0.44% 올라 5,246.43…삼성전자 1.7% 상승';
  assert.equal(breadthTitle(title,kospi(),'UP'),'12월 24일 코스피 마감, 0.44% 올라 5,246.43…내린 종목 490개, 오른 종목보다 많아');
  assert.equal(breadthTitle(title,{...kospi(),rise:600,fall:250},'DOWN'),'12월 24일 코스피 마감, 0.44% 올라 5,246.43…오른 종목 600개, 내린 종목보다 많아');
  assert.equal(breadthTitle(title,kospi(),'DOWN'),title,'same direction: unchanged');
  assert.equal(breadthTitle(title,{...kospi(),rise:460,fall:490},'UP'),title,'gap under 50: unchanged');
  const flow='12월 22일 코스피 마감, 2.21% 급락 5,173.41…외국인 1조1천억 순매도';
  assert.equal(breadthTitle(flow,{...kospi(),rise:600,fall:250},'DOWN'),flow,'foreign-flow driver is kept');
  const long='12월 22일 코스피 마감, 반도체 수출통제 우려에 2.21% 급락 5,173.41…SK하이닉스 5.2% 하락';
  assert.equal(breadthTitle(long,{...kospi(),rise:600,fall:250},'DOWN'),long,'over 65 characters: unchanged');
  assert.equal(breadthTitle('국내증시 정리',kospi(),'UP'),'국내증시 정리');
});
test('fetch failures are NOT_USED with the reason', async () => {
  assert.equal((await fetchMarketBreadth('2026-12-24',fetcherOf({},{},503))).error,'HTTP_503');
  const thrown=(async()=>{throw new Error('network down')}) as unknown as typeof fetch;
  assert.equal((await fetchMarketBreadth('2026-12-24',thrown,'KOSDAQ')).error,'network down');
});
test('the Korea close prints the tally directly after the lead, retitles, and lists both sources with PASS rows', async () => {
  const v=view1224(),audit:InternalSourceAuditEntry[]=[],sources=v.sources.length;
  await attachMarketBreadthNotice(v,audit,'2026-12-24T08:10:00Z',fetcherOf(kospiFixture,kosdaqFixture));
  assert.match(v.marketBreadthNotice??'',/^코스피는 올랐지만 유가증권시장에서는 내린 종목이 490개로 오른 종목 368개보다 많았다\(보합 50개\)\. 코스닥에서는 728개/);
  assert.equal(v.title,'12월 24일 코스피 마감, 0.44% 올라 5,246.43…내린 종목 490개, 오른 종목보다 많아');
  assert.deepEqual(audit.map(row=>[row.sourceId,row.status,row.referenceDate]),[['naver:kospi:breadth','PASS','2026-12-24'],['naver:kosdaq:breadth','PASS','2026-12-24']]);
  assert.deepEqual(v.sources.slice(sources).map(item=>item.url),[KOREA_BREADTH_SOURCES.KOSPI.url,KOREA_BREADTH_SOURCES.KOSDAQ.url]);
  const html=renderKoreaEditorialArticle(v).html;
  // Codex P2 (#373): the tally follows the lead (and its cause quotes, Clark M5), never the end of the lead block.
  const tally=html.indexOf('data-section="korea-breadth"'),between=html.slice(html.indexOf('data-section="editorial-lead"'),tally).split('<p ').slice(1,-1);
  assert.ok(html.indexOf('data-section="editorial-lead"')>=0&&tally>0);
  assert.equal(between.length,koreaPressText(v).tallyAfter);
  assert.ok(between.every(paragraph=>paragraph.includes('전했다.')),'only cause quotes may sit between the lead and the tally');
});
test('KOSDAQ failing alone keeps the KOSPI sentence and lists only the KOSPI source', async () => {
  const v=view1224(),audit:InternalSourceAuditEntry[]=[],sources=v.sources.length;
  await attachMarketBreadthNotice(v,audit,'2026-12-24T08:10:00Z',fetcherOf(kospiFixture,{dealTrendInfo:{bizdate:'20261223'},upDownStockInfo:{}}));
  assert.equal(v.marketBreadthNotice,'코스피는 올랐지만 유가증권시장에서는 내린 종목이 490개로 오른 종목 368개보다 많았다(보합 50개).');
  assert.equal(audit[1]?.status,'NOT_USED');assert.equal(audit[1]?.error,'BIZDATE_MISMATCH:20261223');
  assert.deepEqual(v.sources.slice(sources).map(item=>item.url),[KOREA_BREADTH_SOURCES.KOSPI.url]);
});
test('a stale KOSPI tally (holiday or not yet updated) changes nothing but the NOT_USED rows', async () => {
  const v=view();v.sessionDate='2026-12-23';const sources=v.sources.length,title=v.title,before=renderKoreaEditorialArticle(v).html;
  const audit:InternalSourceAuditEntry[]=[];
  await attachMarketBreadthNotice(v,audit,'2026-12-23T08:10:00Z',fetcherOf(kospiFixture,kosdaqFixture));
  assert.equal(v.marketBreadthNotice,undefined);assert.equal(v.title,title);assert.equal(v.sources.length,sources);
  assert.deepEqual(audit.map(row=>row.status),['NOT_USED','NOT_USED']);
  assert.equal(renderKoreaEditorialArticle(v).html,before);
});
test('with a lead cause quote the tally follows the quote, not splits it from the lead (Clark M5)', () => {
  const v=JSON.parse(readFileSync(new URL('../../tests/fixtures/korea-view-20261211.json',import.meta.url),'utf8')) as KoreaMarketDailyViewModel;
  v.marketBreadthNotice='유가증권시장에서는 100개 종목이 오르고 800개 종목이 내렸다.';
  const html=renderKoreaEditorialArticle(v).html,cause=html.indexOf('위험회피 심리'),tally=html.indexOf('data-section="korea-breadth"');
  assert.ok(cause>0&&cause<tally);
  assert.equal(html.indexOf('<p ',cause),tally-3);
});
