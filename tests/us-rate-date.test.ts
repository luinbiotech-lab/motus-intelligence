import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {usPressText,renderUSPressArticle} from '../src/publishers/press-article.js';

// MOT-063 (Clark M6 2026-12-03): the 12/2-session article printed '미국 10년물 국채금리 5.06%(+13bp)' as if it were 12/2.
// FRED DGS10 had only the 12/1 value (5.06%, +13bp from 11/30). Market quotes for 12/2 were 5.08% (+2.6bp).
const view=JSON.parse(readFileSync(new URL('../../tests/fixtures/us-20261202-view.json',import.meta.url),'utf8'));
test('a 10Y value from an earlier day carries its date and stays out of the headline',()=>{
  const t=usPressText(view);
  assert.ok(t.keyPoints.includes('미국 10년물 국채금리 5.06%(+13bp, 12월 1일 고시분).'),t.keyPoints.join(' | '));
  assert.equal(t.rateHead,'12월 1일 10년물 국채금리 13bp 상승');
  assert.doesNotMatch(t.dek.join(' '),/10년물 금리 5\.06%로/);
  const html=renderUSPressArticle(view).html;
  assert.match(html,/12월 1일 고시분/);
});
