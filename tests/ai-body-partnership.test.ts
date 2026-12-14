import test from 'node:test';
import assert from 'node:assert/strict';
import {synthesizeEvidenceBoundAIEvent} from '../src/operations/ai-generic-synthesis.js';
import {aiHeadline} from '../src/operations/ai-editorial-synthesis.js';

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

import {readFileSync} from 'node:fs';
import {evidenceBoundNullReason} from '../src/operations/ai-generic-synthesis.js';
const official=JSON.parse(readFileSync(new URL('../../tests/fixtures/ai-20261202-official-evidence.json',import.meta.url),'utf8')) as {nvidia:string};

test('a body-only partnership on a product title says "관련 소식", never a launch or a partner (Golden State 11/25 case)', () => {
  const event=synthesizeEvidenceBoundAIEvent({...input("How Gemini is changing the game for Golden State's organization and fans."),evidence:body.replace('SynthID Detector','Gemini')});
  assert.ok(event, 'kept');
  assert.equal(event!.headline,'구글, Gemini 관련 소식');
});

test('the announcement path still wins when the body has partner words (12/2 NVIDIA fixture)', () => {
  const evidence=official.nvidia.slice(0,600)+' We partner with leading robot makers and collaborate with partners across the industry. '+official.nvidia.slice(600);
  const event=synthesizeEvidenceBoundAIEvent({topicId:'nv',publisher:'NVIDIA',sourceId:'nvidia-blog',title:'Robots rehearse delicate work in simulation',link:'https://blogs.nvidia.com/blog/x/',publishedAt:'2026-12-01T23:00:00Z',evidence,basis:'OFFICIAL_PAGE'});
  assert.ok(event && !/협력/.test(event.headline), event?.headline);
});

test('a country in the title keeps the partner headline (11/10 "Korea … With NVIDIA" case) and the null reason is explicit', () => {
  const korea=synthesizeEvidenceBoundAIEvent({...input('Korea Advances Physical AI Across Industries'),publisher:'NVIDIA',evidence:body.replace('SynthID Detector','physical AI').replace('OpenAI, NVIDIA and Kakao','Samsung and Hyundai')});
  assert.ok(korea && /삼성과의 AI 협력/.test(korea.headline), korea?.headline);
  // 12/12: SynthID Detector is now a known product, so that post is kept as '구글, SynthID Detector 관련 소식' (ai-correction test).
  assert.equal(evidenceBoundNullReason(input('New updates to our detection tools')),'PARTNER_NOT_IN_TITLE');
});

test('a blocked partnership never says 협력 or lists the body companies anywhere (review ad02742 "Gemini in Chrome" case)', () => {
  const event=synthesizeEvidenceBoundAIEvent(input('New updates to Gemini in Chrome'));
  assert.ok(event, 'kept');
  const all=[event!.headline,...event!.facts,event!.interpretation,event!.watch].join(' ');
  assert.ok(!/협력|오픈AI|카카오/.test(all), all);
});

test('the article title of a blocked partnership has no partnership wording (review 68d0293)', () => {
  const event=synthesizeEvidenceBoundAIEvent(input('New updates to Gemini in Chrome'))!;
  const title=aiHeadline(event);
  assert.ok(!/협력/.test(title), title);
  const real=synthesizeEvidenceBoundAIEvent({...input('Korea Advances Physical AI Across Industries'),publisher:'NVIDIA',evidence:body.replace('SynthID Detector','physical AI').replace('OpenAI, NVIDIA and Kakao','Samsung and Hyundai')})!;
  assert.ok(/협력/.test(aiHeadline(real)), aiHeadline(real));
});
