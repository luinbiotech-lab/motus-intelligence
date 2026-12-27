// 12/22 length review (coordinator: Korea article 556자 → about 2,000자): facts already collected for the session
// (korea-intraday previous-session change and range, korea-fx-comment percentage and foreign-flow pairing) were not printed.
import test from 'node:test';
import assert from 'node:assert/strict';
import {pinKoreaWording} from '../src/publishers/press-article.js';
// 12/27 Korea template variation: these tests check the facts of the first wording (korea-wording.test.ts covers all three).
pinKoreaWording(0);
import {readFileSync} from 'node:fs';
import {koreaPressText} from '../src/publishers/press-article.js';
import type {KoreaMarketDailyViewModel} from '../src/intelligence/daily-masters.js';

const load=(name:string)=>JSON.parse(readFileSync(new URL(`../../tests/fixtures/${name}.json`,import.meta.url),'utf8')) as KoreaMarketDailyViewModel;
const close=load('korea-view-20261222-close');
const withIntraday=(view:KoreaMarketDailyViewModel,patch:(row:any)=>any)=>({...view,deepSections:(view.deepSections??[]).map(section=>section.key==='korea-intraday'?{...section,intraday:(section as any).intraday.map(patch)}:section)}) as KoreaMarketDailyViewModel;

test('previous-session reversal, never-crossed range and KOSDAQ range are stated',()=>{
  const text=koreaPressText(close).paragraphs.join(' ');
  assert.ok(text.includes('직전 거래일 2.72% 오른 뒤 하락으로 돌아섰다.'),text);
  assert.ok(text.includes('장중에는 5,152.49에서 5,289.79 사이를 오갔고, 장중 내내 전 거래일 종가를 밑돌았다.'),text);
  assert.ok(text.includes('전 거래일 1.64% 오른 뒤 하락 전환했다. 장중 고점은 759.99, 저점은 741.34였다.'),text);
});

test('never-crossed is not claimed when the high is within the rounding of the previous close',()=>{
  // close 5,173.41 at -2.21%: the previous close is 5,290.06~5,290.60, so a 5,290.30 high may have crossed it.
  const view=withIntraday(close,row=>row.index==='KOSPI'?{...row,high:5290.3}:row);
  const text=koreaPressText(view).paragraphs.join(' ');
  assert.ok(text.includes('장중에는 5,152.49에서 5,290.30 사이를 오갔다.'),text);
  assert.ok(!text.includes('장중 내내'),text);
});

test('no reversal sentence when the previous session moved the same way or is unknown',()=>{
  const same=withIntraday(close,row=>({...row,prevChangePct:-0.5}));
  assert.ok(!/돌아섰다|뒤 하락 전환/.test(koreaPressText(same).paragraphs.join(' ')));
  const none=withIntraday(close,row=>({...row,prevChangePct:null}));
  assert.ok(!/돌아섰다|뒤 하락 전환/.test(koreaPressText(none).paragraphs.join(' ')));
});

test('KOSDAQ low takes the right copula after the last digit',()=>{
  const view=withIntraday(close,row=>row.index==='KOSDAQ'?{...row,low:741.38}:row);
  assert.ok(koreaPressText(view).paragraphs.join(' ').includes('저점은 741.38이었다.'));
});

test('FX paragraph carries the percentage and pairs the move with foreign flows as facts only',()=>{
  assert.equal(koreaPressText(close).fxParagraph,'원·달러 환율은 1,340.4원으로 전 거래일보다 4.9원(0.37%) 올랐다. 외국인 순매도 속에 원화도 약세를 보였다.');
  const opposite=koreaPressText(load('korea-view-20261211')).fxParagraph!;
  assert.equal(opposite,'원·달러 환율은 1,326.6원으로 전 거래일보다 5.9원(0.44%) 내렸다. 외국인 순매도에도 원화는 강세를 보였다.');
  assert.ok(!/보인다|요인/.test(opposite));
});

test('a move under 1원 gets no flow pairing',()=>{
  const view={...close,deepSections:(close.deepSections??[]).map(section=>section.key==='korea-fx-comment'?{...section,paragraphs:[{text:'원·달러 환율은 기사 작성 시점 전날보다 0.6원(0.04%) 오른 1,340.4원을 나타냈다(원화 약세).'}]}:section)} as KoreaMarketDailyViewModel;
  assert.ok(!/외국인/.test(koreaPressText(view).fxParagraph!));
});
