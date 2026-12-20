import test from 'node:test';import assert from 'node:assert/strict';
import {synthesizeEvidenceBoundAIEvent,titlePartner} from '../src/operations/ai-generic-synthesis.js';

const make=(publisher:string,title:string,evidence:string)=>synthesizeEvidenceBoundAIEvent({topicId:'t',publisher,sourceId:'google-ai',title,link:'https://blog.google/post',publishedAt:'2026-12-11T15:00:00Z',evidence,basis:'OFFICIAL_PAGE'});

test('12/14: the organisation a title names after "with" is the partner',()=>{
  assert.equal(titlePartner('Our work with the Farm Bureau to support U.S. farmers','Google AI'),'Farm Bureau');
  assert.equal(titlePartner('Working with the National Farmers Union on AI tools','Google AI'),'National Farmers Union');
  assert.equal(titlePartner('Working with Mayo Clinic on AI diagnostics','Google AI'),null,'a catalogued company is the org path, not this one');
  assert.equal(titlePartner('Building agents with Gemini','Google AI'),null);
  assert.equal(titlePartner('Partnering with Google Cloud on chips','Google AI'),null,'the publisher itself is not a partner');
  assert.equal(titlePartner('Doing more with AI in classrooms','Google AI'),null);
  assert.equal(titlePartner('OpenAI and the state of Ohio','OpenAI'),null);
  // review DISAGREE c9ea1f8: tools, products and places after 'with' are not partners.
  assert.equal(titlePartner('Students in Korea learn to code with Codex','Google AI'),null);
  assert.equal(titlePartner('Scaling inference with NVIDIA Blackwell on AWS','Amazon AWS'),null);
  assert.equal(titlePartner('Partnering with Microsoft Azure for AI','Google AI'),null);
  assert.equal(titlePartner('Partnering with India on AI skills','Google AI'),null);
  assert.equal(titlePartner('A conversation with Jensen Huang','NVIDIA'),null);
  assert.equal(titlePartner('Partnering with Rubin Labs','Google AI'),null,'a catalogued product word');
});

test('12/14: an uncatalogued partner named in the title leads the topic instead of "AI 협력 확대"',()=>{
  const evidence='Google is partnering with the American Farm Bureau Federation to bring AI tools and training to U.S. farmers. The partnership will help farmers across the United States use AI for crop planning, and the collaboration includes workshops in 20 states. The partnership expands support for rural communities.';
  const event=make('Google AI','Our work with the Farm Bureau to support U.S. farmers',evidence);
  assert.ok(event);assert.equal(event!.topic,'Farm Bureau와의 AI 협력');
});

test('review DISAGREE c9ea1f8: a product in the title never becomes a partner even when the body says partnership',()=>{
  const event=make('Google AI','Students in Korea learn to code with Codex','Google is partnering with schools across Korea. The collaboration gives students AI coding lessons with Codex and the partnership reaches 200 schools in Korea this year.');
  assert.ok(!event||!/Codex와의 AI 협력/.test(event.topic));
});
