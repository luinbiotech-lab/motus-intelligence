import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {aiPressText} from '../src/publishers/press-article.js';
import {parseConsensusList} from '../src/operations/broker-briefs.js';
import type {AIIntelligenceDailyViewModel} from '../src/intelligence/daily-masters.js';

// MO-63 (12/7 AI article): 'SK증권은 돈 잘 버는 AI 목표주가로 1만4천500원을 제시했다' — the company is 매드업(0039P0),
// 「돈 잘 버는 AI」 is the report title. The letter-bearing KRX code left the company null and the title stood in.
const base=JSON.parse(readFileSync(new URL('../../tests/fixtures/ai-view-20261208.json',import.meta.url),'utf8')) as AIIntelligenceDailyViewModel;
// PR #198: a rating line is printed only when its broker is cited, so the brokers named here are given sources.
// #196 (review of 8ff749d): the cited title must also name the company, so the SK증권 label carries the real report title.
const cited=[{label:'한화투자증권 「한온시스템」',url:'https://example.com/hanwha',publisher:'한화투자증권'},{label:'SK증권 「매드업(0039P0) 돈 잘 버는 AI」',url:'https://example.com/sk',publisher:'SK증권'}];
const withResearch=(text:string)=>({...base,sources:[...base.sources,...cited],deepSections:[...(base.deepSections??[]).filter(item=>item.key!=='ai-broker-research'),{key:'ai-broker-research',title:'증권가',paragraphs:[{text}]}]}) as unknown as AIIntelligenceDailyViewModel;

test('MO-63: a letter-bearing KRX code still yields the company', ()=>{
  const html='<table><tr><td>2026-12-02</td><td><a href="/analysis/downpdf?report_idx=1"><strong>매드업(0039P0) 돈 잘 버는 AI</strong></a></td><td>매수</td><td>14,500</td><td>홍길동</td><td>SK증권</td></tr></table>';
  const [report]=parseConsensusList(html,'COMPANY');
  assert.equal(report?.company,'매드업');
  assert.equal(report?.stockCode,'0039P0');
});
test('MO-63: the 12/7 sentence never names the report title as the company', ()=>{
  const text=aiPressText(withResearch('요약문 없이 투자의견만 공개된 AI 관련 리포트도 있었다: 한온시스템(한화투자증권, 12월 3일, Buy, 목표주가 5,100원), 매드업(0039P0) 돈 잘 버는 AI(SK증권, 12월 2일, 매수, 목표주가 14,500원).')).paragraphs.join(' ');
  assert.doesNotMatch(text,/돈 잘 버는 AI 목표주가/);
  // #196 (traffic review 12/24): 한온시스템 is not an AI report — its cited title 「한온시스템」 says nothing about AI — so it is no
  // longer printed (it was asserted here before the title check).
  assert.doesNotMatch(text,/한온시스템/);
  const fixed=aiPressText(withResearch('요약문 없이 투자의견만 공개된 AI 관련 리포트도 있었다: 매드업(SK증권, 12월 2일, 매수, 목표주가 14,500원), 「돈 잘 버는 AI」 리포트(SK증권, 12월 2일, 매수, 목표주가 14,500원).')).paragraphs.join(' ');
  assert.match(fixed,/SK증권은 매드업 목표주가로 1만4천500원을 제시했다/);
  assert.doesNotMatch(fixed,/리포트 목표주가/);
});
test('MO-63 review: period tags are not stock codes; preferred-share codes are', ()=>{
  const row=(title:string)=>`<table><tr><td>2026-12-02</td><td><a href="/analysis/downpdf?report_idx=1"><strong>${title}</strong></a></td><td>매수</td><td>14,500</td><td>홍길동</td><td>SK증권</td></tr></table>`;
  assert.equal(parseConsensusList(row('HBM 수요 점검(1Q2026) 실적 프리뷰'),'COMPANY')[0]?.company,null);
  assert.equal(parseConsensusList(row('AI 서버(1H2026) 리뷰'),'COMPANY')[0]?.company,null);
  assert.equal(parseConsensusList(row('LG전자우(06657K) 배당 점검'),'COMPANY')[0]?.stockCode,'06657K');
  assert.equal(parseConsensusList(row('SK하이닉스(000660) HBM 수요 점검(1Q2026) 실적 프리뷰'),'COMPANY')[0]?.company,'SK하이닉스');
});
