// LUIN AI 브리핑 블로그(blogId 5013668238073353776) 자동 게시 — 12/16 루치오 지시 "니가 혼자서 운영".
// 재료: LUIN AI 글모음 공개 목록(articles.json). 제목·짧은 인용·원문 링크·'왜 화제인지'(사실)만 쓴다. 본문 전재 금지.
// 사용: MODE=draft|live|preview node scripts/ai-briefing-post.mjs   (preview는 HTML만 만들고 게시 안 함)
import { writeFile, readFile, readdir } from 'node:fs/promises';

export const BLOG_ID = '5013668238073353776';
const FEED = process.env.ARTICLES_URL || 'https://luin-media-hub.luinbiotech-cc1.workers.dev/articles/articles.json';
const SITE = 'https://luin-media-hub.luinbiotech-cc1.workers.dev';
const N = 5;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const kstDate = (ms) => { const d = new Date(ms + 9 * 3600e3); return `${d.getUTCFullYear()}.${String(d.getUTCMonth() + 1).padStart(2, '0')}.${String(d.getUTCDate()).padStart(2, '0')}`; };
const KIND = { official: '공식 발표', news: '해외 언론', korea: '국내 소식', research: '연구 논문', community: '커뮤니티' };

// 같은 사건을 다른 출처가 쓴 경우(예: 'Lyria 4' 공식 발표와 국내 기사) 한 번만 싣는다
const COMMON = new Set('the and for with from into how what why new are you your our its has have will can openai google microsoft nvidia meta apple amazon anthropic deepmind model models agent agents data code coding study paper research launch launches open source show ask about more than ceo ai'.split(' '));
export function keys(it) {
  const t = `${it.title || ''} ${it.summary || ''}`;
  return new Set((t.match(/[A-Za-z][A-Za-z0-9-]{2,}(?:\s?\d+(?:\.\d+)?)?/g) || []).map((w) => w.toLowerCase().replace(/\s+/g, ' ')).filter((w) => !COMMON.has(w.split(' ')[0])));
}
export function sameStory(a, b) {
  const ka = keys(a), kb = keys(b);
  let n = 0; for (const k of ka) if (kb.has(k)) { if (/\d/.test(k)) return true; n++; }
  return n >= 2;
}
export function pick(pub) {
  const byId = new Map(pub.items.map((i) => [i.id, i]));
  const out = [];
  for (const h of pub.hot || []) {
    const it = byId.get(h.id);
    if (it && it.section === 'issue' && !out.some((o) => sameStory(o, it))) out.push({ ...it, also: h.also || 0 });
    if (out.length === N) break;
  }
  return out;
}
export function why(it) {
  const r = [];
  if (it.also) r.push(`${it.also + 1}곳에서 함께 보도`);
  if (it.category === 'community' && it.points) r.push(`Hacker News ${it.points}점`);
  if (it.category === 'research' && it.points) r.push(`논문 추천 ${it.points}`);
  if (it.category === 'official') r.push('기업 공식 발표');
  return r.join(' · ') || KIND[it.category] || '';
}
const quote = (s) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > 110 ? s.slice(0, 109) + '…' : s; };

// 사람이 고친 원고(content/ai-briefing/<YYYY-MM-DD>.json: {date,title,html,labels})로 같은 날짜 공개 글을 바꾼다.
// 12/18 루치오 "블로그는 이렇게 반영" — 기사 성격별 정리(v2). 같은 날짜 공개 글이 정확히 1개일 때만 고친다(fail closed).
export function checkOverride(o) {
  if (!o || !/^\d{4}\.\d{2}\.\d{2}$/.test(o.date || '')) throw new Error('OVERRIDE_BAD_DATE');
  if (!String(o.title || '').endsWith(' · ' + o.date)) throw new Error('OVERRIDE_TITLE_NEEDS_DATE');
  if (!o.html || o.html.length < 500) throw new Error('OVERRIDE_HTML_SHORT');
  if (/<script/i.test(o.html)) throw new Error('OVERRIDE_SCRIPT');
  return o;
}
async function replaceToday(auth, base) {
  const day = process.env.OVERRIDE_DATE || kstDate(Date.now()).replace(/\./g, '-');
  const o = checkOverride(JSON.parse(await readFile(`content/ai-briefing/${day}.json`, 'utf8')));
  if (o.date.replace(/\./g, '-') !== day) throw new Error('OVERRIDE_DATE_MISMATCH ' + o.date + ' vs ' + day);
  const lr = await fetch(`${base}/posts?status=live&maxResults=10&fetchBodies=false`, { headers: auth });
  const list = await lr.json();
  if (!lr.ok) throw new Error('LIST_FAIL live ' + lr.status);
  const hit = (list.items || []).filter((p) => (p.title || '').endsWith(' · ' + o.date));
  if (hit.length > 1) throw new Error('REPLACE_TARGET_COUNT ' + hit.length);
  if (hit.length === 0) {
    // 새 글은 오늘(KST) 날짜 원고일 때만 낸다. 지난 날짜는 목록 10개 밖일 수 있어 중복 위험 → 멈춤.
    if (day !== kstDate(Date.now()).replace(/\./g, '-')) throw new Error('REPLACE_TARGET_COUNT 0 (지난 날짜는 새 글을 내지 않음)');
    // 그날 공개 글이 아직 없으면 원고로 새 글을 낸다(매일 사람이 정리한 원고를 올리는 경로).
    const c = await fetch(`${base}/posts?isDraft=false`, { method: 'POST', headers: { ...auth, 'content-type': 'application/json' }, body: JSON.stringify({ title: o.title, content: o.html, labels: o.labels }) });
    const cj = await c.json();
    if (!c.ok) throw new Error('POST_FAIL ' + c.status + ' ' + JSON.stringify(cj.error || {}).slice(0, 200));
    console.log(`POSTED live id=${cj.id} title="${cj.title}" url=${cj.url}`);
    return;
  }
  const r = await fetch(`${base}/posts/${hit[0].id}`, { method: 'PATCH', headers: { ...auth, 'content-type': 'application/json' }, body: JSON.stringify({ title: o.title, content: o.html, labels: o.labels }) });
  const j = await r.json();
  if (!r.ok) throw new Error('PATCH_FAIL ' + r.status + ' ' + JSON.stringify(j.error || {}).slice(0, 200));
  console.log(`REPLACED id=${j.id} before="${hit[0].title}" after="${j.title}" url=${j.url}`);
}

// AI 인터뷰(12/28 루치오): content/ai-briefing/interviews/<회차>.json {no,title,html,labels}. 같은 회차 글이 있으면 고치고, 없으면 새로 낸다.
// 회차는 제목 끝 ' · AI 인터뷰 N회'로 찾는다. 실제 문답 원본은 같은 폴더 <회차>.transcript.md.
export function checkInterview(o) {
  if (!o || !Number.isInteger(o.no) || o.no < 1) throw new Error('INTERVIEW_BAD_NO');
  if (!String(o.title || '').endsWith(` · AI 인터뷰 ${o.no}회`)) throw new Error('INTERVIEW_TITLE_NEEDS_NO');
  if (!(o.labels || []).includes('AI 인터뷰')) throw new Error('INTERVIEW_NEEDS_LABEL');
  if (!o.html || o.html.length < 500) throw new Error('OVERRIDE_HTML_SHORT');
  if (/<script/i.test(o.html)) throw new Error('OVERRIDE_SCRIPT');
  return o;
}
// 실은 답의 모든 문장이 문답 원본의 '## 답변' 안에 그대로 있어야 한다(12/28 답 자리에 질문이 들어간 채 나간 오류의 재발 방지)
export function checkAnswers(o, transcript) {
  const norm = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
  const src = norm(String(transcript).split('## 답변')[1] || '');
  if (!src) throw new Error('INTERVIEW_TRANSCRIPT_NO_ANSWERS');
  const answers = [...o.html.matchAll(/<div class="a">([\s\S]*?)<\/div>/g)].map((m) => norm(m[1].replace(/<[^>]+>/g, ' ')));
  if (!answers.length) throw new Error('INTERVIEW_NO_ANSWERS');
  for (const a of answers) for (const x of a.split(/(?<=[.?!])\s+/)) if (x && !src.includes(x)) throw new Error('INTERVIEW_ANSWER_NOT_IN_TRANSCRIPT ' + x.slice(0, 80));
  return answers.length;
}
export async function postInterview(auth, base, o, f = fetch) {
  checkInterview(o);
  const lr = await f(`${base}/posts?status=live&labels=${encodeURIComponent('AI 인터뷰')}&maxResults=500&fetchBodies=false`, { headers: auth });
  const list = await lr.json();
  if (!lr.ok) throw new Error('LIST_FAIL live ' + lr.status);
  if (list.nextPageToken) throw new Error('INTERVIEW_LIST_TOO_LONG'); // 못 본 글이 있으면 중복 위험 → 멈춤
  const hit = (list.items || []).filter((p) => (p.title || '').endsWith(` · AI 인터뷰 ${o.no}회`));
  if (hit.length > 1) throw new Error('INTERVIEW_TARGET_COUNT ' + hit.length);
  const r = await f(hit.length ? `${base}/posts/${hit[0].id}` : `${base}/posts?isDraft=false`, { method: hit.length ? 'PATCH' : 'POST', headers: { ...auth, 'content-type': 'application/json' }, body: JSON.stringify({ title: o.title, content: o.html, labels: o.labels }) });
  const j = await r.json();
  if (!r.ok) throw new Error('INTERVIEW_FAIL ' + r.status + ' ' + JSON.stringify(j.error || {}).slice(0, 200));
  console.log(`${hit.length ? 'REPLACED' : 'POSTED live'} id=${j.id} title="${j.title}" url=${j.url}`);
  return j;
}

export function render(items, nowMs) {
  const date = kstDate(nowMs);
  const title = `오늘의 AI 화제 TOP ${items.length} · ${date}`;
  const li = items.map((it, i) => `<h3>${i + 1}. ${esc(it.title_ko || it.title)}</h3>
${it.title_ko ? `<p style="color:#6b7280;font-size:13px;margin-top:-6px">${esc(it.title)} (제목 기계 번역)</p>` : ''}
${it.summary ? `<blockquote>${esc(quote(it.summary))}</blockquote>` : ''}
<p><b>왜 화제인가:</b> ${esc(why(it))}<br><b>출처:</b> ${esc(it.source)} · <a href="${esc(it.url)}" rel="noopener" target="_blank">원문 보기</a></p>`).join('\n');
  const html = `<p>전 세계 AI 기업 발표, 국내외 언론, 연구 논문, 개발자 커뮤니티에서 지난 72시간 동안 가장 많이 다뤄진 AI 소식 ${items.length}개입니다. 순위는 여러 곳에서 함께 다룬 정도와 커뮤니티 점수로 자동 계산합니다.</p>
${li}
<hr>
<p>매일 갱신되는 전체 목록과 장르별 모음은 <a href="${SITE}/articles/">LUIN AI 글모음</a>에서, AI로 만든 앱 평가는 <a href="${SITE}/apps/">AI로 만든 앱, 숫자로 보기</a>에서 볼 수 있습니다. 휴대폰 홈 화면에 앱으로 설치할 수 있습니다.</p>
<p style="color:#6b7280;font-size:13px">이 글은 공개 RSS·API로 모은 제목과 짧은 인용, 원문 링크로 자동 작성했습니다. 기사 본문은 옮기지 않으며 저작권은 각 원문에 있습니다. 영어 제목 번역은 기계 번역입니다. 투자 권유가 아닙니다.</p>`;
  return { title, html, labels: ['AI 화제', 'AI 뉴스'] };
}

async function token() {
  const e = process.env;
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: e.BLOGGER_CLIENT_ID, client_secret: e.BLOGGER_CLIENT_SECRET, refresh_token: e.BLOGGER_REFRESH_TOKEN, grant_type: 'refresh_token' }) }).then((x) => x.json());
  if (!r.access_token) throw new Error('TOKEN_FAIL');
  return { authorization: 'Bearer ' + r.access_token };
}

// 이미 낸 브리핑 글의 모양만 바꾼다(12/28 새 테마: 맨 앞 그림, 글 끝으로 옮긴 style). 글자가 지금 공개된 글과 한 글자라도 다르면 그 글은 건드리지 않는다.
export const textOf = (h) => String(h).replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<[^>]+>/g, '').replace(/&nbsp;|&#160;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, '');
export async function refreshPosts(auth, base, files, f = fetch) {
  const lr = await f(`${base}/posts?status=live&maxResults=500&fetchBodies=true`, { headers: auth }); const list = await lr.json();
  if (!lr.ok) throw new Error('LIST_FAIL live ' + lr.status);
  if (list.nextPageToken) throw new Error('REFRESH_LIST_TOO_LONG');
  const out = [];
  for (const o of files) {
    checkOverride(o); const hit = (list.items || []).filter((p) => p.title === o.title);
    if (hit.length !== 1) { out.push([o.date, 'SKIP_TARGET_' + hit.length]); continue; }
    if (hit[0].content === o.html) { out.push([o.date, 'SAME']); continue; }
    if (textOf(hit[0].content) !== textOf(o.html)) { out.push([o.date, 'SKIP_TEXT_DIFFERS']); continue; }
    const r = await f(`${base}/posts/${hit[0].id}`, { method: 'PATCH', headers: { ...auth, 'content-type': 'application/json' }, body: JSON.stringify({ content: o.html }) });
    out.push([o.date, r.ok ? 'UPDATED' : 'FAIL_' + r.status]);
  }
  return out;
}
async function main() {
  const mode = process.env.MODE || 'preview';
  const nowMs = Date.now();
  if (mode === 'picks') {
    // 그날 정리할 화제 글 목록만 출력한다(게시 없음). 원고를 쓰는 쪽이 읽는다.
    const pub = await fetch(FEED, { signal: AbortSignal.timeout(20000) }).then((r) => { if (!r.ok) throw new Error('FEED ' + r.status); return r.json(); });
    console.log(JSON.stringify({ generated_at: pub.generated_at, picks: pick(pub).map((i) => ({ title: i.title, url: i.url, source: i.source, category: i.category, published: i.published || i.date, also: i.also, summary: i.summary })) }, null, 1));
    return;
  }
  if (/^interview:\d{2}$/.test(mode)) {
    const o = JSON.parse(await readFile(`content/ai-briefing/interviews/${mode.slice(10)}.json`, 'utf8'));
    if (o.no !== Number(mode.slice(10))) throw new Error('INTERVIEW_NO_MISMATCH');
    checkAnswers(o, await readFile(`content/ai-briefing/interviews/${mode.slice(10)}.transcript.md`, 'utf8'));
    return postInterview(await token(), `https://www.googleapis.com/blogger/v3/blogs/${BLOG_ID}`, o);
  }
  if (mode.startsWith('interview')) throw new Error('INTERVIEW_BAD_MODE');
  if (mode === 'refresh') {
    const today = new Date(nowMs + 9 * 3600000).toISOString().slice(0, 10); const names = (await readdir('content/ai-briefing')).filter((n) => /^\d{4}-\d{2}-\d{2}\.json$/.test(n) && n.slice(0, 10) <= today).sort();
    const files = await Promise.all(names.map(async (n) => JSON.parse(await readFile('content/ai-briefing/' + n, 'utf8'))));
    const res = await refreshPosts(await token(), `https://www.googleapis.com/blogger/v3/blogs/${BLOG_ID}`, files);
    for (const r of res) console.log('REFRESH', ...r);
    if (res.some(([, x]) => x.startsWith('FAIL'))) process.exitCode = 1;
    return;
  }
  if (mode === 'replace') {
    const auth = await token();
    const base = `https://www.googleapis.com/blogger/v3/blogs/${BLOG_ID}`;
    return replaceToday(auth, base);
  }
  const pub = await fetch(FEED, { signal: AbortSignal.timeout(20000) }).then((r) => { if (!r.ok) throw new Error('FEED ' + r.status); return r.json(); });
  const items = pick(pub);
  if (items.length < 3) { console.log(`SKIP 화제 글 ${items.length}개(3개 미만)`); return; }
  const post = render(items, nowMs);
  await writeFile('ai-briefing-preview.html', `<!doctype html><meta charset="utf-8"><title>${esc(post.title)}</title><h1>${esc(post.title)}</h1>${post.html}`);
  console.log('TITLE', post.title);
  if (mode === 'preview') return;
  const auth = await token();
  const base = `https://www.googleapis.com/blogger/v3/blogs/${BLOG_ID}`;
  const blog = await fetch(base, { headers: auth }).then((r) => r.json());
  if (blog.id !== BLOG_ID) throw new Error('BLOG_ACCESS_FAIL ' + JSON.stringify(blog.error || {}).slice(0, 200));
  console.log('BLOG', blog.name, blog.url, '게시글', blog.posts?.totalItems);
  // 같은 날짜 글이 이미 있으면 다시 쓰지 않는다. 공개 실행은 공개 글만, 초안 실행은 공개·초안 모두 본다.
  // 목록 조회가 실패하면 중복 위험이 있으므로 게시하지 않는다(fail closed).
  const dateTag = post.title.split(' · ').pop();
  for (const st of mode === 'live' ? ['live'] : ['live', 'draft']) {
    const lr = await fetch(`${base}/posts?status=${st}&maxResults=10&fetchBodies=false`, { headers: auth });
    const list = await lr.json();
    if (!lr.ok) throw new Error('LIST_FAIL ' + st + ' ' + lr.status);
    if ((list.items || []).some((p) => (p.title || '').endsWith(' · ' + dateTag))) { console.log(`SKIP 이미 있음(${st})`); return; }
  }
  const r = await fetch(`${base}/posts?isDraft=${mode !== 'live'}`, { method: 'POST', headers: { ...auth, 'content-type': 'application/json' }, body: JSON.stringify({ title: post.title, content: post.html, labels: post.labels }) });
  const j = await r.json();
  if (!r.ok) throw new Error('POST_FAIL ' + r.status + ' ' + JSON.stringify(j.error || {}).slice(0, 200));
  console.log(`POSTED ${mode} id=${j.id} status=${j.status} url=${j.url || '(초안)'}`);
}
if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
