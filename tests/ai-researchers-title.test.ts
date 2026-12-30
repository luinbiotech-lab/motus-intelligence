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

test('researchers as an audience or in the body do not make a research post',()=>{
  assert.equal(classifyAIEvent('Claude for researchers','')?.type==='research',false);
  assert.equal(classifyAIEvent('New ways for researchers to build with ChatGPT',''),null);
  assert.equal(classifyAIEvent('Help researchers find papers faster','')?.type,undefined);
  assert.equal(classifyAIEvent('A better way to start the year','Researchers use Copilot daily. Many researchers asked for it.'),null);
});

test('helping-researchers titles stay what they were',()=>{
  for(const title of ['How ChatGPT is helping researchers find answers faster','How Gemini lets researchers explore large archives','How Copilot helps medical researchers find documents','Helping researchers find answers in Canada'])
    assert.equal(classifyAIEvent(title,''),null,title);
});
