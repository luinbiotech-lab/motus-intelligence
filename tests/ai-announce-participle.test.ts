import test from 'node:test';
import assert from 'node:assert/strict';
import {summarizeAnnouncement} from '../src/operations/ai-announcement.js';
import {synthesizeEvidenceBoundAIEvent} from '../src/operations/ai-generic-synthesis.js';
import {aiHeadline} from '../src/operations/ai-editorial-synthesis.js';
// Titles and the first Anthropic sentence are the official text (2026-12-18); the filler sentences are for the test only.
const synth=(publisher:string,sourceId:string,title:string,link:string,evidence:string)=>synthesizeEvidenceBoundAIEvent({topicId:'t',publisher,sourceId,title,link,publishedAt:'2026-12-18T00:00:00Z',evidence,basis:'OFFICIAL_PAGE'});
const participle='Since launching Claude Fable 5.2, we’ve also made targeted changes to how we train publicly released models.';
const filler=' This page explains the changes in more detail and describes how the work is reviewed internally over time.'.repeat(3);

test("'publicly released models' is not a model release (12/21 Anthropic case)",()=>{
  const title='Expanding our safeguards on AI research';
  assert.equal(summarizeAnnouncement({title,evidence:participle}),null);
  const event=synth('Anthropic','anthropic',title,'https://www.anthropic.com/news/expanding-safeguards-ai-research',participle+filler);
  assert.ok(event);assert.equal(event.eventType,'security');
  assert.doesNotMatch(`${event.headline} ${event.facts.join(' ')}`,/모델 발표|모델을 내놓았다/);
  assert.ok(aiHeadline(event).length>=12,aiHeadline(event));
});
test('real announcements keep their reading',()=>{
  for(const evidence of ['Today we recently announced open models for robots.','NVIDIA recently released open models for robots.','Today, the company also announced open models for robots.'])
    assert.match(summarizeAnnouncement({title:'x',evidence})?.headline??'',/공개 모델 발표/,evidence);
});
test('a bare category word is not a headline',()=>assert.equal(summarizeAnnouncement({title:'x',evidence:'Today we released models.'}),null));
test('in-region support is wider availability, not public-sector AI (12/21 AWS case)',()=>{
  const event=synth('Amazon AWS','aws-whats-new','Amazon Bedrock adds Claude Opus 5.5 in-region support in South Korea (Seoul)','https://aws.amazon.com/about-aws/whats-new/2026/12/bedrock-claude-opus-5-5-seoul/','Regulated and public sector customers can keep data in South Korea.'+filler);
  assert.equal(event?.headline,'아마존웹서비스(AWS), Claude Opus 5.5 이용 확대');
  assert.doesNotMatch(event!.facts.join(' '),/주권/);
});
test('a year-end recap is not a new announcement',()=>{
  for(const title of ['Meta’s 2026 Highlights: Muse, AI Glasses, and Building a Positive AI Future','Google’s 2026 year in review: Research breakthroughs for the agentic era'])
    assert.equal(synth('Meta','meta',title,'https://about.fb.com/news/x','We launched new AI products with Gemini and Meta AI.'+filler),null);
});
