import test from 'node:test';
import assert from 'node:assert/strict';
import {isAIRelevant,urlSlugWords} from '../src/operations/ai-sources.js';

// 12/14 Monday AI HOLD: two AI posts were dropped as NOT_AI_RELEVANT (run 49246189584 AI_CANDIDATES, pages 9 and 11).
test('DeepMind posts are AI-relevant even when the title names no AI term', () => {
  assert.equal(isAIRelevant('AlphaFold Kinome: mapping the internal wiring of the cell','A new resource maps kinases.'),true,'model name in the title');
  assert.equal(isAIRelevant('Easing power grid congestion','Grid operators face congestion.',{publisher:'Google DeepMind',link:'https://deepmind.google/blog/canos-pst-and-canos-switch-easing-power-grid-congestion/'}),true);
});

test('the article URL slug is read with the title', () => {
  const link='https://blog.google/products-and-platforms/products/search/search-live-visual-responses-gemini-4-live/';
  assert.equal(urlSlugWords(link),'search live visual responses gemini 4 live');
  assert.equal(isAIRelevant('Search Live now shows visual responses','You can now see images while you talk.',{publisher:'Google AI',link}),true);
  assert.equal(isAIRelevant('Search Live now shows visual responses','You can now see images while you talk.',{publisher:'Google AI'}),false,'without the slug the title alone is not enough');
});

test('a mixed-topic publisher still needs an AI term', () => {
  assert.equal(isAIRelevant('New Tools for the Admins Who Build Communities on Forum','Admins can now schedule posts and manage members.',{publisher:'Meta',link:'https://about.fb.com/news/2026/12/new-tools-for-admins/'}),false);
  assert.equal(urlSlugWords('not a url'),'');
});
