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

import { postInterview } from './ai-briefing-post.mjs';
test('AI 인터뷰: 같은 회차는 고치고, 없으면 새로 내며, 목록을 못 읽으면 멈춘다', async () => {
  const o = { no: 1, title: '제목 · AI 인터뷰 1회', labels: ['AI 인터뷰'], html: 'x'.repeat(600) };
  const run = async (list, ok = true) => { const calls = []; const f = async (u, i = {}) => { calls.push([i.method || 'GET', u]); return i.method ? { ok: true, json: async () => ({ id: '9' }) } : { ok, status: 500, json: async () => list }; }; await postInterview({}, 'B', o, f); return calls[1]; };
  assert.deepEqual(await run({ items: [{ id: '7', title: '옛 제목 · AI 인터뷰 1회' }, { id: '8', title: '다른 글 · AI 인터뷰 11회' }] }), ['PATCH', 'B/posts/7']);
  assert.equal((await run({}))[0], 'POST');
  await assert.rejects(run({}, false), /LIST_FAIL/);
  await assert.rejects(run({ items: [], nextPageToken: 'x' }), /TOO_LONG/);
  await assert.rejects(postInterview({}, 'B', { ...o, title: '회차 없음' }), /NEEDS_NO/);
});

import { checkAnswers } from './ai-briefing-post.mjs';
test('AI 인터뷰: 답 자리에 질문이 들어가거나 원본에 없는 문장이 있으면 멈춘다', async () => {
  const { readFile, readdir } = await import('node:fs/promises');
  const dir = new URL('../content/ai-briefing/interviews/', import.meta.url);
  for (const f of (await readdir(dir)).filter((x) => /^\d{2}\.json$/.test(x))) {
    const o = JSON.parse(await readFile(new URL(f, dir), 'utf8'));
    assert.ok(checkAnswers(o, await readFile(new URL(f.replace('.json', '.transcript.md'), dir), 'utf8')) > 0);
  }
  const t = '## 질문\n1. 무엇이 빠졌습니까?\n\n## 답변\n1. 취재가 빠졌습니다.';
  assert.equal(checkAnswers({ html: '<div class="a">취재가 빠졌습니다.</div>' }, t), 1);
  assert.throws(() => checkAnswers({ html: '<div class="a">무엇이 빠졌습니까?</div>' }, t), /NOT_IN_TRANSCRIPT/);
});

import { refreshPosts } from './ai-briefing-post.mjs';
test('모양 바꾸기: 글자가 같은 글만 고치고, 다르거나 없으면 그대로 둔다', async () => {
  const mk = (d, h) => ({ date: d, title: '제목 · ' + d, labels: ['AI 화제'], html: h }); const body = '<p>' + '본문 '.repeat(200) + '</p>';
  const files = [mk('2026.12.20', '<figure><img src="https://x/1.jpg" alt="가"></figure>' + body), mk('2026.12.21', body + '<p>추가</p>'), mk('2026.12.22', body)]; const sent = [];
  const f = async (u, i = {}) => { if (i.method) { sent.push(u); return { ok: true }; } return { ok: true, json: async () => ({ items: [{ id: '1', title: files[0].title, content: '<style>a{}</style>' + body }, { id: '2', title: files[1].title, content: body }] }) }; };
  assert.deepEqual(await refreshPosts({}, 'B', files, f), [['2026.12.20', 'UPDATED'], ['2026.12.21', 'SKIP_TEXT_DIFFERS'], ['2026.12.22', 'SKIP_TARGET_0']]);
  assert.deepEqual(sent, ['B/posts/1']);
});

import { skinPosts, putFront, SKIN, FRONT } from './ai-briefing-post.mjs';
const blog = (posts, mangle = (x) => x) => { const st = new Map(posts.map((p) => [p.id, { ...p }])), log = []; return { st, log, f: async (u, i = {}) => { const id = (u.match(/posts\/(\w+)$/) || [])[1]; if (i.method) { log.push(i.method + id); st.get(id).content = mangle(JSON.parse(i.body).content); return { ok: true, status: 200, json: async () => ({}) }; } return { ok: true, json: async () => (id ? st.get(id) : { items: [...st.values()].map((x) => ({ ...x })) }) }; } }; };
test('새 모양: 한 줄만 넣고 빼며, 다른 글자는 그대로다', async () => {
  const P = [{ id: '1', title: 'ㄱ', url: 'http://b/2026/12/a.html', content: '<p>원문</p>' }, { id: '2', title: 'ㄴ', url: 'http://b/2026/12/ba.html', content: '<p>둘</p>' }], b = blog(P);
  assert.deepEqual((await skinPosts({}, 'B', 'a.html', true, b.f)).map((x) => x[1]), ['SKINNED']);
  assert.equal(b.st.get('1').content, SKIN + '<p>원문</p>'); assert.equal(b.st.get('2').content, '<p>둘</p>');
  assert.deepEqual((await skinPosts({}, 'B', 'all', true, b.f)).map((x) => x[1]), ['SAME', 'SKINNED']);
  await skinPosts({}, 'B', 'all', false, b.f); assert.deepEqual([...b.st.values()].map((x) => x.content), ['<p>원문</p>', '<p>둘</p>']);
  await assert.rejects(skinPosts({}, 'B', 'none.html', true, b.f), /SKIN_TARGET_0/);
});
test('새 모양: Blogger가 script를 지우거나 글자를 바꾸거나 읽기가 끊기면 원래 글로 되돌리고 멈춘다', async () => {
  const P = [{ id: '1', title: 'ㄱ', url: 'http://b/a.html', content: '<p>원문</p>' }];
  for (const m of [(x) => x.replace(SKIN, ''), (x) => x.replace(SKIN + '<p>원문', SKIN + '<p>원 문')]) { const b = blog(P, m); await assert.rejects(skinPosts({}, 'B', 'a.html', true, b.f), /SKIN_VERIFY_FAIL .*되돌림 확인/); assert.equal(b.st.get('1').content, '<p>원문</p>'); assert.equal(b.log.length, 2); }
  const b = blog(P); let n = 0; const f = async (u, i) => { if (/posts\/1$/.test(u) && !i.method && !n++) throw new Error('끊김'); return b.f(u, i); };
  await assert.rejects(skinPosts({}, 'B', 'a.html', true, f), /되돌림 확인 ERR 끊김/); assert.equal(b.st.get('1').content, '<p>원문</p>');
});
test('새 모양: 줄바꿈으로 시작하는 글도 넣고 뺄 수 있고, 인터뷰·모양 바꾸기도 그 한 줄을 넣어 보낸다', async () => {
  const b = blog([{ id: '1', title: 'ㄱ', url: 'http://b/a.html', content: '\n<p>원문</p>' }]); await skinPosts({}, 'B', 'all', true, b.f); await skinPosts({}, 'B', 'all', false, b.f); assert.equal(b.st.get('1').content, '\n<p>원문</p>');
  const html = '<p>' + '본문 '.repeat(200) + '</p>', sent = []; const f = async (u, i = {}) => { if (i.method) { sent.push(JSON.parse(i.body).content); return { ok: true, json: async () => ({}) }; } return { ok: true, json: async () => ({ items: [{ id: '1', title: '제목 · 2026.12.20', content: html }] }) }; };
  await refreshPosts({}, 'B', [{ date: '2026.12.20', title: '제목 · 2026.12.20', html }], f); await postInterview({}, 'B', { no: 3, title: '제목 · AI 인터뷰 3회', labels: ['AI 인터뷰'], html }, f);
  assert.deepEqual(sent, [SKIN + html, SKIN + withSubscribe(html)]); // 인터뷰에는 구독 안내가 함께 붙는다(12/31)
});
test('새 첫 화면: 주소가 다르게 나오면 멈춘다', async () => {
  const mk = (url) => async (u, i = {}) => ({ ok: true, json: async () => (i.method ? { id: '5', url, title: JSON.parse(i.body).title } : {}) });
  assert.equal((await putFront({}, 'B', mk('http://b/p/luin-media.html'))).title, FRONT.title);
  await assert.rejects(putFront({}, 'B', mk('http://b/p/blog-page.html')), /FRONT_URL/);
});

import { withSubscribe, SUBSCRIBE } from './ai-briefing-post.mjs';
test('AI 인터뷰: 글 끝에 구독 안내를 한 번만 붙인다', () => {
  const once = withSubscribe('<div class="a">답</div>');
  assert.ok(once.endsWith(SUBSCRIBE)); assert.equal(withSubscribe(once), once);
  assert.ok(!/class="a"/.test(SUBSCRIBE));
});
