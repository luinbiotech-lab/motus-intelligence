import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {aiPressText,renderAIPressArticle,wireQuote} from '../src/publishers/press-article.js';
import {evaluateEditorialQuality,evidencePromiseViolations} from '../src/production/editorial-quality.js';
import {classifyAIEvent} from '../src/operations/ai-generic-synthesis.js';
import {composeAIDeepSections} from '../src/operations/market-deep-sections.js';
import type {AIIntelligenceDailyViewModel} from '../src/intelligence/daily-masters.js';

// PR #198: the 2026-12-08 AI article as published (ops-data c867f783, run 48032801407):
// 「엔비디아 5.7% 급락…증권가가 짚은 AI 투자 쟁점」 printed neither the brokers' reason for the drop nor any broker view.
const published=JSON.parse(readFileSync(new URL('../../tests/fixtures/ai-published-20261208.json',import.meta.url),'utf8')) as {title:string;html:string;viewModel:AIIntelligenceDailyViewModel};
const view=published.viewModel;

test('PR #198: every quoted form the composer writes is kept (no date, 「T」 보고서에서, 경계했다, 짚었다)',()=>{
  assert.equal(wireQuote('유안타증권은 「유안타 AI 미국 주식시장 마감 시황 (26.12.08)」에서 “AI·성장주에서 자금이 빠져나간 하루였습니다”라고 진단했다.'),'유안타증권은 보고서에서 "AI·성장주에서 자금이 빠져나간 하루였습니다"라고 진단했다.');
  assert.equal(wireQuote('SK증권은 「SK증권 아침에 슥_2026.12.08」 보고서에서 “엔비디아 내부통제 우려에 AI·반도체주 중심 하락”이라고 진단했다.'),'SK증권은 보고서에서 "엔비디아 내부통제 우려에 AI·반도체주 중심 하락"이라고 진단했다.');
  assert.equal(wireQuote('KB증권은 “씨티그룹, 수출통제 불확실성에 엔비디아 목표주가를 하향”이라고 경계했다.'),'KB증권은 "씨티그룹, 수출통제 불확실성에 엔비디아 목표주가를 하향"이라고 경계했다.');
  assert.equal(wireQuote('SK증권은 11월 26일 아침 보고서 「X」에서 “AI 회의론 속 저가 매수 유입에 혼조 마감”이라고 짚었다.'),'SK증권은 26일 아침 보고서에서 "AI 회의론 속 저가 매수 유입에 혼조 마감"이라고 짚었다.');
  assert.equal(wireQuote('MOTUS 정리: 증권사 5곳의 리포트를 대조하면 AI 투자가 공통으로 꼽힌 배경이다.'),null);
});

test('PR #198: the published 12/8 article fails the new evidence gate (cause, broker view, uncited broker)',()=>{
  const reasons=evidencePromiseViolations(published.title,published.html);
  assert.ok(reasons.includes('title mover 엔비디아 has no stated cause in the body'),reasons.join('; '));
  assert.ok(reasons.includes('title promises a broker view the body does not give'),reasons.join('; '));
  assert.ok(reasons.includes('broker cited in body is missing from sources: 한화투자증권'),reasons.join('; '));
  assert.equal(evaluateEditorialQuality(published.title,published.html).pass,false);
});

test('PR #198: re-rendered from the same facts, the 12/8 article gives the brokers’ reason for the drop and passes',()=>{
  const t=aiPressText(view),html=renderAIPressArticle(view).html,body=t.paragraphs.join(' ');
  assert.equal(t.dek[1],'SK증권 "엔비디아 내부통제 우려에 AI·반도체주 중심 하락"');
  assert.match(body,/유안타증권은 보고서에서 "[^"]*엔비디아 보고서 제출 지연[^"]*"라고 진단했다\./);
  assert.match(body,/KB증권은 "씨티그룹, [^"]*엔비디아 목표주가를 240달러에서 190달러로 하향"이라고 경계했다\./);
  // Only reports whose broker is cited: 한화투자증권 (한온시스템) had no source.
  assert.doesNotMatch(html,/한화투자증권|한온시스템/);
  // #196 (review of 8ff749d): the only cited 키움증권 title, 「AI 브레이크다운」, does not name NHN, so it cannot vouch that the NHN
  // rating is an AI report; the line is no longer printed.
  assert.doesNotMatch(body,/NHN 목표주가/);
  // No keyword-rule type label, no empty catalogue line, no forward line on a broker-led day.
  assert.doesNotMatch(html,/AI 투자 확대|다룬 내용이다|원문에는|앞으로는/);
  // The chart alt text names all ten stocks, decliners included.
  const alt=html.match(/alt="([^"]*)"/)![1]!;
  for(const name of ['메타','엔비디아 NVDA -5.72%','AMD AMD -4.98%','TSMC'])assert.ok(alt.includes(name),alt);
  assert.deepEqual(evidencePromiseViolations(published.title,html),[]);
  const quality=evaluateEditorialQuality(published.title,html);assert.equal(quality.pass,true,quality.reasons.join('; '));
});

test('PR #198: a supplier / manufacturing post is not classified as an investment announcement',()=>{
  assert.equal(classifyAIEvent('American Manufacturing Needs You, NVIDIA’s Suppliers Say','')?.type,'manufacturing');
  assert.equal(classifyAIEvent('NVIDIA invests $5 billion in US manufacturing','')?.type,'investment');
  assert.equal(classifyAIEvent('Introducing Omniverse blueprints now available for manufacturing','')?.type,'launch');
});

test('PR #198: a rating-only report is listed only when its title is about AI, and every listed report is cited',()=>{
  const report=(company:string,code:string,broker:string,title:string)=>({kind:'COMPANY' as const,broker,analysts:'홍길동',date:'2026-12-03',title,url:`https://example.com/${code}`,company,stockCode:code,rating:'Buy',targetPrice:'100,000',summary:[]});
  const composed=composeAIDeepSections({bundle:{briefs:[],company:[report('가전자','000001','A증권','가전자(000001) AI 서버 수요'),report('나부품','000002','B투자증권','나부품(000002) 반도체 장비 수주'),report('다반도체','000003','C증권','다반도체(000003) HBM 공급 확대')],industry:[],economy:[],audit:[]} as never,stocks:[],sessionDate:null});
  const text=composed.sections.find(item=>item.key==='ai-broker-research')!.paragraphs.map(p=>p.text).join(' ');
  assert.match(text,/가전자\(A증권/);assert.match(text,/다반도체\(C증권/);assert.doesNotMatch(text,/나부품/);
  assert.deepEqual(composed.sources.map(item=>item.url).sort(),['https://example.com/000001','https://example.com/000003']);
});

test('PR #198 review: a quote naming the title stock is printed even when four other quotes come first',()=>{
  const issue=view.deepSections!.find(item=>item.key==='ai-issue')!;
  const others=['A증권','B증권','C증권','D증권'].map(name=>({text:`${name}은 「T」에서 “금리 인상 경계감에 기술주 전반이 약세를 보였다”라고 진단했다.`}));
  const changed={...view,deepSections:view.deepSections!.map(item=>item===issue?{...item,paragraphs:[...others,{text:'KB증권은 “엔비디아 회계 우려와 목표주가 하향이 부담”이라고 경계했다.'}]}:item)} as AIIntelligenceDailyViewModel;
  const html=renderAIPressArticle(changed).html;
  assert.match(html,/엔비디아 회계 우려와 목표주가 하향이 부담/);
  assert.ok(!evidencePromiseViolations(changed.title,html).some(reason=>reason.startsWith('title mover')));
});
