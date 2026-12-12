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
  // Plain Title Case without 'Introducing' is not trusted (could be a person or a program): falls back to old behavior.
  assert.equal(titleNamedProduct('Amazon SES introduces Autonomous Replies to enable AI-powered email conversations'),null);
  assert.equal(titleNamedProduct('NVIDIA announces general availability of DGX Cloud Lepton'),'DGX Cloud Lepton');
  assert.equal(titleNamedProduct('New updates to SynthID Detector'),null);
  assert.equal(titleNamedProduct('Introducing a new way to build agents'),null);
  assert.equal(titleNamedProduct('Claude Sonnet 5.5 on Amazon Bedrock cross-Region inference is now available in Japan'),null);
});

test('Title Case newsroom titles do not turn generic nouns or the publisher into a product (review b5d504e)', () => {
  for(const [title,publisher] of [['NVIDIA Announces New Planned Investments in Korean Startups at the MSIT-NVIDIA AI Startup Partnership Forum','NVIDIA'],['NVIDIA Announces Partnership With Samsung to Build AI Factories','NVIDIA'],['NVIDIA Announces Financial Results for Third Quarter Fiscal 2027','NVIDIA'],['NVIDIA Announces Upcoming Events for Financial Community','NVIDIA'],['NVIDIA Unveils Research to Advance Physical AI','NVIDIA'],['Introducing OpenAI for Countries','OpenAI']] as const)
    assert.equal(titleNamedProduct(title,publisher),null,title);
  assert.equal(titleNamedProduct('AWS announces Claude Opus 5 is now generally available in Amazon Bedrock','Amazon AWS'),'Claude Opus 5');
  assert.equal(titleNamedProduct('Meta announces Llama API at LlamaCon','Meta'),'Llama API');
  // 'Gemini 5 family' is the catalogued Gemini 5 plus a generic noun: left to the catalogued subject.
  assert.equal(titleNamedProduct('Introducing the Gemini 5 family','Google AI'),null);
  assert.match(make('Introducing the Gemini 5 family','Google AI','Today we are introducing Gemini 5, our most capable model family.','https://blog.google/gemini-5')?.headline??'',/Gemini 5/);
  const investment=make('NVIDIA Announces New Planned Investments in Korean Startups at the MSIT-NVIDIA AI Startup Partnership Forum','NVIDIA','NVIDIA announced planned investments in Korean startups together with the Ministry of Science and ICT.','https://nvidianews.nvidia.com/news/korea-startups');
  assert.ok(!investment||!/Planned Investments/.test([investment.headline,...investment.facts].join(' ')),investment?.headline);
});

test('feature titles, people and facilities are not products (re-review 5ac446b)', () => {
  for(const [title,publisher] of [['Amazon SageMaker AI announces SageMaker AI optimizer, an agent-guided experience to evaluate, improve, and monitor models','Amazon AWS'],['Microsoft announces Satya Nadella as Chairman','Microsoft'],['OpenAI announces Sam Altman returns as CEO','OpenAI'],['Anthropic announces Mike Krieger as Chief Product Officer','Anthropic'],['NVIDIA Announces Sovereign AI Alliance With European Nations','NVIDIA'],['Microsoft announces Fairwater AI Datacenter in Atlanta','Microsoft']] as const)
    assert.equal(titleNamedProduct(title,publisher),null,title);
  assert.equal(titleNamedProduct('Announcing AWS Assurance, a new program','Amazon AWS'),'AWS Assurance');
  assert.equal(titleNamedProduct('NVIDIA Unveils Rubin CPX for long-context inference','NVIDIA'),'Rubin CPX');
  const optimizer=make('Amazon SageMaker AI announces SageMaker AI optimizer, an agent-guided experience to evaluate, improve, and monitor models','Amazon AWS','SageMaker AI optimizer is an agent-guided experience to evaluate, improve and monitor models.','https://aws.amazon.com/about-aws/whats-new/2026/12/sagemaker-ai-optimizer/');
  assert.ok(optimizer&&!/SageMaker AI 공개$/.test(optimizer.headline),optimizer?.headline);
});
