import test from 'node:test';import assert from 'node:assert/strict';
import {isRecap,synthesizeEvidenceBoundAIEvent} from '../src/operations/ai-generic-synthesis.js';

const recaps=['60 of our biggest announcements in 2026','The latest AI news we announced in December 2026','The latest AI news we announced in 2026',
  'What we announced in December 2026','Google AI announcements from December','December 2026 AI news recap','Our biggest AI announcements of the year',
  '70 of our most helpful tips and prompts of 2026','Meta’s 2026 Highlights: Muse, AI Glasses, and Building a Positive AI Future',
  'Google’s 2026 year in review: Research breakthroughs for the agentic era','Year in review: 2026','The year in AI: what we shipped','Looking back on a year of AI progress','Everything we launched in 2026','All we announced in December','Our biggest AI launches and updates of 2026','60 of our biggest launches and announcements in 2026','Our top launches, moments and stories of 2026'];
const news=['Highlights from re:Invent 2026: Amazon Bedrock adds Kimi K3.2 Flash','AWS re:Invent 2026 highlights: Amazon Bedrock adds new models',
  'CES 2027 highlights: NVIDIA unveils Rubin','ChatGPT 2026 Wrapped is now available','Google Photos 2026 Recap rolls out with Gemini','Gemini 5 highlights',
  'Microsoft unveils top security updates coming in 2027','NVIDIA unveils its biggest GPU launches of 2027','Google announces best Gemini updates in 2027',
  'Introducing GPT-6.5, our best model for breakthroughs in science in 2027','Updates we made in May to Claude usage limits','Amazon Bedrock announces updates in 2 more Regions','AI news from Mayo Clinic and Microsoft','ChatGPT launches Year in Review'];

test('recap titles are recognised and ordinary announcements are not',()=>{
  for(const title of recaps)assert.equal(isRecap(title),true,title);
  for(const title of news)assert.equal(isRecap(title),false,title);
});

test('a recap slug marks the post even when the title does not',()=>{
  assert.equal(isRecap('Gemini news','https://blog.google/technology/ai/google-ai-updates-december-2026/'),true);
  assert.equal(isRecap('Gemini news','https://blog.google/technology/ai/google-announcements-recap-2026'),true);
  assert.equal(isRecap('Gemini news','https://blog.google/technology/ai/gemini-4-update/'),false);
});

test('a recap never becomes an evidence-bound item',()=>{
  assert.equal(synthesizeEvidenceBoundAIEvent({topicId:'g',publisher:'Google',sourceId:'google-ai',title:'60 of our biggest announcements in 2026',
    evidence:'We launched Gemini 4 and introduced new features. We launched more tools for developers this year. '.repeat(10),
    link:'https://blog.google/x',publishedAt:'2026-12-31T00:00:00Z',basis:'OFFICIAL_BODY'} as never),null);
});
