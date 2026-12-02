// Luin DISAGREE 2026-12-02 on PR #152 (MOT-060): Korea stock figures are built from one structured record per stock
// (trade date, exchange, basis, observed time, source). The article, chart caption, title and PDF all read the same
// record; a won price is shown as a close only when it is the KRX regular-session close.
import test from 'node:test';
import assert from 'node:assert/strict';
import {collectKoreaSearchTop,krxRegularClose} from '../src/operations/market-attention.js';
import {composeKoreaDeepSections} from '../src/operations/market-deep-sections.js';
import {koreaPressText,renderKoreaPressArticle} from '../src/publishers/press-article.js';
import {stockRows,buildDailyPdfHtml} from '../src/reports/daily-pdf.js';
import type {KoreaMarketDailyViewModel,StockQuoteRecord} from '../src/intelligence/daily-masters.js';

// Shape of polling.finance.naver.com/api/realtime/domestic/stock/000660 read at 2026-12-02 20:20 KST (diag run, MOT-060):
// the top level is the KRX regular close, overMarketPriceInfo the Nextrade after-market price.
const hynix=(over:Record<string,unknown>={})=>({datas:[{closePriceRaw:'1265000',fluctuationsRatioRaw:'0.40',marketStatus:'CLOSE',localTradedAt:'2026-12-02T20:00:00+09:00',overMarketPriceInfo:{overPrice:'1,266,000'},...over}]});

test('the KRX regular close is taken only after the session closed and only for the covered date',()=>{
  assert.deepEqual(krxRegularClose(hynix(),'2026-12-02'),{close:1265000,changePct:0.4,nxtPrice:1266000});
  assert.equal(krxRegularClose(hynix({marketStatus:'OPEN'}),'2026-12-02'),null,'during the session the quote is not a close');
  assert.equal(krxRegularClose(hynix({localTradedAt:'2026-12-03T08:01:00+09:00'}),'2026-12-02'),null,'next-day pre-market quote is not the covered close');
  assert.equal(krxRegularClose(hynix({fluctuationsRatioRaw:''}),'2026-12-02'),null,'a blank ratio is not 0%');
  assert.equal(krxRegularClose({datas:[]},'2026-12-02'),null);
});

const searchTop={stocks:[{stockName:'삼성전자',itemCode:'005930',stockEndType:'stock'},{stockName:'SK하이닉스',itemCode:'000660',stockEndType:'stock'}]};
test('the collector marks each stock with its basis, time and source, and falls back to the daily row only as at-writing figures',async()=>{
  const fetcher=(async(input:RequestInfo|URL)=>{const url=String(input);
    if(url.includes('searchTop'))return Response.json(searchTop);
    if(url.includes('realtime/domestic/stock/000660'))return Response.json(hynix());
    if(url.includes('realtime/domestic/stock/005930'))return Response.json({datas:[{closePriceRaw:'192000',fluctuationsRatioRaw:'-0.62',marketStatus:'OPEN',localTradedAt:'2026-12-02T14:00:00+09:00'}]});
    if(url.includes('/stock/005930/price'))return Response.json([{localTradedAt:'2026-12-02',closePrice:'192,100',fluctuationsRatio:'-0.57'}]);
    return new Response('x',{status:404});
  }) as typeof fetch;
  const {stocks,audit}=await collectKoreaSearchTop('2026-12-02',fetcher,6,()=>new Date('2026-12-02T08:10:00Z'));
  assert.deepEqual(stocks.map(s=>[s.name,s.basis,s.exchange,s.close,s.changePct,s.observedAt]),[
    ['삼성전자','INTEGRATED_DAILY','KRX+NXT',192100,-0.57,'2026-12-02T17:10:00+09:00'],
    ['SK하이닉스','KRX_REGULAR_CLOSE','KRX',1265000,0.4,'2026-12-02T17:10:00+09:00']]);
  assert.equal(stocks[1]!.nxtPrice,1266000,'the NXT price is kept for audit, never printed as the close');
  assert.ok(audit.some(a=>a.sourceId==='naver:krx-close:005930'&&a.error==='KRX_CLOSE_NOT_PROVEN'));
});

const stock=(rank:number,name:string,code:string,close:number,changePct:number,basis:'KRX_REGULAR_CLOSE'|'INTEGRATED_DAILY')=>({rank,name,code,close,changePct,date:'2026-12-01',url:'https://polling.finance.naver.com/api/realtime/domestic/stock/'+code,basis,exchange:basis==='KRX_REGULAR_CLOSE'?'KRX' as const:'KRX+NXT' as const,observedAt:'2026-12-01T17:10:00+09:00'});
test('the deep section carries the records and prints a won price only for a KRX close',()=>{
  const krx=composeKoreaDeepSections({bundle:null,searchTop:[stock(1,'삼성전자','005930',193200,0.78,'KRX_REGULAR_CLOSE'),stock(2,'SK하이닉스','000660',1260000,1.86,'KRX_REGULAR_CLOSE')],kospiChangePct:1.21});
  const section=krx.sections.find(s=>s.key==='korea-stocks')!;
  assert.deepEqual(section.records!.map(r=>[r.name,r.basis,r.price,r.changePct,r.tradeDate,r.exchange]),[['삼성전자','KRX_REGULAR_CLOSE',193200,0.78,'2026-12-01','KRX'],['SK하이닉스','KRX_REGULAR_CLOSE',1260000,1.86,'2026-12-01','KRX']]);
  assert.match(section.paragraphs.map(p=>p.text).join(' '),/삼성전자 193,200원\(\+0\.78%\)/);
  const nxt=composeKoreaDeepSections({bundle:null,searchTop:[stock(1,'삼성전자','005930',193100,0.73,'INTEGRATED_DAILY'),stock(2,'현대차','005380',279000,-1.06,'INTEGRATED_DAILY')],kospiChangePct:1.21});
  const text=nxt.sections.find(s=>s.key==='korea-stocks')!.paragraphs.map(p=>p.text).join(' ');
  assert.doesNotMatch(text,/193,100원|279,000원/,'an after-hours-moved daily row is never printed as a won close');
  assert.match(text,/기사 작성 시점 등락률은 삼성전자\(\+0\.73%\), 현대차\(-1\.06%\)/);
});

const src={label:'네이버',url:'https://m.stock.naver.com/api/index/KOSPI/trend'};
const rec=(name:string,code:string,price:number,changePct:number,basis:StockQuoteRecord['basis']):StockQuoteRecord=>({name,code,rank:1,tradeDate:'2026-12-01',exchange:basis==='KRX_REGULAR_CLOSE'?'KRX':'KRX+NXT',basis,price,changePct,observedAt:'2026-12-01T17:10:00+09:00',source:{name:'네이버페이 증권',url:'https://polling.finance.naver.com/api/realtime/domestic/stock/'+code}});
function view(records:StockQuoteRecord[]):KoreaMarketDailyViewModel {
  return {publicationId:'t',issueDate:'2026-12-01',issueNumber:1,sessionDate:'2026-12-01',edition:'SAME_DAY_CLOSE',title:'t',subtitle:'',category:'KOREA_MARKET',canonicalLabel:'korea-market',displayLabel:'국내증시',marketSummary:'',
    indexMetrics:[{factId:'i',group:'INDEX',label:'KOSPI',displayValue:'5,284.58',direction:'UP',source:src}],fxAndSupporting:[],investorFlows:[],sectors:[],movers:[],research:[],marketCommentary:[],checkpoints:[],sources:[],
    narrative:{facts:['코스피는 5,284.58로 마감해 전 거래일보다 1.21% 상승했다.'],analysis:[]},
    deepSections:[{key:'korea-stocks',title:'검색 상위',role:'data',bars:records.map(r=>({label:r.name,value:r.changePct})),records,paragraphs:[]}]} as never as KoreaMarketDailyViewModel;
}
test('a mixed up/down day keeps every sign and gives each group its own verb (현대차 lost its minus sign)',()=>{
  // 12/1 regular-session changes as reported by Newsis (Luin's reference); basis here is at-writing so no price is printed.
  const t=koreaPressText(view([rec('삼성전자','005930',0,0.78,'INTEGRATED_DAILY'),rec('SK하이닉스','000660',0,1.86,'INTEGRATED_DAILY'),rec('삼성전기','009150',0,2.84,'INTEGRATED_DAILY'),rec('현대차','005380',0,-0.71,'INTEGRATED_DAILY')]));
  const body=t.stockParagraphs.join(' ');
  assert.match(body,/^넥스트레이드 시간외 거래를 포함한 17시 10분 시세 기준으로 삼성전기가 2\.84%, SK하이닉스가 1\.86% 올랐다\./);
  assert.match(body,/삼성전자\(\+0\.78%\)는 지수 상승률에는 못 미쳤다\./);
  assert.match(body,/현대차\(-0\.71%\)는 내렸다\./);
  assert.doesNotMatch(body,/\((?:\d)/,'every change in parentheses carries a sign');
  assert.doesNotMatch(body,/\d+만[\d천]*원/,'no won price without a KRX close');
  assert.equal(t.stockHead,'삼성전기·SK하이닉스 강세…검색 상위 4종목 중 3종목 상승');
});
test('KRX regular closes are printed with the price, and the caption names the basis',()=>{
  const v=view([rec('SK하이닉스','000660',1260000,1.86,'KRX_REGULAR_CLOSE'),rec('삼성전자','005930',193200,0.78,'KRX_REGULAR_CLOSE')]);
  const body=koreaPressText(v).stockParagraphs.join(' ');
  assert.match(body,/^정규장에서 SK하이닉스가 1\.86% 오른 126만원에 거래를 마쳤다\./);
  assert.match(body,/삼성전자\(\+0\.78%\)는 지수 상승률에는 못 미쳤다\./);
  const html=renderKoreaPressArticle(v).html;
  assert.match(html,/한국거래소 정규장 종가 기준/);
});
test('the PDF table shows a close only for KRX records and never parses closes out of article text',()=>{
  const regular=view([rec('삼성전자','005930',193200,0.78,'KRX_REGULAR_CLOSE'),rec('SK하이닉스','000660',1260000,1.86,'KRX_REGULAR_CLOSE')]);
  assert.deepEqual(stockRows(regular).map(r=>[r.name,r.close,r.change]),[['삼성전자','193,200원',0.78],['SK하이닉스','1,260,000원',1.86]]);
  assert.match(buildDailyPdfHtml(regular,'KOREA_MARKET','s').html,/주요 종목 동향 \(한국거래소 정규장 종가\)/);
  const writing=view([rec('삼성전자','005930',193100,0.73,'INTEGRATED_DAILY'),rec('현대차','005380',279000,-1.06,'INTEGRATED_DAILY')]);
  writing.deepSections![0]!.paragraphs=[{text:'이 밖의 검색 상위 종목: 삼성전자(1위, 193,100원, +0.73%), 현대차(5위, 279,000원, -1.06%).'}];
  assert.deepEqual(stockRows(writing).map(r=>[r.name,r.close]),[['삼성전자',null],['현대차',null]]);
  const html=buildDailyPdfHtml(writing,'KOREA_MARKET','s').html;
  assert.doesNotMatch(html,/193,100원|279,000원/);
  assert.match(html,/검색 상위 종목 등락률 \(17시 10분 시세, 넥스트레이드 포함\)/);
});

// The 12/1 close article as published (ops-data data/operations/2026-12-02/korea/published-unit.json viewModel) plus the
// Naver index rows for 12/1 read on 2026-12-02 21:17 KST (KOSPI 5,275.40/5,393.06/5,220.55/5,284.58; KOSDAQ prev +3.89%).
import {readFileSync} from 'node:fs';
const k1201=():KoreaMarketDailyViewModel=>JSON.parse(readFileSync(new URL('../../tests/fixtures/korea-20261201-view.json',import.meta.url),'utf8'));
const naverIndex='https://m.stock.naver.com/api/index/KOSPI/price?pageSize=3&page=1';
test('12/1: the lead says the index gave back its intraday gain and KOSDAQ turned down (Luin MINOR)',()=>{
  const v=k1201();
  v.deepSections!.push({key:'korea-intraday',title:'장중 흐름',role:'data',paragraphs:[{text:'x'}],intraday:[
    {index:'KOSPI',tradeDate:'2026-12-01',open:5275.40,high:5393.06,low:5220.55,close:5284.58,changePct:1.21,prevChangePct:6.21,source:{name:'n',url:naverIndex}},
    {index:'KOSDAQ',tradeDate:'2026-12-01',open:736.12,high:747.55,low:730.91,close:731.72,changePct:-0.66,prevChangePct:3.89,source:{name:'n',url:naverIndex}}]});
  const t=koreaPressText(v);
  assert.equal(t.paragraphs[0],'개인이 1조3천억원 넘게 판 가운데 코스피가 나흘째 올랐지만 장중 5,393.06에서 5,284.58로 밀렸고, 코스닥은 하락 전환했다.');
  const html=renderKoreaPressArticle(v).html;
  assert.match(html,/data-section="korea-flows-figure"/);assert.doesNotMatch(html,/data-section="korea-stocks-figure"/,'one chart only');
  assert.match(html,/유가증권시장 투자자별 순매수/);assert.match(html,/9,522/);
  // An intraday row whose close is not the verified close is ignored.
  v.deepSections!.at(-1)!.intraday![0]!.close=5284.00;
  assert.match(koreaPressText(v).paragraphs[0]!,/1% 넘게 올라 5,280선에서 장을 마쳤다\.$/);
});
