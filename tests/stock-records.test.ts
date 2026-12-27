// Luin DISAGREE 2026-12-02 on PR #152 (MOT-060): Korea stock figures are built from one structured record per stock
// (trade date, exchange, basis, observed time, source). The article, chart caption, title and PDF all read the same
// record; a won price is shown as a close only when it is the KRX regular-session close.
import test from 'node:test';
import assert from 'node:assert/strict';
import {pinKoreaWording} from '../src/publishers/press-article.js';
// 12/27 Korea template variation: these tests check the facts of the first wording (korea-wording.test.ts covers all three).
pinKoreaWording(0);
import {collectKoreaSearchTop,krxRegularClose} from '../src/operations/market-attention.js';
import {composeKoreaDeepSections} from '../src/operations/market-deep-sections.js';
import {koreaPressText,renderKoreaPressArticle} from '../src/publishers/press-article.js';
import {stockRows,buildDailyPdfHtml} from '../src/reports/daily-pdf.js';
import type {KoreaMarketDailyViewModel,StockQuoteRecord} from '../src/intelligence/daily-masters.js';

// Shape of query1.finance.yahoo.com/v8/finance/chart/000660.KS?range=5d&interval=1d read 2026-12-02 21:40 KST (diag run,
// MOT-060 round 4): the 12/1 and 12/2 rows (1,260,000 and 1,291,000) equal the wire closes (Yonhap, Etoday, Wikitree).
// Naver's realtime top-level showed 1,265,000 at 21:22, which is NOT the regular close.
const ts=[1795651200,1795737600,1795996800,1796083200,1796169600];
const hynix=(close:Array<number|null>=[1053000,1110000,1237000,1260000,1291000],tz='Asia/Seoul')=>({chart:{result:[{meta:{exchangeTimezoneName:tz},timestamp:ts,indicators:{quote:[{close}]}}]}});

test('the KRX regular close is the Yahoo daily row of the covered date, with the change from the previous row',()=>{
  assert.deepEqual(krxRegularClose(hynix(),'2026-12-02'),{close:1291000,changePct:2.46});
  assert.deepEqual(krxRegularClose(hynix(),'2026-12-01'),{close:1260000,changePct:1.86},'12/1 matches Newsis +1.86% and Yonhap 1,260,000');
  assert.equal(krxRegularClose(hynix(),'2026-12-03'),null,'no row for the date: not proven');
  assert.equal(krxRegularClose(hynix([1053000,1110000,1237000,1260000,null]),'2026-12-02'),null,'an empty row is not a close');
  assert.equal(krxRegularClose(hynix(undefined,'America/New_York'),'2026-12-02'),null);
  // An empty latest row: the quote price counts only once its time is past 15:30 KST on the covered date (rmt 1796193020 = 12/2 15:30:20 KST).
  const empty=hynix([1053000,1110000,1237000,1260000,null]);(empty.chart.result[0]!.meta as Record<string,unknown>).regularMarketPrice=1291000;
  (empty.chart.result[0]!.meta as Record<string,unknown>).regularMarketTime=1796193020;assert.deepEqual(krxRegularClose(empty,'2026-12-02'),{close:1291000,changePct:2.46});
  (empty.chart.result[0]!.meta as Record<string,unknown>).regularMarketTime=1796189400;assert.equal(krxRegularClose(empty,'2026-12-02'),null,'14:30 KST is not a close');
});

const searchTop={stocks:[{stockName:'삼성전자',itemCode:'005930',stockEndType:'stock'},{stockName:'SK하이닉스',itemCode:'000660',stockEndType:'stock'}]};
test('the collector marks each stock with its basis, time and source, and falls back to the daily row only as at-writing figures',async()=>{
  const fetcher=(async(input:RequestInfo|URL)=>{const url=String(input);
    if(url.includes('searchTop'))return Response.json(searchTop);
    if(url.includes('chart/000660.KS'))return Response.json(hynix());
    if(url.includes('chart/005930'))return Response.json({chart:{result:[]}});
    if(url.includes('/stock/005930/price'))return Response.json([{localTradedAt:'2026-12-02',closePrice:'194,800',fluctuationsRatio:'0.83'}]);
    return new Response('x',{status:404});
  }) as typeof fetch;
  const {stocks,audit}=await collectKoreaSearchTop('2026-12-02',fetcher,6,()=>new Date('2026-12-02T08:10:00Z'));
  assert.deepEqual(stocks.map(s=>[s.name,s.basis,s.exchange,s.close,s.changePct,s.observedAt]),[
    ['삼성전자','INTEGRATED_DAILY','KRX+NXT',194800,0.83,'2026-12-02T17:10:00+09:00'],
    ['SK하이닉스','KRX_REGULAR_CLOSE','KRX',1291000,2.46,'2026-12-02T17:10:00+09:00']]);
  assert.ok(audit.some(a=>a.sourceId==='yahoo:krx-close:005930'&&a.error==='KRX_CLOSE_NOT_PROVEN'));
});

const stock=(rank:number,name:string,code:string,close:number,changePct:number,basis:'KRX_REGULAR_CLOSE'|'INTEGRATED_DAILY')=>({rank,name,code,close,changePct,date:'2026-12-01',url:'https://query1.finance.yahoo.com/v8/finance/chart/'+code+'.KS?range=5d&interval=1d',basis,exchange:basis==='KRX_REGULAR_CLOSE'?'KRX' as const:'KRX+NXT' as const,observedAt:'2026-12-01T17:10:00+09:00'});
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
const rec=(name:string,code:string,price:number,changePct:number,basis:StockQuoteRecord['basis']):StockQuoteRecord=>({name,code,rank:1,tradeDate:'2026-12-01',exchange:basis==='KRX_REGULAR_CLOSE'?'KRX':'KRX+NXT',basis,price,changePct,observedAt:'2026-12-01T17:10:00+09:00',source:{name:'네이버페이 증권',url:'https://query1.finance.yahoo.com/v8/finance/chart/'+code+'.KS?range=5d&interval=1d'}});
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
  assert.match(body,/^넥스트레이드 포함 17시 10분 시세 기준으로 삼성전기가 2\.84%, SK하이닉스가 1\.86% 올랐다\./);
  assert.match(body,/삼성전자\(\+0\.78%\)는 지수 상승률에는 못 미쳤다\./);
  assert.match(body,/현대차\(-0\.71%\)는 내렸다\./);
  assert.doesNotMatch(body,/\((?:\d)/,'every change in parentheses carries a sign');
  assert.doesNotMatch(body,/\d+만[\d천]*원/,'no won price without a KRX close');
  assert.equal(t.stockHead,'삼성전기·SK하이닉스 강세…투자자 관심 4종목 중 3종목 상승');
  // Owner 2026-12-02: the Naver summary key point names the price time too.
  assert.equal(t.keyPoints.at(-1),'검색 1위 삼성전자 +0.78%(넥스트레이드 포함 17시 10분 시세).');
});
test('KRX regular closes are printed with the price, and the caption names the basis',()=>{
  const v=view([rec('SK하이닉스','000660',1260000,1.86,'KRX_REGULAR_CLOSE'),rec('삼성전자','005930',193200,0.78,'KRX_REGULAR_CLOSE')]);
  assert.equal(koreaPressText(v).keyPoints.at(-1),'검색 1위 SK하이닉스 +1.86%(15시 30분 정규장 종가).');
  const body=koreaPressText(v).stockParagraphs.join(' ');
  assert.match(body,/^15시 30분 정규장 마감 기준으로 SK하이닉스가 1\.86% 오른 126만원에 거래를 마쳤다\./);
  assert.match(body,/삼성전자\(\+0\.78%\)는 지수 상승률에는 못 미쳤다\./);
  const html=renderKoreaPressArticle(v).html;
  assert.match(html,/15시 30분 정규장 종가 기준/);
});
test('the PDF table shows a close only for KRX records and never parses closes out of article text',()=>{
  const regular=view([rec('삼성전자','005930',193200,0.78,'KRX_REGULAR_CLOSE'),rec('SK하이닉스','000660',1260000,1.86,'KRX_REGULAR_CLOSE')]);
  assert.deepEqual(stockRows(regular).map(r=>[r.name,r.close,r.change]),[['삼성전자','193,200원',0.78],['SK하이닉스','1,260,000원',1.86]]);
  assert.match(buildDailyPdfHtml(regular,'KOREA_MARKET','s').html,/검색 상위 종목 등락률 \(15시 30분 정규장 종가\)/);
  const writing=view([rec('삼성전자','005930',193100,0.73,'INTEGRATED_DAILY'),rec('현대차','005380',279000,-1.06,'INTEGRATED_DAILY')]);
  writing.deepSections![0]!.paragraphs=[{text:'이 밖의 검색 상위 종목: 삼성전자(1위, 193,100원, +0.73%), 현대차(5위, 279,000원, -1.06%).'}];
  assert.deepEqual(stockRows(writing).map(r=>[r.name,r.close]),[['삼성전자',null],['현대차',null]]);
  const html=buildDailyPdfHtml(writing,'KOREA_MARKET','s').html;
  assert.doesNotMatch(html,/193,100원|279,000원/);
  assert.match(html,/검색 상위 종목 등락률 \(넥스트레이드 포함 17시 10분 시세\)/);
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

test('a mixed day: KRX closes stay in the close table, the rest are listed apart with their time and no price',()=>{
  const v=view([rec('삼성전자','005930',193200,0.78,'KRX_REGULAR_CLOSE'),rec('두산에너빌리티','034020',48650,3.95,'INTEGRATED_DAILY')]);
  const html=buildDailyPdfHtml(v,'KOREA_MARKET','s').html;
  assert.match(html,/검색 상위 종목 등락률 \(종목별 기준은 표 안\)/);assert.match(html,/193,200원/);
  assert.match(html,/두산에너빌리티<\/td><td class=r>-<\/td><td class=r[^>]*>▲ \+3\.95%<\/td><td[^>]*>넥스트레이드 포함 17시 10분 시세<\/td>/);
  assert.doesNotMatch(html,/48,650/);
  assert.doesNotMatch(koreaPressText(v).stockParagraphs.join(' '),/\d+만[\d천]*원/,'the article states no price unless every row is a KRX close');
});

test('12/1 re-collected: proven KRX closes are written with prices, the unproven stock is named apart with its time',()=>{
  const v=view([rec('삼성전기','009150',941000,2.84,'KRX_REGULAR_CLOSE'),rec('SK하이닉스','000660',1260000,1.86,'KRX_REGULAR_CLOSE'),rec('현대차','005380',280000,-0.71,'KRX_REGULAR_CLOSE'),{...rec('삼성SDI','006400',474500,0.85,'INTEGRATED_DAILY'),observedAt:'2026-12-01T17:12:00+09:00'}]);
  const body=koreaPressText(v).stockParagraphs.join(' ');
  assert.match(body,/^15시 30분 정규장 마감 기준으로 삼성전기가 2\.84% 오른 94만1천원, SK하이닉스가 1\.86% 오른 126만원에 거래를 마쳤다\./);
  assert.match(body,/삼성SDI\(\+0\.85%, 넥스트레이드 포함 17시 12분 시세\)는 정규장 종가가 아니다\./);
  assert.doesNotMatch(body,/47만4천500원/);
});

// Luin DISAGREE 2026-12-04 (8fa0128): one KRX close (15:30), two integrated quotes read at 17:10 and 17:12, one without
// a time. The article, its chart caption, the daily report post and the PDF must each keep every row's own time; no
// row borrows another's and the publication time never stands in for a missing one.
test('four rows keep their own basis and time in the article, caption, daily report post and PDF',async()=>{
  const {dailyReportSection}=await import('../src/reports/daily-pdf.js');
  const at=(r:StockQuoteRecord,t:string|undefined):StockQuoteRecord=>{const copy={...r};if(t)copy.observedAt=t;else delete (copy as {observedAt?:string}).observedAt;return copy};
  const v=view([at(rec('SK하이닉스','000660',1260000,1.86,'KRX_REGULAR_CLOSE'),'2026-12-01T21:26:00+09:00'),at(rec('삼성전기','009150',0,2.84,'INTEGRATED_DAILY'),'2026-12-01T17:10:00+09:00'),at(rec('삼성전자','005930',0,0.78,'INTEGRATED_DAILY'),'2026-12-01T17:12:00+09:00'),at(rec('현대차','005380',0,0.3,'INTEGRATED_DAILY'),undefined)]);
  const expect:Record<string,string>={'SK하이닉스':'15시 30분 정규장 종가','삼성전기':'넥스트레이드 포함 17시 10분 시세','삼성전자':'넥스트레이드 포함 17시 12분 시세','현대차':'넥스트레이드 포함 시세, 관측 시각 미확인'};
  // 1) article text + chart caption
  const body=koreaPressText(v).stockParagraphs.join(' '),html=renderKoreaPressArticle(v).html;
  assert.match(body,/삼성전기가 2\.84%\(넥스트레이드 포함 17시 10분 시세\)/);
  assert.match(body,/삼성전자\(\+0\.78%, 넥스트레이드 포함 17시 12분 시세\), /);
  assert.match(body,/현대차\(\+0\.30%, 넥스트레이드 포함 시세, 관측 시각 미확인\)는 지수 상승률에는 못 미쳤다\./);
  assert.match(body,/SK하이닉스가 1\.86%\(15시 30분 정규장 종가\)/);
  for(const [name,label] of Object.entries(expect))assert.ok(html.includes(`${name} ${label}`),`caption ${name}`);
  assert.doesNotMatch(body+html,/넥스트레이드 포함 15시 30분|21시 26분/);
  // 2) daily report post table
  const section=dailyReportSection({key:'k',title:'t',view:v,link:{label:'l',url:'https://motusnova.blogspot.com/2026/12/x.html',meta:'m'}});
  assert.deepEqual(section.table!.headers,['종목','정규장 종가','등락','기준']);
  for(const row of section.table!.rows)assert.equal(row[3],expect[row[0]!],`post ${row[0]}`);
  assert.equal(section.table!.rows.find(row=>row[0]==='삼성전자')![1],'-');
  // 3) PDF
  const pdf=buildDailyPdfHtml(v,'KOREA_MARKET','s').html;
  for(const [name,label] of Object.entries(expect))assert.match(pdf,new RegExp(`${name}</td>[\\s\\S]*?<td[^>]*>${label.replace(/[()]/g,'\\$&')}</td>`),`pdf ${name}`);
  assert.match(pdf,/1,260,000원/);assert.doesNotMatch(pdf,/넥스트레이드 포함 15시 30분/);
});

// MO-62 (12/7): an open 1% or more against the close's direction leads ('상승 출발 후 하락 전환' was the No.2 Naver title).
test('MO-62: an opening gap against the close direction is the lead',()=>{
  const v=k1201();
  // Verified close 5,284.58 (+1.21%) → previous close ≈ 5,221.40; an open at 5,160.00 is 1.18% below it.
  v.deepSections!.push({key:'korea-intraday',title:'장중 흐름',role:'data',paragraphs:[{text:'x'}],intraday:[
    {index:'KOSPI',tradeDate:'2026-12-01',open:5160.00,high:5293.06,low:5150.55,close:5284.58,changePct:1.21,prevChangePct:6.21,source:{name:'n',url:naverIndex}}]});
  assert.equal(koreaPressText(v).paragraphs[0],'개인이 1조3천억원 넘게 판 가운데 코스피가 1.18% 내린 5,160.00에서 출발했지만 상승 마감해 1% 넘게 올랐고, 코스닥은 0.66% 내렸다.');
  // An open outside the day's range, or zero, is never printed (review BLOCKER 12/9).
  for(const open of [0,5100.00]){v.deepSections!.at(-1)!.intraday![0]!.open=open;assert.doesNotMatch(koreaPressText(v).paragraphs[0]!,/출발했지만/)}
  // A gap under 1% keeps the earlier lead rules.
  v.deepSections!.at(-1)!.intraday![0]!.open=5200.00;
  assert.doesNotMatch(koreaPressText(v).paragraphs[0]!,/출발했지만/);
});
