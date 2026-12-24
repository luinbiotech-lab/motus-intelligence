import test from 'node:test';
import assert from 'node:assert/strict';
import {summarizeAnnouncement,hasAnnounceVerb,shareLead} from '../src/operations/ai-announcement.js';
import {synthesizeEvidenceBoundAIEvent} from '../src/operations/ai-generic-synthesis.js';
import {evaluateEditorialQuality} from '../src/production/editorial-quality.js';

// 12/24 AI HOLD: AWS What's New "Claude Fable 5.2 and Mythos 5.2 now available on Amazon Bedrock with EU cross-Region inference"
// was headlined "아마존웹서비스(AWS), Claude Mythos 5.2 공개" (AWS shown as releasing Anthropic's model; Fable dropped; title failed Korean-first).
const fableTitle='Claude Fable 5.2 and Mythos 5.2 now available on Amazon Bedrock with EU cross-Region inference';
const fableEvidence="Discover more about what's new at AWS with Claude Fable 5.2 and Mythos 5.2 now available on Amazon Bedrock with EU cross-Region inference. We're excited to announce that Anthropic's Claude Fable 5.2 and Claude Mythos 5.2 are now available on Amazon Bedrock with Europe (EU) geographic cross-Region inference. Customers with European data residency requirements can now use these models at scale while keeping inference within Europe.";
const event=(title:string,evidence:string)=>synthesizeEvidenceBoundAIEvent({topicId:'t',publisher:'Amazon AWS',sourceId:'aws-whats-new',title,link:'https://aws.amazon.com/about-aws/whats-new/2026/12/x/',publishedAt:'2026-12-23T16:00:00Z',evidence,basis:'OFFICIAL_PAGE'});

test('"announce that X and Y are now available" is availability, both names kept in order', () => {
  assert.equal(hasAnnounceVerb(fableTitle,["We're excited to announce that Anthropic's Claude Fable 5.2 and Claude Mythos 5.2 are now available on Amazon Bedrock."]),false);
  assert.equal(hasAnnounceVerb('x',['We are excited to announce and launch Nova 3, which is now available.']),true);
  const s=summarizeAnnouncement({title:fableTitle,evidence:fableEvidence});
  assert.deepEqual(s!.items.map(item=>item.name),['Claude Fable 5.2','Claude Mythos 5.2']);
  assert.equal(s!.headline,'Claude Fable 5.2·Mythos 5.2 이용 확대');
});

test('a cloud availability headline names the model maker and passes the Korean-first title check', () => {
  const e=event(fableTitle,fableEvidence)!;
  assert.equal(e.headline,'아마존웹서비스(AWS), 앤트로픽 Claude Fable 5.2·Mythos 5.2 이용 확대');
  assert.ok(!evaluateEditorialQuality(e.headline,'').reasons.includes('title is not natural Korean-first editorial copy'));
});

test('third-party model newly on a cloud without a region is "제공", not "공개"', () => {
  const e=event('Claude Sonnet 5.6 and Claude Opus 5.6 are now available on AWS','Claude Sonnet 5.6 and Claude Opus 5.6 are now available on AWS. Customers can use the models today in Amazon Bedrock.')!;
  assert.equal(e.headline,'아마존웹서비스(AWS), 앤트로픽 Claude Sonnet 5.6·Opus 5.6 제공');
});

test('first-party general availability is unchanged', () => {
  const s=summarizeAnnouncement({title:'Gemini 5 is here',evidence:'Gemini 5 is now available in the Gemini app and the Gemini API.'});
  assert.equal(s!.headline,'Gemini 5 공개');
  assert.deepEqual(shareLead(['Gemini 5','Claude Opus 6']),['Gemini 5','Claude Opus 6']);
  assert.deepEqual(shareLead(['Claude Sonnet 5.6','Claude Opus 5.6']),['Claude Sonnet 5.6','Opus 5.6']);
});
