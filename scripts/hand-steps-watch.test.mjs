import test from 'node:test'; import assert from 'node:assert/strict';
import { inspect, loaderVersion, watch, LOADER_URL } from './hand-steps-watch.mjs';
const theme = (blog, ms) => `<html><head><meta content='x' name='description'/>${ms ? `<meta content='${ms}' name='msvalidate.01'/>` : ''}<!-- LUIN-LOADER --><script async='async' data-luin-blog='${blog}' src='${LOADER_URL}'></script></head><body><meta name='msvalidate.01' content='BODY'/></body></html>`;
test('inspect: reads loader and verify tags only in <head>', () => {
  const i = inspect(theme('motus', 'ABC'));
  assert.deepEqual(i.loaderBlogs, ['motus']); assert.deepEqual(i.verify['msvalidate.01'], ['ABC']);
  assert.deepEqual(inspect('<head></head>').loaderBlogs, []);
  assert.deepEqual(inspect(`<head><!-- <script data-luin-blog='motus' src='${LOADER_URL}'></script><meta name='msvalidate.01' content='C'/> --></head>`), { loaderBlogs: [], verify: {} });
  assert.equal(inspect("<meta name='msvalidate.01' content='BODY'/>"), null);
});
test('loaderVersion: index.html fallback is MISSING, not deployed', () => {
  assert.equal(loaderVersion({ ok: true, type: 'text/html', body: '<!doctype html>' }), 'MISSING');
  assert.equal(loaderVersion({ ok: true, type: 'application/javascript', body: 'function leadFromPage(){}' }), 'WITH_NEW_POST_FALLBACK');
  assert.equal(loaderVersion({ ok: true, type: 'application/javascript', body: '(function(){})()' }), 'OLD');
});
const sites = (pages, bing, calls) => async (url, init) => {
  const u = String(url);
  if (u === LOADER_URL) return new Response('x', { status: 404 });
  if (u.includes('webmaster')) { const m = /json\/(\w+)/.exec(u)[1]; calls.push(m);
    if (m === 'GetUserSites') return new Response(JSON.stringify({ d: Object.entries(bing).map(([Url, v]) => ({ Url, IsVerified: v.verified, AuthenticationCode: v.code })) }));
    if (m === 'VerifySite') { const s = JSON.parse(init.body).siteUrl; if (bing[s].refuse) return new Response('{"d":false}'); bing[s].verified = true; return new Response('{"d":true}'); } }
  return pages[u] != null ? new Response(pages[u], { headers: { 'content-type': 'text/html' } }) : new Response('', { status: 500 });
};
test('watch: verifies on Bing only when the live tag equals the issued code; never writes otherwise', async () => {
  const B = 'https://luin-ai-briefing.blogspot.com/', M = 'https://motusnova.blogspot.com/', S = 'https://spec-insight.blogspot.com/';
  const calls = [], bing = { [B]: { verified: false, code: 'ABC' }, [M]: { verified: false, code: 'MMM' }, [S]: { verified: true, code: 'SSS' } };
  const o = await watch({ key: 'SECRETK', fetch: sites({ [B]: theme('briefing', 'ABC'), [M]: theme('motus', 'WRONG') }, bing, calls) });
  assert.equal(o.blogs.briefing.bing, 'VERIFIED'); assert.equal(o.blogs.briefing.themeLoader, 'DONE');
  assert.equal(o.blogs.motus.bing, 'TAG_MISMATCH'); assert.equal(calls.filter((c) => c === 'VerifySite').length, 1);
  // page unreadable for us → Bing is asked (it reads the page itself); a real verify answer, not our guess
  const c2 = [], b2 = { [S]: { verified: false, code: 'SSS' } };
  const u = await watch({ key: 'K', fetch: sites({}, b2, c2) });
  assert.equal(u.blogs.spec.home, 'HTTP_500'); assert.equal(c2.filter((c) => c === 'VerifySite').length, 1); assert.equal(u.blogs.spec.bing, 'VERIFIED');
  const r3 = await watch({ key: 'K', fetch: sites({}, { [S]: { verified: false, code: 'SSS', refuse: true } }, []) });
  assert.equal(r3.blogs.spec.bing, 'NOT_VERIFIED'); // Bing said no → not verified
  const c4 = []; await watch({ fetch: sites({}, {}, c4) }); assert.equal(c4.length, 0); // no key → no Bing call
  assert.equal(o.blogs.spec.home, 'HTTP_500'); assert.equal(o.blogs.spec.themeLoader, 'NOT_TESTED'); assert.equal(o.blogs.spec.bing, 'VERIFIED');
  assert.equal(o.loaderFile, 'MISSING'); assert.ok(!JSON.stringify(o).includes('SECRETK'));
  const n = await watch({ fetch: sites({ [B]: theme('briefing') }, {}, []) });
  assert.equal(n.blogs.briefing.bing, 'NOT_CONFIGURED'); assert.equal(n.blogs.briefing['msvalidate.01'], 'NOT_SEEN');
});
