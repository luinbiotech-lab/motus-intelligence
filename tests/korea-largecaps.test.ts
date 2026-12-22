// 12/22 length review (coordinator: 국내 글 556자 → 2,000자 수준): the large caps' KRX regular closes, as facts.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {collectKoreaLargeCaps,KOREA_LARGE_CAPS} from '../src/operations/market-attention.js';
import {KOREA_LARGE_CAPS as WEEKLY_CAPS} from '../src/operations/weekly-review.js';
import {koreaPressText,largeCaps,renderKoreaPressArticle} from '../src/publishers/press-article.js';
import type {KoreaMarketDailyViewModel,StockQuoteRecord} from '../src/intelligence/daily-masters.js';

const base=JSON.parse(readFileSync(new URL('../../tests/fixtures/korea-view-20261222-close.json',import.meta.url),'utf8')) as KoreaMarketDailyViewModel;
const rec=(name:string,changePct:number,price=100000,basis:StockQuoteRecord['basis']='KRX_REGULAR_CLOSE'):StockQuoteRecord=>({name,code:'000000',rank:1,tradeDate:'2026-12-22',exchange:'KRX',basis,price,changePct,observedAt:'2026-12-22T17:12:00+09:00',source:{name:'야후 파이낸스 일별 종가(한국거래소 정규장)',url:'https://query1.finance.yahoo.com/v8/finance/chart/005930.KS?range=5d&interval=1d'}});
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
  assert.ok(html.includes('주요 대형주 3종목 중 3종목 하락'));
});
