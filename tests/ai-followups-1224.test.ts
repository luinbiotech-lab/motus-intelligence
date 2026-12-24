import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mergeAvailability} from '../src/operations/ai-announcement.js';
import {aiPressText,capQuote,renderAIPressArticle} from '../src/publishers/press-article.js';
import type {AIIntelligenceDailyViewModel} from '../src/intelligence/daily-masters.js';

// #196 follow-ups (12/24). ai-view-20261224.json is the stored viewModel of the published 12/24 AI unit
// (ops-data data/operations/2026-12-24/ai/published-unit.json), written before the availability merge existed.
const ai24=JSON.parse(readFileSync(new URL('../../tests/fixtures/ai-view-20261224.json',import.meta.url),'utf8')) as AIIntelligenceDailyViewModel;

test('12/24 stored unit: the repeated availability sentences print merged, once, on every render', () => {
  assert.ok(ai24.issues[0]!.whatHappened[1]!.includes('Claude Mythos 5.2는 이제 이용할 수 있다.'),'the fixture is the unmerged stored text');
  const html=renderAIPressArticle(ai24).html,text=html.replace(/<[^>]+>/g,' ');
  assert.equal(text.split('Claude Fable 5.2와 Mythos 5.2는 이제 이용할 수 있다.').length-1,1);
  assert.equal(text.split('Claude Sonnet 5.6과 Opus 5.6은 AWS에서 이제 이용할 수 있다.').length-1,1);
  assert.doesNotMatch(text,/Claude Mythos 5\.2는 이제|Claude Opus 5\.6은 AWS에서 이제/);
  assert.equal(renderAIPressArticle(structuredClone(ai24)).html,html,'deterministic');
});

test('the merge is idempotent and leaves merged text alone', () => {
  const merged=['Claude Fable 5.2와 Mythos 5.2는 이제 이용할 수 있다.'];
  assert.deepEqual(mergeAvailability(merged),merged);
  assert.deepEqual(mergeAvailability(mergeAvailability(['Claude Fable 5.2는 이제 이용할 수 있다.','Claude Mythos 5.2는 이제 이용할 수 있다.'])),merged);
  // A merged sentence followed by another same-predicate one is not re-merged into 'A와 B와 C'.
  const mixed=['Claude Fable 5.2와 Mythos 5.2는 이제 이용할 수 있다.','Claude Opus 6은 이제 이용할 수 있다.'];
  assert.deepEqual(mergeAvailability(mixed),mixed);
});

const ratingView=(list:string,sources:Array<[string,string]>)=>({title:'x',issues:[],whatToWatch:[],industryConnections:[],sources:sources.map(([label,publisher])=>({label,publisher,url:'https://example.com/'+encodeURIComponent(label)})),deepSections:[{key:'ai-broker-research',placement:'late',role:'broker',title:'x',paragraphs:[{text:`요약문 없이 투자의견만 공개된 AI 관련 리포트도 있었다: ${list}.`}]}]}) as unknown as AIIntelligenceDailyViewModel;
const line=(v:AIIntelligenceDailyViewModel)=>aiPressText(v).paragraphs.find(text=>text.startsWith('AI 관련 종목 보고서도'))??'';

test('a company name matches only on its own: LG is not LG전자, SK is not SK하이닉스', () => {
  assert.equal(line(ratingView('LG(한화투자증권, 11월 13일, Buy, 목표주가 125,000원)',[['한화투자증권 「LG전자(066570) 경쟁사가 제시한 AI DC 냉각솔루션의 가격표」 (2026-11-13)','한화투자증권']])),'');
  assert.equal(line(ratingView('SK(한화투자증권, 11월 17일, Buy, 목표주가 650,000원)',[['한화투자증권 「SK하이닉스(000660) HBM 수요 점검」 (2026-11-17)','한화투자증권']])),'');
  assert.equal(line(ratingView('LG(한화투자증권, 11월 13일, Buy, 목표주가 125,000원)',[['한화투자증권 「LG에너지솔루션 AI 데이터센터 ESS」 (2026-11-13)','한화투자증권']])),'','LG에너지솔루션 is not LG + 에');
  // Real titles that do name the company (ops-data 2026-11-17·11-19/ai source labels).
  assert.equal(line(ratingView('SK(한화투자증권, 11월 17일, Buy, 목표주가 650,000원)',[['한화투자증권 「SK로 집중되는 AI 현금흐름」 (2026-11-17)','한화투자증권']])),'AI 관련 종목 보고서도 나왔다. 한화투자증권은 SK 목표주가로 65만원을 제시했다.');
  assert.equal(line(ratingView('NHN(한화투자증권, 11월 19일, Buy, 목표주가 93,000원)',[['한화투자증권 「[NDR 후기] AI DC 옥석가리기, NHN이 돋보이는 이유」 (2026-11-19)','한화투자증권']])),'AI 관련 종목 보고서도 나왔다. 한화투자증권은 NHN 목표주가로 9만3천원을 제시했다.');
});

test('11/13: the broker’s one same-day AI report vouches for its one rating that day; nothing wider', () => {
  const list='LG(한화투자증권, 11월 13일, Buy, 목표주가 125,000원), NAVER(유진투자증권, 11월 13일, Buy, 목표주가 320,000원), 사피엔반도체(유진투자증권, 11월 13일, nr), 레이언스(LS증권, 11월 12일, Buy, 목표주가 9,000원)';
  const real:Array<[string,string]>=[['유진투자증권 「Eugene Daily Snapshot - 황(黃)색 경보」 (2026-11-13)','유진투자증권'],['한화투자증권 「3Q26 Review : 나도 AI, 자회사도 AI」 (2026-11-13)','한화투자증권']];
  assert.equal(line(ratingView(list,real)),'AI 관련 종목 보고서도 나왔다. 한화투자증권은 LG 목표주가로 12만5천원을 제시했다.');
  // Two ratings from the broker that day: the title cannot say which one it is.
  assert.equal(line(ratingView('LG(한화투자증권, 11월 13일, Buy, 목표주가 125,000원), 한온시스템(한화투자증권, 11월 13일, Buy, 목표주가 5,100원)',real)),'');
  // Two non-brief titles that day, a title from another day, a title naming another company, a non-AI title: no.
  assert.equal(line(ratingView('LG(한화투자증권, 11월 13일, Buy, 목표주가 125,000원)',[...real,['한화투자증권 「AI 반도체 점검」 (2026-11-13)','한화투자증권']])),'');
  assert.equal(line(ratingView('LG(한화투자증권, 11월 14일, Buy, 목표주가 125,000원)',real)),'');
  assert.equal(line(ratingView('LG(한화투자증권, 11월 13일, Buy, 목표주가 125,000원)',[['한화투자증권 「NAVER(035420) AI 검색 점검」 (2026-11-13)','한화투자증권']])),'');
  // Real 12/8: 키움증권's one same-day title 「AI 브레이크다운」 is not a results note, so it does not vouch for NHN.
  assert.equal(line(ratingView('NHN(키움증권, 12월 8일, OutPerform, 목표주가 74,000원)',[['키움증권 「AI 브레이크다운」 (2026-12-08)','키움증권']])),'');
  assert.equal(line(ratingView('한온시스템(한화투자증권, 12월 3일, Buy, 목표주가 5,100원)',[['한화투자증권 「ESS/데이터센터 사업 다변화 기대감 반영」 (2026-12-03)','한화투자증권']])),'');
});

test('real 12/04 유진: a cut before a 반면 sentence drops the quote; 한편·반대로 too', () => {
  const eugene='미 정보당국·빅테크가 AI발 위협에 대비한 암호체계 전면 개편을 이례적으로 촉구. 비트코인은 5.1만 달러 부근까지 밀리며 2년래 최저, 암호화폐 시총은 2조 달러 하회. 반면 사이버보안주는 급등. 팔로 알토(+14.2%)·크라우드스트라이크(+13.5%)·클라우드플레어(+13.2%)';
  assert.equal(capQuote(eugene),null);
  assert.equal(capQuote('AI 서버 수요는 견조하게 이어지고 있다. 한편 메모리 재고는 늘었다.',1),null);
  assert.equal(capQuote('AI 서버 수요는 견조하게 이어지고 있다. 반대로 PC 수요는 약하다.',1),null);
});

test('real 12/23 stored facts: the maker read as the product is not printed or merged', () => {
  const issue={headline:'아마존웹서비스(AWS), OpenAI·GPT-6.2 Cyber 공개',whatHappened:['아마존웹서비스(AWS)는 2026년 12월 22일(한국 시간) 공식 What’s New 공지에 「Daybreak Red: GPT-6.2 Cyber from OpenAI is now available on Amazon Bedrock」 제목의 발표를 게시했다.','OpenAI는 이제 이용할 수 있다. GPT-6.2 Cyber는 이제 이용할 수 있다.'],coreContent:'',whyItMatters:null,relatedCompaniesIndustries:[],marketConnection:'',institutionView:null,evidenceRefs:['https://aws.amazon.com/x']};
  const v={...structuredClone(ai24),issues:[issue],whatToWatch:[]} as unknown as AIIntelligenceDailyViewModel;
  const news=aiPressText(v).newsParagraphs.join(' ');
  assert.match(news,/GPT-6\.2 Cyber는 이제 이용할 수 있다\./);
  assert.doesNotMatch(news,/OpenAI는 이제|OpenAI와 GPT-6\.2 Cyber/);
});
