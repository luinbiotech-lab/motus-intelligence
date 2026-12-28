// 공개된 블로그 화면을 실제 크롬으로 열어 확인한다(읽기만). MODE=shot → 글·첫 화면·분야 화면을 휴대폰·PC 크기로 재고 찍는다.
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';
const H = 'https://luin-ai-briefing.blogspot.com';
const list = await fetch(H + '/feeds/posts/default?alt=json&max-results=150').then((r) => r.json()).then((j) => (j.feed.entry || []).map((e) => new URL(e.link.find((l) => l.rel === 'alternate').href).pathname)).catch((e) => { console.log('FEED_FAIL', e.message); return ['/2026/12/ai-ai-2.html']; });
const pages = [['root', '/'], ['front', '/p/luin-media.html'], ['label', '/p/luin-media.html?l=' + encodeURIComponent('AI 인터뷰')], ...list.map((p, i) => ['post' + i, p])];
await mkdir('shots', { recursive: true });
const b = await chromium.launch({ channel: 'chrome' });
for (const [n, width, height, isMobile] of [['m', 390, 844, true], ['pc', 1280, 900, false]]) {
  const c = await b.newContext({ viewport: { width, height }, isMobile, hasTouch: isMobile, deviceScaleFactor: 1, locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
  for (const [k, u] of pages) {
    const p = await c.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message.slice(0, 80)));
    try {
      const r = await p.goto(H + u, { waitUntil: 'load', timeout: 45000 }); await p.waitForTimeout(3000);
      const o = await p.evaluate(() => ({ cls: document.body.className.slice(0, 60), skin: !!document.querySelector('header.top .logo'), sw: document.documentElement.scrollWidth, h1: (document.querySelector('h1') || {}).textContent, st: document.querySelectorAll('.st').length, mid: document.querySelectorAll('.mid>*').length, len: ((document.querySelector('.post-body') || {}).textContent || '').length, broken: [...document.images].filter((i) => i.complete && !i.naturalWidth).length, desc: ((document.querySelector('meta[name=description]') || {}).content || '').slice(0, 40), title: document.title }));
      console.log('SHOT', n, k, r.status(), JSON.stringify(o), errs.join(' | '));
      if (!/^post([2-9]|\d\d)$/.test(k)) await p.screenshot({ path: `shots/${n}-${k}.jpg`, type: 'jpeg', quality: 70, fullPage: true });
    } catch (e) { console.log('SHOT', n, k, 'ERR', e.message.slice(0, 160)); }
    await p.close();
  }
}
await b.close();
