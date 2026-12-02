import test from 'node:test';import assert from 'node:assert/strict';
import {synthesizeEvidenceBoundAIEvent,researchTask} from '../src/operations/ai-generic-synthesis.js';
import {aiHeadline,type KoreanAIEvent} from '../src/operations/ai-editorial-synthesis.js';
import {titlePolicyViolations} from '../src/production/editorial-quality.js';

// MO-39 (2026-12-02): the 11/26 AI title read '오픈AI의 AI 연구 성과 공개, 제품으로 이어질 시점' for the official post
// 「GPT-6 models demonstrate intrinsic protein-design capabilities」 — the model and the task were in the title but not in ours.
const make=(publisher:string,sourceId:string,title:string,link:string,evidence:string)=>synthesizeEvidenceBoundAIEvent({topicId:'t',publisher,sourceId,title,link,publishedAt:'2026-11-24T08:00:00Z',evidence,basis:'OFFICIAL_PAGE'});
const headline=(event:NonNullable<ReturnType<typeof make>>)=>aiHeadline(event as unknown as KoreanAIEvent);

test('a research post names the model and the task from its title (11/26 GPT-6 protein design)',()=>{
  const event=make('OpenAI','openai','GPT-6 models demonstrate intrinsic protein-design capabilities','https://openai.com/index/gpt-6-models-demonstrate-intrinsic-protein-design-capabilities','Our research shows GPT-6 models can design proteins without task-specific training. The study evaluated designs in the lab.')!;
  assert.equal(event.eventType,'research');
  assert.equal(event.topic,'GPT-6 단백질 설계 연구');
  assert.equal(event.headline,'오픈AI, GPT-6 단백질 설계 연구');
  assert.equal(headline(event),'오픈AI의 GPT-6 단백질 설계 연구, 제품으로 이어질 시점');
  assert.deepEqual(titlePolicyViolations(headline(event)),[]);
});

test('a research post with a model but no known task keeps the model, not a generic topic',()=>{
  const event=make('OpenAI','openai','What we learned from GPT-6 in the lab','https://openai.com/research/gpt-6-lab','Research results from GPT-6 experiments in the lab.')!;
  assert.equal(event.eventType,'research');
  assert.equal(event.topic,'GPT-6 연구 성과');
  assert.equal(headline(event),'오픈AI의 GPT-6 연구 성과, 제품으로 이어질 시점');
});

test('a research post with a task but no catalogued product names the task; neither keeps the old topic',()=>{
  assert.equal(researchTask('A new approach to weather forecasting'),'날씨 예측');
  assert.equal(researchTask('Walter Isaacson on curiosity and creativity in the AI age.'),null);
  assert.equal(researchTask('Protein structure prediction at scale'),'단백질 구조 예측');
  const task=make('Google DeepMind','deepmind','New research on weather forecasting','https://deepmind.google/discover/blog/weather','Our research model produces weather forecasts across 12 countries with 30 partners.')!;
  assert.equal(task.topic,'날씨 예측 AI 연구');
  const none=make('Google DeepMind','deepmind','What we learned this year','https://deepmind.google/research/year','Research across 12 countries with 30 partners and 40 papers.')!;
  assert.equal(none.topic,'AI 연구 성과 공개');
});
