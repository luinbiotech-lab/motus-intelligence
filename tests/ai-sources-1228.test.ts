import test from 'node:test';
import assert from 'node:assert/strict';
import {OFFICIAL_AI_SOURCES,isAIHeadline,isAIRelevant,isOfficialLink} from '../src/operations/ai-sources.js';
import {channelLabel} from '../src/operations/ai-generic-synthesis.js';

// 12/27 SKIP, 12/28 HOLD: fewer than two publishers had a new announcement. Four official feeds were added.
const ADDED=['mistral','cloudflare','salesforce','samsung'];

test('added sources: own-domain links only, and no domain shared with another company', () => {
  // Scoped to the added sources: 'blog.google' is already listed for both Google channels (reported separately).
  const provider=(domain:string)=>domain.split('.').slice(-2).join('.');
  for(const id of ADDED){
    const added=OFFICIAL_AI_SOURCES.find(item=>item.id===id)!,others=OFFICIAL_AI_SOURCES.filter(item=>item.publisher!==added.publisher).flatMap(item=>item.domains.map(provider));
    for(const domain of added.domains)assert.ok(!others.includes(provider(domain)),`${provider(domain)} is used by two publishers`);
  }
  for(const id of ADDED){
    const source=OFFICIAL_AI_SOURCES.find(item=>item.id===id)!;
    assert.ok(isOfficialLink(source.url,source.domains),id);
    assert.equal(isOfficialLink('https://example.com/post',source.domains),false,id);
  }
});

test('mixed-topic feeds still need AI in the headline', () => {
  assert.equal(isAIHeadline('Beyond prefill-decode: scaling open-weight multimodal LLMs with TEPD disaggregation'),true);
  assert.equal(isAIHeadline("Samsung TV Plus Brings 'The Nutcracker' and 'NANTA' to 30 Countries"),false);
  for(const id of ['cloudflare','salesforce','samsung'])assert.equal(OFFICIAL_AI_SOURCES.find(item=>item.id===id)!.aiFilter,true,id);
  assert.equal(isAIRelevant('Mistral Discovery: Frontier AI in the hands of scientists','',{publisher:'Mistral AI'}),true);
});

test('channel names of the added publishers', () => {
  assert.equal(channelLabel('https://news.samsung.com/global/x','samsung'),'뉴스룸');
  assert.equal(channelLabel('https://www.salesforce.com/news/stories/x/','salesforce'),'뉴스룸');
  assert.equal(channelLabel('https://mistral.ai/news/mistral-discovery/','mistral'),'뉴스 페이지');
  assert.equal(channelLabel('https://blog.cloudflare.com/tepd-disaggregation/','cloudflare'),'블로그');
});
