import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {aiRatingTitle} from '../src/operations/market-deep-sections.js';
import {aiPressText,aiResearchParagraphs,capQuote,quoteSentences,wireQuote} from '../src/publishers/press-article.js';
import type {AIIntelligenceDailyViewModel} from '../src/intelligence/daily-masters.js';

// #196 (traffic review 12/24, /2026/12/78-ai.html): report titles were read as AI companies and non-AI companies were listed as
// 'AI 관련' reports. Titles are verbatim from ops-data source labels (2026-12-02·03·07·08·16/ai/published-unit.json).
test('a rating-only report is AI-related only when the title’s own subject is AI', () => {
  for(const title of ['아모텍(052710) AI 숫자는 탄탄 그 이상','매드업(0039P0) 돈 잘 버는 AI','LG전자(066570) 경쟁사가 제시한 AI DC 냉각솔루션의 가격표','AI 브레이크다운'])assert.equal(aiRatingTitle(title),true,title);
  for(const title of ['한온시스템(018880) ESS/데이터센터 사업 다변화 기대감 반영','ESS/데이터센터 사업 다변화 기대감 반영','GS건설(006360) 본업은 정상화 구간, AI DC로 커지는 성장 기대감','롯데이노베이트(286940) 보안 투자확대 수혜 및 데이터센터 성장성 가속화','삼현(437730) 휴머노이드 K-Actuator 나도 한다','MAINTAIN BUY, RETAIL CHAIN'])assert.equal(aiRatingTitle(title),false,title);
});

const RATING_1207='요약문 없이 투자의견만 공개된 AI 관련 리포트도 있었다: 한온시스템(한화투자증권, 12월 3일, Buy, 목표주가 5,100원), 하이록코리아(대신증권, 12월 3일, nr), GS건설(iM증권, 12월 2일, Buy, 목표주가 42,000원), 매드업(0039P0) 돈 잘 버는 AI(SK증권, 12월 2일, 매수, 목표주가 14,500원).';
const view=(sources:Array<[string,string]>):AIIntelligenceDailyViewModel=>({issues:[],whatToWatch:[],industryConnections:[],title:'x',sources:sources.map(([label,publisher])=>({label,publisher,url:'https://example.com/'+encodeURIComponent(label)})),deepSections:[{key:'ai-broker-research',placement:'late',role:'broker',title:'x',paragraphs:[{text:RATING_1207}]}]} as unknown as AIIntelligenceDailyViewModel);
const reportsLine=(v:AIIntelligenceDailyViewModel)=>aiPressText(v).paragraphs.find(text=>text.startsWith('AI 관련 종목 보고서도'))??'';

test('12/7 stored list: no report-title tail as a company, no non-AI company, even with every broker cited', () => {
  const line=reportsLine(view([['SK증권 「SK증권 아침에 슥_2026.12.07」 (2026-12-07)','SK증권'],['한화투자증권 「한온시스템(018880) ESS/데이터센터 사업 다변화 기대감 반영」 (2026-12-03)','한화투자증권'],['iM증권 「GS건설(006360) 본업은 정상화 구간, AI DC로 커지는 성장 기대감」 (2026-12-02)','iM증권'],['SK증권 「매드업(0039P0) 돈 잘 버는 AI」 (2026-12-02)','SK증권']]));
  assert.doesNotMatch(line,/돈 잘 버는/);assert.doesNotMatch(line,/한온시스템/);assert.doesNotMatch(line,/GS건설/);
  // 12/3 label without the company: the broker's only report title is not about AI, so the line is not printed.
  assert.equal(reportsLine(view([['한화투자증권 「ESS/데이터센터 사업 다변화 기대감 반영」 (2026-12-03)','한화투자증권']])),'');
});

test('12/16 fixture: LG전자 (AI DC cooling) stays, 롯데이노베이트 (security, data center) is dropped', () => {
  const ai16=JSON.parse(readFileSync(new URL('../../tests/fixtures/ai-view-20261216.json',import.meta.url),'utf8')) as AIIntelligenceDailyViewModel;
  const line=reportsLine(ai16);
  assert.match(line,/LG전자/);assert.doesNotMatch(line,/롯데이노베이트/);
});

// Real multi-sentence broker quotes (ops-data 2026-12-02/ai 유진투자증권, 2026-12-16/ai 유진투자증권).
const EUGENE_1202='세마포, 백악관 관계자 인용해 트럼프 대통령이 정부의 엔비디아 지분 취득을 검토 중이라고 보도(엔비디아 +2.7%). 작년 인텔 지분 인수에 이은 정부 개입 확대 가능성. 젠슨 황 CEO는 이날 하원 비공개 조사에 출석, 4일 상원 은행위원회 공개 청문회에서 증언 예정. 중국 사업·수출통제 준수 여부가 쟁점';
test('a quote is capped at two whole sentences and never cut inside one', () => {
  assert.equal(quoteSentences(EUGENE_1202).length,4);
  const capped=capQuote(EUGENE_1202);
  assert.equal(capped,'세마포, 백악관 관계자 인용해 트럼프 대통령이 정부의 엔비디아 지분 취득을 검토 중이라고 보도(엔비디아 +2.7%). 작년 인텔 지분 인수에 이은 정부 개입 확대 가능성');
  assert.ok(EUGENE_1202.startsWith(capped),'verbatim prefix');
  // Decimals and figures are not sentence ends.
  assert.equal(quoteSentences('미 국채금리 급등 마감. 10년물 5.08%(+12.6bp), 2년물 4.85%(+9.5bp)').length,2);
  assert.equal(capQuote('오라클(+9.8%)은 시장 예상을 웃돈 분기 실적에 강세, 클라우드 매출 전년비 +80%. 애빌린 데이터센터 완공'),'오라클(+9.8%)은 시장 예상을 웃돈 분기 실적에 강세, 클라우드 매출 전년비 +80%. 애빌린 데이터센터 완공');
  const wire=wireQuote('신한투자증권은 「Daily」 보고서에서 “하나. 둘째 문장이다. 셋째 문장이다”라고 진단했다.');
  assert.ok(wire&&!wire.includes('셋째'),wire??'');
});

test('12/17: a broker already quoted in the market section gets only its remaining sentence in the research section', () => {
  const research='SK증권은 12월 17일 「AI 에이전트, 플랫폼 위의 플랫폼」 산업 리포트에서 “AI 에이전트 시장 경쟁이 본격화되고 있다”, “기존 생성형 AI 가 정보 검색과 답변 제공에 집중했다면, 에이전트는 이용자의 의도를 파악해 상품 탐색, 가격 비교, 예약, 결제 등 실제 행동까지 수행한다”고 분석했다.';
  const v={deepSections:[{key:'ai-broker-research',placement:'late',role:'broker',title:'x',paragraphs:[{text:research}]}]} as unknown as AIIntelligenceDailyViewModel;
  assert.equal(aiResearchParagraphs(v,[]).length,1);
  assert.equal((aiResearchParagraphs(v,[])[0]!.match(/"/g)??[]).length,4,'two sentences when the broker is not quoted elsewhere');
  const list=aiResearchParagraphs(v,['SK증권은 보고서에서 "미중 반도체 협력 기대, 메모리 수요 확인에 상승 마감"이라고 진단했다.']);
  assert.deepEqual(list,['SK증권은 「AI 에이전트, 플랫폼 위의 플랫폼」 보고서에서 "AI 에이전트 시장 경쟁이 본격화되고 있다"고 분석했다.']);
});
