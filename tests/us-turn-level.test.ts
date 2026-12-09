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
// Review 12/9 (MINOR 1-3, 5): synthetic histories for the other branches.
const synth=(series:Record<string,number[]>)=>{const n=Object.values(series)[0]!.length,dates=Array.from({length:n},(_,i)=>`2026-11-${String(i+1).padStart(2,'0')}`);
  return {marketHistory:{asOf:dates.at(-1),series:Object.entries(series).map(([key,closes])=>({key,closes,dates}))}} as unknown as USMarketDailyViewModel};
test('review 12/9: fall-back, first crossing, mixed directions and a series too short to count', ()=>{
  assert.equal(usTurnSentence(synth({nasdaq:[23500,23000,23100,23200,23300,23400,23300]})),'나스닥은 5거래일 만에 반락했다.');
  assert.equal(usTurnSentence(synth({nasdaq:[27000,27500,27400,27300,27200,28100]})),'나스닥은 4거래일 만에 반등했다. 나스닥은 28,000선을 넘어섰다.');
  assert.equal(usTurnSentence(synth({nasdaq:[23900,24100,23500,23400,23300,23200,24100]})),'나스닥은 5거래일 만에 반등했다. 나스닥은 24,000선을 회복했다.');
  assert.equal(usTurnSentence(synth({'dow-jones':[48300,48500,48400,48300,48200,48100,48150],sp500:[6850,6800,6810,6820,6830,6840,6835]})),'다우는 5거래일 만에 반등했고 S&P 500은 5거래일 만에 반락했다.');
  assert.equal(usTurnSentence(synth({nasdaq:[23400,23300,23200,23250]})),null);
});
