import test from 'node:test';
import assert from 'node:assert/strict';
import {mergeAvailability} from '../src/operations/ai-announcement.js';

test('12/24: consecutive same-predicate availability facts become one sentence', () => {
  assert.deepEqual(mergeAvailability(['Claude Fable 5.2는 이제 이용할 수 있다.','Claude Mythos 5.2는 이제 이용할 수 있다.']),['Claude Fable 5.2와 Mythos 5.2는 이제 이용할 수 있다.']);
  assert.deepEqual(mergeAvailability(['Claude Sonnet 5.6은 AWS에서 이제 이용할 수 있다.','Claude Opus 5.6은 AWS에서 이제 이용할 수 있다.']),['Claude Sonnet 5.6과 Opus 5.6은 AWS에서 이제 이용할 수 있다.']);
});

test('different predicates, other facts and single facts stay as they are', () => {
  const facts=['Gemini 5는 이제 정식으로 이용할 수 있다.','GPT-6는 Azure에서 이제 이용할 수 있다.','Nova 3는 오픈 모델이다.','Nova 4는 이제 이용할 수 있다.'];
  assert.deepEqual(mergeAvailability(facts),facts);
  assert.deepEqual(mergeAvailability([]),[]);
});

test('12/24 real AWS notice: the two models share one availability sentence', async () => {
  const {summarizeAnnouncement}=await import('../src/operations/ai-announcement.js');
  const s=summarizeAnnouncement({title:'Claude Fable 5.2 and Mythos 5.2 now available on Amazon Bedrock with EU cross-Region inference',evidence:"Discover more about what's new at AWS with Claude Fable 5.2 and Mythos 5.2 now available on Amazon Bedrock with EU cross-Region inference. We're excited to announce that Anthropic's Claude Fable 5.2 and Claude Mythos 5.2 are now available on Amazon Bedrock with Europe (EU) geographic cross-Region inference. Customers with European data residency requirements can now use these models at scale while keeping inference within Europe."});
  assert.deepEqual(s!.facts.filter(fact=>/이용할 수 있다/.test(fact)),['Claude Fable 5.2와 Mythos 5.2는 이제 이용할 수 있다.']);
});

test('shareLead keeps full names when the rest would start with a number', async () => {
  const {shareLead}=await import('../src/operations/ai-announcement.js');
  assert.deepEqual(shareLead(['Llama 4 Scout','Llama 4 Maverick']),['Llama 4 Scout','Llama 4 Maverick']);
  assert.deepEqual(shareLead(['Claude Fable 5.2','Claude Mythos 5.2']),['Claude Fable 5.2','Mythos 5.2']);
});
