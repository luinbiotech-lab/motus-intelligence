import test from 'node:test';import assert from 'node:assert/strict';
import {synthesizeEvidenceBoundAIEvent,titlePartner} from '../src/operations/ai-generic-synthesis.js';

const make=(publisher:string,title:string,evidence:string)=>synthesizeEvidenceBoundAIEvent({topicId:'t',publisher,sourceId:'google-ai',title,link:'https://blog.google/post',publishedAt:'2026-12-11T15:00:00Z',evidence,basis:'OFFICIAL_PAGE'});

test('12/14: the organisation a title names after "with" is the partner',()=>{
  assert.equal(titlePartner('Our work with the Farm Bureau to support U.S. farmers','Google AI'),'Farm Bureau');
  assert.equal(titlePartner('Working with Mayo Clinic on AI diagnostics','Google AI'),'Mayo Clinic');
  assert.equal(titlePartner('Building agents with Gemini','Google AI'),null);
  assert.equal(titlePartner('Partnering with Google Cloud on chips','Google AI'),null,'the publisher itself is not a partner');
  assert.equal(titlePartner('Doing more with AI in classrooms','Google AI'),null);
  assert.equal(titlePartner('OpenAI and the state of Ohio','OpenAI'),null);
});

test('12/14: an uncatalogued partner named in the title leads the topic instead of "AI 협력 확대"',()=>{
  const evidence='Google is partnering with the American Farm Bureau Federation to bring AI tools and training to U.S. farmers. The partnership will help farmers across the United States use AI for crop planning, and the collaboration includes workshops in 20 states. The partnership expands support for rural communities.';
  const event=make('Google AI','Our work with the Farm Bureau to support U.S. farmers',evidence);
  assert.ok(event);assert.equal(event!.topic,'Farm Bureau와의 AI 협력');
});
