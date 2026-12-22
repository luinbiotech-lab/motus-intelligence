// 12/22 국내 저녁 글: the wire quote printed its dateline and byline ('"(서울=연합뉴스) 이지헌 기자 = 투자자들이 …"') and,
// because it names the session date ('코스피가 22일 2% 넘게 하락했다'), it was treated as an other-day line and placed
// after the flows instead of after the lead.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {koreaPressText} from '../src/publishers/press-article.js';
import {WIRE_DATELINE} from '../src/operations/market-deep-sections.js';
import type {KoreaMarketDailyViewModel} from '../src/intelligence/daily-masters.js';

const view=JSON.parse(readFileSync(new URL('../../tests/fixtures/korea-view-20261222-close.json',import.meta.url),'utf8')) as KoreaMarketDailyViewModel;

test('the dateline and byline are not printed inside the quote',()=>{
  const text=koreaPressText(view).paragraphs.join(' ');
  assert.ok(!/서울=연합뉴스|기자 =/.test(text),text);
  assert.ok(text.includes('연합뉴스는 "투자자들이 미국의 반도체 수출통제 법안 통과에 따른'),text);
});

test('a same-day cause quote follows the lead',()=>{
  const list=koreaPressText(view).paragraphs;
  assert.ok(list[1]!.startsWith('연합뉴스는 "투자자들이'),JSON.stringify(list));
});

test('the collector strips a dateline once and keeps the sentence',()=>{
  assert.equal('(서울=연합뉴스) 이지헌 기자 = 코스피가 하락했다.'.replace(WIRE_DATELINE,''),'코스피가 하락했다.');
  assert.equal('(뉴욕=연합뉴스) 김연숙 특파원 = 뉴욕증시는 올랐다.'.replace(WIRE_DATELINE,''),'뉴욕증시는 올랐다.');
  assert.equal('코스피가 (잠정) 하락했다.'.replace(WIRE_DATELINE,''),'코스피가 (잠정) 하락했다.');
});

test('a quote dated another day is still not the lead cause',()=>{
  const causes=(view.deepSections??[]).find(item=>item.key==='korea-causes')!;
  const other={...view,deepSections:(view.deepSections??[]).map(item=>item.key!=='korea-causes'?item:{...causes,paragraphs:[{text:'연합뉴스는 “반도체 우려에 코스피가 19일 2% 넘게 하락했다”고 전했다.'}]})} as KoreaMarketDailyViewModel;
  assert.ok(!koreaPressText(other).paragraphs[1]?.startsWith('연합뉴스는'));
});
