import test from 'node:test';
import assert from 'node:assert/strict';
import {summarizeAnnouncement} from '../src/operations/ai-announcement.js';

const title='Daybreak Red: GPT-6.2 Cyber from OpenAI is now available on Amazon Bedrock';

test('the maker after "from" is not the available item (12/23 AWS What\'s New case)', () => {
  const s=summarizeAnnouncement({title,evidence:'GPT-6.2 Cyber from OpenAI is now available on Amazon Bedrock. GPT-6.2 Cyber is now available in Amazon Bedrock for security teams.'});
  assert.ok(s, 'summary');
  assert.ok(!s!.items.some(item=>item.name==='OpenAI'), JSON.stringify(s!.items));
  assert.ok(!s!.facts.some(fact=>/^OpenAI는/.test(fact)), s!.facts.join(' / '));
  assert.ok(s!.facts.includes('GPT-6.2 Cyber는 Amazon Bedrock에서 이제 이용할 수 있다.'), s!.facts.join(' / '));
  assert.ok(!/OpenAI/.test(s!.headline), s!.headline);
});

test('a name inside a word or after "by" is not a subject', () => {
  const s=summarizeAnnouncement({title:'Nova Lite update',evidence:'A model built by Meta is now available. OpenAI is now available.'});
  assert.ok(!s || !s.items.some(item=>item.name==='Meta'||item.name==='AI'), JSON.stringify(s?.items));
});

test('plain availability and regional wording stay as before', () => {
  const s=summarizeAnnouncement({title:'Gemini 5 is here',evidence:'Gemini 5 is now available in the Gemini app and the Gemini API.'});
  assert.ok(s && s.facts.includes('Gemini 5는 이제 이용할 수 있다.'), s?.facts.join(' / '));
});
