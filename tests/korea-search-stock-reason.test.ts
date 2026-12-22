// MOT-061 (재발 12/17): the press article lists the search-top stocks; the collected sentence naming one of them
// (korea-stocks-comment) now follows the stock paragraph. A stock with no collected sentence gets nothing (no guessed reason).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {koreaPressText} from '../src/publishers/press-article.js';
import {composeKoreaMoverComment} from '../src/operations/market-deep-sections.js';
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
