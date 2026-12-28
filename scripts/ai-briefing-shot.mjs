// 공개된 블로그 화면을 실제 크롬으로 열어 확인한다(읽기만). MODE=shot → 글·첫 화면·분야 화면을 휴대폰 크기로 재고 찍는다.
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';
const H = 'https://luin-ai-briefing.blogspot.com';
// Blogger는 자동 접속이 잦으면 429를 준다. 한 번에 두 화면만 열고, 429가 나오면 풀려고 하지 않고 바로 멈춘다.
const pages = (process.env.PAGES || 'front=/p/luin-media.html,post=/2026/12/ai-ai-2.html').split(',').map((x) => [x.slice(0, x.indexOf('=')), x.slice(x.indexOf('=') + 1)]).slice(0, 2);
await mkdir('shots', { recursive: true });
const b = await chromium.launch({ channel: 'chrome' });
for (const [n, width, height, isMobile] of [['m', 390, 844, true]]) {
  const c = await b.newContext({ viewport: { width, height }, isMobile, hasTouch: isMobile, deviceScaleFactor: 1, locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
  for (const [i, [k, u]] of pages.entries()) {
    if (i) await new Promise((r) => setTimeout(r, 60000)); // 연달아 열지 않는다
    const p = await c.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message.slice(0, 80)));
    try {
      const r = await p.goto(H + u, { waitUntil: 'load', timeout: 45000 });
      if (r.status() === 429) { console.log('SHOT', n, k, '429 멈춤'); await b.close(); process.exit(0); }
      await p.waitForTimeout(3000);
      const o = await p.evaluate(() => ({ cls: document.body.className.slice(0, 60), skin: !!document.querySelector('header.top .logo'), sw: document.documentElement.scrollWidth, h1: (document.querySelector('h1') || {}).textContent, st: document.querySelectorAll('.st').length, mid: document.querySelectorAll('.mid>*').length, len: ((document.querySelector('.post-body') || {}).textContent || '').length, broken: [...document.images].filter((i) => i.complete && !i.naturalWidth).map((i) => (i.currentSrc || i.src).slice(0, 160) + ' ' + i.outerHTML.slice(0, 80)), desc: ((document.querySelector('meta[name=description]') || {}).content || '').slice(0, 40), title: document.title }));
      console.log('SHOT', n, k, r.status(), JSON.stringify(o), errs.join(' | '));
      await p.screenshot({ path: `shots/${n}-${k}.jpg`, type: 'jpeg', quality: 70, fullPage: true });
    } catch (e) { console.log('SHOT', n, k, 'ERR', e.message.slice(0, 160)); }
    await p.close();
  }
}
await b.close();
