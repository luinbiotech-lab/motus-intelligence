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

test('review ace6b35: whole names after "of", multi-word makers, non-platform "on", richer fact wins', () => {
  const of=summarizeAnnouncement({title:'Claude Opus 6',evidence:'The latest version of Claude Opus 6 is now available to all users.'});
  assert.ok(of && of.items.some(item=>item.name==='Claude Opus 6'), JSON.stringify(of?.items));
  const gpt=summarizeAnnouncement({title:'GPT-6',evidence:'A new version of GPT-6 is now available today.'});
  assert.ok(gpt && gpt.items.some(item=>item.name==='GPT-6'), JSON.stringify(gpt?.items));
  const maker=summarizeAnnouncement({title:'Codestral 3',evidence:'A coding model from Mistral AI is now available on Amazon Bedrock.'});
  assert.ok(!maker || !maker.items.some(item=>item.name==='AI'), JSON.stringify(maker?.items));
  const day=summarizeAnnouncement({title:'Gemini 5 Pro',evidence:'Gemini 5 Pro is now available on Monday for everyone.'});
  assert.ok(day && day.facts.includes('Gemini 5 Pro는 이제 이용할 수 있다.'), day?.facts.join(' / '));
  const ga=summarizeAnnouncement({title:'Claude Sonnet 5.5',evidence:'Claude Sonnet 5.5 is now available. Claude Sonnet 5.5 is now generally available on Amazon Bedrock.'});
  assert.ok(ga && ga.facts.includes('Claude Sonnet 5.5는 Amazon Bedrock에서 이제 정식으로 이용할 수 있다.'), ga?.facts.join(' / '));
  assert.equal(ga!.facts.filter(fact=>/이용할 수 있다/.test(fact)).length,1);
  const region=summarizeAnnouncement({title:'Claude Sonnet 5.5 Tokyo',evidence:'Claude Sonnet 5.5 is now available on Amazon Bedrock in the Asia Pacific (Tokyo) Region.'});
  assert.ok(region && region.facts.includes('Claude Sonnet 5.5는 이제 이용할 수 있다.'), region?.facts.join(' / '));
});
