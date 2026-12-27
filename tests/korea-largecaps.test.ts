// 12/22 length review (coordinator: 국내 글 556자 → 2,000자 수준): the large caps' KRX regular closes, as facts.
import test from 'node:test';
import assert from 'node:assert/strict';
import {expandSourceGroup,pinKoreaWording} from '../src/publishers/press-article.js';
// 12/27 Korea template variation: these tests check the facts of the first wording (korea-wording.test.ts covers all three).
pinKoreaWording(0);
import {readFileSync} from 'node:fs';
import {collectKoreaLargeCaps,KOREA_LARGE_CAPS} from '../src/operations/market-attention.js';
import {KOREA_LARGE_CAPS as WEEKLY_CAPS} from '../src/operations/weekly-review.js';
import {koreaPressText,largeCaps,renderKoreaPressArticle} from '../src/publishers/press-article.js';
import type {KoreaMarketDailyViewModel,StockQuoteRecord} from '../src/intelligence/daily-masters.js';

const base=JSON.parse(readFileSync(new URL('../../tests/fixtures/korea-view-20261222-close.json',import.meta.url),'utf8')) as KoreaMarketDailyViewModel;
const rec=(name:string,changePct:number,price=100000,basis:StockQuoteRecord['basis']='KRX_REGULAR_CLOSE'):StockQuoteRecord=>({name,code:'000000',rank:1,tradeDate:'2026-12-22',exchange:'KRX',basis,price,changePct,observedAt:'2026-12-22T17:12:00+09:00',source:{name:'야후 파이낸스 일별 종가(한국거래소 정규장)',url:'https://query1.finance.yahoo.com/v8/finance/chart/000270.KS?range=5d&interval=1d'}});
const withCaps=(records:StockQuoteRecord[])=>({...base,deepSections:[...(base.deepSections??[]),{key:'korea-largecaps',title:'주요 대형주',placement:'early',role:'data',records,paragraphs:[]}]}) as KoreaMarketDailyViewModel;
const day=(date:string)=>Date.parse(`${date}T00:00:00Z`)/1000;
const yahoo=(rows:Array<[string,number|null]>,tz='Asia/Seoul')=>({chart:{result:[{meta:{exchangeTimezoneName:tz},timestamp:rows.map(([d])=>day(d)),indicators:{quote:[{close:rows.map(([,c])=>c)}]}}]}});

test('the weekly list and the daily list are the same constant',()=>{assert.equal(WEEKLY_CAPS,KOREA_LARGE_CAPS)});

test('collector keeps only a proven session close and records the rest as FAILED',async()=>{
  const fetcher=(async(url:string)=>{
    if(url.includes('005930.KS'))return new Response(JSON.stringify(yahoo([['2026-12-19',200000],['2026-12-22',190000]])));
    if(url.includes('000660.KS'))return new Response(JSON.stringify(yahoo([['2026-12-19',600000]])));
    if(url.includes('373220.KS'))return new Response('x',{status:429});
    return new Response(JSON.stringify(yahoo([['2026-12-19',100],['2026-12-22',101]],'America/New_York')));
  }) as unknown as typeof fetch;
  const {stocks,audit}=await collectKoreaLargeCaps('2026-12-22',fetcher,()=>new Date('2026-12-22T08:12:00Z'));
  assert.deepEqual(stocks.map(s=>[s.name,s.close,s.changePct,s.basis]),[['삼성전자',190000,-5,'KRX_REGULAR_CLOSE']]);
  assert.equal(audit.length,Object.keys(KOREA_LARGE_CAPS).length);
  assert.deepEqual(audit.filter(a=>a.status==='FAILED').map(a=>a.error).slice(0,2),['KRX_CLOSE_NOT_PROVEN','ATTENTION_HTTP_429']);
});

test('down day: count, biggest decliner with price, then groups against the index',()=>{
  const caps=largeCaps(withCaps([rec('기아',-1.1,99800),rec('KB금융',0.5),rec('셀트리온',-3.4,170500),rec('NAVER',-2.5),rec('기아차우',0)]),new Set(),-2.21)!;
  assert.equal(caps.head,'주요 대형주 5종목 중 3종목 하락');
  assert.equal(caps.text,'주요 대형주 5종목은 1종목이 오르고 3종목이 내렸다(보합 1종목). 가장 많이 내린 종목은 셀트리온으로 3.40% 내린 17만500원에 마감했다. NAVER(-2.50%)도 지수보다 많이 내렸다. 기아(-1.10%)는 지수보다 덜 내렸다. 기아차우(0.00%)는 보합으로 마쳤다. KB금융(+0.50%)은 지수와 반대로 올랐다.');
});

test('up day and stocks already shown in the search-top paragraph are left out',()=>{
  const caps=largeCaps(withCaps([rec('삼성전자',4.2),rec('SK하이닉스',1.8,612000),rec('현대차',3.1,314000),rec('기아',0.9)]),new Set(['삼성전자']),1.5)!;
  assert.equal(caps.text,'검색 상위 종목 밖의 주요 대형주 3종목은 모두 올랐다. 가장 많이 오른 종목은 현대차로 3.10% 오른 31만4천원에 마감했다. SK하이닉스(+1.80%)도 지수보다 많이 올랐다. 기아(+0.90%)는 지수 상승률에는 못 미쳤다.');
});

test('fewer than three, a non-KRX basis, or no index change: nothing',()=>{
  assert.equal(largeCaps(withCaps([rec('기아',1),rec('NAVER',2)]),new Set(),1),null);
  assert.equal(largeCaps(withCaps([rec('기아',1),rec('NAVER',2),rec('셀트리온',3,1,'INTEGRATED_DAILY')]),new Set(),1),null);
  assert.equal(largeCaps(withCaps([rec('기아',1),rec('NAVER',2),rec('셀트리온',3)]),new Set(),null),null);
  assert.equal(koreaPressText(base).capParagraph,null);
});

test('the article prints the section after the search-top stocks and before FX',()=>{
  const html=renderKoreaPressArticle(withCaps([rec('기아',-1.1),rec('셀트리온',-3.4),rec('NAVER',-2.5)])).html;
  const at=html.indexOf('data-section="korea-largecaps"');
  assert.ok(at>0,'section missing');
  assert.ok(html.indexOf('data-section="korea-stocks"')<at&&at<html.indexOf('data-section="korea-fx"'));
  assert.ok(html.includes('주요 대형주 3종목 모두 하락'));
  // 12/27: the Yahoo regular-close entries share one line; the line expands back to the exact label.
  const lines=[...html.matchAll(/<li\b[^>]*data-source-group="1"[^>]*>([^<]*)<\/li>/g)].flatMap(m=>expandSourceGroup(m[1]!)??[]);
  assert.ok(html.includes('야후 파이낸스 주요 대형주 일별 종가(한국거래소 정규장)')||lines.includes('야후 파이낸스 주요 대형주 일별 종가(한국거래소 정규장)'),'source line missing');
});

test('review 50b91e1: flat index, a move equal to the index, all flat, and the tally without zero counts',()=>{
  const flatIdx=largeCaps(withCaps([rec('기아',1.2),rec('NAVER',-0.8),rec('셀트리온',0)]),new Set(),0)!;
  assert.equal(flatIdx.text,'주요 대형주 3종목은 1종목이 오르고 1종목이 내렸다(보합 1종목). 기아(+1.20%)는 올랐다. NAVER(-0.80%)는 내렸다.');
  assert.equal(flatIdx.head,'주요 대형주 3종목 혼조');
  const eq=largeCaps(withCaps([rec('기아',-3.0,90000),rec('NAVER',-2.21),rec('셀트리온',-1)]),new Set(),-2.21)!;
  assert.ok(eq.text.includes('NAVER(-2.21%)는 지수와 같은 폭으로 내렸다.'),eq.text);
  assert.ok(eq.text.includes('셀트리온(-1.00%)은 지수보다 덜 내렸다.'),eq.text);
  const allFlat=largeCaps(withCaps([rec('기아',0),rec('NAVER',0),rec('셀트리온',0)]),new Set(),1)!;
  assert.equal(allFlat.head,'주요 대형주 3종목 모두 보합');
  assert.ok(allFlat.text.startsWith('주요 대형주 3종목은 모두 보합으로 마쳤다.'),allFlat.text);
  const noUp=largeCaps(withCaps([rec('기아',0),rec('NAVER',-1),rec('셀트리온',-2)]),new Set(),-1.5)!;
  assert.ok(noUp.text.startsWith('주요 대형주 3종목은 2종목이 내렸다(보합 1종목).'),noUp.text);
});

test('review 50b91e1: no paragraph, no source line',()=>{
  const html=renderKoreaPressArticle(withCaps([rec('기아',-1.1),rec('셀트리온',-3.4)])).html;
  assert.ok(!html.includes('korea-largecaps')&&!html.includes('주요 대형주 일별 종가'));
});

test('review 50b91e1: two 429s in a row stop the large-cap requests',async()=>{
  let calls=0;
  const fetcher=(async()=>{calls++;return new Response('x',{status:429})}) as unknown as typeof fetch;
  const {stocks,audit}=await collectKoreaLargeCaps('2026-12-22',fetcher);
  assert.equal(calls,2);assert.equal(stocks.length,0);
  assert.equal(audit.filter(a=>a.error==='SKIPPED_AFTER_429_OR_TIMEOUT').length,Object.keys(KOREA_LARGE_CAPS).length-2);
});

test('review 54cf786: no repeated list, rounded signs, timeouts stop the loop',async()=>{
  const allDown=largeCaps(withCaps([rec('기아',-1),rec('NAVER',-2),rec('셀트리온',-0.5)]),new Set(),0)!;
  assert.equal(allDown.text,'주요 대형주 3종목은 모두 내렸다. NAVER(-2.00%), 기아(-1.00%), 셀트리온(-0.50%) 순으로 많이 내렸다.');
  const allFlat=largeCaps(withCaps([rec('기아',0),rec('NAVER',0.004),rec('셀트리온',0)]),new Set(),1.2)!;
  assert.equal(allFlat.text,'주요 대형주 3종목은 모두 보합으로 마쳤다.');
  const tiny=largeCaps(withCaps([rec('기아',0.004),rec('NAVER',2),rec('셀트리온',-1)]),new Set(),1)!;
  assert.ok(tiny.text.includes('기아(0.00%)는 보합으로 마쳤다.'),tiny.text);
  let calls=0;
  const fetcher=(async()=>{calls++;const e=new Error('The operation was aborted due to timeout');e.name='TimeoutError';throw e}) as unknown as typeof fetch;
  await collectKoreaLargeCaps('2026-12-22',fetcher);
  assert.equal(calls,2);
});

test('a flat previous KOSDAQ session is not called a reversal in the lead',async()=>{
  const {koreaPressText}=await import('../src/publishers/press-article.js');
  const {readFileSync}=await import('node:fs');
  const view=JSON.parse(readFileSync(new URL('../../tests/fixtures/korea-view-20261215.json',import.meta.url),'utf8'));
  view.deepSections=view.deepSections.map((s:any)=>s.key==='korea-intraday'?{...s,intraday:s.intraday.map((r:any)=>r.index==='KOSDAQ'?{...r,prevChangePct:0}:r)}:s);
  assert.ok(!koreaPressText(view).paragraphs[0]!.includes('전환했다'),koreaPressText(view).paragraphs[0]);
});
