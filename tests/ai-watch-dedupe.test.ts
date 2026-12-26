import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {renderAIPressArticle,aiPressText} from '../src/publishers/press-article.js';
import {evaluateEditorialQuality} from '../src/production/editorial-quality.js';
import type {AIIntelligenceDailyViewModel} from '../src/intelligence/daily-masters.js';

// 12/8 12:30 AI run 47979685862 was held: two launch announcements each closed with the same type-level line
// '앞으로는 제공 지역과 가격, …이 관심이다.', which the editorial gate rejects as boilerplate repetition.
const view=JSON.parse(readFileSync(new URL('../../tests/fixtures/ai-view-20261208.json',import.meta.url),'utf8')) as AIIntelligenceDailyViewModel;

test('AI 12/8: on a broker-led day no announcement gets a forward line (PR #198: printed for some announcements, not others)', () => {
  assert.ok((view.deepSections??[]).some(item=>item.key==='ai-issue'));
  const text=aiPressText(view).newsParagraphs.join(' ');
  assert.equal((text.match(/앞으로는/g)??[]).length,0);
});

test('AI: without a broker-led issue a shared watch line is still printed once across announcements', () => {
  const plain={...view,deepSections:(view.deepSections??[]).filter(item=>item.key!=='ai-issue')};
  const text=aiPressText(plain).newsParagraphs.join(' ');
  assert.equal((text.match(/제공 지역과 가격/g)??[]).length,1);
  assert.ok((text.match(/앞으로는/g)??[]).length<=1,'im-not-ai D-11: 앞으로는 once per article');
});

test('AI 12/8: the article passes the editorial repetition gate', () => {
  const r=renderAIPressArticle(view);
  const q=evaluateEditorialQuality('엔비디아 5.7% 급락…증권가가 짚은 AI 투자 쟁점',r.html);
  assert.ok(!q.reasons.includes('boilerplate prose repetition detected'),q.reasons.join('; '));
});
