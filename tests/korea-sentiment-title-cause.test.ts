// Order motus-intelligence#354: the 12/28 Korea article against Naver's top three '코스피 마감' posts (run 52268536507).
// All three gave the chip export-control cause in the opening; our title and first sentence did not.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {koreaSentimentTitleCause,koreaTitle,koreaTitleHead} from '../src/operations/market-deep-collect.js';
import {koreaPressText,printedKoreaSentimentQuote} from '../src/publishers/press-article.js';
import type {KoreaMarketDailyViewModel} from '../src/intelligence/daily-masters.js';

// The 12/28 view as published.
const view=JSON.parse(readFileSync(new URL('../../tests/fixtures/korea-view-20261228-close.json',import.meta.url),'utf8')) as KoreaMarketDailyViewModel;
const HEADLINE='미중 반도체 전운에 코스피 2%↓…美수출통제 강화·中보복 우려(종합)',PHRASE='미 대중 반도체 수출통제 강화 발효 유력에 투심 위축',FOCUS='삼성전자 2.7% 하락';
const TITLE='12월 28일 코스피 마감, 반도체 수출통제 우려에 2.05% 급락 5,139.09…삼성전자 2.7% 하락';

test('12/28: the printed sentiment phrase and its own headline give the title cause', () => {
  assert.equal(view.title,'12월 28일 코스피 마감, 2.05% 급락 5,139.09…삼성전자 2.7% 하락');
  const mood=printedKoreaSentimentQuote(view.deepSections??[],'2026-12-28',-2.05);
  assert.equal(mood?.body,PHRASE);
  assert.equal(mood?.url,'https://www.yna.co.kr/view/AKR20261228119651008');
  const cause=koreaSentimentTitleCause(HEADLINE,-2.05,mood!.body);
  assert.equal(cause,'반도체 수출통제 우려');
  const title=koreaTitle('12월 28일 ',koreaTitleHead(-2.05,5139.09,FOCUS)!,cause,FOCUS);
  assert.equal(title,TITLE);
  assert.ok(title.length<=65);
});

test('12/28: the first sentence names the cause the title carries, next to the quote that backs it', () => {
  const before=koreaPressText(view).paragraphs,after=koreaPressText({...view,title:TITLE}).paragraphs;
  assert.equal(before[0],'개인이 2조1천억원 넘게 판 가운데 코스피가 2% 넘게 내려 5,130선에서 장을 마쳤다.'.replace('2% 넘게','2.05%'));
  assert.equal(after[0],'개인이 2조1천억원 넘게 판 가운데 코스피가 반도체 수출통제 우려에 2.05% 내려 5,130선에서 장을 마쳤다.');
  assert.ok(after[1]!.includes(PHRASE));
  assert.deepEqual(after.slice(1),before.slice(1));
  // Without the backing quote the first sentence stays plain even if the title has a cause.
  const bare={...view,title:TITLE,deepSections:(view.deepSections??[]).filter(item=>item.key!=='korea-causes')} as KoreaMarketDailyViewModel;
  assert.equal(koreaPressText(bare).paragraphs[0],before[0]);
});

test('no cause when the headline or the phrase does not carry the evidence', () => {
  for(const headline of [
    '','코스피 2%↓…외국인 매도','[증시-마감] 코스피, 美 반도체 규제에 2% 하락',      // no topic + noun after the move
    '코스피 2%↑…美수출통제 강화 우려','코스피 4%↓…美수출통제 강화 우려',             // direction, size
    '코스피 2%↓…美수출통제 완화 기대감','코스피 2%↓ 출발…美수출통제 강화 우려',      // eased, the open
    '코스피 2%↓ 전망…美수출통제 강화 우려','코스닥 2%↓…美수출통제 강화 우려',        // forecast, other index
    '일본 증시 급락에 코스피 2%↓…수출통제 우려','코스피 2%↓…관세 우려',              // other market, topic not printed
  ])assert.equal(koreaSentimentTitleCause(headline,-2.05,PHRASE),null,headline);
  assert.equal(koreaSentimentTitleCause(HEADLINE,-0.6,PHRASE),null);
  assert.equal(koreaSentimentTitleCause(HEADLINE,null,PHRASE),null);
  assert.equal(koreaSentimentTitleCause(HEADLINE,-2.05,null),null);
  assert.equal(koreaSentimentTitleCause(HEADLINE,-2.05,'반도체 수출통제 완화에도 투심 위축'),null);
  assert.equal(koreaSentimentTitleCause(HEADLINE,-2.05,'중동 확전 우려에 투심 위축'),null);
});

test('review of 1f1a1453: a coordinated part that turns the cause around is never dropped', () => {
  for(const [headline,change,phrase] of [
    ['코스피 2%↓…금리인하·부양책 지연 우려',-2.05,'미국 기준 금리 인하 지연 소식에 투심 위축'],
    ['코스피 2%↓…금리 인하·부양책 후퇴 우려',-2.05,'금리 인하 기대 축소에 투심 위축'],
    ['코스피 2%↓…금리 인하 우려',-2.05,'미국 기준 금리 인하 지연 소식에 투심 위축'],
    ['코스피 2%↑…美관세·수출규제 완화 기대감',2.05,'미국 관세 협상 진전에 투심 개선'],
    ['코스피 2%↑…美관세·규제 해소 기대감',2.05,'미국 관세 협상 진전에 투심 개선'],
    ['코스피 2%↑…美관세 유예 기대감',2.05,'미국 관세 유예에 투심 개선'],
  ] as Array<[string,number,string]>)assert.equal(koreaSentimentTitleCause(headline,change,phrase),null,headline);
});
