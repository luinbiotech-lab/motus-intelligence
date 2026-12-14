import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {usPressText} from '../src/publishers/press-article.js';
import type {USMarketDailyViewModel} from '../src/intelligence/daily-masters.js';

const base=JSON.parse(readFileSync(new URL('../../tests/fixtures/us-view-20261210.json',import.meta.url),'utf8')) as USMarketDailyViewModel;
const withLink=(text:string)=>{const view=structuredClone(base) as USMarketDailyViewModel;const risks=(view.deepSections??[]).find(item=>item.key==='us-risks')!;risks.paragraphs=[{text},...risks.paragraphs];return view};
const text=(view:USMarketDailyViewModel)=>usPressText(view).paragraphs.join('\n');
const LINE=(day:number,body:string)=>`국내 시장 연결(증권사 아침 리포트 인용, MOTUS 전망 아님): 대신증권은 12월 ${day}일 「12/11 모닝 브리핑」에서 “${body}”라고 짚었다.`;

test('Clark M6 12/11: a broker line on the Korean market, dated the morning after, closes the market paragraphs', () => {
  const out=text(withLink(LINE(11,'미국 증시 급락 여파에 코스피는 하락 출발이 예상된다')));
  assert.match(out,/국내 증시와 관련해 대신증권은 보고서에서 "미국 증시 급락 여파에 코스피는 하락 출발이 예상된다"(?:라고|고) 짚었다\./);
});

test('12/10 as published: the IBK line is about US chips, not the Korean market, so nothing is added', () => {
  assert.doesNotMatch(text(base),/국내 증시와 관련해/);
});

test('wrong date, recap, no Korean market word or no look-ahead: nothing is added', () => {
  for(const line of [
    LINE(10,'미국 증시 급락 여파에 코스피는 하락 출발이 예상된다'),
    LINE(11,'코스피는 외국인 매도에 하락 마감했다'),
    LINE(11,'반도체 업종은 하락 출발이 예상된다'),
    LINE(11,'코스피는 전날 2% 하락했다'),
  ])assert.doesNotMatch(text(withLink(line)),/국내 증시와 관련해/,line);
});

test('review 4785d28: wrong month, recaps, other markets as subject, non-forecast endings are not added; analyst subject is', () => {
  const other=(text:string)=>`국내 시장 연결(증권사 아침 리포트 인용, MOTUS 전망 아님): 대신증권은 ${text}`;
  for(const line of [
    other('11월 11일 「모닝」에서 “미국 증시 급락 여파에 코스피는 하락 출발이 예상된다”라고 짚었다.'),
    other('1월 11일 「모닝」에서 “미국 증시 급락 여파에 코스피는 하락 출발이 예상된다”라고 짚었다.'),
    LINE(11,'코스피는 미국 증시 영향으로 1.2% 하락했다'),
    LINE(11,'코스피는 금리 인하 기대감에 2% 상승했다'),
    LINE(11,'외국인 매도 부담에 코스피는 약세를 보였다'),
    LINE(11,'일본 증시는 코스피 대비 강세 출발이 예상된다'),
    LINE(11,'국내 증시 투자자들은 오늘 밤 엔비디아 실적에 주목할 것'),
  ])assert.doesNotMatch(text(withLink(line)),/국내 증시와 관련해/,line);
  const analyst='국내 시장 연결(증권사 아침 리포트 인용, MOTUS 전망 아님): 대신증권 이경민 연구원은 12월 11일 「모닝」에서 “미국 증시 급락에 코스피는 하락 출발할 것으로 예상된다”라고 짚었다.';
  assert.match(text(withLink(analyst)),/국내 증시와 관련해 대신증권 이경민 연구원은 보고서에서 "미국 증시 급락에 코스피는 하락 출발할 것으로 예상된다"/);
});

test('review 239eaee: a second subject or contrast clause after the Korean subject drops the line', () => {
  for(const line of [
    LINE(11,'코스피는 휴장한 가운데 미 증시는 하락 출발이 예상된다'),
    LINE(11,'코스피는 강보합이나 나스닥은 하락 출발이 예상된다'),
    LINE(11,'코스피가 오른 반면 인도 증시는 약세가 예상된다'),
  ])assert.doesNotMatch(text(withLink(line)),/국내 증시와 관련해/,line);
  assert.match(text(withLink(LINE(11,'미국 증시 급락 여파에 코스피는 하락 출발이 예상된다'))),/국내 증시와 관련해/);
});
