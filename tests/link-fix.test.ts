// #196 follow-up (2026-12-24): link-only fix of raw data-endpoint anchors in already published posts.
import test from 'node:test';
import assert from 'node:assert/strict';
import {hangulCount,imageSources,onlyLinkBytesChanged,rawLinkCount,replaceRawSourceLinks} from '../src/operations/link-fix.js';

const A='target="_blank" rel="nofollow noopener noreferrer" style="color:#0759a6;font-weight:700"';
const post=[
  '<article data-product="motus-us-market" data-layout="editorial-article-4q" style="font-family:Arial">',
  '<figure data-section="hero-image"><img src="https://example.org/hero.png" alt="대표 이미지"></figure>',
  '<section data-section="major-index-trend"><p>9월 8일~12월 4일 정규장 종가 · ',
  `<a href="https://query1.finance.yahoo.com/v8/finance/chart/%5EGSPC?period1=1&amp;period2=2&amp;interval=1d" ${A}>Yahoo Finance</a> · `,
  `<a href="https://fred.stlouisfed.org/graph/fredgraph.csv?id=DGS10&amp;cosd=2026-01-28" ${A}>FRED</a></p></section>`,
  '<p>본문 문단은 그대로 둔다. <a href="https://www.yna.co.kr/view/AKR1">연합뉴스</a></p>',
  '<section data-section="category-hubs"><details><summary>출처 6건 보기</summary><ul>',
  `<li style="margin:5px 0"><a href="https://query1.finance.yahoo.com/v8/finance/chart/%5EGSPC?period1=1&amp;period2=2&amp;interval=1d" ${A}>Yahoo Finance S&amp;P 500</a></li>`,
  `<li style="margin:5px 0"><a href="https://query1.finance.yahoo.com/v7/finance/spark?symbols=NVDA,MSFT&amp;range=5d" ${A}>Yahoo Finance 종목 일별 종가</a></li>`,
  `<li style="margin:5px 0"><a href="https://m.stock.naver.com/api/index/KOSPI/price?pageSize=60" ${A}>네이버 증권 코스피 일별 시세</a></li>`,
  `<li style="margin:5px 0"><a href="https://home.treasury.gov/resource-center/data-chart-center/interest-rates/pages/xml?data=daily_treasury_yield_curve&amp;field_tdr_date_value=2026" ${A}>미 재무부 금리</a></li>`,
  `<li style="margin:5px 0"><a href="https://stock.pstatic.net/stock-research/economy/40/x.pdf" ${A}>IBK투자증권 리포트</a></li>`,
  `<li style="margin:5px 0"><a href="https://www.cnbc.com/2026/12/04/a.html" ${A}>CNBC 기사</a></li>`,
  '</ul></details></section></article>',
].join('');

test('raw anchors map to reader pages or become plain text; every other byte is kept', () => {
  const result=replaceRawSourceLinks(post);
  assert.equal(result.ok,true);if(!result.ok)return;
  assert.equal(result.rawBefore,6);assert.equal(result.rawAfter,0);assert.equal(result.mapped,4);assert.equal(result.plain,2);
  assert.equal(rawLinkCount(result.html),0);
  assert.ok(result.html.includes(`<a href="https://finance.yahoo.com/quote/%5EGSPC/history/" ${A}>Yahoo Finance</a>`));
  assert.ok(result.html.includes(`<a href="https://fred.stlouisfed.org/series/DGS10" ${A}>FRED</a>`));
  assert.ok(result.html.includes('<a href="https://home.treasury.gov/resource-center/data-chart-center/interest-rates/TextView?type=daily_treasury_yield_curve&amp;field_tdr_date_value=2026"'));
  assert.ok(result.html.includes('<li data-source-plain="1" style="margin:5px 0">Yahoo Finance 종목 일별 종가</li>'));
  assert.ok(result.html.includes('<li data-source-plain="1" style="margin:5px 0">네이버 증권 코스피 일별 시세</li>'));
  assert.ok(result.html.includes('<a href="https://www.yna.co.kr/view/AKR1">연합뉴스</a>'));
  assert.ok(result.html.includes('x.pdf')&&result.html.includes('cnbc.com/2026/12/04/a.html'));
  assert.equal(hangulCount(result.html),hangulCount(post));
  assert.deepEqual(imageSources(result.html),imageSources(post));
  assert.equal(onlyLinkBytesChanged(post,result),null);
});

test('idempotent: the fixed body is left exactly as is', () => {
  const first=replaceRawSourceLinks(post);assert.equal(first.ok,true);if(!first.ok)return;
  const second=replaceRawSourceLinks(first.html);
  assert.equal(second.ok,true);if(!second.ok)return;
  assert.equal(second.changed,false);assert.equal(second.edits.length,0);assert.equal(second.html,first.html);
});

test('a body without raw links is returned unchanged', () => {
  const clean='<article><p>원문 <a href="https://www.yna.co.kr/x">기사</a></p></article>';
  const result=replaceRawSourceLinks(clean);
  assert.equal(result.ok,true);if(!result.ok)return;assert.equal(result.changed,false);assert.equal(result.html,clean);
});

test('a raw anchor outside a source item with no reader page becomes a plain span', () => {
  const html=`<article><p>자료: <a href="https://api.stock.naver.com/chart/domestic/index/KOSPI" ${A}>네이버 증권</a></p></article>`;
  const result=replaceRawSourceLinks(html);
  assert.equal(result.ok,true);if(!result.ok)return;
  assert.equal(result.html,'<article><p>자료: <span data-source-plain="1">네이버 증권</span></p></article>');
  assert.equal(onlyLinkBytesChanged(html,result),null);
});

test('refuses unexpected structure instead of guessing', () => {
  const raw=`<a href="https://query1.finance.yahoo.com/v1/finance/trending/US?count=20">Yahoo</a>`;
  const cases:Array<[string,RegExp]>=[
    [`<div>${raw}</div>`,/single <article>/],
    [`<article>a</article><article>b</article>`,/single <article>/],
    [`<article><a href="https://x.org/">a</article>`,/unbalanced/],
    [`<article><a href="https://x.org/"><a href="https://y.org/">a</a></a></article>`,/nested/],
    [`<article><a href="https://query1.finance.yahoo.com/v1/finance/trending/US"><b>굵게</b></a></article>`,/holds markup/],
    [`<article><a href='https://query1.finance.yahoo.com/v1/finance/trending/US'>Yahoo</a></article>`,/single-quoted/],
    [`<article><p>https://query1.finance.yahoo.com/v1/finance/trending/US</p></article>`,/outside an anchor href/],
    [`<article><img src="https://query1.finance.yahoo.com/v7/finance/spark?symbols=A"></article>`,/outside an anchor href/],
    [` <article>${raw}</article>`,/whitespace/],
  ];
  for(const [html,reason] of cases){const result=replaceRawSourceLinks(html);assert.equal(result.ok,false,html);if(!result.ok)assert.match(result.reason,reason,html)}
});
