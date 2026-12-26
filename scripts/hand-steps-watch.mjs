// 2026-12-26 (루치오 "불필요한 중간단계를 없애"): the owner's one-time browser steps on our three Blogger blogs (theme
// loader block, Naver/Bing/Google verification meta tags) used to need a second hand-off — someone had to say "태그 들어감"
// before Bing verify was run. This watcher reads the public home pages itself, records which steps are visibly done, and
// asks Bing VerifySite when the live msvalidate.01 tag equals the code Bing issued, or when our runner cannot read the
// page (Bing reads it itself; the answer, not our guess, decides VERIFIED).
// Read-only towards the blogs. Never prints the API key. Missing evidence stays NOT_SEEN, never "done".
// Usage: BING_WEBMASTER_API_KEY=… node scripts/hand-steps-watch.mjs [outDir]
import { mkdirSync, writeFileSync } from 'node:fs';
import { ALLOWED, siteStatus, run as bingRun } from './bing-site.mjs';

export const BLOGS = { 'https://motusnova.blogspot.com/': 'motus', 'https://spec-insight.blogspot.com/': 'spec', 'https://luin-ai-briefing.blogspot.com/': 'briefing' };
export const LOADER_URL = 'https://luinbiotech.pages.dev/blog/loader.js';
const VERIFY = ['naver-site-verification', 'msvalidate.01', 'google-site-verification'];

const attr = (tag, name) => { const m = new RegExp(`\\s${name.replace('.', '\\.')}\\s*=\\s*(['"])(.*?)\\1`, 'i').exec(tag); return m ? m[2] : null; };
export function inspect(html) {
  const h = String(html), end = h.search(/<\/head>/i);
  if (end < 0) return null; // no </head>: cannot tell head from body → NOT_TESTED
  const head = h.slice(0, end).replace(/<!--[\s\S]*?-->/g, ''); // a commented-out tag is not applied
  const tags = head.match(/<(?:meta|script)\b[^>]*>/gi) || [];
  const verify = {};
  for (const t of tags) {
    if (!/^<meta/i.test(t)) continue;
    const n = (attr(t, 'name') || '').toLowerCase(), c = attr(t, 'content');
    if (VERIFY.includes(n) && c) (verify[n] ||= []).push(c);
  }
  const loader = tags.filter((t) => /^<script/i.test(t) && attr(t, 'src') === LOADER_URL).map((t) => attr(t, 'data-luin-blog'));
  return { loaderBlogs: loader, verify };
}

export function loaderVersion(res) {
  if (!res || !res.ok) return 'MISSING';
  if (!/javascript/i.test(res.type || '') || /^\s*</.test(res.body)) return 'MISSING'; // Pages serves index.html for unknown paths
  return res.body.includes('leadFromPage') ? 'WITH_NEW_POST_FALLBACK' : 'OLD';
}

async function get(url, fetch) {
  try { const r = await fetch(url, { headers: { 'user-agent': 'luin-hand-steps-watch' }, redirect: 'follow', signal: AbortSignal.timeout(20000) });
    return { ok: r.ok, status: r.status, type: r.headers.get('content-type') || '', body: await r.text() }; }
  catch (e) { return { ok: false, status: 0, error: e.name || 'FETCH_ERROR', body: '' }; }
}

export async function watch({ key, fetch = globalThis.fetch, now = new Date() } = {}) {
  const out = { at: now.toISOString(), loaderFile: loaderVersion(await get(LOADER_URL, fetch)), blogs: {} };
  for (const site of ALLOWED) {
    const blog = BLOGS[site], page = await get(site, fetch), r = { home: page.ok ? 'OK' : `HTTP_${page.status || page.error}` };
    const i = page.ok ? inspect(page.body) : null;
    if (i) {
      r.themeLoader = i.loaderBlogs.includes(blog) ? 'DONE' : 'NOT_SEEN';
      for (const n of VERIFY) r[n] = (i.verify[n] || []).length === 1 ? 'IN_PAGE' : (i.verify[n] || []).length > 1 ? 'DUPLICATE' : 'NOT_SEEN';
      r._ms = i.verify['msvalidate.01'] || [];
    } else { if (page.ok) r.home = 'NO_HEAD'; r.themeLoader = 'NOT_TESTED'; for (const n of VERIFY) r[n] = 'NOT_TESTED'; r._ms = []; }
    if (!key) r.bing = 'NOT_CONFIGURED';
    else {
      try {
        const s = await siteStatus(site, key, { fetch });
        const code = s.metaTag ? /content="([^"]+)"/.exec(s.metaTag)[1] : null;
        if (!s.added) r.bing = 'NOT_ADDED';
        else if (s.verified) r.bing = 'VERIFIED';
        // the only write. Bing reads the page itself, so when our runner cannot (Blogger answers GitHub runners 429,
        // 12/26 first run) we still ask Bing; when we can read it, we ask only if the live tag equals the issued code.
        else if (r.themeLoader === 'NOT_TESTED' || (code && r._ms.length === 1 && r._ms[0] === code)) r.bing = (await bingRun('verify', site, { key, fetch })).state;
        else r.bing = r._ms.length ? 'TAG_MISMATCH' : 'WAITING_FOR_TAG';
      } catch (e) { r.bing = typeof e.code === 'string' ? e.code : (e.name || 'BING_ERROR'); }
    }
    delete r._ms; out.blogs[blog] = r;
  }
  return out;
}

export function summary(o) {
  const L = [`loader.js: ${o.loaderFile}`];
  for (const [b, r] of Object.entries(o.blogs)) L.push(`${b}: 테마 로더 ${r.themeLoader} · 네이버 태그 ${r['naver-site-verification']} · Bing 태그 ${r['msvalidate.01']} · Bing ${r.bing}`);
  return L.join('\n');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const o = await watch({ key: process.env.BING_WEBMASTER_API_KEY });
  const dir = process.argv[2];
  if (dir) { mkdirSync(dir, { recursive: true }); writeFileSync(`${dir}/hand-steps.json`, JSON.stringify(o, null, 2) + '\n'); }
  console.log(summary(o));
  // a run that could not look is not a pass: say so in the run, never write DONE for it
  for (const [b, r] of Object.entries(o.blogs)) if (r.home !== 'OK' || r.bing === 'NOT_CONFIGURED' || /^BING_|Error$/.test(r.bing)) console.log(`::warning title=hand-steps ${b}::home ${r.home} · bing ${r.bing} (NOT_TESTED, 통과 아님)`);
}
