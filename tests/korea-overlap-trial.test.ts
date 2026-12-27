// 12/27 Korea overlap trial (traffic room, single variable from the 12/28 Korea post): fixed text that repeats in every
// Korea post is printed once. US/AI/weekly layouts are unchanged (control group).
import test from 'node:test';
import assert from 'node:assert/strict';
import {pinKoreaWording} from '../src/publishers/press-article.js';
// 12/27 Korea template variation: these tests check the facts of the first wording (korea-wording.test.ts covers all three).
pinKoreaWording(0);
import {readFileSync} from 'node:fs';
import {renderKoreaPressArticle,renderUSPressArticle} from '../src/publishers/press-article.js';
import type {KoreaMarketDailyViewModel} from '../src/intelligence/daily-masters.js';

const load=(name:string)=>JSON.parse(readFileSync(new URL(`../../tests/fixtures/${name}.json`,import.meta.url),'utf8'));
const close=load('korea-view-20261222-close') as KoreaMarketDailyViewModel;

test('korea: the closes are not repeated in a second table when the session table prints both indexes and the FX paragraph prints the rate',()=>{
  const r=renderKoreaPressArticle(close);
  assert.match(r.html,/data-section="korea-session"/);
  assert.doesNotMatch(r.html,/data-section="korea-indexes"/);
  assert.ok(!r.renderedSections.includes('indexes'));
  // The session table still carries open/high/low/close for both indexes, and the FX paragraph the rate.
  const session=r.html.slice(r.html.indexOf('data-section="korea-session"'),r.html.indexOf('</section>',r.html.indexOf('data-section="korea-session"')));
  assert.match(session,/코스피/);assert.match(session,/코스닥/);
  assert.match(r.html,/data-section="korea-fx"[\s\S]*?원·달러 환율은/);
  assert.doesNotMatch(r.html,/투자자별 매매 금액은 장 마감 직후 잠정치\.<\/p><\/div>/);
  // Review a00587b: the rate keeps its timing basis once the table is gone, under the FX paragraph.
  assert.match(r.html,/data-section="korea-fx"[\s\S]*?환율은 기사 작성 시점\. 자료: 네이버페이 증권<\/p><\/section>/);
  assert.equal((r.html.match(/기사 작성 시점/g)??[]).length,1);
});

test('korea: without the session section the index table stays, FX row included',()=>{
  const view={...close,deepSections:(close.deepSections??[]).filter(s=>s.key!=='korea-intraday')} as KoreaMarketDailyViewModel;
  const r=renderKoreaPressArticle(view);
  assert.doesNotMatch(r.html,/data-section="korea-session"/);
  assert.match(r.html,/data-section="korea-indexes"[\s\S]*?코스피[\s\S]*?코스닥/);
  assert.ok(r.renderedSections.includes('indexes'));
});

test('korea: the subscribe box keeps the Telegram button and the RSS address without the two fixed sentences; other layouts keep them',()=>{
  const html=renderKoreaPressArticle(close).html,box=html.slice(html.indexOf('data-section="telegram"'));
  assert.match(box,/텔레그램 채널 MOTUS 브리핑 구독하기/);assert.match(box,/motusnova\.blogspot\.com\/feeds\/posts\/default/);
  assert.doesNotMatch(box,/무료이며 언제든 끊을 수 있다|RSS 리더를 쓴다면/);
  assert.equal((box.match(/<a\s/g)??[]).length,1);
  assert.match(html,/투자 권유가 아니며 투자 판단과 책임은 투자자 본인에게 있다/);
  const us=load('us-view-20261209');
  assert.match(renderUSPressArticle(us).html,/무료이며 언제든 끊을 수 있다/);
});
