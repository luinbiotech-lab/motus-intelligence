import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {usTurnSentence,usPressText} from '../src/publishers/press-article.js';
import type {USMarketDailyViewModel} from '../src/intelligence/daily-masters.js';

// Clark M6 12/9: the top three Naver posts on the 12/8 session led with the rebound after a losing streak and
// the Nasdaq back above 24,000; the MOTUS article had neither (run 48188995678).
const view=JSON.parse(readFileSync(new URL('../../tests/fixtures/us-view-20261208.json',import.meta.url),'utf8')) as USMarketDailyViewModel;

test('M6 12/9: turn after a streak and a crossed round level come from the session closes', ()=>{
  assert.equal(usTurnSentence(view),'다우는 4거래일 만에, S&P 500과 나스닥은 3거래일 만에 반등했다. 나스닥은 24,000선을 회복했다.');
  assert.match(usPressText(view).paragraphs.join(' '),/3거래일 만에 반등했다\. 나스닥은 24,000선을 회복했다\./);
});
test('M6 12/9: nothing is printed when the history does not end on the session', ()=>{
  const stale=JSON.parse(JSON.stringify(view));stale.marketHistory.asOf='2026-12-09';
  assert.equal(usTurnSentence(stale),null);
});
