import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {withWas,collectAnnualScorecard,lastSessionOfYear,parseYahooKoreaChart,renderAnnualScorecard,SCORECARD_2026,scorecardTitle,withRo,type ScorecardData} from '../src/operations/annual-scorecard.js';
import {featureProblems,loadFeature,FEATURE_LABEL} from '../src/operations/feature-post.js';
import {buildFeatureHtml} from '../src/operations/feature-builders.js';
import {aiTonePhrasesIn} from '../src/quality/ai-tone.js';
import type {KoreaOfficialSourceAdapter} from '../src/operations/korea-official.js';

// Synthetic fixtures (tests/fixtures/annual-scorecard): made-up levels, real calendar dates. Not market data.
const fixture=(name:string)=>readFileSync(new URL('../../tests/fixtures/annual-scorecard/'+name,import.meta.url),'utf8');
const AT='2026-12-30T07:00:00Z';// 16:00 KST, after the last 2026 KRX close; NYSE last completed = 2026-12-29
type Routes=Record<string,string|null>;
const ROUTES:Routes={
  'm.stock.naver.com/api/index/KOSPI/price':fixture('naver-kospi.json'),'m.stock.naver.com/api/index/KOSDAQ/price':fixture('naver-kosdaq.json'),
  '/v8/finance/chart/%5EKS11':fixture('yahoo-ks11.json'),'/v8/finance/chart/%5EKQ11':fixture('yahoo-kq11.json'),'/v8/finance/chart/%5EDJI':fixture('yahoo-dji.json'),
  'id=SP500&':fixture('fred-sp500.csv'),'id=NASDAQCOM&':fixture('fred-nasdaqcom.csv'),'id=DJIA&':fixture('fred-djia.csv'),'id=DEXKOUS&':fixture('fred-dexkous.csv'),
};
function fetcherFor(over:Routes={}){
  const calls:string[]=[];const routes={...ROUTES,...over};
  const fetcher=(async(input:string|URL)=>{const url=String(input);calls.push(url);const hit=Object.entries(routes).find(([key])=>url.includes(key));return hit&&hit[1]!==null?new Response(hit[1],{status:200}):new Response('missing',{status:404})}) as typeof fetch;
  return {fetcher,calls};
}
const run=(over:Routes={},at=AT,environment:NodeJS.ProcessEnv={},krx?:KoreaOfficialSourceAdapter)=>collectAnnualScorecard(at,SCORECARD_2026,{fetcher:fetcherFor(over).fetcher,environment,...(krx?{krx}:{})});
async function ready(over:Routes={}):Promise<ScorecardData>{const result=await run(over);assert.equal(result.state,'READY',JSON.stringify(result));return (result as {data:ScorecardData}).data}

test('calendar: last 2026 sessions are KRX 12/30 and NYSE 12/31', () => {
  assert.equal(lastSessionOfYear('KOREA',2026),'2026-12-30');
  assert.equal(lastSessionOfYear('US',2026),'2026-12-31');
});
test('number particles: 로/으로', () => {
  assert.equal(withRo('1,200.00'),'1,200.00으로');assert.equal(withRo('4,512.36'),'4,512.36으로');assert.equal(withRo('4,512.35'),'4,512.35로');assert.equal(withRo('101.21'),'101.21로');
  assert.equal(withWas('47,040.00'),'47,040.00이었다');assert.equal(withWas('47,040.25'),'47,040.25였다');
});
test('Yahoo Korea chart uses the closed quote when the last row is empty', () => {
  const points=parseYahooKoreaChart(JSON.parse(fixture('yahoo-kq11.json')));
  assert.deepEqual(points.at(-1),{date:'2026-12-30',value:450.02});
  assert.equal(points.find(point=>point.date==='2025-12-30')?.value,500);
});

test('READY: every row is a fetched close with its date and source', async () => {
  const data=await ready();
  assert.equal(data.koreaFinalDate,'2026-12-30');assert.equal(data.usSessionDate,'2026-12-29');
  const row=(key:string)=>data.rows.find(item=>item.key===key)!;
  assert.deepEqual([row('kospi').base,row('kospi').latest],[{date:'2025-12-30',value:1000},{date:'2026-12-30',value:1200}]);
  assert.equal(row('kospi').changePct.toFixed(2),'20.00');assert.equal(row('kosdaq').changePct.toFixed(2),'-10.00');
  assert.equal(row('kospi').latestSource,'네이버금융');assert.equal(row('kospi').latestCheck,'Yahoo Finance');assert.equal(row('kospi').baseSource,'Yahoo Finance');
  assert.equal(row('kospi').dayChangePct,0.84);
  assert.deepEqual([row('sp500').base.date,row('sp500').latest.date,row('sp500').changePct.toFixed(2),row('sp500').baseSource],['2025-12-31','2026-12-29','10.00','FRED(세인트루이스 연방준비은행)']);
  // FRED DJIA has no 12/29 value yet: the whole row comes from Yahoo (both closes from one provider).
  assert.deepEqual([row('dow').baseSource,row('dow').latestSource,row('dow').latest.value,row('dow').changePct.toFixed(2)],['Yahoo Finance','Yahoo Finance',47040,'-2.00']);
  assert.deepEqual([row('usdkrw').base,row('usdkrw').latest],[{date:'2025-12-31',value:1438.5},{date:'2026-12-22',value:1395.25}]);
  assert.ok(data.audit.some(item=>item.sourceId==='fred:dow'&&item.status==='FAILED'));
  assert.ok(data.audit.some(item=>item.sourceId==='krx:base'&&item.status==='NOT_USED'));
});

test('the rendered body passes the feature checks and prints only fetched figures', async () => {
  const data=await ready(),html=renderAnnualScorecard(data);
  assert.deepEqual(featureProblems({slug:SCORECARD_2026.slug,title:scorecardTitle(),labels:[FEATURE_LABEL],html,notBefore:null},{heroOnDisk:true}),[]);
  assert.deepEqual(aiTonePhrasesIn(html),[]);
  for(const text of ['코스피는 이날 1,200.00으로 장을 마쳐 2025년 마지막 거래일(12월 30일) 종가 1,000.00보다 20.00% 올랐다','코스닥은 450.00으로 마감해 1년 전 500.00보다 10.00% 내렸다',
    '코스피는 한 해 동안 200.00포인트 올랐고, 코스닥은 50.00포인트 내렸다','폐장일 하루 등락률은 코스피 +0.84%, 코스닥 -2.17%였다',
    'S&amp;P 500 +10.00%, 나스닥 +20.00%, 다우존스 -2.00%','12월 31일(현지시간)까지 거래하므로 2026년 연간 수익률은 그날 종가로 확정된다',
    '12월 22일 1달러당 1,395.25원으로, 2025년 12월 31일 1,438.50원보다 43.25원 내렸다','2025년 12월 30일 종가 Yahoo Finance, 2026년 12월 30일 종가 네이버금융(Yahoo Finance와 대조)',
    'Yahoo Finance 2025년 12월 31일·2026년 12월 29일 종가','다우존스 47,040.00이었다','FRED(미 연준 H.10) 2025년 12월 31일·2026년 12월 22일 고시값','https://fred.stlouisfed.org/series/SP500'])assert.ok(html.includes(text),text);
  assert.ok(!/query[12]\.finance\.yahoo\.com|\/api\//.test(html.match(/href="[^"]*"/g)!.join(' ')));
  assert.ok(!/다음 (기사|편)|이어서 (전해|다룰)/.test(html));
});

test('HOLD before the last KRX close of the year (no partial article)', async () => {
  const result=await run({},'2026-12-30T05:00:00Z');
  assert.deepEqual(result.state==='HOLD'&&result.reasons,['KOREA_FINAL_SESSION_MISMATCH:2026-12-29:2026-12-30']);
});
test('HOLD when a core close is missing, mismatched or not for the expected date', async () => {
  const reasons=async(over:Routes)=>{const result=await run(over);assert.equal(result.state,'HOLD');return result.state==='HOLD'?result.reasons:[]};
  const naverNoFinal=JSON.stringify(JSON.parse(fixture('naver-kospi.json')).slice(1));
  assert.deepEqual(await reasons({'m.stock.naver.com/api/index/KOSPI/price':naverNoFinal}),['KOSPI_FINAL_CLOSE_MISSING:2026-12-30']);
  const off=JSON.stringify(JSON.parse(fixture('naver-kospi.json')).map((row:{localTradedAt:string;closePrice:string})=>row.localTradedAt==='2026-12-30'?{...row,closePrice:'1,200.30'}:row));
  assert.deepEqual(await reasons({'m.stock.naver.com/api/index/KOSPI/price':off}),['KOSPI_FINAL_CROSSCHECK_MISMATCH:1200.3:1200']);
  // A base row on 2025-12-29 only (12/30 missing) is not accepted as the 2025 last close.
  const ks=JSON.parse(fixture('yahoo-ks11.json'));const result=ks.chart.result[0];result.timestamp.splice(2,1);result.indicators.quote[0].close.splice(2,1);
  assert.deepEqual(await reasons({'/v8/finance/chart/%5EKS11':JSON.stringify(ks)}),['KOSPI_BASE_CLOSE_MISSING:2025-12-30']);
  assert.deepEqual(await reasons({'/v8/finance/chart/%5EKS11':null}),['KOSPI_BASE_CLOSE_MISSING:2025-12-30']);
  // FRED and Yahoo both stop at 12/28 for the Dow: the session does not match NYSE's last completed day.
  const dji=JSON.parse(fixture('yahoo-dji.json'));dji.chart.result[0].timestamp.pop();dji.chart.result[0].indicators.quote[0].close.pop();
  assert.deepEqual(await reasons({'/v8/finance/chart/%5EDJI':JSON.stringify(dji)}),['DOW_SESSION_MISMATCH:2026-12-28:2026-12-29']);
  assert.deepEqual(await reasons({'id=SP500&':null}),['SP500_BASE_CLOSE_MISSING:2025-12-31']);
});
test('USD/KRW is optional: stale or missing leaves the row out', async () => {
  const stale=await ready({'id=DEXKOUS&':'observation_date,DEXKOUS\n2025-12-31,1438.50\n2026-12-11,1400.00\n'});
  assert.ok(!stale.rows.some(row=>row.key==='usdkrw'));assert.ok(!renderAnnualScorecard(stale).includes('원/달러'));
  assert.ok(!(await ready({'id=DEXKOUS&':null})).rows.some(row=>row.key==='usdkrw'));
});
test('KRX base cross-check (when KRX_AUTH_KEY is set) holds on a mismatch', async () => {
  const krx=(kospi:number):KoreaOfficialSourceAdapter=>({adapterId:'fake',fetch:async(date)=>({observations:[{field:'KOSPI',observedDate:date,value:kospi,provider:'KRX',sourceUrl:'x'},{field:'KOSDAQ',observedDate:date,value:500,provider:'KRX',sourceUrl:'x'}],audit:[],requiredProviderAvailable:true,reasonCode:null})});
  const ok=await run({},AT,{KRX_AUTH_KEY:'k'},krx(1000.01));
  assert.equal(ok.state,'READY');assert.equal(ok.state==='READY'&&ok.data.rows[0]!.baseCheck,'한국거래소');
  const bad=await run({},AT,{KRX_AUTH_KEY:'k'},krx(1003));
  assert.deepEqual(bad.state==='HOLD'&&bad.reasons,['KOSPI_BASE_CROSSCHECK_MISMATCH:1000:1003']);
});
test('the scorecard feature is built at run time, never from a stored manuscript', async () => {
  const post=await loadFeature(SCORECARD_2026.slug);
  assert.equal(post.builder,'annual-scorecard-2026');assert.equal(post.html,'');assert.equal(post.title,scorecardTitle());
  assert.equal(post.notBefore,'2026-12-30T15:45:00+09:00');
  assert.ok(featureProblems(post,{heroOnDisk:true}).includes('ARTICLE_WRAPPER'));
  const built=await buildFeatureHtml(post,AT,{fetcher:fetcherFor().fetcher,environment:{}});
  assert.equal(built.state,'READY');
  if(built.state==='READY'){post.html=built.html;assert.deepEqual(featureProblems(post,{heroOnDisk:true}),[]);assert.equal((built.summary.rows as unknown[]).length,6)}
  const held=await buildFeatureHtml(post,AT,{fetcher:fetcherFor({'id=NASDAQCOM&':null,'/v8/finance/chart/%5EIXIC':null}).fetcher,environment:{}});
  assert.deepEqual(held.state==='HOLD'&&held.reasons,['NASDAQ_BASE_CLOSE_MISSING:2025-12-31']);
  assert.deepEqual((await buildFeatureHtml({...post,builder:'nope'},AT)).state,'HOLD');
});
