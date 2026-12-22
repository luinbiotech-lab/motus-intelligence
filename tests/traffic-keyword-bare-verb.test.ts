// 2026-12-22: '<제품> 공개, 실제 도입으로 이어질까' (#279) gave the search keyword 'OpenAI Voyager 공개'; the bare announcing noun is
// not part of what people search.
import test from 'node:test';
import assert from 'node:assert/strict';
import {articleKeywords,articleKeywordFallbacks} from '../src/operations/traffic.js';

test('a bare 공개/발표/출시 is dropped from the headline keyword',()=>{
  assert.deepEqual(articleKeywords('OpenAI Voyager 공개, 실제 도입으로 이어질까',[]),['OpenAI Voyager']);
  assert.deepEqual(articleKeywords('오픈AI가 공개한 GPT-6.3 Astra, 실제 도입으로 이어질까',['AI']),['AI 뉴스','오픈AI GPT Astra']);
  assert.ok(!articleKeywordFallbacks('OpenAI Voyager 공개, 실제 도입으로 이어질까',[]).includes('OpenAI Voyager'),'primary is not repeated');
});
