import test from 'node:test';
import assert from 'node:assert/strict';
import {OFFICIAL_AI_SOURCES} from '../src/operations/ai-sources.js';

// 12/17 AI run: two DeepMind posts redirected to blog.google (AI_REDIRECT_OFF_OFFICIAL_DOMAIN:blog.google, #253 log).
test('google-deepmind accepts its blog.google redirects', () => {
  const s=OFFICIAL_AI_SOURCES.find(x=>x.id==='google-deepmind');
  assert.ok(s);assert.deepEqual(s.domains,['deepmind.google','blog.google']);
});
