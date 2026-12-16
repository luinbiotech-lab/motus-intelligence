import test from 'node:test';
import assert from 'node:assert/strict';
import {koreaFlowFocus,koreaTitleHead} from '../src/operations/market-deep-collect.js';

// Benchmark 2026-12-16 (KB 1분 브리핑·MTN 마감시황): the headline names the day's driver, never a search rank.
test('12/15 title: foreign selling on a 2.36% fall leads instead of the search rank', () => {
  const flows=[{label:'개인',value:16909},{label:'외국인',value:-27993},{label:'기관',value:2975}];
  const focus=koreaFlowFocus(-2.36,flows);
  assert.equal(focus,'외국인 2조7천억 순매도');
  assert.equal(`${koreaTitleHead(-2.36,5010.04,focus)}…${focus}`,'코스피 마감, 2.36% 급락 5,010.04…외국인 2조7천억 순매도');
});
test('flow focus only when foreigners moved a 1%+ day the same way with 1천억+', () => {
  assert.equal(koreaFlowFocus(-0.8,[{label:'외국인',value:-9000}]),null);
  assert.equal(koreaFlowFocus(-1.5,[{label:'외국인',value:3000}]),null);
  assert.equal(koreaFlowFocus(1.2,[{label:'외국인',value:900}]),null);
  assert.equal(koreaFlowFocus(1.2,[{label:'외국인',value:4120}]),'외국인 4천억 순매수');
  assert.equal(koreaFlowFocus(1.2,[{label:'외국인',value:19600}]),'외국인 1조9천억 순매수');
});
