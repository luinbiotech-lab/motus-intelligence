// 12/22 length review (coordinator: "536자, 왜 2,000자에 못 미쳤나"): the collected 5-session change and the gap to the
// 10-session closing high were printed in the old layout and dropped by the press renderer.
import test from 'node:test';
import assert from 'node:assert/strict';
import {pinKoreaWording} from '../src/publishers/press-article.js';
// 12/27 Korea template variation: these tests check the facts of the first wording (korea-wording.test.ts covers all three).
pinKoreaWording(0);
import {readFileSync} from 'node:fs';
import {koreaPressText} from '../src/publishers/press-article.js';
import type {KoreaMarketDailyViewModel} from '../src/intelligence/daily-masters.js';

const view=JSON.parse(readFileSync(new URL('../../tests/fixtures/korea-view-20261222-close.json',import.meta.url),'utf8')) as KoreaMarketDailyViewModel;

test('5-session change and the gap to the 10-session high follow the close',()=>{
  const text=koreaPressText(view).paragraphs.join(' ');
  assert.ok(text.includes('최근 5거래일로는 3.26% 올랐고, 10거래일 종가 고점(12월 10일 5,351.09)보다 3.32% 낮다.'),text);
  assert.ok(text.includes('744.27로 거래를 마쳤다.')&&text.includes('5거래일로는 0.51% 올랐다.'),text);
});

test('without the narrative facts nothing is added',()=>{
  const bare={...view,narrative:{...view.narrative!,facts:[]}} as KoreaMarketDailyViewModel;
  assert.ok(!/5거래일로는|종가 고점/.test(koreaPressText(bare).paragraphs.join(' ')));
});

test('a facts line whose close is not the printed close is not used',()=>{
  const facts=(view.narrative?.facts??[]).map(item=>item.startsWith('코스피')?item.replace(/^코스피는 [\d,.]+로/,'코스피는 5,000.00으로'):item);
  const other={...view,narrative:{...view.narrative!,facts}} as KoreaMarketDailyViewModel;
  const text=koreaPressText(other).paragraphs.join(' ');
  // KOSDAQ's own 10-session gap (its facts line is valid) may follow; the KOSPI line's figures must not.
  assert.ok(!/최근 5거래일로는|5,351\.09/.test(text),text);
  assert.ok(text.includes('5거래일로는 0.51% 올랐다.'),text);
});
