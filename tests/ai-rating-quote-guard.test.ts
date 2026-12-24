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
  const wire=wireQuote('신한투자증권은 「Daily」 보고서에서 “AI 반도체 수요가 견조하다. 둘째 문장도 길게 이어진다. 셋째 문장이다”라고 진단했다.');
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

// Review of 8ff749d (DISAGREE): abbreviations, contrast cuts, the market-issue budget, unknown regions, results tags.
test('Latin abbreviations and decimals are not sentence ends', () => {
  assert.equal(capQuote('수요가 강하다. 미국 U.S. 경제가 강하다. 셋째다.'),'수요가 강하다. 미국 U.S. 경제가 강하다');
  for(const text of ['Apple Inc. 실적이 예상을 웃돌았다','AI vs. 비AI 종목 양극화'])assert.equal(quoteSentences(text).length,1,text);
  // Real 11/26 KB quote (ops-data 2026-11-26/ai ai-issue): printed whole.
  const kb=wireQuote('경계 요인도 제시됐다. KB증권은 “미 증시도 AI vs. 비AI 종목 양극화 흐름 보이는 가운데 주요 교역국에 신규 관세부과를 추진한 점도 부담”이라고 짚었다.');
  assert.equal(kb,'KB증권은 "미 증시도 AI vs. 비AI 종목 양극화 흐름 보이는 가운데 주요 교역국에 신규 관세부과를 추진한 점도 부담"이라고 짚었다.');
});

test('a cut that would leave out a following 다만/하지만/그러나 sentence drops the whole quote', () => {
  assert.equal(capQuote('AI 수요는 견조하다. 실적도 개선됐다. 다만 밸류에이션 부담이 크다.'),null);
  assert.equal(capQuote('AI 수요는 견조하다. 하지만 재고가 늘었다.',1),null);
  assert.equal(capQuote('AI 수요는 견조하다. 다만 밸류에이션 부담이 크다.'),'AI 수요는 견조하다. 다만 밸류에이션 부담이 크다.','nothing cut, nothing dropped');
  assert.equal(wireQuote('KB증권은 「X」 보고서에서 “AI 수요는 견조하다. 실적도 개선됐다. 그러나 재고가 늘었다”라고 진단했다.'),null);
});

test('the per-broker budget covers the market-issue quotes in print order', () => {
  const budget=new Map<string,number>();
  assert.ok(wireQuote('KB증권은 「A」 보고서에서 “엔비디아 급락. AI 투자 우려 부각”이라고 진단했다.',budget));
  assert.equal(wireQuote('KB증권은 「B」 보고서에서 “반도체 중심 하락 마감”이라고 진단했다.',budget),null,'KB증권 already has two sentences');
  assert.ok(wireQuote('SK증권은 「C」 보고서에서 “반도체 중심 하락 마감”이라고 진단했다.',budget),'other brokers keep their own budget');
  // Real 12/8 KB증권 quotes (ops-data 2026-12-08/ai ai-issue): quoted twice, one sentence each, so the Citi downgrade stays.
  const v={title:'x',issues:[],whatToWatch:[],industryConnections:[],sources:[],deepSections:[{key:'ai-issue',placement:'early',role:'broker',title:'x',paragraphs:[
    {text:'KB증권은 12월 8일 아침 리포트 「12/8 KB 리서치 모닝코멘트」에서 “엔비디아 불안 지속과 테슬라-스페이스X 합병 불발 소식에 약세. 12월 FOMC 25bp 인상이 유력한 점도 부담”이라고 진단했다.'},
    {text:'KB증권은 “씨티그룹, 기업 지배구조, 회계, 수출통제 불확실성에 엔비디아 목표주가를 240달러에서 190달러로 하향”이라고 경계했다.'}]}]} as unknown as AIIntelligenceDailyViewModel;
  assert.deepEqual(aiPressText(v).paragraphs,['KB증권은 8일 아침 보고서에서 "엔비디아 불안 지속과 테슬라-스페이스X 합병 불발 소식에 약세"라고 진단했다.','KB증권은 "씨티그룹, 기업 지배구조, 회계, 수출통제 불확실성에 엔비디아 목표주가를 240달러에서 190달러로 하향"이라고 경계했다.']);
  const three={...v,deepSections:[{...v.deepSections![0]!,paragraphs:[...v.deepSections![0]!.paragraphs,{text:'KB증권은 「C」 보고서에서 “메모리 가격 하락 우려가 반도체 전반으로 번졌다”라고 진단했다.'}]}]} as AIIntelligenceDailyViewModel;
  assert.equal(aiPressText(three).paragraphs.length,2,'a third quote from the same broker is over budget');
});

test('results tags do not hide the subject; AIDC and GenAI count; the current HBM-after-Preview case stays out', () => {
  assert.equal(aiRatingTitle('3Q26 Review : 나도 AI, 자회사도 AI'),true); // real 11/13 title (ops-data source label)
  assert.equal(aiRatingTitle('LG전자 AIDC 냉각 수혜'),true);
  assert.equal(aiRatingTitle('GenAI 수익화 본격화'),true);
  assert.equal(aiRatingTitle('삼성전자 4Q Preview: HBM3E 공급 확대'),false);
});

test('a broker’s AI title vouches only for the company it names', () => {
  const list='요약문 없이 투자의견만 공개된 AI 관련 리포트도 있었다: LG전자(iM증권, 12월 14일, Buy, 목표주가 250,000원), 롯데이노베이트(iM증권, 12월 14일, Buy, 목표주가 25,500원).';
  const v={title:'x',issues:[],whatToWatch:[],industryConnections:[],sources:[{label:'iM증권 「LG전자(066570) 경쟁사가 제시한 AI DC 냉각솔루션의 가격표」 (2026-12-14)',publisher:'iM증권',url:'https://example.com/a'}],deepSections:[{key:'ai-broker-research',placement:'late',role:'broker',title:'x',paragraphs:[{text:list}]}]} as unknown as AIIntelligenceDailyViewModel;
  assert.equal(reportsLine(v),'AI 관련 종목 보고서도 나왔다. iM증권은 LG전자 목표주가로 25만원을 제시했다.');
});

test('a cut that leaves only a heading fragment drops the quote (real 12/3 KB증권)', () => {
  assert.equal(capQuote('엔비디아 -3%. 젠슨 황 CEO가 엔비디아 칩 일부를 중국으로 우회 반출했다고 인정, 상원 청문회 경계감 고조',1),null);
  assert.equal(capQuote('엔비디아 -3%. 젠슨 황 CEO가 엔비디아 칩 일부를 중국으로 우회 반출했다고 인정, 상원 청문회 경계감 고조'),'엔비디아 -3%. 젠슨 황 CEO가 엔비디아 칩 일부를 중국으로 우회 반출했다고 인정, 상원 청문회 경계감 고조','uncut quotes are kept whole');
});
