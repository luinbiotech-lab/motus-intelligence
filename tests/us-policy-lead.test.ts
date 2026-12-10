import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {usPressText,usPolicyEvent} from '../src/publishers/press-article.js';
import type {USMarketDailyViewModel} from '../src/intelligence/daily-masters.js';

// 12/9 (US session, FOMC day) view as published (ops-data us/published-unit.json, 2026-12-10): the lead said only
// '3대 지수가 혼조세로 마감했다' while the wire and the top three posts led with the 25bp hike. Clark M5/M6/M9, 2026-12-10.
const view=JSON.parse(readFileSync(new URL('../../tests/fixtures/us-view-20261209.json',import.meta.url),'utf8')) as USMarketDailyViewModel;
const withParagraphs=(texts:string[]):USMarketDailyViewModel=>({...view,deepSections:[{...view.deepSections![0]!,paragraphs:texts.map(text=>({...view.deepSections![0]!.paragraphs[1]!,text}))}]});

test('Clark M5 (12/10): two brokers agreeing on the hike put the decision in the lead', () => {
  assert.deepEqual(usPolicyEvent(view),{direction:'인상',level:'4.25',bp:null,upper:false});
  const lead=usPressText(view).paragraphs[0]!;
  assert.match(lead,/^9일\(현지시간\) 미국 연방준비제도\(Fed\)가 기준금리를 4\.25%로 인상한 가운데 뉴욕증시 3대 지수가 혼조세로 마감했다\./);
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
  const v=withParagraphs(['KB증권은 「a」에서 “FOMC, 기준금리 4.25% 동결, 점도표 변화 없음”이라고 진단했다.','대신증권은 「b」에서 “美 연준 기준금리 4.25%로 만장일치로 동결. 점도표 유지”이라고 진단했다.']);
  assert.deepEqual(usPolicyEvent(v),{direction:'동결',level:'4.25',bp:null,upper:false});
  assert.match(usPressText(v).paragraphs[0]!,/기준금리를 4\.25%로 동결한 가운데 뉴욕증시/);
});

const two=(a:string,b:string)=>withParagraphs([`KB증권은 「a」에서 “${a}”라고 진단했다.`,`대신증권 리서치센터는 「b」에서 “${b}”라고 진단했다.`]);

test('PR #193 review: expectations, negations, recaps and other central banks are not a decision', () => {
  for(const [a,b] of [
    ['FOMC, 기준금리 4.25%로 25bp 인상 예상','연준, 기준금리 4.25%로 25bp 인상할 것으로 전망'],
    ['연준 기준금리 4.25% 동결 가능성 높아','美 기준금리 4.25% 동결 전망 우세'],
    ['연준 기준금리 4.25%로 인하 없이 동결','FOMC 기준금리 4.25%로 인하 대신 동결 선택'],
    ['美 연준 동결 속 한은 기준금리 2.75%로 25bp 인하','미국 금리 경계 속 한국은행 기준금리 2.75%로 25bp 인하'],
    ['ECB 기준금리 2.00%로 인하, 미국 증시 영향 제한','Fed 대기 속 ECB 기준금리 2.00%로 25bp 인하'],
    ['지난주 FOMC, 기준금리를 4.25%로 25bp 인상','지난 10일 연준 기준금리 4.25%로 25bp 인상 이후 첫 CPI'],
  ] as Array<[string,string]>)assert.equal(usPolicyEvent(two(a,b)),null,`${a} / ${b}`);
});

test('PR #193 review: one broker under two names, or a third broker disagreeing, gives no lead', () => {
  const same=withParagraphs(['한국투자증권은 「a」에서 “美 기준금리 4.25%로 25bp 인상, 만장일치”라고 진단했다.','한국투자증권 리서치는 「b」에서 “美 기준금리 4.25%로 25bp 인상, 점도표 상향”이라고 진단했다.']);
  assert.equal(usPolicyEvent(same),null);
  const third=withParagraphs(['KB증권은 「a」에서 “美 기준금리 4.25%로 25bp 인상, 만장일치”라고 진단했다.','대신증권은 「b」에서 “美 기준금리 4.25%로 25bp 인상, 점도표 상향”이라고 진단했다.','NH투자증권은 「c」에서 “美 기준금리 4.50%로 50bp 인상, 시장 충격”이라고 진단했다.']);
  assert.equal(usPolicyEvent(third),null);
});

test('PR #193 review: size and 상단 need two brokers; a non-Wednesday session gives no lead', () => {
  assert.deepEqual(usPolicyEvent(two('美 기준금리 4.25%로 인상, 만장일치','美 기준금리 4.25%로 50bp 인상, 점도표 상향')),{direction:'인상',level:'4.25',bp:null,upper:false});
  assert.deepEqual(usPolicyEvent(two('FOMC, 기준금리 상단 4.25%로 25bp 인상','美 기준금리 상단 4.25%로 25bp 인상. 만장일치')),{direction:'인상',level:'4.25',bp:25,upper:true});
  assert.match(usPressText(two('FOMC, 기준금리 상단 4.25%로 25bp 인상','美 기준금리 상단 4.25%로 25bp 인상. 만장일치')).paragraphs[0]!,/기준금리를 상단 기준 4\.25%로 0\.25%포인트 인상한 가운데/);
  const series=view.marketHistory.series.map(item=>item.key==='sp500'?{...item,dates:[...item.dates.slice(0,-1),'2026-12-10']}:item);
  const thursday={...two('FOMC, 기준금리 상단 4.25%로 25bp 인상','美 기준금리 상단 4.25%로 25bp 인상. 만장일치'),marketHistory:{...view.marketHistory,series}};
  assert.equal(usPolicyEvent(thursday),null);
});

test('PR #193 review 2: pending, hypothetical, recap and hedged decisions are not a decision', () => {
  for(const q of ['美 기준금리 4.25%로 인상 결정 여부에 주목','연준 기준금리 4.25%로 25bp 인상 결정 임박','연준이 기준금리를 4.25%로 인상했다면 증시 충격',
    '美 기준금리 4.25%로 인상했을 것으로 추정','美 기준금리 4.25%에서 동결하고 버틸 수 있을지가 관건','FOMC 프리뷰: 연준 기준금리 4.25%로 인상 및 점도표 상향 시나리오',
    '10월 연준 기준금리 4.00%로 25bp 인하, 이번엔 동결 무게','어제 美 기준금리 4.25%로 인상, 오늘은 CPI','작년 12월 美 기준금리 4.50%로 인상, 올해는 다르다',
    '美 기준금리 4.25%로 인상하며 매파적 기조 유지할 것이라는 시장의 예상'])assert.equal(usPolicyEvent(two(q,q)),null,q);
});

test('PR #193 review 2: KB증권 and KB 리서치 are one broker', () => {
  const v=withParagraphs(['KB증권은 「a」에서 “美 기준금리 4.25%로 25bp 인상, 만장일치”라고 진단했다.','KB 리서치는 「b」에서 “美 기준금리 4.25%로 25bp 인상, 점도표 상향”이라고 진단했다.']);
  assert.equal(usPolicyEvent(v),null);
});

test('PR #193 review 3: a note dated before the morning after cannot state the decision; pricing phrases are not a decision', () => {
  const p0=view.deepSections![0]!.paragraphs[1]!;
  const dated=(label:string,text:string)=>({...p0,source:{...p0.source!,label},text});
  const preview:USMarketDailyViewModel={...view,deepSections:[{...view.deepSections![0]!,paragraphs:[
    dated('KB증권 모닝코멘트 (12월 9일)','KB증권은 「a」에서 “美 기준금리 4.25%로 25bp 인상, 만장일치”라고 진단했다.'),
    dated('대신증권 brief (12월 9일)','대신증권은 「b」에서 “美 기준금리 4.25%로 25bp 인상, 만장일치”라고 진단했다.')]}]};
  assert.equal(usPolicyEvent(preview),null);
  for(const q of ['CME FedWatch: 美 기준금리 4.25%로 인상, 확률 92%','선물시장은 美 기준금리 4.25%로 25bp 인상, 이미 반영','美 기준금리 4.25%로 인상, 당사 컨센서스',
    '美 기준금리 4.25%로 인상, 유력','연준 기준금리 4.25%로 인상 및 동결 놓고 저울질','FOMC 기준금리 4.25%로 동결, 베이스케이스','오늘밤 FOMC, 기준금리 4.25%로 인상, 컨센'])
    assert.equal(usPolicyEvent(two(q,q)),null,q);
});
