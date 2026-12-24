// 12/22 length review: after the press layout (12/7) Korea articles fell to about half and AI articles to a third of their
// earlier length; every crawled-not-indexed URL is a short post-12/7 article. Collected facts that the press renderer never
// printed are restored inside the same layout: the KOSPI intraday range, a second outlet's cause quote, and the AI-related
// quoted sentences of broker research. No generic analysis is added.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {koreaPressText,aiPressText,aiResearchParagraphs,renderAIPressArticle,renderKoreaPressArticle} from '../src/publishers/press-article.js';
import type {KoreaMarketDailyViewModel,AIIntelligenceDailyViewModel} from '../src/intelligence/daily-masters.js';

const load=<T>(name:string)=>JSON.parse(readFileSync(new URL(`../../tests/fixtures/${name}`,import.meta.url),'utf8')) as T;
const korea=load<KoreaMarketDailyViewModel>('korea-view-20261222.json');
const ai=load<AIIntelligenceDailyViewModel>('ai-view-20261222.json');
const ai16=load<AIIntelligenceDailyViewModel>('ai-view-20261216.json');

test('korea: the intraday range follows the close when the lead did not tell the swing',()=>{
  const text=koreaPressText(korea).paragraphs.join(' ');
  assert.ok(text.includes('장중에는 5,156.03에서 5,305.79 사이를 오갔고, 장중 내내 전 거래일 종가를 웃돌았다.'),text);
});

test('korea: a second outlet quote is added once, after the first',()=>{
  const list=koreaPressText(korea).paragraphs;
  const first=list.findIndex(text=>/^연합(?:뉴스|인포맥스)는 "/.test(text)),second=list.findIndex(text=>/^연합(?:뉴스|인포맥스)도 "/.test(text));
  assert.ok(first>=0&&second===first+1,JSON.stringify(list));
  assert.notEqual(list[first]!.slice(0,4),list[second]!.slice(0,4).replace(/도$/,''),'two different outlets');
  assert.equal(list.filter(text=>/^연합/.test(text)).length,2);
});

test('korea: no second quote from the same outlet, or one against the move',()=>{
  const causes=(korea.deepSections??[]).find(item=>item.key==='korea-causes')!;
  const against={...korea,deepSections:(korea.deepSections??[]).map(item=>item.key!=='korea-causes'?item:{...causes,paragraphs:[causes.paragraphs[1]!,{text:'연합뉴스는 “반도체 매도세에 코스피가 하락했다”고 전했다.'}]})} as KoreaMarketDailyViewModel;
  assert.ok(!koreaPressText(against).paragraphs.some(text=>text.startsWith('연합뉴스도')));
  const same={...korea,deepSections:(korea.deepSections??[]).map(item=>item.key!=='korea-causes'?item:{...causes,paragraphs:[causes.paragraphs[1]!,{text:'연합인포맥스는 “메모리 반도체 매도세가 진정되면서 코스피가 상승했다”고 전했다.'}]})} as KoreaMarketDailyViewModel;
  assert.ok(!koreaPressText(same).paragraphs.some(text=>/^연합인포맥스도/.test(text)));
});

test('ai: a Korean-session recap led by 반도체 is not AI research (review 10d56b9: day-old House-vote fact)',()=>{
  assert.deepEqual(aiPressText(ai).researchParagraphs,[]);
  assert.ok(!renderAIPressArticle(ai).html.includes('data-section="ai-research"'),'no empty section');
});

test('ai: AI research quotes are verbatim and the section renders',()=>{
  const list=aiPressText(ai16).researchParagraphs;
  assert.ok(list[0]!.startsWith('유안타증권은 「⑤ 클라우드플레어, 역대 최대 86억 달러 AI 계약」 보고서에서 "클라우드플레어가'),list[0]);
  const html=renderAIPressArticle(ai16).html;
  assert.ok(html.includes('data-section="ai-research"')&&html.includes('증권가가 본 AI 산업'));
});

test('ai: cut-off quotes, report introductions and index recaps are not printed',()=>{
  const para=(text:string)=>({...ai16,deepSections:[{key:'ai-broker-research',placement:'late',role:'analysis',title:'x',paragraphs:[{text}]}]}) as AIIntelligenceDailyViewModel;
  assert.deepEqual(aiPressText(para('KB증권은 「프로젝트 개발이 용이한 구조로 변화」에서 “또한, 이번 BAAJA 하원 통과는 초당적 AI 정책 기조가 구체화된 결과로, 향후 AI 전력”이라고 밝혔다.')).researchParagraphs,[]);
  assert.deepEqual(aiPressText(para('SK증권은 12월 17일 「CES 2027 Preview」 산업 리포트에서 “AI 수익화 과정에서 누가 돈을 버는지 살펴보고자 한다. 수혜 기업을 찾는 것이 이번 참관의 목적이다”고 분석했다.')).researchParagraphs,[]);
  assert.deepEqual(aiPressText(para('유진투자증권은 「X」에서 “국내 양대 증시는 오라클발 AI 투자 수익성 우려 & 외국인 대규모 순매도에 혼조. 코스피 -2.4%”라고 밝혔다.')).researchParagraphs,[]);
  assert.equal(aiPressText(para('유안타증권은 「⑤ 브로드컴 실적」에서 “브로드컴이 AI 칩 매출 245% 급증에 힘입어 실적 호조와 강한 가이던스 제시”라고 밝혔다.')).researchParagraphs.length,1);
});

test('ai: several reports keep their order, at most two quotes each, and skip a PPI recap that mentions AI later',()=>{
  const list=aiPressText(ai16).researchParagraphs;
  assert.ok(list[0]!.includes('86억 달러 AI 인프라 컴퓨트 계약'),list[0]);
  assert.ok(!list.join(' ').includes('11월 PPI는'),'heading sentence has no AI subject');
  assert.ok(list.join(' ').includes('오라클(+9.8%)'));
  for(const text of list)assert.ok((text.match(/"/g)??[]).length<=4,text);
  assert.ok(list.length<=3);
});

test('ai: a sentence already quoted in the article is not repeated',()=>{
  const seg='클라우드플레어가 회사 역사상 최대 규모인 86억 달러 AI 인프라 컴퓨트 계약 체결';
  const list=aiResearchParagraphs(ai16,[`유안타증권은 "${seg}"이라고 밝혔다.`]);
  assert.ok(!list.join(' ').includes(seg));
  assert.ok(list.some(text=>text.includes('AI 컴퓨트 사업으로의 전략적 전환')),'the other quote of the same report stays');
});

test('restored articles are longer and still render',()=>{
  const hangul=(html:string)=>(html.split('data-section="related"')[0]!.replace(/<[^>]+>/g,' ').match(/[가-힣]/g)??[]).length;
  assert.ok(hangul(renderKoreaPressArticle(korea).html)>=530);
  // #196: 544 after 롯데이노베이트 (「보안 투자확대 수혜 및 데이터센터 성장성 가속화」, not an AI title) left the 'AI 관련' rating line.
  assert.ok(hangul(renderAIPressArticle(ai16).html)>=540);
});
