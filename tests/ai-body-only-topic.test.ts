import test from 'node:test';import assert from 'node:assert/strict';
import {synthesizeEvidenceBoundAIEvent,titleQuotedSubject} from '../src/operations/ai-generic-synthesis.js';

// MO-53 (2026-12-05, MOT-071): the 12/2 and 12/4 AI titles were both '엔비디아가 공개한 미국 AI 컴퓨팅 인프라 확충, …' for two
// different NVIDIA GTC Washington DC speaker posts. The 12/4 post's title is real (ops-data 2026-12-04/ai); the body below is a
// stand-in of the same shape (raw page text is not stored): the type comes from the body, not the title (fromTitle=false).
const GILAD='NVIDIA’s Gilad Shainer: The Network Connects Racks of Servers Into ‘One Computer’';
const BODY='At GTC Washington, D.C., Gilad Shainer explained how networking turns racks into one computer for AI. Data centers in the United States are being built as AI factories, and each data center now links thousands of GPUs. Spectrum-X Ethernet and Quantum InfiniBand connect the infrastructure across the data center.';
const make=(title:string,evidence:string,link='https://blogs.nvidia.com/blog/gtc-washington-dc-gilad-shainer/')=>synthesizeEvidenceBoundAIEvent({topicId:'t',publisher:'NVIDIA',sourceId:'nvidia-blog',title,link,publishedAt:'2026-12-03T15:00:00Z',evidence,basis:'OFFICIAL_PAGE'});

test('a body-only infrastructure post names the phrase its title quotes, not place + type (12/4 Gilad Shainer)',()=>{
  const event=make(GILAD,BODY)!;
  assert.ok(event,'still an event');
  assert.equal(event.eventType,'infrastructure');
  assert.equal(event.topic,'One Computer 관련 AI 인프라');
  assert.ok(!event.topic.includes('미국 AI 컴퓨팅 인프라 확충'));
  assert.equal(event.headline,'엔비디아, One Computer 관련 AI 인프라');
});

test('a body-only infrastructure post with no quoted phrase keeps the type without the place and ranks one point lower',()=>{
  const title='GTC Washington, D.C.: A Conversation With Rev Lebaredian';
  const bodyOnly=make(title,BODY,'https://blogs.nvidia.com/blog/gtc-washington-dc-rev-lebaredian/')!;
  assert.equal(bodyOnly.topic,'AI 컴퓨팅 인프라 확충');
  // Same body, but the title itself states the type: the place+type topic and the full score stay as before.
  const titled=make('NVIDIA Expands AI Factory Infrastructure in the United States',BODY,'https://blogs.nvidia.com/blog/ai-factory-us/')!;
  assert.equal(titled.topic,'미국 AI 컴퓨팅 인프라 확충');
  assert.equal(titled.richness-bodyOnly.richness,1);
});

test('titleQuotedSubject reads quotes but not apostrophes inside words',()=>{
  assert.equal(titleQuotedSubject(GILAD),'One Computer');
  assert.equal(titleQuotedSubject('NVIDIA’s Rev Lebaredian on physical AI'),null);
  assert.equal(titleQuotedSubject('Why “Sovereign AI” matters'),'Sovereign AI');
  assert.equal(titleQuotedSubject('No quotes here'),null);
  assert.equal(titleQuotedSubject('The ‘AI’ race heats up'),null);
  assert.equal(titleQuotedSubject('Inside the “AX” plan'),null);
});
