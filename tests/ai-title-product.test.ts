import test from 'node:test';
import assert from 'node:assert/strict';
import {synthesizeEvidenceBoundAIEvent,titleNamedProduct} from '../src/operations/ai-generic-synthesis.js';
import {aiHeadline} from '../src/operations/ai-editorial-synthesis.js';

// 12/11 AI article (ops-data 2026-12-12/ai): the titles named their own products, but the article named body products
// instead ('원문에서 언급된 제품·플랫폼은 Gemini 4이다', 'Gemini 4 같은 제품' under an OpenAI post; Kiro under NeptuneMemory).
const make=(title:string,publisher:string,evidence:string,link:string)=>synthesizeEvidenceBoundAIEvent({topicId:link,publisher,sourceId:publisher==='OpenAI'?'openai':'aws-whats-new',title,link,publishedAt:'2026-12-11T00:00:00Z',evidence,basis:'OFFICIAL_PAGE'});

test('a non-breaking hyphen in the title still names the model (GPT‑6.3 Astra)', () => {
  const event=make('Introducing GPT‑6.3 Astra','OpenAI','Today we are launching GPT-6.3 Astra, our new model for agents. It outperforms Gemini 4 on long-horizon coding benchmarks and is available in ChatGPT and the API.','https://openai.com/index/introducing-gpt-6-3-astra');
  assert.ok(event);
  const all=[event!.headline,...event!.facts,event!.interpretation,aiHeadline(event!)].join(' ');
  assert.match(event!.headline,/GPT-6\.3 Astra/);
  assert.ok(!/Gemini 4/.test(all),all);
  assert.ok(!/신규 AI 제품·기능/.test(aiHeadline(event!)),aiHeadline(event!));
});

test('an uncatalogued product named in the title wins over a catalogued one in the body (NeptuneMemory, not Kiro)', () => {
  const event=make('Amazon Neptune announces NeptuneMemory, open source persistent memory for AI agents','Amazon AWS','NeptuneMemory is an open source library that gives AI agents persistent memory backed by Amazon Neptune. It works with agent frameworks and with Kiro.','https://aws.amazon.com/about-aws/whats-new/2026/12/neptunememory-amazon-neptune/');
  assert.ok(event);
  const all=[event!.headline,...event!.facts,event!.interpretation].join(' ');
  assert.match(event!.headline,/NeptuneMemory/);
  assert.ok(!/Kiro/.test(all),all);
});

test('title product extraction reads only the title and stays conservative', () => {
  assert.equal(titleNamedProduct('Amazon SES introduces Autonomous Replies to enable AI-powered email conversations'),'Autonomous Replies');
  assert.equal(titleNamedProduct('NVIDIA announces general availability of DGX Cloud Lepton'),'DGX Cloud Lepton');
  assert.equal(titleNamedProduct('New updates to SynthID Detector'),null);
  assert.equal(titleNamedProduct('Introducing a new way to build agents'),null);
  assert.equal(titleNamedProduct('Claude Sonnet 5.5 on Amazon Bedrock cross-Region inference is now available in Japan'),null);
});
