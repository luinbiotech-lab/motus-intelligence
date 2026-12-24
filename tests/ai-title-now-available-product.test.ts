import test from 'node:test';import assert from 'node:assert/strict';
import {synthesizeEvidenceBoundAIEvent,titleAvailableProduct,titleSubject} from '../src/operations/ai-generic-synthesis.js';

// MO-89 (2026-12-17·12-18): two official titles lost their product name in the AI headline.
// Titles are verbatim from ops-data (2026-12-16/ai/published-unit.json, 2026-12-17/ai/live-unit.json).
// The evidence strings below are test sentences, not the publishers' bodies.
const muse='Muse Is Now Available in India: The World’s First Personal AI Agent Built for Everyone';
const titanium='Advancing frontier cyber defense with Gemini Titanium';
const make=(publisher:string,sourceId:string,title:string,link:string,evidence:string)=>synthesizeEvidenceBoundAIEvent({topicId:'t',publisher,sourceId,title,link,publishedAt:'2026-12-16T00:00:00Z',evidence,basis:'OFFICIAL_PAGE'});

test('12/16 Meta title: the uncatalogued product before "Is Now Available" is read, not the type label',()=>{
  assert.equal(titleAvailableProduct(muse),'Muse');
  const event=make('Meta','meta-newsroom',muse,'https://about.fb.com/news/2026/12/muse-now-available-in-india/','Starting today, Muse is available to people across India in English and Hindi. Muse is a personal AI agent that can plan and take actions across apps.');
  assert.ok(event,'event');
  assert.equal(event!.topic,'Muse 이용 확대');
  assert.ok(!/신규 AI 제품·기능/.test(event!.headline),event!.headline);
});

test('12/17 DeepMind title: capitalised words closing "with <catalogued>" stay in the product name',()=>{
  assert.equal(titleSubject(titanium,'Gemini')?.name,'Gemini Titanium');
  const event=make('Google DeepMind','deepmind-blog',titanium,'https://deepmind.google/blog/advancing-frontier-cyber-defense-with-gemini-titanium/','Today we are introducing Gemini Titanium, a model built to help security teams find and fix vulnerabilities.');
  assert.ok(event,'event');
  assert.match(event!.topic,/^Gemini Titanium /);
});

test('generic words, companies, places and catalogued names are not read as an available product',()=>{
  assert.equal(titleAvailableProduct('Partnerships Are Now Available in Japan'),null,'generic');
  assert.equal(titleAvailableProduct('New Features Are Now Available'),null,'generic words');
  assert.equal(titleAvailableProduct('Meta Is Now Available on Quest'),null,'company');
  assert.equal(titleAvailableProduct('India Is Now Available'),null,'place');
  assert.equal(titleAvailableProduct('Our AI Is Now Available'),null,'possessive');
  assert.equal(titleAvailableProduct('Introducing Muse, now available in India'),null,'not at the start before is/are');
  // A catalogued product keeps the existing path (#210): the caller only uses this when nothing is catalogued.
  const event=make('Amazon AWS','aws-whats-new','Claude Sonnet 5.5 Is Now Available in Japan','https://aws.amazon.com/about-aws/whats-new/2026/12/claude-japan/','Claude Sonnet 5.5 is now available in the Asia Pacific (Tokyo) Region on Amazon Bedrock.');
  assert.ok(event); assert.equal(event!.topic,'앤트로픽 Claude Sonnet 5.5 이용 확대','12/24: the model maker is named before a cloud availability');
});

test('"with <catalogued>" keeps the catalogued name when nothing capitalised closes the title, or the word is generic',()=>{
  assert.equal(titleSubject('Building agents with Gemini','Gemini')?.name,'Gemini');
  assert.equal(titleSubject('Building agents with Gemini Partners','Gemini')?.name,'Gemini');
  assert.equal(titleSubject('Gemini Titanium helps defenders','Gemini')?.name,'Gemini','not after "with"');
  assert.equal(titleSubject('Coding with Gemini in Android Studio','Gemini')?.name,'Gemini','words after are not at the very end');
  assert.equal(titleSubject('Build with the Gemini API','Gemini')?.name,'Gemini API','suffix rule unchanged');
});

test('12/21 follow-up: "Expanded Access Is Now Available" names no product', () => {
  for(const title of ['Expanded Access Is Now Available','Wider Access Is Now Available','Early Access Is Now Available','General Availability Is Now Available'])assert.equal(titleAvailableProduct(title),null,title);
  assert.equal(titleAvailableProduct('Gemini 5 Is Now Available'),'Gemini 5');
});
