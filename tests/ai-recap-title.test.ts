import test from 'node:test';import assert from 'node:assert/strict';
import {isRecapTitle,synthesizeEvidenceBoundAIEvent} from '../src/operations/ai-generic-synthesis.js';

const recaps=['60 of our biggest announcements in 2026','The latest AI news we announced in December 2026',
  'Meta’s 2026 Highlights: Muse, AI Glasses, and Building a Positive AI Future','Google’s 2026 year in review: Research breakthroughs for the agentic era',
  '2026: A year in review','Looking back on 2026','Our top AI launches of 2026'];
const news=['Highlights from re:Invent 2026: Amazon Bedrock adds Kimi K3.2 Flash','Gemini 5 highlights','Introducing Claude for 2027 planning',
  'Amazon Bedrock announces updates in 2 more Regions','OpenAI announces top-tier plan from December'];

test('recap titles are recognised and ordinary announcements are not',()=>{
  for(const title of recaps)assert.equal(isRecapTitle(title),true,title);
  for(const title of news)assert.equal(isRecapTitle(title),false,title);
});

test('a recap never becomes an article item',()=>{
  assert.equal(synthesizeEvidenceBoundAIEvent({topicId:'g',publisher:'Google',sourceId:'google-ai',title:'60 of our biggest announcements in 2026',
    evidence:'We launched Gemini 4 and introduced new features. We launched more tools for developers this year. '.repeat(10),
    link:'https://blog.google/x',publishedAt:'2026-12-31T00:00:00Z',basis:'OFFICIAL_BODY'} as never),null);
});
