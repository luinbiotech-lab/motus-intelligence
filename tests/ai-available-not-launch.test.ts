import test from 'node:test';
import assert from 'node:assert/strict';
import {summarizeAnnouncement} from '../src/operations/ai-announcement.js';
import {synthesizeEvidenceBoundAIEvent} from '../src/operations/ai-generic-synthesis.js';
import {aiHeadline} from '../src/operations/ai-editorial-synthesis.js';

const title='Claude Sonnet 5.5 on Amazon Bedrock cross-Region inference is now available in Japan';
const evidence='Claude Sonnet 5.5 is now available in Japan through cross-Region inference on Amazon Bedrock. Customers in the Asia Pacific (Tokyo) and Asia Pacific (Osaka) Regions can route requests across Regions in Japan to keep data processing in Japan while getting higher throughput. To get started, see the Amazon Bedrock documentation and pricing page for details on availability.';

test('availability notice is not headlined as a release (12/11 AWS What\'s New case)', () => {
  const s=summarizeAnnouncement({title,evidence});
  assert.ok(s, 'summary');
  assert.ok(!/공개/.test(s!.headline), s!.headline);
  assert.match(s!.headline, /이용 확대/);
  const event=synthesizeEvidenceBoundAIEvent({topicId:'aws',publisher:'Amazon AWS',sourceId:'aws-whats-new',title,link:'https://aws.amazon.com/about-aws/whats-new/2026/12/claude-sonnet-5-5-japan-cris/',publishedAt:'2026-12-07T00:00:00Z',evidence,basis:'OFFICIAL_PAGE'});
  assert.ok(event && !/공개$/.test(event.headline), event?.headline);
  assert.equal(aiHeadline(event!),'아마존웹서비스(AWS)의 Claude Sonnet 5.5 이용 확대, 실제 도입으로 이어질까');
});

test('a real release sentence still reads 공개/발표', () => {
  const s=summarizeAnnouncement({title:'Introducing Nova Pro',evidence:'Today we announced Nova Pro, a new reasoning model. Nova Pro is now available in Amazon Bedrock.'});
  assert.ok(s && /발표|공개/.test(s.headline), s?.headline);
});
