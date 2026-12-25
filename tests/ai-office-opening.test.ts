import test from 'node:test';
import assert from 'node:assert/strict';
import {officeOpeningPlace,synthesizeEvidenceBoundAIEvent} from '../src/operations/ai-generic-synthesis.js';
import {aiHeadline,aiLeadSubject} from '../src/operations/ai-editorial-synthesis.js';

// 12/25 AI article: 'Opening an OpenAI Office in Canada' became '오픈AI, AI 협력 확대'.
const evidence='Today we are opening an OpenAI office in Toronto, Canada. The team will partner with Canadian businesses, researchers and public institutions, and we will collaborate with partners across the country as more organisations adopt ChatGPT Enterprise. Our partnerships in Singapore and elsewhere showed how local teams help. '.repeat(3);
const input={topicId:'ai:1',publisher:'OpenAI',sourceId:'openai',title:'Opening an OpenAI Office in Canada',link:'https://openai.com/index/opening-an-openai-office-in-canada',publishedAt:'2026-12-22T01:00:00Z',evidence,basis:'OFFICIAL_PAGE' as const};

test('an office-opening title names the place, not a partnership', ()=>{
  assert.equal(officeOpeningPlace('Opening an OpenAI Office in Canada'),'캐나다');
  assert.equal(officeOpeningPlace('OpenAI opens new office in Seoul, Korea'),'한국');
  assert.equal(officeOpeningPlace('Partnering with Canada on AI'),null);
  assert.equal(officeOpeningPlace('Microsoft Office adds Copilot in Japan'),null);
  assert.equal(officeOpeningPlace('New features in Microsoft Office for Japan'),null);
  const event=synthesizeEvidenceBoundAIEvent(input);
  assert.ok(event);
  assert.equal(event.headline,'오픈AI, 캐나다 사무소 개설');
  assert.ok(!event.facts.join(' ').includes('AI 협력 확대'),event.facts.join(' '));
  assert.ok(event.facts[1]!.includes('캐나다 사무소 개설'));
  assert.ok(!/협력 발표/.test(event.interpretation));
  assert.equal(event.eventType,'partnership');
  assert.ok(event.watch.startsWith('캐나다 현지 고객 계약'));
  assert.equal(aiHeadline(event),'오픈AI의 캐나다 사무소 개설, 현지 고객 확보로 이어질까');
  assert.equal(aiLeadSubject(event),'오픈AI의 캐나다 사무소 개설이');
});

test('office words that are not an office opening stay null (review 998562a)', ()=>{
  for(const title of ['New AI agents for back office operations in Japan','New research from the Office of the Chief Economist on India','Launching ChatGPT Gov for the UK Cabinet Office','Launching OpenAI for Countries in Germany with the Federal Office for Information Security','Open-sourcing tools for offices in Korea','New offices of the future: AI in Singapore','Office hours with our team in Canada','Launching an Office Assistant for teams in Japan','Launching the Office Agent in Japan'])
    assert.equal(officeOpeningPlace(title),null,title);
  assert.equal(officeOpeningPlace('OpenAI opens its first office in India'),'인도');
});
