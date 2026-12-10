import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {usPressText} from '../src/publishers/press-article.js';
import type {USMarketDailyViewModel} from '../src/intelligence/daily-masters.js';

// 12/10 (US session) view as published (ops-data us/published-unit.json, 2026-12-11): the Dow fell 3.1% and the lead gave
// prices only; KB증권's reason (AI 자금난 우려, 물가지표 부담) sat three paragraphs down. Clark M5/M6, 2026-12-11.
const view=JSON.parse(readFileSync(new URL('../../tests/fixtures/us-view-20261210.json',import.meta.url),'utf8')) as USMarketDailyViewModel;

test('Clark M5 (12/11): on a 1%+ day the broker line that explains the index move follows the first sentence', () => {
  const text=usPressText(view),lead=text.paragraphs[0]!;
  assert.match(lead,/^10일\(현지시간\) 뉴욕증시 3대 지수가 일제히 내렸다\. /);
  assert.match(lead,/자금난 우려가 재부각되며 3대 지수 3% 내외 하락|엔스케일 데이터센터 건설 중단·FOMC 추가 긴축 시사에 3대 지수 3% 급락/);
  // The same quote is not printed twice.
  const quoted=lead.match(/"([^"]+)"/)![1]!;
  assert.equal(text.paragraphs.filter(p=>p.includes(quoted)).length,1);
  // A list of what fell is not chosen over a stated reason.
  assert.doesNotMatch(lead,/엔비디아·필라델피아 반도체·AMD 급락/);
});

test('Clark M5 (12/11): a small move keeps the price-only lead', () => {
  const calm={...view,marketHistory:{...view.marketHistory,series:view.marketHistory.series.map(s=>({...s,latestChangePct:s.latestChangePct/10}))}} as USMarketDailyViewModel;
  assert.doesNotMatch(usPressText(calm).paragraphs[0]!,/"/);
});

test('Clark M5 (12/11): without an index-explaining quote the lead is unchanged', () => {
  const noCause={...view,deepSections:view.deepSections!.map(s=>s.key==='us-causes'?{...s,paragraphs:s.paragraphs.filter(p=>!/지수/.test(p.text))}:s)} as USMarketDailyViewModel;
  assert.doesNotMatch(usPressText(noCause).paragraphs[0]!,/"/);
});

// Review 71b0af78 (DISAGREE): other markets, forecasts, recaps, the wrong direction and an old dated note never lead.
const withCause=(texts:string[]):USMarketDailyViewModel=>({...view,deepSections:view.deepSections!.map(s=>s.key==='us-causes'?{...s,paragraphs:texts.map(text=>({...s.paragraphs[1]!,text}))}:s)}) as USMarketDailyViewModel;
test('review 71b0af78: a line that is not this session\'s US cause stays out of the lead', () => {
  for(const text of [
    'KB증권은 “유럽 증시는 ECB 금리 동결 기대에 독일 DAX 지수 하락”이라고 진단했다.',
    'KB증권은 “중국 부양책 우려에 홍콩 항셍지수 급락했다”라고 진단했다.',
    'KB증권은 “외국인 매도에 코스피 지수 하락 전망”이라고 진단했다.',
    'KB증권은 “변동성 확대로 VIX 지수 상승”이라고 진단했다.',
    'KB증권은 “엔비디아 급락에 필라델피아 반도체지수 하락”이라고 진단했다.',
    'KB증권은 “CPI 둔화 우려에 오늘 밤 3대 지수 하락 전망”이라고 진단했다.',
    'KB증권은 “지난주 고용 부진에 나스닥 지수 하락했으나 이번주 반등”이라고 진단했다.',
    'KB증권은 “고용지표 호조에 3대 지수 1% 내외 상승”이라고 진단했다.',
    'KB증권은 12월 9일 아침 리포트 「모닝코멘트」에서 “물가 부담에 3대 지수 1% 내외 하락”이라고 진단했다.',
    'KB증권은 “3대 지수 3% 하락”이라고 진단했다.',
    // Review 2550fc6: a company name, and a line that points back with '이에'.
    'KB증권은 “실적 부진에 다우케미칼 급락”이라고 진단했다.',
    'KB증권은 “규제 우려에 나스닥 상장 중국 기업 급락”이라고 진단했다.',
    'KB증권은 “이에 3대 지수 하락”이라고 진단했다.',
  ])assert.doesNotMatch(usPressText(withCause([text])).paragraphs[0]!,/"/,text);
  // The same reason dated the KST morning after the session does lead.
  assert.match(usPressText(withCause(['KB증권은 12월 11일 아침 리포트 「모닝코멘트」에서 “물가 부담에 3대 지수 3% 내외 하락”이라고 진단했다.'])).paragraphs[0]!,/KB증권은 11일 아침 보고서에서 "물가 부담에 3대 지수 3% 내외 하락"/);
});
