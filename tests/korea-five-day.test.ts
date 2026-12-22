// 12/22 length review (coordinator: "536자, 왜 2,000자에 못 미쳤나"): the collected 5-session change and the gap to the
// 10-session closing high were printed in the old layout and dropped by the press renderer.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {koreaPressText} from '../src/publishers/press-article.js';
import type {KoreaMarketDailyViewModel} from '../src/intelligence/daily-masters.js';

const view=JSON.parse(readFileSync(new URL('../../tests/fixtures/korea-view-20261222-close.json',import.meta.url),'utf8')) as KoreaMarketDailyViewModel;

test('5-session change and the gap to the 10-session high follow the close',()=>{
  const text=koreaPressText(view).paragraphs.join(' ');
  assert.ok(text.includes('최근 5거래일로는 3.26% 올랐고, 10거래일 종가 고점(12월 10일 5,351.09)보다 3.32% 낮다.'),text);
  assert.ok(text.includes('744.27로 거래를 마쳤다. 최근 5거래일로는 0.51% 올랐다.'),text);
});

test('without the narrative facts nothing is added',()=>{
  const bare={...view,narrative:{...view.narrative!,facts:[]}} as KoreaMarketDailyViewModel;
  assert.ok(!/최근 5거래일로는|종가 고점/.test(koreaPressText(bare).paragraphs.join(' ')));
});
