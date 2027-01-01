import test from 'node:test';
import assert from 'node:assert/strict';
import {AI_EVIDENCE_HEAD_CHARS,candidateEvidenceDiagnostic,synthesizeEvidenceBoundAIEvent} from '../src/operations/ai-generic-synthesis.js';
import {aiHeadline} from '../src/operations/ai-editorial-synthesis.js';

// MO-104 (12/22 AI article): 「Introducing OpenAI Voyager」 led with its title only and a question title. The page text is
// synthetic here (the real 12/22 page text was not kept, which is what this diagnostic fixes).
const vague='We are excited to share OpenAI Voyager with the world.   Voyager reflects our belief that AI should help people explore ideas, learn faster and build with confidence. Over the coming months we will keep learning from the people who use it and improving it with their feedback, as we always do with new work.';
const base={topicId:'ai:0',publisher:'OpenAI',sourceId:'openai',link:'https://openai.com/index/voyager',publishedAt:'2026-12-21T09:00:00Z',basis:'OFFICIAL_PAGE' as const};

test('MO-104: a title-only (non-announced) event keeps the opening of the official text in the run log', () => {
  const event=synthesizeEvidenceBoundAIEvent({...base,title:'Introducing OpenAI Voyager',evidence:vague});
  assert.ok(event,'event');
  assert.equal(event!.announced,undefined,'non-announced path');
  assert.match(aiHeadline({...event!,eventType:event!.eventType}),/이어질까$/);
  const d=candidateEvidenceDiagnostic(event,vague);
  assert.equal(d.announced,false);
  assert.ok(d.evidenceHead!.startsWith('We are excited to share OpenAI Voyager with the world. Voyager'),d.evidenceHead);
  assert.ok(!/\s{2}/.test(d.evidenceHead!),'whitespace collapsed');
});

test('MO-104: the head is capped and only kept for evidence-bound, non-announced events', () => {
  const long='Voyager '.repeat(200);
  assert.equal(candidateEvidenceDiagnostic({evidenceBound:true},long).evidenceHead!.length,AI_EVIDENCE_HEAD_CHARS);
  assert.deepEqual(candidateEvidenceDiagnostic({evidenceBound:true,announced:{sources:['x']}},long),{announced:true});
  assert.deepEqual(candidateEvidenceDiagnostic({evidenceBound:false},long),{announced:false},'legacy events unchanged');
  assert.deepEqual(candidateEvidenceDiagnostic(null,long),{announced:false});
  assert.deepEqual(candidateEvidenceDiagnostic({evidenceBound:true},'   '),{announced:false});
});
