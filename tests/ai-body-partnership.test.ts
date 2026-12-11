import test from 'node:test';
import assert from 'node:assert/strict';
import {synthesizeEvidenceBoundAIEvent} from '../src/operations/ai-generic-synthesis.js';

const body='Today we are sharing new updates to SynthID Detector. We are working with partners across the industry, and our partners can now verify content. '+
 'Media organisations partnered with us to test detection, and we collaborate with OpenAI, NVIDIA and Kakao on content provenance standards so that people can understand where content comes from. '+
 'The detector now supports more formats and returns results faster for journalists and fact-checkers.';
const input=(title:string)=>({topicId:'t',publisher:'Google AI',sourceId:'google-ai',title,link:'https://blog.google/innovation-and-ai/technology/ai/new-updates-to-synthid-detector/',publishedAt:'2026-12-10T17:00:00Z',evidence:body,basis:'OFFICIAL_PAGE' as const});

test('a partnership read only from the body never becomes "X와의 AI 협력" (12/10 SynthID case)', () => {
  const event=synthesizeEvidenceBoundAIEvent(input('New updates to SynthID Detector'));
  assert.ok(!event || !/협력/.test(event.headline), event?.headline);
  assert.ok(!event || !event.facts.join(' ').includes('AI 협력 확대'), event?.facts.join(' '));
});

test('a title that names the partner still gives a partnership headline', () => {
  const event=synthesizeEvidenceBoundAIEvent(input('Google and OpenAI partner on content provenance'));
  assert.ok(event && /오픈AI와의 AI 협력/.test(event.headline), event?.headline);
});
