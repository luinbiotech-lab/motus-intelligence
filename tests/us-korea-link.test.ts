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
