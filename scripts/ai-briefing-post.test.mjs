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

test('checkOverride: 오늘 원고 파일은 형식 검사를 통과하고, 날짜 없는 제목·스크립트는 막는다', async () => {
  const { checkOverride } = await import('./ai-briefing-post.mjs');
  const { readFile } = await import('node:fs/promises');
  const o = JSON.parse(await readFile(new URL('../content/ai-briefing/2026-12-18.json', import.meta.url), 'utf8'));
  assert.equal(checkOverride(o).date, '2026.12.18');
  assert.throws(() => checkOverride({ ...o, title: '제목만' }), /OVERRIDE_TITLE_NEEDS_DATE/);
  assert.throws(() => checkOverride({ ...o, html: o.html + '<script>x</script>' }), /OVERRIDE_SCRIPT/);
  assert.throws(() => checkOverride({ ...o, date: '2026-12-18' }), /OVERRIDE_BAD_DATE/);
});

// 12/20: 단계 이름에 따옴표 없이 ': '가 들어가 YAML이 깨졌고 수동 실행이 422로 막혔다. 같은 실수를 검사로 막는다.
test('ai-briefing.yml: 이름에 콜론+공백이 있으면 따옴표로 감싼다', async () => {
  const { readFile } = await import('node:fs/promises');
  const y = await readFile(new URL('../.github/workflows/ai-briefing.yml', import.meta.url), 'utf8');
  const bad = y.split('\n').filter((l) => /^\s*(- )?name:\s*[^"'\s].*: /.test(l));
  assert.deepEqual(bad, []);
});
