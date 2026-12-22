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
  assert.ok(text.includes('5,290.34로 마감했다. 장중에는 5,156.03에서 5,305.79 사이를 오갔다.'),text);
});

test('korea: a second outlet quote is added once, after the first',()=>{
  const list=koreaPressText(korea).paragraphs;
  const first=list.findIndex(text=>text.startsWith('연합인포맥스는 "')),second=list.findIndex(text=>text.startsWith('연합뉴스도 "'));
  assert.ok(first>=0&&second===first+1,JSON.stringify(list));
  assert.equal(list.filter(text=>text.startsWith('연합뉴스')).length,1);
});

test('korea: no second quote from the same outlet, or one against the move',()=>{
  const causes=(korea.deepSections??[]).find(item=>item.key==='korea-causes')!;
  const against={...korea,deepSections:(korea.deepSections??[]).map(item=>item.key!=='korea-causes'?item:{...causes,paragraphs:[causes.paragraphs[1]!,{text:'연합뉴스는 “반도체 매도세에 코스피가 하락했다”고 전했다.'}]})} as KoreaMarketDailyViewModel;
  assert.ok(!koreaPressText(against).paragraphs.some(text=>text.startsWith('연합뉴스도')));
  const same={...korea,deepSections:(korea.deepSections??[]).map(item=>item.key!=='korea-causes'?item:{...causes,paragraphs:[causes.paragraphs[1]!,{text:'연합인포맥스는 “메모리 반도체 매도세가 진정되면서 코스피가 상승했다”고 전했다.'}]})} as KoreaMarketDailyViewModel;
  assert.ok(!koreaPressText(same).paragraphs.some(text=>/^연합인포맥스도/.test(text)));
});

test('ai: AI-related research sentences are printed verbatim; recaps without an AI subject are not',()=>{
  const list=aiPressText(ai).researchParagraphs;
  assert.equal(list.length,1,JSON.stringify(list));
  assert.ok(list[0]!.startsWith('유진투자증권은 「빅테크 주도 S&P500 4연속 상승, 장비주는 수출통제 법안에 급락」 보고서에서 "반도체 투톱 반등.'),list[0]);
  assert.ok(!list[0]!.includes('비대면진료'),'a 코스닥 recap that names 반도체 later is not AI research');
  assert.ok(!list[0]!.includes('현대차그룹 로봇'),'the Korean-market lead quote has no AI subject');
  const html=renderAIPressArticle(ai).html;
  assert.ok(html.includes('data-section="ai-research"')&&html.includes('증권가가 본 AI 산업'));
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
  assert.ok(hangul(renderAIPressArticle(ai).html)>=550);
});
