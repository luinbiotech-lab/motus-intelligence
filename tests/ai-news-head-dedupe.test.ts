import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {aiPressText,renderAIPressArticle} from '../src/publishers/press-article.js';
import type {AIIntelligenceDailyViewModel} from '../src/intelligence/daily-masters.js';

// MO-70: the 2026-12-09 AI article as published (ops-data 1555775e, data/operations/2026-12-09/ai/published-unit.json)
// printed the news subheading '아마존웹서비스(AWS)·엔비디아·엔비디아 발표' because two of its three announcements were NVIDIA's.
const published=JSON.parse(readFileSync(new URL('../../tests/fixtures/ai-published-20261209.json',import.meta.url),'utf8')) as {title:string;html:string;viewModel:AIIntelligenceDailyViewModel};
const view=published.viewModel;

test('MO-70: the published 12/9 article repeated a company in the news subheading',()=>{
  assert.match(published.html,/아마존웹서비스\(AWS\)·엔비디아·엔비디아 발표/);
});

test('MO-70: re-rendered from the same facts, each company is named once in the news subheading',()=>{
  const text=aiPressText(view);
  assert.equal(text.newsHead,'아마존웹서비스(AWS)·엔비디아 발표');
  const html=renderAIPressArticle(view).html;
  assert.match(html,/>아마존웹서비스\(AWS\)·엔비디아 발표<\/h2>/);
  assert.doesNotMatch(html,/엔비디아·엔비디아/);
});

test('MO-70: only the subheading changes — every announcement paragraph is still printed under it',()=>{
  const text=aiPressText(view),html=renderAIPressArticle(view).html;
  const news=(html.split('data-section="ai-news"')[1]??'').split('</section>')[0]!;
  assert.ok(text.newsParagraphs.length>0);
  assert.equal((news.match(/<p /g)??[]).length,text.newsParagraphs.length);
});

test('MO-70: three different companies keep the first three in order',()=>{
  const issue=(headline:string)=>({...view.issues[0]!,headline});
  const text=aiPressText({...view,issues:[issue('오픈AI, 새 모델 공개'),issue('오픈AI, 요금제 변경'),issue('구글, 칩 발표'),issue('메타, 연구 공개'),issue('애플, 기능 공개')]});
  assert.equal(text.newsHead,'오픈AI·구글·메타 발표');
});
