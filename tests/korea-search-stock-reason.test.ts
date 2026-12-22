// MOT-061 (재발 12/17): the press article lists the search-top stocks; the collected sentence naming one of them
// (korea-stocks-comment) now follows the stock paragraph. A stock with no collected sentence gets nothing (no guessed reason).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {koreaPressText} from '../src/publishers/press-article.js';
import {composeKoreaMoverComment,INDEX_SUBJECT} from '../src/operations/market-deep-sections.js';
import type {KoreaMarketDailyViewModel} from '../src/intelligence/daily-masters.js';

const base=JSON.parse(readFileSync(new URL('../../tests/fixtures/korea-view-20261214.json',import.meta.url),'utf8')) as KoreaMarketDailyViewModel;

test('a collected sentence naming a listed stock follows the stock paragraph',()=>{
  const wire=[{publisher:'연합뉴스',title:'안랩, 보안 수요 기대에 급등',url:'https://example.com/a',publishedAt:'2026-12-14T06:40:00Z',sentence:'안랩은 정부의 사이버 보안 예산 확대 기대에 급등했다.'}];
  const comment=composeKoreaMoverComment({movers:[{name:'안랩',changePct:25.71},{name:'셀트리온',changePct:1.2}],bundle:null,wire:wire as never})!;
  assert.equal(comment.paragraphs.length,1,'셀트리온 has no collected sentence and is left out');
  const view={...base,deepSections:[...(base.deepSections??[]),{...comment,key:'korea-stocks-comment'}]} as KoreaMarketDailyViewModel;
  const stock=koreaPressText(view).stockParagraphs;
  assert.ok(stock.some(text=>/^안랩\(\+25\.71%\)에 대해 연합뉴스는 /.test(text)),JSON.stringify(stock));
  assert.ok(!stock.join(' ').includes('셀트리온(+1.2'));
});

test('without a comment the stock paragraphs are unchanged',()=>{
  assert.deepEqual(koreaPressText(base).stockParagraphs.length,koreaPressText({...base,deepSections:[...(base.deepSections??[])]}).stockParagraphs.length);
  const foreign={...base,deepSections:[...(base.deepSections??[]),{key:'korea-stocks-comment',placement:'early',role:'analysis',title:'x',paragraphs:[{text:'카카오(+3.00%)에 대해 연합뉴스는 "…"고 전했다.'}]}]} as KoreaMarketDailyViewModel;
  assert.equal(koreaPressText(foreign).stockParagraphs.length,koreaPressText(base).stockParagraphs.length,'a stock not in the list is not added');
});

test('review dbe9553: a sentence already quoted, quoted for another stock, or about the index is not repeated',()=>{
  const sentence='코스피는 2차전지주인 삼성SDI와 보안주 안랩의 강세에 힘입어 1.3% 올랐다.';
  const wire=[{publisher:'연합뉴스',title:'코스피 마감',url:'https://example.com/c',publishedAt:'2026-12-14T06:40:00Z',sentence},{publisher:'뉴스1',title:'안랩 급등',url:'https://example.com/d',publishedAt:'2026-12-14T06:50:00Z',sentence:'안랩과 삼성SDI는 보안·배터리 수주 기대에 동반 급등했다.'}];
  const comment=composeKoreaMoverComment({movers:[{name:'안랩',changePct:23.95},{name:'삼성SDI',changePct:6.84}],bundle:null,wire:wire as never})!;
  const view={...base,deepSections:[...(base.deepSections??[]),{...comment,key:'korea-stocks-comment'}]} as KoreaMarketDailyViewModel;
  const {paragraphs,stockParagraphs}=koreaPressText(view),all=[...paragraphs,...stockParagraphs].join(' ');
  assert.equal(all.split('코스피는 2차전지주인').length-1,0,'the index sentence is not a stock reason');
  assert.equal(all.split('동반 급등했다').length-1,1,'one sentence naming two stocks is quoted once');
});

test('review 1604aeb: an index sentence with a date prefix is not a reason',()=>{
  for(const text of ['이날 코스피는 삼성SDI와 안랩의 강세에 힘입어 1.3% 올랐다.','14일 유가증권시장에서 코스피는 안랩 강세에 올랐다.','코스닥시장에서 지수는 안랩 강세에 올랐다.'])assert.ok(INDEX_SUBJECT.test(text),text);
  for(const text of ['안랩은 보안 예산 확대 기대에 급등했다.','14일 코스닥시장에서 안랩은 정부 예산 확대 기대감에 23% 급등했다.','이날 유가증권시장에서 삼성전자는 HBM 공급 기대에 5% 올랐다.','코스닥시장에서 안랩은 급등했다.'])assert.ok(!INDEX_SUBJECT.test(text),`a stock subject after the market location is kept (review d6b734e): ${text}`);
  assert.ok(INDEX_SUBJECT.test('14일 코스닥시장에서 코스닥지수는 1% 올랐다.')&&INDEX_SUBJECT.test('코스닥시장은 올랐다.'));
  const wire=[{publisher:'연합뉴스',title:'코스피 마감',url:'https://example.com/e',publishedAt:'2026-12-14T06:40:00Z',sentence:'이날 코스피는 2차전지주인 삼성SDI와 보안주 안랩의 강세에 힘입어 1.3% 올랐다.'}];
  assert.equal(composeKoreaMoverComment({movers:[{name:'안랩',changePct:23.95}],bundle:null,wire:wire as never})?.paragraphs.some(p=>p.text.includes('이날 코스피는'))??false,false);
});

test('review 1604aeb: a sentence inside a longer quote already printed is not quoted again',()=>{
  const cause='코스피는 외국인 매도에도 기관 순매수에 힘입어 1% 넘게 상승했다. 보안주 안랩은 정부 예산 확대 기대에 급등했다';
  const view={...base,deepSections:[...(base.deepSections??[]).filter(item=>!/causes/.test(item.key)),
    {key:'korea-causes',placement:'early',role:'analysis',title:'x',paragraphs:[{text:`키움증권은 “${cause}”고 진단했다.`}]},
    {key:'korea-stocks-comment',placement:'early',role:'analysis',title:'x',paragraphs:[{text:'안랩(+23.95%)에 대해 키움증권은 「Daily 시황」에서 “보안주 안랩은 정부 예산 확대 기대에 급등했다”고 분석했다.'}]}]} as KoreaMarketDailyViewModel;
  const {paragraphs,stockParagraphs}=koreaPressText(view);
  assert.ok(paragraphs.some(text=>text.includes('보안주 안랩은 정부 예산 확대 기대에 급등했다')),'the cause line quotes the whole statement');
  assert.ok(!stockParagraphs.join(' ').includes('에 대해 키움증권은'),JSON.stringify(stockParagraphs));
});
