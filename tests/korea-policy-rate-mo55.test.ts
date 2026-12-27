import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {BOK_BASE_RATE_SOURCE,bokRateDecisionSentence,fetchBokBaseRateDecision,isBokMpcDate,parseBokBaseRate} from '../src/operations/bok-base-rate.js';
import {attachPolicyRateNotice,type InternalSourceAuditEntry} from '../src/operations/internal-live-daily.js';
import type {KoreaMarketDailyViewModel} from '../src/intelligence/daily-masters.js';
import {renderKoreaEditorialArticle} from '../src/publishers/editorial-article.js';
import {buildProductionVerification} from '../src/production/verification-artifact.js';
import type {LiveDailyPayload} from '../src/operations/live-daily.js';

// MO-55 (#97, 12/06~): the 11/26 Korea close named the 금통위 0 times; ECOS 722Y001 shows 3.00% → 3.25% that day.
// Fixtures are real ECOS StatisticSearch answers (sample key, read 2026-12-26).
const nov=JSON.parse(readFileSync('tests/fixtures/ecos-base-rate-20261126.json','utf8')) as unknown;
const oct=JSON.parse(readFileSync('tests/fixtures/ecos-base-rate-20261022.json','utf8')) as unknown;
const KEY='test-ecos-key-do-not-log';
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}});

test('ECOS rows → the decision on the meeting day against the latest earlier day', () => {
  assert.deepEqual(parseBokBaseRate(nov,'2026-11-26'),{date:'2026-11-26',previous:3,current:3.25});
  assert.deepEqual(parseBokBaseRate(oct,'2026-10-22'),{date:'2026-10-22',previous:3,current:3});
  // No row for the day itself (not published yet), no earlier row, or the 'no data' answer: nothing.
  assert.equal(parseBokBaseRate(nov,'2026-11-27'),null);
  assert.equal(parseBokBaseRate({StatisticSearch:{row:[{TIME:'20261126',DATA_VALUE:'3.25',ITEM_CODE1:'0101000'}]}},'2026-11-26'),null);
  assert.equal(parseBokBaseRate({RESULT:{CODE:'INFO-200',MESSAGE:'해당하는 데이터가 없습니다.'}},'2026-11-26'),null);
  // A row of another item or an unreadable value is never used.
  assert.equal(parseBokBaseRate({StatisticSearch:{row:[{TIME:'20261125',DATA_VALUE:'3',ITEM_CODE1:'0101000'},{TIME:'20261126',DATA_VALUE:'4.5',ITEM_CODE1:'0102000'}]}},'2026-11-26'),null);
  assert.equal(parseBokBaseRate({StatisticSearch:{row:[{TIME:'20261125',DATA_VALUE:'3'},{TIME:'20261126',DATA_VALUE:'-'}]}},'2026-11-26'),null);
});

test('the sentence says raise, cut or hold with both levels', () => {
  assert.equal(bokRateDecisionSentence({date:'2026-11-26',previous:3,current:3.25}),'한국은행 금융통화위원회는 이날 기준금리를 연 3.00%에서 3.25%로 0.25%포인트 인상했다.');
  assert.equal(bokRateDecisionSentence({date:'2026-10-22',previous:3,current:3}),'한국은행 금융통화위원회는 이날 기준금리를 연 3.00%로 동결했다.');
  assert.equal(bokRateDecisionSentence({date:'2027-01-14',previous:3.25,current:2.75}),'한국은행 금융통화위원회는 이날 기준금리를 연 3.25%에서 2.75%로 0.50%포인트 인하했다.');
});

test('only a 금통위 day sends a request; no key or no row for the day prints nothing', async () => {
  assert.equal(isBokMpcDate('2026-11-26'),true);assert.equal(isBokMpcDate('2026-11-25'),false);
  let calls=0;const counting:typeof fetch=async()=>{calls++;return json(nov)};
  assert.equal(await fetchBokBaseRateDecision('2026-11-25',counting,{BOK_ECOS_API_KEY:KEY}),null);
  assert.equal(calls,0);
  assert.deepEqual(await fetchBokBaseRateDecision('2026-11-26',counting,{}),{decision:null,status:'NOT_USED',recordCount:0,error:'BOK_ECOS_API_KEY_MISSING'});
  assert.equal(calls,0);
  const empty=await fetchBokBaseRateDecision('2026-11-26',async()=>json({RESULT:{CODE:'INFO-200'}}),{BOK_ECOS_API_KEY:KEY});
  assert.deepEqual(empty,{decision:null,status:'NOT_USED',recordCount:0,error:'BOK_BASE_RATE_DAY_NOT_PUBLISHED'});
  const failed=await fetchBokBaseRateDecision('2026-11-26',async()=>json({},500),{BOK_ECOS_API_KEY:KEY},{retries:0});
  assert.deepEqual(failed,{decision:null,status:'NOT_USED',recordCount:0,error:'BOK_ECOS_HTTP_500'});
  const thrown=await fetchBokBaseRateDecision('2026-11-26',async()=>{throw new Error('connect ECONNRESET '+KEY)},{BOK_ECOS_API_KEY:KEY});
  assert.equal(thrown?.error,'BOK_ECOS_REQUEST_FAILED');
});

test('the request asks 722Y001/D/0101000 for the three weeks up to the meeting day', async () => {
  let asked='';
  const result=await fetchBokBaseRateDecision('2026-11-26',async input=>{asked=String(input);return json(nov)},{BOK_ECOS_API_KEY:KEY});
  assert.equal(result?.status,'PASS');assert.equal(result?.recordCount,10);
  assert.match(asked,/\/api\/StatisticSearch\/test-ecos-key-do-not-log\/json\/kr\/1\/40\/722Y001\/D\/20261105\/20261126\/0101000$/);
});

test('attach: the Korea close prints the decision beside FX, lists the BOK page with a PASS row, and keeps provenance', async () => {
  const view=JSON.parse(readFileSync('tests/fixtures/korea-view-20261211.json','utf8')) as KoreaMarketDailyViewModel;
  view.sessionDate='2026-11-26';
  const at='2026-11-26T08:10:00Z',audit:InternalSourceAuditEntry[]=view.sources.map((item,index)=>({sourceId:'s:'+index,category:'KOREA_MARKET' as const,url:item.url,status:'PASS' as const,recordCount:1,collectedAt:at,error:null}));
  const before=audit.length;
  await attachPolicyRateNotice(view,audit,at,async()=>json(nov),{BOK_ECOS_API_KEY:KEY});
  assert.equal(view.policyRateNotice,'한국은행 금융통화위원회는 이날 기준금리를 연 3.00%에서 3.25%로 0.25%포인트 인상했다.');
  assert.equal(audit.length,before+1);
  const row=audit.at(-1)!;
  assert.equal(row.sourceId,'official:bok:base-rate');assert.equal(row.status,'PASS');assert.equal(row.url,BOK_BASE_RATE_SOURCE.url);assert.equal(row.referenceDate,'2026-11-26');
  assert.doesNotMatch(JSON.stringify(audit),/test-ecos-key/);
  assert.equal(view.sources.at(-1)?.url,BOK_BASE_RATE_SOURCE.url);
  const render=renderKoreaEditorialArticle(view);
  assert.match(render.html,/data-section="korea-policy-rate"[^>]*>한국은행 금융통화위원회는 이날 기준금리를 연 3\.00%에서 3\.25%로 0\.25%포인트 인상했다\./);
  assert.ok(render.html.indexOf('korea-policy-rate')<render.html.indexOf('data-section="related"'));
  const payload={schemaVersion:'1.0',session:{state:'COMPLETED',observedDate:view.sessionDate,completedAt:at},unit:{publicationId:view.publicationId,category:'KOREA_MARKET',observedDate:view.sessionDate,title:view.title,label:render.label,sourceCount:view.sources.length,itemCount:1,readiness:'READY',readinessReasons:[],viewModel:view,render}} as unknown as LiveDailyPayload;
  const verified=buildProductionVerification(payload,'internal',audit,at);
  assert.equal(verified.provenancePass,true);assert.equal(verified.sourceLinksPass,true);
});

test('attach: an ordinary day adds nothing; a 금통위 day without the row adds only a NOT_USED row', async () => {
  const plain=JSON.parse(readFileSync('tests/fixtures/korea-view-20261211.json','utf8')) as KoreaMarketDailyViewModel;
  plain.sessionDate='2026-11-25';const sources=plain.sources.length,audit:InternalSourceAuditEntry[]=[];
  await attachPolicyRateNotice(plain,audit,'2026-11-25T08:10:00Z',async()=>json(nov),{BOK_ECOS_API_KEY:KEY});
  assert.equal(plain.policyRateNotice,undefined);assert.equal(audit.length,0);assert.equal(plain.sources.length,sources);
  assert.doesNotMatch(renderKoreaEditorialArticle(plain).html,/korea-policy-rate/);
  const late=JSON.parse(readFileSync('tests/fixtures/korea-view-20261211.json','utf8')) as KoreaMarketDailyViewModel;
  late.sessionDate='2026-11-26';const lateAudit:InternalSourceAuditEntry[]=[];
  await attachPolicyRateNotice(late,lateAudit,'2026-11-26T08:10:00Z',async()=>json({RESULT:{CODE:'INFO-200'}}),{BOK_ECOS_API_KEY:KEY});
  assert.equal(late.policyRateNotice,undefined);assert.equal(late.sources.length,sources);
  assert.deepEqual(lateAudit.map(row=>[row.sourceId,row.status,row.error]),[['official:bok:base-rate','NOT_USED','BOK_BASE_RATE_DAY_NOT_PUBLISHED']]);
});

test('an unchanged rate is not printed until ECOS pre-filling is ruled out', async () => {
  const flat={StatisticSearch:{row:[{TIME:'20261125',DATA_VALUE:'3'},{TIME:'20261126',DATA_VALUE:'3'}]}};
  assert.deepEqual(await fetchBokBaseRateDecision('2026-11-26',async()=>json(flat),{BOK_ECOS_API_KEY:KEY}),{decision:null,status:'NOT_USED',recordCount:2,error:'BOK_BASE_RATE_UNCHANGED_UNCONFIRMED'});
});
