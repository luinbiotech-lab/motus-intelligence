// 리브(LIV) v1 숫자 장부 — 2026-12-17 루치오 "독립성 있게, 완성 시점 앞당겨".
// 매일 유튜브·블로그·텔레그램·AI 글모음 숫자를 한 줄(JSON)로 남긴다. 못 읽은 값은 null + 이유(만들지 않음).
// 월요일이면 지난 7줄로 주간 보고 본문을 만든다. 토큰은 출력하지 않는다.
import { readFile, writeFile, appendFile, mkdir } from 'node:fs/promises';

const T = (ms) => AbortSignal.timeout(ms);
export function parseYoutubeFeed(xml) {
  const entries = xml.split('<entry>').slice(1);
  return entries.map((e) => ({
    id: (e.match(/<yt:videoId>([^<]+)/) || [])[1],
    published: (e.match(/<published>([^<]+)/) || [])[1],
    views: Number((e.match(/<media:statistics views="(\d+)"/) || [])[1] ?? NaN),
  })).filter((v) => v.id);
}
export function parseSubscribers(html) {
  // 채널 페이지의 "구독자 12명" / "12 subscribers" 표시. 못 찾으면 null.
  const m = html.match(/"subscriberCountText":\{[^}]*?"(?:simpleText|content)":"([^"]+)"/) || html.match(/"content":"(구독자[^"]+|[\d.,]+[KM천만]?\s*subscribers?)"/);
  if (!m) return null;
  const s = m[1].replace(/구독자|subscribers?|명|\s/g, '');
  const n = parseFloat(s.replace(/,/g, ''));
  if (!Number.isFinite(n)) return null;
  const mul = /만/.test(s) ? 1e4 : /천/.test(s) ? 1e3 : /K/i.test(s) ? 1e3 : /M/.test(s) ? 1e6 : 1;
  return Math.round(n * mul);
}

async function youtube(src) {
  const out = { videos_in_feed: null, views_feed_total: null, views_new_7d: null, subscribers: null, note: [] };
  try {
    const xml = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${src.youtube_channel_id}`, { signal: T(20000) }).then((r) => { if (!r.ok) throw new Error('feed ' + r.status); return r.text(); });
    const vids = parseYoutubeFeed(xml);
    const wk = Date.now() - 7 * 864e5;
    out.videos_in_feed = vids.length;
    out.views_feed_total = vids.reduce((a, v) => a + (Number.isFinite(v.views) ? v.views : 0), 0);
    out.views_new_7d = vids.filter((v) => Date.parse(v.published) >= wk).reduce((a, v) => a + (Number.isFinite(v.views) ? v.views : 0), 0);
  } catch (e) { out.note.push('피드 미확인: ' + e.message); }
  try {
    const html = await fetch(`https://www.youtube.com/channel/${src.youtube_channel_id}?hl=ko&gl=KR`, { signal: T(20000), headers: { 'accept-language': 'ko-KR' } }).then((r) => r.text());
    out.subscribers = parseSubscribers(html);
    if (out.subscribers === null) out.note.push('구독자 수 미확인(페이지 형식)');
  } catch (e) { out.note.push('구독자 미확인: ' + e.message); }
  return out;
}

async function blogs() {
  const e = process.env;
  if (!e.BLOGGER_REFRESH_TOKEN) return { note: ['블로그 데이터 미연결(토큰 없음)'], list: [] };
  const tok = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', signal: T(20000), headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: e.BLOGGER_CLIENT_ID, client_secret: e.BLOGGER_CLIENT_SECRET, refresh_token: e.BLOGGER_REFRESH_TOKEN, grant_type: 'refresh_token' }) }).then((x) => x.json());
  if (!tok.access_token) return { note: ['블로그 토큰 실패'], list: [] };
  const h = { authorization: 'Bearer ' + tok.access_token };
  const me = await fetch('https://www.googleapis.com/blogger/v3/users/self/blogs', { headers: h, signal: T(20000) }).then((r) => r.json());
  const list = [];
  for (const b of me.items || []) {
    const row = { id: b.id, name: b.name, posts: b.posts?.totalItems ?? null, pageviews_7d: null, pageviews_30d: null };
    try {
      const pv = await fetch(`https://www.googleapis.com/blogger/v3/blogs/${b.id}/pageviews?range=7DAYS&range=30DAYS`, { headers: h, signal: T(20000) }).then((r) => r.json());
      for (const c of pv.counts || []) { if (c.timeRange === 'SEVEN_DAYS') row.pageviews_7d = Number(c.count); if (c.timeRange === 'THIRTY_DAYS') row.pageviews_30d = Number(c.count); }
    } catch { /* null 유지 */ }
    list.push(row);
  }
  return { note: [], list };
}

async function telegram(src) {
  const t = process.env.TELEGRAM_BOT_TOKEN;
  if (!t) return { members: null, note: '텔레그램 데이터 미연결' };
  try {
    const j = await fetch(`https://api.telegram.org/bot${t}/getChatMemberCount?chat_id=${encodeURIComponent(src.telegram_channel)}`, { signal: T(15000) }).then((r) => r.json());
    return { members: j.ok ? j.result : null, note: j.ok ? '인원(주인·봇 포함)' : '조회 실패' };
  } catch { return { members: null, note: '조회 실패' }; }
}

async function aiSite(src) {
  try {
    const j = await fetch(src.ai_site_feed, { signal: T(20000) }).then((r) => r.json());
    const items = j.items || j.articles || [];
    return { articles: items.length, updated: j.updated || j.generated || null };
  } catch (e) { return { articles: null, note: '미확인: ' + e.message }; }
}

export function sumBlogs(b) { const v = (b.list || []).map((x) => x.pageviews_7d).filter(Number.isFinite); return v.length ? v.reduce((a, c) => a + c, 0) : null; }

export function weeklyReport(rows, agent) {
  const last = rows[rows.length - 1], first = rows[Math.max(0, rows.length - 8)];
  const g = agent.goals;
  const fmt = (v) => (v === null || v === undefined ? '미확인' : String(v));
  const pct = (v, t) => (Number.isFinite(v) ? Math.round((v / t) * 100) + '%' : '미확인');
  const lines = [
    `project=${agent.ledger_project}`, '', `## 리브 주간 보고 (${last.date})`, '',
    '| 항목 | 지금 | 일주일 전 | 목표 | 진행률 |', '|---|---|---|---|---|',
    `| 유튜브 구독자 | ${fmt(last.youtube.subscribers)} | ${fmt(first.youtube.subscribers)} | ${g.youtube_subscribers.target} | ${pct(last.youtube.subscribers, g.youtube_subscribers.target)} |`,
    `| 유튜브 최근 영상 조회(7일 새 영상) | ${fmt(last.youtube.views_new_7d)} | ${fmt(first.youtube.views_new_7d)} | ${g.youtube_recent_views_7d.target} | ${pct(last.youtube.views_new_7d, g.youtube_recent_views_7d.target)} |`,
    `| 블로그 7일 조회(합계) | ${fmt(last.blog_pageviews_7d)} | ${fmt(first.blog_pageviews_7d)} | ${g.blog_pageviews_7d.target} | ${pct(last.blog_pageviews_7d, g.blog_pageviews_7d.target)} |`,
    `| 텔레그램 인원 | ${fmt(last.telegram.members)} | ${fmt(first.telegram.members)} | ${g.telegram_members.target} | ${pct(last.telegram.members, g.telegram_members.target)} |`,
    `| AI 글모음 글 수 | ${fmt(last.ai_site.articles)} | ${fmt(first.ai_site.articles)} | - | - |`,
    '', '### 블로그별 7일 조회', ...(last.blogs.list || []).map((b) => `- ${b.name}: ${fmt(b.pageviews_7d)} (글 ${fmt(b.posts)})`),
    '', `중단 규칙: ${agent.stop_rule}`, '', '_리브(LIV) 자동 보고 · 숫자는 공개 피드·Blogger API·텔레그램 API 원값, 없는 값은 미확인_',
  ];
  return lines.join('\n');
}

async function main() {
  const agent = JSON.parse(await readFile('liv/agent.json', 'utf8'));
  const src = agent.sources;
  const now = new Date(Date.now() + 9 * 3600e3);
  const date = now.toISOString().slice(0, 10);
  const [yt, bl, tg, ai] = await Promise.all([youtube(src), blogs().catch((e) => ({ note: ['블로그 미확인: ' + e.message], list: [] })), telegram(src), aiSite(src)]);
  const row = { date, at: new Date().toISOString(), youtube: yt, blogs: bl, blog_pageviews_7d: sumBlogs(bl), telegram: tg, ai_site: ai };
  const file = process.env.LEDGER || 'liv/ledger.jsonl';
  await mkdir(file.split('/').slice(0, -1).join('/') || '.', { recursive: true });
  let prev = '';
  try { prev = await readFile(file, 'utf8'); } catch {}
  const rows = prev.split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((r) => r.date !== date);
  rows.push(row);
  await writeFile(file, rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
  console.log('LIV_LEDGER', JSON.stringify({ date, subs: yt.subscribers, yt7: yt.views_new_7d, blog7: row.blog_pageviews_7d, tg: tg.members, ai: ai.articles, notes: yt.note }));
  if (now.getUTCDay() === 1 || process.env.FORCE_REPORT === '1') {
    await writeFile('liv-report.md', weeklyReport(rows, agent));
    await appendFile(process.env.GITHUB_OUTPUT || '/dev/null', 'report=1\n');
  }
}
if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
