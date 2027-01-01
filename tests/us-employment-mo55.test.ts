import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {BLS_EMPSIT_RELEASES,BLS_EMPSIT_SOURCE,blsEmploymentSentence,blsReferenceMonth,fetchBlsEmployment,koreanThousands,parseBlsEmployment} from '../src/operations/bls-employment.js';
import {attachEmploymentNotice,type InternalSourceAuditEntry} from '../src/operations/internal-live-daily.js';
import type {USMarketDailyViewModel} from '../src/intelligence/daily-masters.js';
import {renderUSEditorialArticle} from '../src/publishers/editorial-article.js';

// MO-55 (#97, 12/06~): the 12/5 U.S. close (12/4 release of the November report) printed no jobs figure.
// SYNTHETIC TEST DATA (C-22): the series below copy the BLS Public Data API answer SHAPE only. The values are made up for
// the test and are NOT the real BLS figures; the real API could not be read from this environment (daily threshold).
const KEY='test-bls-key-do-not-log';
const series=(id:string,points:Array<[string,string,string]>)=>({status:'REQUEST_SUCCEEDED',responseTime:10,message:[],Results:{series:[{seriesID:id,data:points.map(([year,period,value])=>({year,period,periodName:'',value,footnotes:[{}]}))}]}});
const payrolls=series('CES0000000001',[['2026','M11','150100'],['2026','M10','150000'],['2026','M09','150030'],['2025','M13','149000']]);
const unemployment=series('LNS14000000',[['2026','M11','4.6'],['2026','M10','4.4'],['2026','M09','4.4']]);
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}});
const byUrl:typeof fetch=async input=>json(String(input).includes('CES0000000001')?payrolls:unemployment);

test('release table follows the BLS schedule: release date (ET) → reference month', () => {
  assert.equal(blsReferenceMonth('2026-12-04'),'2026-11');
  assert.equal(blsReferenceMonth('2027-01-08'),'2026-12');
  assert.equal(blsReferenceMonth('2026-12-05'),null);
  assert.equal(Object.keys(BLS_EMPSIT_RELEASES).length,14);
  for(const [date,month] of Object.entries(BLS_EMPSIT_RELEASES)){
    assert.equal(new Date(`${date}T12:00:00Z`).getUTCDay(),5,date+' is a Friday');
    assert.ok(month<date.slice(0,7),date+' covers an earlier month');
  }
});

test('BLS rows → payroll change from the two levels and the rate, only for the release month', () => {
  assert.deepEqual(parseBlsEmployment(payrolls,unemployment,'2026-12-04'),{releaseDate:'2026-12-04',referenceMonth:'2026-11',payrollChangeThousands:100,unemploymentRate:4.6,previousUnemploymentRate:4.4});
  // The release covers November; an answer whose latest month is October (not yet updated) gives nothing.
  const stale=series('CES0000000001',[['2026','M10','150000'],['2026','M09','150030']]);
  assert.equal(parseBlsEmployment(stale,unemployment,'2026-12-04'),null);
  // Not a release day, another series ID, or an unreadable value: nothing.
  assert.equal(parseBlsEmployment(payrolls,unemployment,'2026-12-03'),null);
  assert.equal(parseBlsEmployment(series('CES0500000001',[['2026','M11','1'],['2026','M10','1']]),unemployment,'2026-12-04'),null);
  assert.equal(parseBlsEmployment(payrolls,series('LNS14000000',[['2026','M11','-']]),'2026-12-04'),null);
});

test('LUIN 12/28 review: blank, null, spaces, non-numeric, out-of-range and conflicting values are refused', () => {
  const rateWith=(previous:unknown)=>({status:'REQUEST_SUCCEEDED',Results:{series:[{seriesID:'LNS14000000',data:[{year:'2026',period:'M11',value:'4.6'},{year:'2026',period:'M10',value:previous}]}]}});
  for(const previous of ['','   ',null,undefined,'n/a','99.0','-2.0','0']){
    const report=parseBlsEmployment(payrolls,rateWith(previous),'2026-12-04');
    assert.equal(report?.previousUnemploymentRate,null,'previous '+JSON.stringify(previous));
    assert.equal(blsEmploymentSentence(report!),'미국 노동부 노동통계국(BLS)이 이날 발표한 11월 고용보고서에서 비농업 일자리는 전월보다 10만 명 늘었고, 실업률은 4.6%였다.');
  }
  // A blank current rate or payroll level is never read as 0.
  assert.equal(parseBlsEmployment(payrolls,series('LNS14000000',[['2026','M11',''],['2026','M10','4.4']]),'2026-12-04'),null);
  assert.equal(parseBlsEmployment(series('CES0000000001',[['2026','M11','150100'],['2026','M10',' ']]),unemployment,'2026-12-04'),null);
  // The same month twice with different values: the month is dropped; the same value twice is kept.
  assert.equal(parseBlsEmployment(series('CES0000000001',[['2026','M11','150100'],['2026','M11','150300'],['2026','M10','150000']]),unemployment,'2026-12-04'),null);
  assert.equal(parseBlsEmployment(series('CES0000000001',[['2026','M11','150100'],['2026','M11','150100'],['2026','M10','150000']]),unemployment,'2026-12-04')?.payrollChangeThousands,100);
  assert.equal(parseBlsEmployment(payrolls,series('LNS14000000',[['2026','M11','4.6'],['2026','M10','4.4'],['2026','M10','4.5']]),'2026-12-04')?.previousUnemploymentRate,null);
});

test('the sentence gives the month, the change in 만·천 명 and the rate against the month before', () => {
  assert.equal(koreanThousands(64),'6만4천');assert.equal(koreanThousands(119),'11만9천');assert.equal(koreanThousands(250),'25만');assert.equal(koreanThousands(-7),'7천');
  assert.equal(blsEmploymentSentence({releaseDate:'2026-12-04',referenceMonth:'2026-11',payrollChangeThousands:64,unemploymentRate:4.6,previousUnemploymentRate:4.4}),
    '미국 노동부 노동통계국(BLS)이 이날 발표한 11월 고용보고서에서 비농업 일자리는 전월보다 6만4천 명 늘었고, 실업률은 4.6%로 전월(4.4%)보다 0.2%포인트 올랐다.');
  assert.equal(blsEmploymentSentence({releaseDate:'2027-01-08',referenceMonth:'2026-12',payrollChangeThousands:-32,unemploymentRate:4.5,previousUnemploymentRate:4.5}),
    '미국 노동부 노동통계국(BLS)이 이날 발표한 12월 고용보고서에서 비농업 일자리는 전월보다 3만2천 명 줄었고, 실업률은 4.5%로 전월과 같았다.');
  assert.equal(blsEmploymentSentence({releaseDate:'2027-01-08',referenceMonth:'2026-12',payrollChangeThousands:0,unemploymentRate:4.3,previousUnemploymentRate:null}),
    '미국 노동부 노동통계국(BLS)이 이날 발표한 12월 고용보고서에서 비농업 일자리는 전월과 같았고, 실업률은 4.3%였다.');
});

test('only a release day sends requests; key goes to v2 only, limit and errors print nothing', async () => {
  let calls=0;const counting:typeof fetch=async input=>{calls++;return byUrl(input)};
  assert.equal(await fetchBlsEmployment('2026-12-03',counting,{}),null);assert.equal(calls,0);
  const asked:string[]=[];
  const pass=await fetchBlsEmployment('2026-12-04',async input=>{asked.push(String(input));return byUrl(input)},{});
  assert.equal(pass?.status,'PASS');assert.equal(pass?.recordCount,7);
  assert.deepEqual(asked,['https://api.bls.gov/publicAPI/v1/timeseries/data/CES0000000001','https://api.bls.gov/publicAPI/v1/timeseries/data/LNS14000000']);
  asked.length=0;await fetchBlsEmployment('2026-12-04',async input=>{asked.push(String(input));return byUrl(input)},{BLS_API_KEY:KEY});
  assert.match(asked[0]!,/\/v2\/timeseries\/data\/CES0000000001\?registrationkey=test-bls-key-do-not-log$/);
  const limit=await fetchBlsEmployment('2026-12-04',async()=>json({status:'REQUEST_NOT_PROCESSED',message:['Request could not be serviced, as the daily threshold for total number of requests allocated to the user has been reached.'],Results:{}}),{});
  assert.deepEqual(limit,{report:null,status:'NOT_USED',recordCount:0,error:'BLS_DAILY_THRESHOLD'});
  assert.equal((await fetchBlsEmployment('2026-12-04',async()=>json({},500),{},{retries:0}))?.error,'BLS_HTTP_500');
  const thrown=await fetchBlsEmployment('2026-12-04',async()=>{throw new Error('ECONNRESET '+KEY)},{BLS_API_KEY:KEY});
  assert.deepEqual(thrown,{report:null,status:'NOT_USED',recordCount:0,error:'BLS_REQUEST_FAILED'});
  const stale=await fetchBlsEmployment('2026-12-04',async input=>json(String(input).includes('CES')?series('CES0000000001',[['2026','M10','150000']]):unemployment),{});
  assert.equal(stale?.error,'BLS_REFERENCE_MONTH_NOT_PUBLISHED');
});

test('attach: the U.S. close prints the report after the index paragraph, lists BLS with a PASS row, never the key', async () => {
  const view=JSON.parse(readFileSync('tests/fixtures/us-view-20261207.json','utf8')) as USMarketDailyViewModel;
  const at='2026-12-05T00:00:00Z',audit:InternalSourceAuditEntry[]=[];
  await attachEmploymentNotice(view,'2026-12-04',audit,at,byUrl,{BLS_API_KEY:KEY});
  assert.equal(view.employmentNotice,'미국 노동부 노동통계국(BLS)이 이날 발표한 11월 고용보고서에서 비농업 일자리는 전월보다 10만 명 늘었고, 실업률은 4.6%로 전월(4.4%)보다 0.2%포인트 올랐다.');
  assert.deepEqual(audit.map(row=>[row.sourceId,row.status,row.referenceDate,row.url]),[['official:bls:empsit','PASS','2026-12-04',BLS_EMPSIT_SOURCE.url]]);
  assert.doesNotMatch(JSON.stringify(audit),/test-bls-key/);
  assert.equal(view.sources.filter(item=>item.url===BLS_EMPSIT_SOURCE.url).length,1);
  const html=renderUSEditorialArticle(view).html;
  const at1=html.indexOf('뉴욕증권거래소(NYSE)에서'),at2=html.indexOf('11월 고용보고서에서');
  assert.ok(at1>=0&&at2>at1,'jobs line follows the NYSE close paragraph');
});

test('attach: an ordinary day adds nothing; a release day without the month adds only a NOT_USED row', async () => {
  const plain=JSON.parse(readFileSync('tests/fixtures/us-view-20261207.json','utf8')) as USMarketDailyViewModel;
  const sources=plain.sources.length,audit:InternalSourceAuditEntry[]=[];
  await attachEmploymentNotice(plain,'2026-12-07',audit,'2026-12-08T00:00:00Z',byUrl,{});
  assert.equal(plain.employmentNotice,undefined);assert.equal(audit.length,0);assert.equal(plain.sources.length,sources);
  assert.doesNotMatch(renderUSEditorialArticle(plain).html,/고용보고서에서/);
  const limited=JSON.parse(readFileSync('tests/fixtures/us-view-20261207.json','utf8')) as USMarketDailyViewModel,rows:InternalSourceAuditEntry[]=[];
  await attachEmploymentNotice(limited,'2026-12-04',rows,'2026-12-05T00:00:00Z',async()=>json({status:'REQUEST_NOT_PROCESSED',message:['daily threshold reached'],Results:{}}),{});
  assert.equal(limited.employmentNotice,undefined);assert.equal(limited.sources.length,sources);
  assert.deepEqual(rows.map(row=>[row.sourceId,row.status,row.error]),[['official:bls:empsit','NOT_USED','BLS_DAILY_THRESHOLD']]);
});
