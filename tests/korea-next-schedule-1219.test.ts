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

const ev=(at:string,countryLabel:string,koreanTitle:string|null,group:string|null,impact:'High'|'Medium'='High',source?:'BOK'|'NYSE'|'KRX'):CalendarEvent=>
  ({at,kstLabel:'',country:'',countryLabel,title:'t',koreanTitle,group,impact,forecast:'',previous:'',...(source?{source}:{})});
// 12/15 week calendar shape (ops-data data/weekly/2026-12-07/evidence.json).
const calendar=[
  ev('2026-12-15T07:00:00.000Z','영국','실업률','고용보고서'),
  ev('2026-12-15T13:30:00.000Z','미국','근원 생산자물가(PPI·전월비)','PPI'),
  ev('2026-12-15T13:30:00.000Z','미국','생산자물가(PPI·전월비)','PPI'),
  ev('2026-12-15T15:00:00.000Z','미국','소비자신뢰지수',null,'Medium'),
  ev('2026-12-16T00:00:00.000Z','한국','휴장',null,'High','KRX'),
  ev('2026-12-16T13:30:00.000Z','미국','소매판매(전월비)',null),
  ev('2026-12-17T19:00:00.000Z','미국','기준금리 결정','FOMC'),
];

test('only dated high-impact releases after the article and before the next Korean close; one per group', () => {
  // Article collected 12/15 17:10 KST (08:10Z); next close 12/16 15:30 KST (06:30Z).
  const picked=pickNextSchedule(calendar,'2026-12-15T08:10:00Z','2026-12-16T15:30:00+09:00');
  assert.deepEqual(picked,[{at:'2026-12-15T13:30:00.000Z',label:'미국 PPI'}]);
  assert.equal(scheduleClosing(picked),'12월 15일(화) 22시 30분에는 미국 PPI 발표가 예정돼 있다.');
});
test('two releases: different times are both dated; a schedule row from an institution (holiday) and Medium rows are left out', () => {
  const picked=pickNextSchedule(calendar,'2026-12-15T05:00:00Z','2026-12-17T15:30:00+09:00');
  assert.deepEqual(picked.map(item=>item.label),['영국 고용보고서','미국 PPI']);
  assert.equal(scheduleClosing(picked),'12월 15일(화) 16시에는 영국 고용보고서, 12월 15일(화) 22시 30분에는 미국 PPI 발표가 예정돼 있다.');
  const same=[{at:'2026-12-16T13:30:00.000Z',label:'미국 소매판매'},{at:'2026-12-16T13:30:00.000Z',label:'미국 PPI'}];
  assert.equal(scheduleClosing(same),'12월 16일(수) 22시 30분에는 미국 소매판매와 미국 PPI 발표가 예정돼 있다.');
  assert.equal(kstWhen('2026-12-17T19:00:00.000Z'),'12월 18일(금) 4시');
});
test('nothing in the window, no weekly evidence or a broken file means no closing (no filler)', () => {
  assert.equal(scheduleClosing(pickNextSchedule(calendar,'2026-12-18T08:10:00Z','2026-12-21T15:30:00+09:00')),null);
  assert.equal(scheduleClosing(undefined),null);
  const root=mkdtempSync(join(tmpdir(),'ns-'));assert.deepEqual(loadNextSchedule(root,'2026-12-15T08:10:00Z','2026-12-16T06:30:00Z'),[]);
  mkdirSync(join(root,'data','weekly','2026-12-14'),{recursive:true});writeFileSync(join(root,'data','weekly','2026-12-14','evidence.json'),'{broken');
  mkdirSync(join(root,'data','weekly','2026-12-07'),{recursive:true});writeFileSync(join(root,'data','weekly','2026-12-07','evidence.json'),JSON.stringify({calendar}));
  // A broken newest file is skipped, the older readable week still answers.
  assert.deepEqual(loadNextSchedule(root,'2026-12-15T08:10:00Z','2026-12-16T06:30:00Z'),[{at:'2026-12-15T13:30:00.000Z',label:'미국 PPI'}]);
});
test('the newest readable week with an event in the window is used', () => {
  const root=mkdtempSync(join(tmpdir(),'ns-'));
  mkdirSync(join(root,'data','weekly','2026-12-07'),{recursive:true});writeFileSync(join(root,'data','weekly','2026-12-07','evidence.json'),JSON.stringify({calendar}));
  mkdirSync(join(root,'data','weekly','2026-11-30'),{recursive:true});writeFileSync(join(root,'data','weekly','2026-11-30','evidence.json'),JSON.stringify({calendar:[]}));
  assert.deepEqual(loadNextSchedule(root,'2026-12-15T08:10:00Z','2026-12-16T06:30:00Z'),[{at:'2026-12-15T13:30:00.000Z',label:'미국 PPI'}]);
});

test('the Korea press text ends with the schedule only when the view carries one', () => {
  const view=JSON.parse(readFileSync('tests/fixtures/korea-view-20261211.json','utf8')) as KoreaMarketDailyViewModel;
  assert.equal(koreaPressText(view).closing,null);
  view.nextSchedule=[{at:'2026-12-15T13:30:00.000Z',label:'미국 PPI'}];
  assert.equal(koreaPressText(view).closing,'12월 15일(화) 22시 30분에는 미국 PPI 발표가 예정돼 있다.');
});
