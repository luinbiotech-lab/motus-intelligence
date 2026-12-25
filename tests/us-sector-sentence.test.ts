import test from 'node:test';
import assert from 'node:assert/strict';
import {usSectorSentence} from '../src/publishers/press-article.js';

// Review 33bcfd9 (non-blocking, fixed here): on a day every sector fell the paragraph read '0종이 올랐다', called the
// least-down sector '가장 강했고' and listed falling runners-up without a sign.
test('sector paragraph reads correctly on all-down, all-up, mixed and flat days', () => {
  assert.equal(usSectorSentence([{label:'커뮤니케이션',value:1.32},{label:'기술',value:1.21},{label:'경기소비재',value:0.8},{label:'유틸리티',value:-0.2},{label:'에너지',value:-4.81}],3),'S&P 500 업종 ETF 5종 가운데 3종이 올랐다. 커뮤니케이션이 1.32% 올라 가장 강했고 기술(1.21%)·경기소비재(0.80%)도 올랐다. 반면 에너지는 4.81% 내렸고 유틸리티(0.20%)도 내렸다.');
  assert.equal(usSectorSentence([{label:'필수소비재',value:-0.2},{label:'기술',value:-1},{label:'에너지',value:-3}],0),'S&P 500 업종 ETF 3종이 모두 내렸다. 필수소비재가 0.20% 내려 하락 폭이 가장 작았고 에너지는 3.00% 내려 가장 약했다.');
  assert.equal(usSectorSentence([{label:'기술',value:2},{label:'금융',value:1},{label:'에너지',value:0.1}],3),'S&P 500 업종 ETF 3종이 모두 올랐다. 기술이 2.00% 올라 가장 강했고 금융(1.00%)도 올랐다. 에너지는 0.10% 올라 상승 폭이 가장 작았다.');
  assert.equal(usSectorSentence([{label:'기술',value:2},{label:'금융',value:-1},{label:'에너지',value:-2}],1),'S&P 500 업종 ETF 3종 가운데 1종이 올랐다. 기술이 2.00% 올라 가장 강했다. 반면 에너지는 2.00% 내렸고 금융(1.00%)도 내렸다.');
  assert.equal(usSectorSentence([{label:'기술',value:0},{label:'금융',value:-1},{label:'에너지',value:-2}],0),'S&P 500 업종 ETF 3종이 하나도 오르지 못했다. 기술이 보합에 머물렀고 에너지는 2.00% 내려 가장 약했다.');
  assert.equal(usSectorSentence([{label:'a',value:0},{label:'b',value:0},{label:'c',value:0}],0),'S&P 500 업종 ETF 3종이 모두 보합으로 마감했다.');
  for(const text of [usSectorSentence([{label:'a',value:-0.1},{label:'b',value:-0.3},{label:'c',value:-1}],0)])assert.doesNotMatch(text,/0종이|내려 가장 강했고|\(0\.30%\)/);
});

import {readFileSync} from 'node:fs';
import {usPressText} from '../src/publishers/press-article.js';
import type {USMarketDailyViewModel} from '../src/intelligence/daily-masters.js';
test('review dc44a4e: a flat sector is 보합 in the sector headline, not 상승', () => {
  const view=JSON.parse(readFileSync(new URL('../../tests/fixtures/us-view-20261211.json',import.meta.url),'utf8')) as USMarketDailyViewModel;
  const flat={...view,deepSections:view.deepSections!.map(s=>s.key==='us-sectors-stocks'?{...s,bars:(s.bars??[]).map(bar=>({...bar,value:0}))}:s)} as USMarketDailyViewModel;
  const head=usPressText(flat).sectorHead!;
  assert.match(head,/보합·.+ 보합…업종 \d+개 중 0개 상승$/);
  assert.match(usPressText(view).sectorHead!,/커뮤니케이션 상승·에너지 하락/);
});
