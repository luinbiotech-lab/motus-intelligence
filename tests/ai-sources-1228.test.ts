import test from 'node:test';
import assert from 'node:assert/strict';
import {OFFICIAL_AI_SOURCES,isAIHeadline,isAnnouncementHeadline,isOfficialLink} from '../src/operations/ai-sources.js';
import {channelLabel,synthesizeEvidenceBoundAIEvent} from '../src/operations/ai-generic-synthesis.js';
import {selfBranded,synthesizeKoreanAIEvent} from '../src/operations/ai-editorial-synthesis.js';

// 12/27 SKIP, 12/28 HOLD: fewer than two publishers had a new announcement. Three official feeds were added.
const ADDED=['mistral','cloudflare','salesforce'];

test('added sources: announcements only, own-domain links, no domain shared with another company', () => {
  // Scoped to the added sources: 'blog.google' is already listed for both Google channels (reported separately).
  const provider=(domain:string)=>domain.split('.').slice(-2).join('.');
  for(const id of ADDED){
    const added=OFFICIAL_AI_SOURCES.find(item=>item.id===id)!,others=OFFICIAL_AI_SOURCES.filter(item=>item.publisher!==added.publisher).flatMap(item=>item.domains.map(provider));
    for(const domain of added.domains)assert.ok(!others.includes(provider(domain)),`${provider(domain)} is used by two publishers`);
    assert.equal(added.announcementsOnly,true,id);
    assert.ok(isOfficialLink(added.url,added.domains),id);
    assert.equal(isOfficialLink('https://example.com/post',added.domains),false,id);
  }
});

test('essays, surveys, interviews and engineering notes are not announcements', () => {
  for(const title of ['[Editorial] The Next Chapter of Mobile AI','[Interview] Designing AI Appliances','[Infographic] Galaxy AI: A Year in Numbers',
    'Why AI crawlers should pay for content','Survey: 73% of Shoppers Trust AI Agents','5 Ways AI Agents Are Changing Local Government',
    'Salesforce Releases New Research on AI Agents in Retail','Announcing Claude Opus 6 support in AI Gateway',
    'Beyond prefill-decode: scaling open-weight multimodal LLMs with TEPD disaggregation','How we built UDP flood protection for Cloudflare Realtime'])
    assert.equal(isAnnouncementHeadline(title),false,title);
  for(const title of ['Introducing Autonomous WAF: The attack is in the pattern','Salesforce Launches Agentforce 5','Introducing Mistral Large 4'])
    assert.equal(isAnnouncementHeadline(title),true,title);
  assert.equal(isAIHeadline('Salesforce Launches Agentforce 5'),true);
});

test('fixed legacy sentences are never attributed to the added publishers', () => {
  const input={topicId:'t',link:'https://blog.cloudflare.com/x/',publishedAt:'2026-12-28T00:00:00.000Z',title:'Introducing Gemini and switch in AI Gateway',
    pageEvidence:'Developers can access Claude, GPT and Gemini and switch when a new frontier model ships. Partners build public services for cities.'};
  for(const publisher of ['Cloudflare','Salesforce','Mistral AI'])assert.equal(synthesizeKoreanAIEvent({...input,publisher}),null,publisher);
});

test('company names are not repeated and channels are named', () => {
  assert.equal(selfBranded({company:'미스트랄',topic:'Mistral Large 4'}),true);
  assert.equal(selfBranded({company:'클라우드플레어',topic:'Cloudflare 봇 관리'}),true);
  const event=synthesizeEvidenceBoundAIEvent({topicId:'t',publisher:'Cloudflare',sourceId:'cloudflare',title:'Introducing Cloudflare for AI Agents',link:'https://blog.cloudflare.com/agents/',publishedAt:'2026-12-28T00:00:00.000Z',
    evidence:'Today we are announcing new tools that let developers build, deploy and run AI agents on our global network with built-in security controls.',basis:'OFFICIAL_PAGE'});
  assert.ok(!event||!/Cloudflare 공개/.test(event.headline),event?.headline);
  assert.equal(channelLabel('https://www.salesforce.com/news/stories/x/','salesforce'),'뉴스룸');
  assert.equal(channelLabel('https://www.salesforce.com/eu/news/x/','salesforce'),'뉴스룸');
  assert.equal(channelLabel('https://investor.salesforce.com/news/x/','salesforce'),'뉴스룸');
  assert.equal(channelLabel('https://www.mistral.ai/news/x/','mistral'),'뉴스 페이지');
  assert.equal(channelLabel('https://blog.cloudflare.com/tepd-disaggregation/','cloudflare'),'블로그');
});

test('a model named after its maker keeps its full name, on its own channel and on AWS', () => {
  for(const [publisher,sourceId,title,link] of [
    ['Amazon AWS','aws-whats-new','Mistral Large 4 is now available on Amazon Bedrock','https://aws.amazon.com/about-aws/whats-new/2026/12/mistral-large-4/'],
    ['Mistral AI','mistral','Introducing Mistral Large 4','https://mistral.ai/news/mistral-large-4/'],
  ] as const){
    const event=synthesizeEvidenceBoundAIEvent({topicId:'t',publisher,sourceId,title,link,publishedAt:'2026-12-28T00:00:00.000Z',
      evidence:'Mistral Large 4 is now available. Mistral Large 4 is an open model that developers can use to build and run AI applications.',basis:'OFFICIAL_PAGE'});
    assert.ok(event?.headline.includes('Mistral Large 4'),`${publisher}: ${event?.headline}`);
  }
});
