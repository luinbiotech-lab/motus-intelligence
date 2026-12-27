import test from 'node:test';
import assert from 'node:assert/strict';
import {removeRetractedQuotes} from '../src/operations/retracted-quotes.js';
import type {AIIntelligenceDailyViewModel} from '../src/intelligence/daily-masters.js';

const bad='유안타증권은 “앤트로픽이 10% 넘게 급등하며 AI 성장주로 매수세가 되돌아온 하루였습니다”라고 진단했다.';
const view={deepSections:[{key:'broker',title:'증권가',paragraphs:[{text:'KB증권은 기술주 반등을 짚었다.'},{text:bad}]},{key:'only',title:'한 줄',paragraphs:[{text:bad}]}]} as unknown as AIIntelligenceDailyViewModel;

test('12/24 AI: the unsupported quote is removed, other quotes stay, an emptied section goes', () => {
  const out=removeRetractedQuotes(view,'2026-12-24');
  assert.equal(out.removed.length,2);
  assert.deepEqual(out.view.deepSections!.map(section=>[section.key,section.paragraphs.length]),[['broker',1]]);
  assert.equal(view.deepSections!.length,2,'the input view is not changed');
});

test('other dates are untouched, so a true 10% move on another day is not removed', () => {
  const out=removeRetractedQuotes(view,'2026-12-19');
  assert.equal(out.view,view);
  assert.deepEqual(out.removed,[]);
});
