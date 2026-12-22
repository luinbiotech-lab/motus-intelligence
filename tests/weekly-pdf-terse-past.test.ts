// 2026-12-22: a terse finished-move ending ('…하락함.', '…마감함.', '…하락하였음.') is last week's review, not the outlook.
import test from 'node:test';
import assert from 'node:assert/strict';
import {pickPdfOutlook} from '../src/operations/weekly-review.js';

test('terse past endings are reviews; terse views still count',()=>{
  for(const text of ['다음 주 FOMC 결과에 주목하며 코스피가 2.1% 하락함.','다음 주 CPI 발표 예정에 따른 경계감에 외국인 순매도 지속되며 코스피 약세 마감함.','다음 주 FOMC를 앞두고 경계감에 코스피가 1.2% 하락하였음.'])
    assert.equal(pickPdfOutlook([text]),null,text);
  const view='다음 주 코스피는 FOMC 결과에 따라 변동성이 커질 가능성이 높아 보수적 대응이 필요함.';
  assert.equal(pickPdfOutlook([view]),view);
  const view2='다음 주 코스피는 미국 CPI 발표가 관건이 될 것으로 예상됨.';
  assert.equal(pickPdfOutlook([view2]),view2);
});
