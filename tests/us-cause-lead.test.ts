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
