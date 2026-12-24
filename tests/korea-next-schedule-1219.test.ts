import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pickNextSchedule,scheduleClosing,loadNextSchedule,kstWhen} from '../src/operations/next-schedule.js';
import type {CalendarEvent} from '../src/operations/weekly-review.js';
import {readFileSync} from 'node:fs';
import {koreaPressText} from '../src/publishers/press-article.js';
import type {KoreaMarketDailyViewModel} from '../src/intelligence/daily-masters.js';
import {attachNextSchedule,type InternalSourceAuditEntry} from '../src/operations/internal-live-daily.js';
import {FF_CALENDAR_PAGE,parseForexFactory,weekWindow} from '../src/operations/weekly-review.js';
import {buildProductionVerification} from '../src/production/verification-artifact.js';
import {renderKoreaEditorialArticle} from '../src/publishers/editorial-article.js';
import type {LiveDailyPayload} from '../src/operations/live-daily.js';

const kstLabel=(at:string)=>{const d=new Date(Date.parse(at)+9*3600_000).toISOString();return `${d.slice(5,7)}/${d.slice(8,10)}(x) ${d.slice(11,16)}`};
const ev=(at:string,countryLabel:string,koreanTitle:string|null,group:string|null,impact:'High'|'Medium'='High',source?:'BOK'|'NYSE'|'KRX'):CalendarEvent=>
  ({at,kstLabel:kstLabel(at),country:countryLabel==='미국'?'USD':'XXX',countryLabel,title:'t',koreanTitle,group,impact,forecast:'',previous:'',...(source?{source}:{})});
// 12/15 week calendar shape (ops-data data/weekly/2026-12-07/evidence.json).
const calendar=[
  ev('2026-12-15T07:00:00.000Z','영국','실업률','고용보고서'),
  ev('2026-12-15T13:30:00.000Z','미국','근원 생산자물가(PPI·전월비)','PPI'),
  ev('2026-12-15T13:30:00.000Z','미국','생산자물가(PPI·전월비)','PPI'),
  ev('2026-12-15T15:00:00.000Z','미국','소비자신뢰지수',null,'Medium'),
  ev('2026-12-16T00:00:00.000Z','한국','휴장',null,'High','KRX'),
  ev('2026-12-16T13:30:00.000Z','미국','소매판매(전월비)',null),
  ev('2026-12-17T19:00:00.000Z','미국','FOMC 기준금리 결정','FOMC'),
];

const week={calendar,collectedAt:'2026-12-13T22:34:36.510Z',audit:[{sourceId:'forexfactory:thisweek',status:'PASS'}]};
const one={items:[{at:'2026-12-15T13:30:00.000Z',label:'미국 PPI 발표'}],week:'2026-12-07',collectedAt:'2026-12-13T22:34:36.510Z'};
test('only dated high-impact releases after the article and before the next Korean close; one per group', () => {
  // Article collected 12/15 17:10 KST (08:10Z); next close 12/16 15:30 KST (06:30Z).
  const picked=pickNextSchedule(calendar,'2026-12-15T08:10:00Z','2026-12-16T15:30:00+09:00');
  assert.deepEqual(picked,[{at:'2026-12-15T13:30:00.000Z',label:'미국 PPI 발표'}]);
  assert.equal(scheduleClosing(picked),'12월 15일(화) 오후 10시 30분에는 미국 PPI 발표가 예정돼 있다.');
});
test('two releases: different times are both dated; a schedule row from an institution (holiday) and Medium rows are left out', () => {
  const picked=pickNextSchedule(calendar,'2026-12-15T05:00:00Z','2026-12-17T15:30:00+09:00');
  assert.deepEqual(picked.map(item=>item.label),['영국 실업률 발표','미국 PPI 발표']);
  assert.equal(scheduleClosing(picked),'12월 15일(화) 오후 4시에는 영국 실업률 발표, 오후 10시 30분에는 미국 PPI 발표가 예정돼 있다.');
  const same=[{at:'2026-12-16T13:30:00.000Z',label:'미국 소매판매'},{at:'2026-12-16T13:30:00.000Z',label:'미국 PPI 발표'}];
  assert.equal(scheduleClosing(same),'12월 16일(수) 오후 10시 30분에는 미국 소매판매와 PPI 발표가 예정돼 있다.');
  // 12/24 daily M5: the 12/23 article read '미국 PCE 물가와 미국 GDP 발표'.
  assert.equal(scheduleClosing([{at:'2026-12-23T13:30:00.000Z',label:'미국 PCE 물가'},{at:'2026-12-23T13:30:00.000Z',label:'미국 GDP 발표'}]),'12월 23일(수) 오후 10시 30분에는 미국 PCE 물가와 GDP 발표가 예정돼 있다.');
  assert.equal(scheduleClosing([{at:'2026-12-23T13:30:00.000Z',label:'미국 PCE 물가'},{at:'2026-12-23T13:30:00.000Z',label:'캐나다 GDP 발표'}]),'12월 23일(수) 오후 10시 30분에는 미국 PCE 물가와 캐나다 GDP 발표가 예정돼 있다.');
  assert.equal(kstWhen('2026-12-17T19:00:00.000Z'),'12월 18일(금) 오전 4시');
});
test('nothing in the window, no weekly evidence or a broken file means no closing (no filler)', () => {
  assert.equal(scheduleClosing(pickNextSchedule(calendar,'2026-12-18T08:10:00Z','2026-12-21T15:30:00+09:00')),null);
  assert.equal(scheduleClosing(undefined),null);
  const root=mkdtempSync(join(tmpdir(),'ns-'));assert.equal(loadNextSchedule(root,'2026-12-15T08:10:00Z','2026-12-16T06:30:00Z'),null);
  mkdirSync(join(root,'data','weekly','2026-12-14'),{recursive:true});writeFileSync(join(root,'data','weekly','2026-12-14','evidence.json'),'{broken');
  mkdirSync(join(root,'data','weekly','2026-12-07'),{recursive:true});writeFileSync(join(root,'data','weekly','2026-12-07','evidence.json'),JSON.stringify(week));
  // A broken newest file is skipped, the older readable week still answers.
  assert.deepEqual(loadNextSchedule(root,'2026-12-15T08:10:00Z','2026-12-16T06:30:00Z'),one);
});
test('the newest readable week with an event in the window is used', () => {
  const root=mkdtempSync(join(tmpdir(),'ns-'));
  mkdirSync(join(root,'data','weekly','2026-12-07'),{recursive:true});writeFileSync(join(root,'data','weekly','2026-12-07','evidence.json'),JSON.stringify(week));
  mkdirSync(join(root,'data','weekly','2026-11-30'),{recursive:true});writeFileSync(join(root,'data','weekly','2026-11-30','evidence.json'),JSON.stringify({...week,calendar:[]}));
  assert.deepEqual(loadNextSchedule(root,'2026-12-15T08:10:00Z','2026-12-16T06:30:00Z'),one);
});

test('the Korea press text ends with the schedule only when the view carries one', () => {
  const view=JSON.parse(readFileSync('tests/fixtures/korea-view-20261211.json','utf8')) as KoreaMarketDailyViewModel;
  assert.equal(koreaPressText(view).closing,null);
  view.nextSchedule=[{at:'2026-12-15T13:30:00.000Z',label:'미국 PPI 발표'}];
  assert.equal(koreaPressText(view).closing,'12월 15일(화) 오후 10시 30분에는 미국 PPI 발표가 예정돼 있다.');
});

// Review of #266 (DISAGREE on 1baf245): three blocking points, each pinned here.
test('an event the feed gave no clock time for (all-day, tentative) is never printed with an invented hour', () => {
  const window=weekWindow('2026-12-13');
  const {events}=parseForexFactory([{title:'BOJ Policy Rate',country:'JPY',date:'2026-12-18T00:00:00+09:00',impact:'High'},{title:'CPI m/m',country:'USD',date:'2026-12-17T08:30:00-05:00',impact:'High'}],window);
  assert.equal(events.length,2);
  const picked=pickNextSchedule(events,'2026-12-17T08:10:00Z','2026-12-18T15:30:00+09:00');
  assert.deepEqual(picked.map(item=>item.label),['미국 CPI 발표']);
  assert.doesNotMatch(scheduleClosing(picked)!,/ 0시/);
});
test('wording: a rate decision keeps its own name without a repeated country or "발표"; speeches, press conferences and elections are left out', () => {
  const rows=[
    ev('2026-12-16T19:30:00.000Z','미국','연준 의장 발언','연준 의장 발언'),
    ev('2026-12-17T12:00:00.000Z','영국','영란은행 기준금리 결정','영란은행'),
    ev('2026-12-17T13:15:00.000Z','유로존','ECB 기준금리 결정','ECB'),
    ev('2026-12-17T13:45:00.000Z','유로존','ECB 기자회견','ECB'),
    ev('2026-12-17T19:00:00.000Z','미국','FOMC 성명','FOMC'),
    ev('2026-12-17T19:00:00.000Z','미국','FOMC 기준금리 결정','FOMC'),
    ev('2026-12-18T03:30:00.000Z','일본','일본은행 기준금리 결정','일본은행'),
    ev('2026-12-18T04:00:00.000Z','미국','중간선거(상·하원 선거)','중간선거'),
    ev('2026-12-18T05:00:00.000Z','미국','FOMC 의사록','FOMC 의사록'),
  ];
  const all=pickNextSchedule(rows,'2026-12-16T08:10:00Z','2026-12-19T15:30:00+09:00',9).map(item=>item.label);
  assert.deepEqual(all,['영란은행 기준금리 결정','ECB 기준금리 결정','FOMC 기준금리 결정','일본은행 기준금리 결정','미국 FOMC 의사록 공개']);
  assert.equal(scheduleClosing(pickNextSchedule(rows,'2026-12-16T08:10:00Z','2026-12-19T15:30:00+09:00')),'12월 17일(목) 오후 9시에는 영란은행 기준금리 결정, 오후 10시 15분에는 ECB 기준금리 결정이 예정돼 있다.');
  assert.equal(scheduleClosing([{at:'2026-12-18T03:30:00.000Z',label:'일본은행 기준금리 결정'}]),'12월 18일(금) 낮 12시 30분에는 일본은행 기준금리 결정이 예정돼 있다.');
  assert.equal(scheduleClosing([{at:'2026-12-18T05:00:00.000Z',label:'미국 FOMC 의사록 공개'}]),'12월 18일(금) 오후 2시에는 미국 FOMC 의사록 공개가 예정돼 있다.');
  // A decision and a release at one time keep both nouns.
  assert.equal(scheduleClosing([{at:'2026-12-17T13:30:00.000Z',label:'ECB 기준금리 결정'},{at:'2026-12-17T13:30:00.000Z',label:'미국 CPI 발표'}]),'12월 17일(목) 오후 10시 30분에는 ECB 기준금리 결정과 미국 CPI 발표가 예정돼 있다.');
});
test('a weekly file whose own audit does not show the calendar feed collected is not used', () => {
  const root=mkdtempSync(join(tmpdir(),'ns-'));mkdirSync(join(root,'data','weekly','2026-12-07'),{recursive:true});
  writeFileSync(join(root,'data','weekly','2026-12-07','evidence.json'),JSON.stringify({...week,audit:[{sourceId:'forexfactory:thisweek',status:'FAILED'}]}));
  assert.equal(loadNextSchedule(root,'2026-12-15T08:10:00Z','2026-12-16T06:30:00Z'),null);
});
test('provenance gate: the evening article with a schedule passes only because the calendar source has its own PASS audit row', () => {
  const root=mkdtempSync(join(tmpdir(),'ns-'));mkdirSync(join(root,'data','weekly','2026-12-07'),{recursive:true});writeFileSync(join(root,'data','weekly','2026-12-07','evidence.json'),JSON.stringify(week));
  const view=JSON.parse(readFileSync('tests/fixtures/korea-view-20261211.json','utf8')) as KoreaMarketDailyViewModel;
  const at='2026-12-15T08:10:00Z',audit:InternalSourceAuditEntry[]=view.sources.map((item,index)=>({sourceId:'s:'+index,category:'KOREA_MARKET' as const,url:item.url,status:'PASS' as const,recordCount:1,collectedAt:at,error:null}));
  const before=audit.length;attachNextSchedule(view,audit,root,at,'2026-12-16T15:30:00+09:00');
  assert.deepEqual(view.nextSchedule,one.items);
  assert.deepEqual(view.sources.at(-1),{label:'Forex Factory 경제 일정',url:FF_CALENDAR_PAGE,publisher:'Forex Factory',role:'SUPPLEMENTARY'});
  assert.equal(audit.length,before+1);
  assert.deepEqual({...audit.at(-1)},{sourceId:'calendar:forexfactory:weekly',category:'KOREA_MARKET',url:FF_CALENDAR_PAGE,status:'PASS',recordCount:1,collectedAt:'2026-12-13T22:34:36.510Z',error:null,referenceDate:'2026-12-07',dateField:'weekly.evidence.collectedAt',detail:'data/weekly/2026-12-07/evidence.json'});
  const render=renderKoreaEditorialArticle(view);
  assert.match(render.html,/12월 15일\(화\) 오후 10시 30분에는 미국 PPI 발표가 예정돼 있다\./);
  const payload={schemaVersion:'1.0',session:{state:'COMPLETED',observedDate:view.sessionDate,completedAt:at},unit:{publicationId:view.publicationId,category:'KOREA_MARKET',observedDate:view.sessionDate,title:view.title,label:render.label,sourceCount:view.sources.length,itemCount:1,readiness:'READY',readinessReasons:[],viewModel:view,render}} as unknown as LiveDailyPayload;
  const verified=buildProductionVerification(payload,'internal',audit,at);
  assert.equal(verified.provenancePass,true);assert.equal(verified.sourceLinksPass,true);
  // Without that row (the state reviewed at 1baf245) the same article is held.
  const held=buildProductionVerification(payload,'internal',audit.slice(0,before),at);
  assert.equal(held.provenancePass,false);assert.ok(held.unresolvedConflicts.includes('production provenance audit failed'));
  // No schedule: neither the source nor the audit row is added.
  const plain=JSON.parse(readFileSync('tests/fixtures/korea-view-20261211.json','utf8')) as KoreaMarketDailyViewModel,plainAudit:InternalSourceAuditEntry[]=[];
  attachNextSchedule(plain,plainAudit,root,'2026-12-18T08:10:00Z','2026-12-21T15:30:00+09:00');
  assert.equal(plain.nextSchedule,undefined);assert.equal(plainAudit.length,0);assert.ok(!plain.sources.some(item=>item.url===FF_CALENDAR_PAGE));
});

test('clock wording: midnight is 0시, and two events on different days are both dated', () => {
  assert.equal(kstWhen('2026-12-01T15:00:00.000Z'),'12월 2일(수) 0시');
  assert.equal(scheduleClosing([{at:'2026-12-17T13:15:00.000Z',label:'ECB 기준금리 결정'},{at:'2026-12-17T19:00:00.000Z',label:'FOMC 기준금리 결정'}]),'12월 17일(목) 오후 10시 15분에는 ECB 기준금리 결정, 12월 18일(금) 오전 4시에는 FOMC 기준금리 결정이 예정돼 있다.');
});
