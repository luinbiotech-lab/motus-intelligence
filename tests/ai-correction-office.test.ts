import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {correctAIView} from '../src/operations/ai-correction.js';
import {titlePolicyViolations} from '../src/production/editorial-quality.js';
import type {AIIntelligenceDailyViewModel} from '../src/intelligence/daily-masters.js';

// 12/25 AI article as published (ops-data 2026-12-25/ai/published-unit.json, hero image removed). MOT-115.
const view=JSON.parse(readFileSync(new URL('../../tests/fixtures/ai-view-20261225.json',import.meta.url),'utf8')) as AIIntelligenceDailyViewModel;

test('MOT-115 correction: the 12/25 office opening is no longer "AI 협력 확대"',()=>{
  const result=correctAIView(view)!;
  assert.ok(result);
  assert.equal(result.titleBefore,'오픈AI, AI 협력 확대…AI 보안·안전 강화도');
  assert.equal(result.titleAfter,'오픈AI의 캐나다 사무소 개설, 현지 고객 확보로 이어질까');
  assert.deepEqual(result.changes.map(change=>change.kind),['RENAMED_OFFICE_OPENING']);
  const first=result.view.issues[0]!;
  assert.equal(first.headline,'오픈AI, 캐나다 사무소 개설');
  assert.ok(first.whatHappened[1]!.startsWith('발표 제목과 본문은 오픈AI의 캐나다 사무소 개설을 다룬다.'));
  assert.equal(result.view.issues.length,view.issues.length);
  const text=JSON.stringify(result.view);
  assert.ok(!text.includes('AI 협력 확대'),'no generic partnership wording left');
  assert.ok(!text.includes('협력 발표는'),'partnership analysis replaced');
  assert.ok(result.view.whatToWatch[0]!.watchFor.startsWith('캐나다 현지 고객 계약'));
  assert.equal(result.view.todayCore.headline,'오픈AI, 캐나다 사무소 개설');
  assert.deepEqual(titlePolicyViolations(result.titleAfter),[]);
  // The other items are untouched.
  assert.deepEqual(result.view.issues.slice(1),view.issues.slice(1));
  // Applying the correction again changes nothing.
  assert.equal(correctAIView(result.view),null);
});
