import test from 'node:test';import assert from 'node:assert/strict';
import {synthesizeEvidenceBoundAIEvent,yearReviewTitle} from '../src/operations/ai-generic-synthesis.js';

// MO-101 (2026-12-22): the 12/21 AI article led with '메타, 신규 AI 제품·기능 공개' for Meta's year-end recap
// 「Meta’s 2026 Highlights: Muse, AI Glasses, and Building a Positive AI Future」, and Google's
// 「Google’s 2026 year in review: Research breakthroughs for the agentic era」 was listed as 'AI 연구 성과 공개'.
// Titles are verbatim from ops-data (2026-12-21/ai/published-unit.json, live-unit.json).
// The evidence strings below are test sentences, not the publishers' bodies.
const metaTitle='Meta’s 2026 Highlights: Muse, AI Glasses, and Building a Positive AI Future';
const googleTitle='Google’s 2026 year in review: Research breakthroughs for the agentic era';
const make=(publisher:string,sourceId:string,title:string,link:string,evidence:string)=>synthesizeEvidenceBoundAIEvent({topicId:'t',publisher,sourceId,title,link,publishedAt:'2026-12-19T00:00:00Z',evidence,basis:'OFFICIAL_PAGE'});
const metaBody='This year we launched Muse, our personal AI agent, and introduced new AI glasses. We also announced new data centers and released tools for teens. Looking ahead, we will keep building.';
const googleBody='This year our researchers in Japan and India published breakthroughs in agentic AI. The research teams released new benchmarks and a study on reasoning, and scientists announced discoveries in materials.';

test('year-end recap titles are read as a review, with the items the title itself names',()=>{
  assert.deepEqual(yearReviewTitle(metaTitle),{year:'2026',items:['Muse','AI Glasses']});
  assert.deepEqual(yearReviewTitle(googleTitle),{year:'2026',items:[]});
  assert.deepEqual(yearReviewTitle('2026 in Review: Gemini, Veo and NotebookLM'),{year:'2026',items:['Gemini','Veo','NotebookLM']});
  assert.deepEqual(yearReviewTitle('Our 2026 recap'),{year:'2026',items:[]});
});

test('titles that are not a year-end recap are not reviews',()=>{
  for(const title of ['Introducing Muse','Highlights from re:Invent 2026: new Bedrock features','Muse Is Now Available in India: The World’s First Personal AI Agent Built for Everyone',
    'Gemini 5 highlights','A look at reviewing code with Codex','Review: 2026 AI safety framework update','Year in review'])
    assert.equal(yearReviewTitle(title),null,title);
});

test('12/21 Meta recap is not written as a new product launch',()=>{
  const event=make('Meta','meta-newsroom',metaTitle,'https://about.fb.com/news/2026/12/meta-2026-highlights-ai-glasses-data-centers-muse-youth-well-being/',metaBody);
  assert.ok(event,'event');
  assert.equal(event!.topic,'2026년 결산: Muse·AI Glasses');
  assert.equal(event!.headline,'메타, 2026년 결산: Muse·AI Glasses');
  assert.ok(!/신규 AI 제품|공개/.test(event!.headline),event!.headline);
  const text=[...event!.facts,event!.interpretation,event!.watch].join(' ');
  assert.match(text,/결산/);
  assert.ok(!/신규 기능 공개의 의미|신규 AI 제품·기능 공개에 관한/.test(text),text);
  assert.match(event!.facts[0]!,/「Meta’s 2026 Highlights/);
});

test('12/21 Google recap: no item named, year review headline without "공개"',()=>{
  const event=make('Google AI','google-ai-blog',googleTitle,'https://blog.google/technology/ai/2026-year-in-review/',googleBody);
  assert.ok(event,'event');
  assert.equal(event!.headline,'구글, 2026년 결산: AI 연구');
  assert.ok(!/성과 공개/.test(event!.headline));
});

test('a recap ranks one step lower, and a recap with nothing beyond its title is dropped',()=>{
  const recap=make('Meta','meta-newsroom',metaTitle,'https://about.fb.com/news/2026/12/meta-2026-highlights/',metaBody)!;
  assert.equal(recap.richness,0,'one named item (1) minus the recap step (1)');
  assert.equal(make('Google AI','google-ai-blog','Our 2026 recap','https://blog.google/2026-recap/','This year our researchers published new research papers and a study on reasoning, and our research teams shipped benchmarks.'),null);
});
