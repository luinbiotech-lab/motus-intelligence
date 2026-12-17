import test from 'node:test';
import assert from 'node:assert/strict';
import { pick, sameStory } from './ai-briefing-post.mjs';
test('같은 사건(Lyria 4)은 한 번만', () => {
  const a = { title: 'Lyria 4: Evolving music generation', summary: '' };
  const b = { title: "구글, 음악 AI '리리아 4' 공개", summary: "차세대 AI 모델 '리리아 4(Lyria 4)'를 공개했다" };
  assert.equal(sameStory(a, b), true);
  assert.equal(sameStory(a, { title: 'Ask HN: How do you deal with AI anxiety?', summary: '' }), false);
  const pub = { items: [{ id: 1, section: 'issue', ...a }, { id: 2, section: 'issue', ...b }, { id: 3, section: 'issue', title: '다른 소식', summary: '' }], hot: [{ id: 1 }, { id: 2 }, { id: 3 }] };
  assert.deepEqual(pick(pub).map((x) => x.id), [1, 3]);
});
