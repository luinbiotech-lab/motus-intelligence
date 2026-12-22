// 2026-12-22 AI title "오픈AI가 공개한 OpenAI Voyager, 실제 도입으로 이어질까": the official name already starts with the
// publisher's brand, so '<회사>가 공개한' repeated the company. The name stays as written; only the Korean subject is dropped.
import test from 'node:test';
import assert from 'node:assert/strict';
import {aiHeadline,aiLeadSubject,selfBranded} from '../src/operations/ai-editorial-synthesis.js';

const base={topicId:'t',publisher:'OpenAI',facts:['x'],interpretation:'x',watch:'x',link:'https://openai.com/x',publishedAt:'2026-12-21T00:00:00Z'};

test('a self-branded product name does not repeat the company in the title or lead',()=>{
  const event={...base,company:'오픈AI',topic:'OpenAI Voyager',headline:'오픈AI, OpenAI Voyager',eventType:'launch'};
  assert.equal(aiHeadline(event),'OpenAI Voyager 공개, 실제 도입으로 이어질까');
  assert.equal(aiLeadSubject(event),'OpenAI Voyager 공개가');
  assert.equal(selfBranded({company:'엔비디아',topic:'NVIDIA Cosmos Reason'}),true);
});

test('other names keep the company subject',()=>{
  const event={...base,company:'오픈AI',topic:'GPT-6.3 Astra',headline:'x',eventType:'launch'};
  assert.equal(aiHeadline(event),'오픈AI가 공개한 GPT-6.3 Astra, 실제 도입으로 이어질까');
  assert.equal(aiLeadSubject(event),'오픈AI가 공개한 GPT-6.3 Astra가');
  assert.equal(selfBranded({company:'구글',topic:'Gemini 4'}),false);
  assert.equal(selfBranded({company:'메타',topic:'Metaverse Kit'}),false,'a word that only starts with the brand is not the brand');
});

test('a long Latin name keeps the Korean subject so the title stays Korean-first',()=>{
  const event={...base,company:'오픈AI',topic:'OpenAI Voyager Enterprise Workspace Agents',headline:'x',eventType:'launch'};
  assert.match(aiHeadline(event),/^오픈AI가 공개한 /);
});
