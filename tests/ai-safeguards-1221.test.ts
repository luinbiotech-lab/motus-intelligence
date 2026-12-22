// MOT-101 (2026-12-21): Anthropic's 'Expanding our safeguards on AI research' was headlined "앤트로픽, 모델 발표"
// (10 characters, held by the editorial gate) because "how we train publicly released models, in order to …" was read as
// an announcement of '모델', and 'safeguards' was not a security word, so the title fell to 'research'.
import test from 'node:test';
import assert from 'node:assert/strict';
import {summarizeAnnouncement} from '../src/operations/ai-announcement.js';
import {classifyAIEvent,synthesizeEvidenceBoundAIEvent} from '../src/operations/ai-generic-synthesis.js';

const title='Expanding our safeguards on AI research';
// Key sentences of the official page (2026-12-18), shortened.
const evidence='We are expanding safeguards on the use of Claude for AI research. Starting with our next Opus model, we will block research on pretraining, the first stage of building large language models (LLMs). Since launching Claude Fable 5.2, we have also made targeted changes to how we train publicly released models, in order to slow how quickly each new model improves at LLM research and development. Both measures are designed to keep these models from advancing substantially beyond current capabilities.';

test('an adjectival "publicly released models" is not an announcement of 모델',()=>{
  const summary=summarizeAnnouncement({title,evidence});
  assert.ok(!summary||!summary.what.includes('모델'),JSON.stringify(summary));
  assert.equal(summarizeAnnouncement({title:'x',evidence:'Today we released models for many tasks and more of them later this year.'}),null,'a bare generic noun is not an announced item');
});

test('safeguards classify as security, so the headline is the security topic, not "모델 발표"',()=>{
  assert.equal(classifyAIEvent(title,evidence)?.type,'security');
  const event=synthesizeEvidenceBoundAIEvent({topicId:'an',publisher:'Anthropic',sourceId:'anthropic-news',title,link:'https://www.anthropic.com/news/expanding-safeguards-ai-research',publishedAt:'2026-12-18T00:00:00Z',evidence,basis:'OFFICIAL_PAGE'});
  if(event){
    assert.doesNotMatch(event.headline,/모델 발표/);
    assert.doesNotMatch(event.facts.join(' '),/모델을 내놓았다/);
    assert.ok(event.headline.length>=12,event.headline);
  }
});

test('a real announcement still reads: "announced two open models" keeps 공개 모델',()=>{
  const summary=summarizeAnnouncement({title:'x',evidence:'At the event, NVIDIA announced two open models for robots and vehicles. GR00T 2 is an open model that helps robots move.'});
  assert.ok(summary?.what.some(text=>text.includes('공개 모델')),JSON.stringify(summary));
});

test('a qualifying adverb keeps a real announcement, and a later verb in the same sentence is still read (review 773cb2b)',()=>{
  const officially=summarizeAnnouncement({title:'x',evidence:'At its event this week, NVIDIA officially announced open models for robots and vehicles.'});
  assert.ok(officially?.what.some(text=>text.includes('공개 모델')),JSON.stringify(officially));
  const later=summarizeAnnouncement({title:'x',evidence:'We have publicly released models before and today announced open models for robots.'});
  assert.ok(later?.what.some(text=>text.includes('로봇용 공개 모델')),JSON.stringify(later));
  assert.equal(summarizeAnnouncement({title:'x',evidence:'Since then we have changed how we train recently released models, in order to slow research.'}),null);
});

test('review 580ead7: a skipped verb does not swallow later verbs; repeated items are named once',()=>{
  const cases:Array<[string,string]>=[
    ['We have publicly released models, and NVIDIA today announced open models for robots.','로봇용 공개 모델'],
    ['NVIDIA formally unveiled open models and jointly launched robot chips.','로봇 칩'],
    ['NVIDIA announced coding agents and is launching robot chips.','로봇 칩'],
  ];
  for(const [evidence,want] of cases){const s=summarizeAnnouncement({title:'x',evidence});assert.ok(s?.what.includes(want),`${evidence} → ${JSON.stringify(s?.what)}`)}
  assert.deepEqual(summarizeAnnouncement({title:'x',evidence:'NVIDIA announced open models and announced open models.'})?.what,['공개 모델']);
});

test('review e3af6bb: another clause subject or a negation never adds an item, and the object is not cut short',()=>{
  assert.deepEqual(summarizeAnnouncement({title:'x',evidence:'NVIDIA announced open models for robots and vehicles, so partners released coding agents.'})?.what,['로봇·차량용 공개 모델']);
  for(const evidence of ['NVIDIA announced open models and robot chips, but has not released coding agents.','NVIDIA announced open models and robot chips, but never released coding agents.']){
    assert.ok(!summarizeAnnouncement({title:'x',evidence})?.what.includes('코딩 에이전트'),evidence);
  }
  assert.ok(summarizeAnnouncement({title:'x',evidence:'Previously released models were slow, so NVIDIA announced open models for robots.'})?.what.includes('로봇용 공개 모델'));
});

test('review 473d9a9: a lowercase word is never a gap name, so the first object is not cut short',()=>{
  for(const evidence of ['NVIDIA announced open models for robots and vehicles that partners released.','NVIDIA announced open models for robots and vehicles partners launched.']){
    const what=summarizeAnnouncement({title:'x',evidence})?.what??[];
    assert.ok(!what.includes('로봇용 공개 모델'),`${evidence} → ${JSON.stringify(what)}`);
  }
});
