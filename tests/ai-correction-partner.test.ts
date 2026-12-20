import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {correctAIView} from '../src/operations/ai-correction.js';
import {titlePolicyViolations} from '../src/production/editorial-quality.js';
import type {AIIntelligenceDailyViewModel} from '../src/intelligence/daily-masters.js';

// 12/14 AI article as published (ops-data 2026-12-14/ai/published-unit.json, hero image removed).
const view=JSON.parse(readFileSync(new URL('../../tests/fixtures/ai-view-20261214.json',import.meta.url),'utf8')) as AIIntelligenceDailyViewModel;

test('#239 correction: the 12/14 generic partnership is renamed with the partner its title names',()=>{
  const result=correctAIView(view)!;
  assert.ok(result);assert.equal(result.titleBefore,'구글의 AI 협력 확대, AI 시장 구도를 바꿀까');
  assert.equal(result.view.issues[0]!.headline,'구글, Farm Bureau와의 AI 협력');
  assert.match(result.titleAfter,/Farm Bureau와의 AI 협력/);assert.deepEqual(titlePolicyViolations(result.titleAfter),[]);
  assert.deepEqual(result.changes.map(change=>change.kind),['RENAMED_TITLE_PARTNER']);
  assert.equal(result.view.issues.length,2,'the AWS item is kept');
  assert.equal(correctAIView(result.view),null,'idempotent');
});
