import test from 'node:test';
import assert from 'node:assert/strict';
import {locationFacts,summarizeAnnouncement} from '../src/operations/ai-announcement.js';
import {synthesizeEvidenceBoundAIEvent} from '../src/operations/ai-generic-synthesis.js';

// #196 (MOT-102 follow-up). Real AWS What's New text: the 12/24 notice (ops-data 2026-12-24/ai, the same string as
// tests/ai-cloud-availability.test.ts) and the 12/7 Japan notice (tests/ai-available-not-launch.test.ts). Raw page text is not
// stored in ops-data, so these captured strings are the evidence.
const euTitle='Claude Fable 5.2 and Mythos 5.2 now available on Amazon Bedrock with EU cross-Region inference';
const euEvidence="Discover more about what's new at AWS with Claude Fable 5.2 and Mythos 5.2 now available on Amazon Bedrock with EU cross-Region inference. We're excited to announce that Anthropic's Claude Fable 5.2 and Claude Mythos 5.2 are now available on Amazon Bedrock with Europe (EU) geographic cross-Region inference. Customers with European data residency requirements can now use these models at scale while keeping inference within Europe.";
const jpTitle='Claude Sonnet 5.5 on Amazon Bedrock cross-Region inference is now available in Japan';
const jpEvidence='Claude Sonnet 5.5 is now available in Japan through cross-Region inference on Amazon Bedrock. Customers in the Asia Pacific (Tokyo) and Asia Pacific (Osaka) Regions can route requests across Regions in Japan to keep data processing in Japan while getting higher throughput. To get started, see the Amazon Bedrock documentation and pricing page for details on availability.';

test('12/24 EU notice: the residency and cross-Region sentences are restated after the availability fact', () => {
  const s=summarizeAnnouncement({title:euTitle,evidence:euEvidence})!;
  assert.deepEqual(s.facts,[
    'Claude Fable 5.2와 Mythos 5.2는 이제 이용할 수 있다.',
    '제공 방식은 Amazon Bedrock의 유럽(EU) 교차 리전 추론(cross-Region inference)이다.',
    '유럽 데이터 보관 요건이 있는 고객은 추론을 유럽 안에서 처리할 수 있다.',
  ]);
  assert.equal(s.headline,'Claude Fable 5.2·Mythos 5.2 이용 확대','headline unchanged');
  assert.ok(s.sources.includes('Customers with European data residency requirements can now use these models at scale while keeping inference within Europe.'));
  assert.ok(!s.sources.some(text=>text.startsWith('Discover more')),'the title-repeating boilerplate is not a source');
});

test('12/7 Japan notice: region list in Korean, data processing kept in Japan', () => {
  const s=summarizeAnnouncement({title:jpTitle,evidence:jpEvidence})!;
  assert.deepEqual(s.facts.slice(1),[
    '제공 방식은 Amazon Bedrock의 일본 교차 리전 추론(cross-Region inference)이다.',
    '아시아·태평양(도쿄·오사카) 리전의 고객은 데이터를 일본 안에서 처리할 수 있다.',
  ]);
  assert.match(s.headline,/이용 확대$/);
});

test('the article item carries the new facts and keeps its headline', () => {
  const e=synthesizeEvidenceBoundAIEvent({topicId:'aws',publisher:'Amazon AWS',sourceId:'aws-whats-new',title:euTitle,link:'https://aws.amazon.com/about-aws/whats-new/2026/12/claude-fable-mythos-bedrock-eu/',publishedAt:'2026-12-23T16:00:00Z',evidence:euEvidence,basis:'OFFICIAL_PAGE'})!;
  assert.equal(e.headline,'아마존웹서비스(AWS), 앤트로픽 Claude Fable 5.2·Mythos 5.2 이용 확대');
  assert.equal(e.facts[1],'Claude Fable 5.2와 Mythos 5.2는 이제 이용할 수 있다. 제공 방식은 Amazon Bedrock의 유럽(EU) 교차 리전 추론(cross-Region inference)이다. 유럽 데이터 보관 요건이 있는 고객은 추론을 유럽 안에서 처리할 수 있다.');
});

test('negated, hedged, conditional, future and preview sentences are not restated', () => {
  for(const sentence of [
    'Customers with European data residency requirements cannot yet keep inference within Europe.',
    'Customers with European data residency requirements will be able to use these models while keeping inference within Europe.',
    'Customers with European data residency requirements may use these models while keeping inference within Europe.',
    'Customers in the Asia Pacific (Tokyo) Region can route requests to keep data processing in Japan if they opt in.',
    'Customers can use these models while keeping inference within Europe only for text prompts.',
    'Claude Sonnet 5.5 is now available in preview in Japan through cross-Region inference on Amazon Bedrock.',
    'Claude Sonnet 5.5 is not yet available in Japan through cross-Region inference on Amazon Bedrock.',
    'We plan to make Claude Sonnet 5.5 available on Amazon Bedrock with Europe (EU) geographic cross-Region inference.',
  ])assert.deepEqual(locationFacts([sentence]),[],sentence);
});

test('an unknown place or region is never guessed', () => {
  assert.deepEqual(locationFacts(['Customers can now use these models while keeping inference within Narnia.']),[]);
  // A named region that is not listed is never widened to every customer (review of 8ff749d): the sentence is skipped.
  assert.deepEqual(locationFacts(['Customers in the US East (Ohio) Region can route requests to keep data processing in Japan.']),[]);
  assert.deepEqual(locationFacts(['Customers in the Asia Pacific (Atlantis) Region can route requests to keep data processing in Japan.']),[]);
  // Without a region the sentence speaks of customers in general.
  assert.deepEqual(locationFacts(['Customers can now route requests to keep data processing in Japan.']).map(entry=>entry.fact),['고객은 데이터를 일본 안에서 처리할 수 있다.']);
  // A residency sentence alone is not an announcement.
  assert.equal(summarizeAnnouncement({title:'Data residency',evidence:'Customers with European data residency requirements can now use these models at scale while keeping inference within Europe.'}),null);
});

test('data kept in a place is stored (보관), not processed; EU is one name in both kinds of fact', () => {
  assert.deepEqual(locationFacts(['Customers with EU data residency requirements can use these models while keeping data within the EU.']).map(entry=>entry.fact),['유럽연합(EU) 데이터 보관 요건이 있는 고객은 데이터를 유럽연합(EU) 안에 보관할 수 있다.']);
  assert.deepEqual(locationFacts(['Claude Sonnet 5.6 is now available on Amazon Bedrock with EU cross-Region inference.']).map(entry=>entry.fact),['제공 방식은 Amazon Bedrock의 유럽연합(EU) 교차 리전 추론(cross-Region inference)이다.']);
});

// 12/25 AI HOLD (publisher concentration): AWS What's New 'Amazon Connect Customer now supports four new locales for agentic
// voice experiences' was NO_DETAIL because Amazon Connect was not a catalogued product, so only OpenAI items remained.
test('Amazon Connect Customer notices name the product instead of dropping as NO_DETAIL',()=>{
  const evidence='Amazon Connect Customer now supports four new locales for agentic voice, with 18 new natural-sounding voices across Catalan (ca-ES), Basque (eu-ES), Galician (gl-ES), and Cantonese (zh-HK). With this launch, you can deliver natural, human-like voice AI experiences to a broader range of customers across more regions and languages.';
  const event=synthesizeEvidenceBoundAIEvent({topicId:'ai:6',publisher:'Amazon AWS',sourceId:'aws-whats-new',title:'Amazon Connect Customer now supports four new locales for agentic voice experiences',link:'https://aws.amazon.com/about-aws/whats-new/2026/12/amazon-connect-customer-4-new-locales/',publishedAt:'2026-12-21T18:30:00Z',evidence,basis:'OFFICIAL_PAGE'});
  assert.ok(event);
  assert.equal(event!.headline,'아마존웹서비스(AWS), Amazon Connect Customer 신규 기능 공개');
  assert.match(event!.facts.join(' '),/발표의 중심 제품·플랫폼은 Amazon Connect Customer이다\./);
});
