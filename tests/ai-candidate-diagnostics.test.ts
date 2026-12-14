import test from 'node:test';import assert from 'node:assert/strict';
import {evidenceBoundNullReason,synthesizeEvidenceBoundAIEvent,evidenceBoundMinimumChars,type EvidenceBoundAIInput} from '../src/operations/ai-generic-synthesis.js';

// Shapes taken from the 11/23 Monday HOLD run log (AI_CANDIDATES, run 45106650696): titles and publishers are real,
// bodies are neutral filler of the logged length so the test does not depend on page chrome.
const filler=(chars:number)=>'The team shared what it learned and what comes next for the work. '.repeat(Math.ceil(chars/66)).slice(0,chars);
const input=(over:Partial<EvidenceBoundAIInput>):EvidenceBoundAIInput=>({topicId:'t',publisher:'OpenAI',sourceId:'openai',title:'x',link:'https://openai.com/index/x/',publishedAt:'2026-11-21T15:00:00Z',evidence:filler(4160),basis:'OFFICIAL_PAGE',...over});

test('MO-33: SYNTHESIS_NULL reason matches the synthesis rule exactly', () => {
  const cases:EvidenceBoundAIInput[]=[
    input({title:'Combatting adversarial distillation'}),
    input({publisher:'Meta',sourceId:'meta',title:'Advancing Science Together: Highlights From the Open Source AI For Science Summit',link:'https://ai.meta.com/blog/x/',evidence:filler(4061)}),
    input({publisher:'Google AI',sourceId:'google-ai',title:'Walter Isaacson on curiosity and creativity in the AI age.',link:'https://blog.google/x/',evidence:filler(581)}),
    input({publisher:'Google AI',sourceId:'google-ai',title:'Gemini Omni 1.2 Flash: Fast and cost-effective with longer clips',link:'https://blog.google/x/',evidence:'Gemini Omni 1.2 Flash is fast. '.repeat(30)}),
    input({publisher:'Amazon AWS',sourceId:'aws-whats-new',title:'Amazon SageMaker AI now supports automatic cataloging of AI assets in AWS Glue Data Catalog',link:'https://aws.amazon.com/about-aws/whats-new/x/',evidence:'Amazon SageMaker AI now supports cataloging in 30 countries for 2,000 customers. '.repeat(20)})
  ];
  for(const value of cases){
    const event=synthesizeEvidenceBoundAIEvent(value),reason=evidenceBoundNullReason(value);
    assert.equal(reason===null,event!==null,`${value.title}: reason ${reason} vs event ${event?'yes':'no'}`);
  }
  assert.equal(evidenceBoundNullReason(cases[3]!),null);
  assert.ok(['NO_TYPE','NO_DETAIL'].includes(evidenceBoundNullReason(cases[0]!)!));
});

test('MO-33: short official text is EVIDENCE_SHORT, with the same minimum the live run uses', () => {
  assert.equal(evidenceBoundMinimumChars('OFFICIAL_PAGE'),200);
  assert.equal(evidenceBoundMinimumChars('OFFICIAL_RSS_SUMMARY'),100);
  assert.equal(evidenceBoundNullReason(input({title:'Introducing ChatGPT Atlas',evidence:filler(150)})),'EVIDENCE_SHORT');
  assert.equal(evidenceBoundNullReason(input({title:'Introducing ChatGPT Atlas',evidence:filler(150),basis:'OFFICIAL_RSS_SUMMARY'})),null);
});
