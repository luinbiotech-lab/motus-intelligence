import test from 'node:test';
import assert from 'node:assert/strict';
import {classifyAIEvent,synthesizeEvidenceBoundAIEvent} from '../src/operations/ai-generic-synthesis.js';
import {synthesizeKoreanAIEvent} from '../src/operations/ai-editorial-synthesis.js';

test('a title that says "researchers" is a research post',()=>{
  assert.deepEqual(classifyAIEvent('Microsoft researchers test whether AI coding agents can reject unnecessary advice',''),{type:'research',fromTitle:true});
});

test('the particle after the publisher follows its final consonant',()=>{
  const event=synthesizeKoreanAIEvent({topicId:'t',publisher:'Google AI',title:'Gemini Helium access expands',pageEvidence:'Access to our frontier model Gemini Helium for developers.',link:'https://blog.google/x/',publishedAt:'2026-12-29T00:00:00Z'});
  assert.ok(event);
  assert.ok(event.facts[0]!.startsWith('구글은 '),event.facts[0]);
});
