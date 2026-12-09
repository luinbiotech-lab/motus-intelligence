import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {usPressText,usPolicyEvent} from '../src/publishers/press-article.js';
import type {USMarketDailyViewModel} from '../src/intelligence/daily-masters.js';

// 12/9 (US session, FOMC day) view as published (ops-data us/published-unit.json, 2026-12-10): the lead said only
// '3대 지수가 혼조세로 마감했다' while the wire and the top three posts led with the 25bp hike. Clark M5/M6/M9, 2026-12-10.
const view=JSON.parse(readFileSync(new URL('../../tests/fixtures/us-view-20261209.json',import.meta.url),'utf8')) as USMarketDailyViewModel;
const withParagraphs=(texts:string[]):USMarketDailyViewModel=>({...view,deepSections:[{...view.deepSections![0]!,paragraphs:texts.map(text=>({...view.deepSections![0]!.paragraphs[0]!,text}))}]});

test('Clark M5 (12/10): two brokers agreeing on the hike put the decision in the lead', () => {
  assert.deepEqual(usPolicyEvent(view),{direction:'인상',level:'4.25',bp:25,upper:true});
  const lead=usPressText(view).paragraphs[0]!;
  assert.match(lead,/^9일\(현지시간\) 미국 연방준비제도\(Fed\)가 기준금리를 상단 기준 4\.25%로 0\.25%포인트 인상한 가운데 뉴욕증시 3대 지수가 혼조세로 마감했다\./);
});

test('Clark M5 (12/10): one broker alone, or brokers disagreeing, leave the lead as before', () => {
  const one=withParagraphs(['KB증권은 「모닝코멘트」에서 “FOMC, 기준금리 상단 4.25%로 인상 및 내년 2회 인상 시사”라고 진단했다.']);
  assert.equal(usPolicyEvent(one),null);
  assert.match(usPressText(one).paragraphs[0]!,/^9일\(현지시간\) 뉴욕증시 3대 지수가/);
  const split=withParagraphs(['KB증권은 「모닝코멘트」에서 “FOMC, 기준금리 상단 4.25%로 인상 및 내년 2회 인상 시사”라고 진단했다.','대신증권 리서치센터는 「brief」에서 “美 기준금리 4.00%로 동결. 반대표 없는 만장일치 결정”이라고 진단했다.']);
  assert.equal(usPolicyEvent(split),null);
  const size=withParagraphs(['KB증권은 「a」에서 “美 기준금리 4.25%로 25bp 인상, 시장 예상 부합”이라고 진단했다.','대신증권은 「b」에서 “美 기준금리 4.25%로 50bp 인상, 시장 예상 상회”라고 진단했다.']);
  assert.equal(usPolicyEvent(size),null);
});

test('Clark M5 (12/10): a summary line, a non-broker speaker or a non-US rate is not a lead source', () => {
  const v=withParagraphs(['키움증권은 12월 10일 「x」 리포트에서 관련 분석을 내놨다. 요약: “연준은 기준금리 4.25%로 25bp 인상했다”.','키움증권은 12월 10일 「w」 리포트에서 관련 분석을 내놨다. 요약: “美 기준금리 4.25%로 25bp 인상”.','한국은행은 「y」에서 “기준금리 2.50%로 25bp 인상 결정”이라고 밝혔다.','KB증권은 「z」에서 “한은, 기준금리 2.50%로 25bp 인상”이라고 진단했다.']);
  assert.equal(usPolicyEvent(v),null);
});

test('Clark M5 (12/10): a hold agreed by two brokers reads as 동결', () => {
  const v=withParagraphs(['KB증권은 「a」에서 “FOMC, 기준금리 4.25% 동결, 점도표 변화 없음”이라고 진단했다.','대신증권은 「b」에서 “美 연준 기준금리 4.25%로 만장일치로 동결 결정”이라고 진단했다.']);
  assert.deepEqual(usPolicyEvent(v),{direction:'동결',level:'4.25',bp:null,upper:false});
  assert.match(usPressText(v).paragraphs[0]!,/기준금리를 4\.25%로 동결한 가운데 뉴욕증시/);
});
