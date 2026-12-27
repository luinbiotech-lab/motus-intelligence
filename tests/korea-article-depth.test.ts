// 12/24 depth review (owner: '이걸 분석이라고 할 수 있어?', 1,322 Korean characters vs ~3,300 in the top '코스피 마감' posts):
// facts every unit already carried but the press layout dropped. Fixtures are the published 12/24 and 12/11 evening units
// (ops-data 2026-12-28/korea and 2026-12-14/korea). Expected figures were checked against the previous units' closes
// (12/23 KOSPI 5,223.44 / KOSDAQ 740.53; 12/10 KOSPI 5,351.09 / KOSDAQ 733.78).
import test from 'node:test';
import assert from 'node:assert/strict';
import {pinKoreaWording} from '../src/publishers/press-article.js';
// 12/27 Korea template variation: these tests check the facts of the first wording (korea-wording.test.ts covers all three).
pinKoreaWording(0);
import {readFileSync} from 'node:fs';
import {closeInRange,flowCompare,koreaPressText,openGap,openToClose,renderKoreaPressArticle,reportParagraph,reportWhen,sessionRow} from '../src/publishers/press-article.js';
import {collectKoreaIndexSessions} from '../src/operations/market-attention.js';
import {aiTonePhrasesIn} from '../src/quality/ai-tone.js';
import type {ArticleDeepSection,KoreaMarketDailyViewModel} from '../src/intelligence/daily-masters.js';

const load=(name:string)=>JSON.parse(readFileSync(new URL(`../../tests/fixtures/${name}.json`,import.meta.url),'utf8')) as KoreaMarketDailyViewModel;
const d1224=load('korea-view-20261224-close'),d1211=load('korea-view-20261211-close');
const clone=(v:KoreaMarketDailyViewModel)=>JSON.parse(JSON.stringify(v)) as KoreaMarketDailyViewModel;
const intraday=(v:KoreaMarketDailyViewModel)=>v.deepSections!.find(s=>s.key==='korea-intraday')!.intraday!;
const kospiRow=(v:KoreaMarketDailyViewModel)=>intraday(v).find(r=>r.index==='KOSPI')!;

test('12/24: open-to-close paragraph, head and OHLC table from korea-intraday',()=>{
  const t=koreaPressText(d1224);
  assert.equal(t.sessionHead,'코스피 1.3% 상승 출발…0.44% 상승 마감');
  assert.equal(t.sessionParagraph,'코스피는 1.3% 오른 5,293.32에서 출발했지만 상승 폭을 줄여 시가보다 46.89포인트 낮은 5,246.43에 마감했다. 종가는 장중 고점보다 51.17포인트(0.97%) 낮고, 저점보다 15.95포인트(0.30%) 높다. 고점과 저점의 차이는 67.12포인트였다. 코스닥은 0.8% 오른 746.56에서 출발했지만 하락으로 돌아서 시가보다 9.33포인트 낮은 737.23에 마감했다.');
  // Against the 12/23 closes: 5,293.32/5,223.44 = +1.34%, 746.56/740.53 = +0.81%.
  assert.ok(Math.abs((5293.32/5223.44-1)*100-1.3)<0.05&&Math.abs((746.56/740.53-1)*100-0.8)<0.05);
  const html=renderKoreaPressArticle(d1224).html,at=html.indexOf('data-section="korea-session"');
  assert.ok(at>html.indexOf('data-section="korea-flows-figure"')&&at<html.indexOf('data-section="korea-stocks"'));
  for(const v of ['5,293.32','5,297.60','5,230.48','746.56','748.84','733.91'])assert.ok(html.slice(at,html.indexOf('</section>',at)).includes(`>${v}<`),v);
  assert.ok(html.includes('12월 24일 정규장 기준. 자료: 네이버페이 증권 코스피·코스닥 일별 시세'));
  assert.deepEqual(aiTonePhrasesIn(html),[]);
});

test('12/11: a previous-close band across a rounding step is "넘게"; a close 0.24 points off the low is not "같다"',()=>{
  const t=koreaPressText(d1211);
  assert.equal(t.sessionHead,'코스피 3.9% 넘게 하락 출발…5.36% 하락 마감');
  assert.ok(t.sessionParagraph!.startsWith('코스피는 3.9% 넘게 내린 5,139.76에서 출발한 뒤 낙폭을 키워 시가보다 75.44포인트 낮은 5,064.32에 마감했다.'));
  assert.ok(t.sessionParagraph!.includes('저점보다 0.24포인트 높다.')&&!t.sessionParagraph!.includes('저점과 같다'));
  // Actual gap from the 12/10 close: 5,139.76/5,351.09 = -3.949%.
  assert.ok((1-5139.76/5351.09)*100>3.9);
});

test('openGap: a collected previous close gives two decimals; one that does not match the change is ignored',()=>{
  const row={...kospiRow(d1224)};
  assert.deepEqual(openGap({...row,prevClose:5223.44}),{text:'1.34%',up:true});
  assert.deepEqual(openGap({...row,prevClose:5100}),{text:'1.3%',up:true});
  assert.equal(openGap({...row,open:5223.45}),null,'an open within the previous-close band has no sign');
});

test('openToClose covers every direction pair without claiming an order of high and low',()=>{
  const base={index:'KOSPI' as const,tradeDate:'2026-12-24',high:110,low:90,prevChangePct:null,source:{name:'n',url:'u'}};
  assert.equal(openToClose('코스피',{...base,open:99,close:101,changePct:1}),'코스피는 1.00% 내린 99.00에서 출발했지만 상승으로 돌아서 시가보다 2.00포인트 높은 101.00에 마감했다.');
  assert.equal(openToClose('코스피',{...base,open:102,close:103,changePct:3}),'코스피는 2.00% 오른 102.00에서 출발한 뒤 상승 폭을 키워 시가보다 1.00포인트 높은 103.00에 마감했다.');
  assert.equal(openToClose('코스닥',{...base,open:104,close:103,changePct:3}),'코스닥은 4.0% 오른 104.00에서 출발했지만 상승 폭을 줄여 시가보다 1.00포인트 낮은 103.00에 마감했다.');
  assert.equal(openToClose('코스피',{...base,open:101,close:97,changePct:-3}),'코스피는 1.0% 오른 101.00에서 출발했지만 하락으로 돌아서 시가보다 4.00포인트 낮은 97.00에 마감했다.');
  assert.equal(openToClose('코스피',{...base,open:100,close:100,changePct:0}),null);
  assert.equal(closeInRange({...base,open:100,close:110,changePct:1}),'종가는 장중 고점과 같고, 저점보다 20.00포인트(22.22%) 높다.');
});

test('fail closed: another trade date, another close, or an open outside the range prints no session section',()=>{
  for(const patch of [{tradeDate:'2026-12-23'},{close:5246.00},{open:5300}]){
    const v=clone(d1224);Object.assign(kospiRow(v),patch);
    const t=koreaPressText(v);
    assert.ok(!/5,293\.32에서 출발/.test(t.sessionParagraph??''),JSON.stringify(patch));
  }
  const none=clone(d1224);none.deepSections=none.deepSections!.filter(s=>s.key!=='korea-intraday');
  const t=koreaPressText(none);assert.equal(t.sessionHead,null);assert.equal(t.sessionParagraph,null);
  assert.ok(!renderKoreaPressArticle(none).html.includes('korea-session'));
  assert.equal(sessionRow(d1224,'KOSPI','5,246.43')?.open,5293.32);assert.equal(sessionRow(d1224,'KOSPI',null),null);
});

test('12/24: the two markets\' flows compared, and nothing without all three KOSDAQ investors',()=>{
  const t=koreaPressText(d1224);
  assert.equal(t.paragraphs[3],'세 투자 주체 모두 두 시장에서 매매 방향이 엇갈렸다. 개인과 외국인은 유가증권시장에서 순매도, 코스닥시장에서 순매수했고, 기관은 유가증권시장에서 순매수, 코스닥시장에서 순매도했다. 두 시장을 합치면(잠정치 기준) 기관이 1조4천911억원어치를 순매수했고, 개인과 외국인이 각각 1조1천197억원, 3천760억원어치를 순매도했다.');
  // -11,794+597 = -11,197; -4,102+342 = -3,760; 15,420-509 = 14,911.
  assert.equal(flowCompare([{actor:'개인',eok:-100},{actor:'외국인',eok:50},{actor:'기관',eok:50}],[{actor:'개인',eok:-10},{actor:'외국인',eok:-20},{actor:'기관',eok:30}]),'외국인은 유가증권시장에서 순매수, 코스닥시장에서 순매도했다. 두 시장을 합치면(잠정치 기준) 기관과 외국인이 각각 80억원, 30억원어치를 순매수했고, 개인이 110억원어치를 순매도했다.');
  const partial=clone(d1224);partial.kosdaqFlows=partial.kosdaqFlows!.slice(0,2);
  assert.ok(!koreaPressText(partial).paragraphs.some(p=>p.includes('두 시장')));
});

test('12/24: KOSDAQ continued move and 10-session gap from its own facts line',()=>{
  const p=koreaPressText(d1224).paragraphs[1]!;
  assert.ok(p.includes('코스닥지수는 0.45% 내린 737.23으로 거래를 마쳤다. 전 거래일(-0.50%)에 이어 내렸다.'));
  assert.ok(p.endsWith('5거래일로는 0.84% 내렸다. 10거래일 종가 고점(12월 21일 759.19)보다는 2.89% 낮다.'));
  const other=clone(d1224);other.narrative!.facts=other.narrative!.facts.map(f=>f.replace('코스닥은 737.23으로','코스닥은 700.00으로'));
  assert.ok(!koreaPressText(other).paragraphs[1]!.includes('759.19'));
});

test('12/24: a target more than 80% above the KRX close is not printed; an older other report is not repeated',()=>{
  const t=koreaPressText(d1224);
  // IBK 35만원 vs 18만3천700원 = +90.5% (outside the band): the rating stays, the target goes.
  assert.ok(t.stockParagraphs[0]!.endsWith("IBK투자증권은 지난 23일 낸 삼성전자 보고서에서 투자의견 '매수'를 제시했다."),t.stockParagraphs[0]);
  // iM증권's 12/21 report on 두산에너빌리티 is older than the weekday before the session (12/23): already printable on 12/23.
  assert.equal(t.stockParagraphs.length,1);
  const body=renderKoreaPressArticle(d1224).html.split('data-section="related"')[0]!;assert.ok(!body.includes('35만원')&&!body.includes('Project Star'));
});

test('reports: band, merged gap clause, age window, unprinted stock and future dates',()=>{
  assert.equal(reportWhen('2026-12-25','2026-12-24'),null);assert.equal(reportWhen('2026-11-20','2026-12-24'),null);
  assert.equal(reportWhen('2026-11-28','2026-12-02'),'11월 28일');assert.equal(reportWhen('2026-12-24','2026-12-24'),'이날');
  const para=(report:Record<string,unknown>)=>({text:'x',report:{company:'삼성전자',broker:'A증권',analysts:'',date:'2026-12-23',title:'제목',rating:'매수',target:'250,000',...report}});
  const section=(...reports:Array<Record<string,unknown>>)=>({key:'korea-stocks',title:'',paragraphs:reports.map(para)}) as unknown as ArticleDeepSection;
  const rows=[{name:'삼성전자',change:1.6,price:183700,basis:'KRX_REGULAR_CLOSE' as const}];
  // The printed (first) report is skipped here; a second one from the session day carries its gap inside the target clause.
  assert.equal(reportParagraph(section({},{broker:'B증권',date:'2026-12-24',title:'둘째',target:'220,000'}),rows,'2026-12-24','삼성전자'),"B증권은 이날 낸 삼성전자 보고서에서 투자의견 '매수'와 목표주가 22만원(24일 종가 대비 +19.8%)을 제시했다.");
  assert.equal(reportParagraph(section({target:'400,000'}),rows,'2026-12-24',null),"A증권은 지난 23일 낸 삼성전자 보고서에서 투자의견 '매수'를 제시했다.",'+117.7%: target dropped');
  assert.equal(reportParagraph(section({target:'80,000'}),rows,'2026-12-24',null),"A증권은 지난 23일 낸 삼성전자 보고서에서 투자의견 '매수'를 제시했다.",'-56.4%: target dropped');
  assert.equal(reportParagraph(section({date:'2026-12-22'}),rows,'2026-12-24',null),null,'older than the weekday before the session');
  assert.equal(reportParagraph(section({date:'2026-12-25'}),rows,'2026-12-24',null),null);
  assert.equal(reportParagraph(section({company:'기아'}),rows,'2026-12-24',null),null);
  // Monday session: Friday's report is the weekday before.
  assert.ok(reportParagraph(section({date:'2026-12-18'}),rows,'2026-12-21',null));
  assert.equal(reportParagraph(section({}),[{...rows[0]!,basis:'INTEGRATED_DAILY' as const,price:null}] as never,'2026-12-24',null),"A증권은 지난 23일 낸 삼성전자 보고서에서 투자의견 '매수'와 목표주가 25만원을 제시했다.",'no band and no gap without a KRX close');
});

test('a stock record from another trade date is not printed',()=>{
  const v=clone(d1224);v.deepSections!.find(s=>s.key==='korea-stocks')!.records![0]!.tradeDate='2026-12-23';
  const t=koreaPressText(v);
  assert.ok(!t.stockParagraphs.join(' ').includes('삼성전자'),t.stockParagraphs.join(' '));
});

test('12/24: FX move under 1원 is printed from the comment, without a headline',()=>{
  const t=koreaPressText(d1224);
  assert.equal(t.fxParagraph,'원·달러 환율은 1,337.6원으로 전 거래일보다 0.9원 내렸다.');assert.equal(t.fxHead,null);
  const v=clone(d1224);v.fxAndSupporting[0]!.displayValue='1,340.0';
  assert.equal(koreaPressText(v).fxParagraph,'원·달러 환율은 1,340.0원으로 집계됐다.','a comment about another level is not used');
});

test('12/24: the large-cap table lists the paragraph\'s 8 stocks, and its top row is the paragraph\'s top stock',()=>{
  const v=d1224,html=renderKoreaPressArticle(v).html,at=html.indexOf('data-section="korea-largecaps"'),sec=html.slice(at,html.indexOf('</section>',at));
  const names=[...sec.matchAll(/<tr><td[^>]*>([^<]+)<\/td>/g)].map(m=>m[1]);
  assert.equal(names.length,8);
  const cap=koreaPressText(v).capParagraph!;
  assert.match(cap,/주요 대형주 8종목은 3종목이 오르고 5종목이 내렸다/);
  assert.equal(names[0],cap.match(/가장 많이 오른 종목은 (\S+?)(?:으로|로) /)![1]);
  assert.equal(names[0],'기아');
  for(const shown of ['삼성전자','SK하이닉스','현대차','두산에너빌리티'])assert.ok(!names.includes(shown),shown);
  for(const name of names)assert.ok(cap.includes(name!),name);
});

test('review N1-N4: plain session wording after a lead give-back, heading without a restated gap, no repeated figures',()=>{
  // 12/15-like: the lead told the give-back from the low ('낙폭을 줄였'); the session sentence states prices only.
  const v=clone(d1224);Object.assign(kospiRow(v),{open:5260,high:5270,low:5180,close:5246.43,changePct:-0.44});
  v.narrative!.facts=v.narrative!.facts.map(f=>f.replace('0.44% 상승','0.44% 하락'));
  (v.indexMetrics[0] as {direction:string}).direction='DOWN';
  const t=koreaPressText(v);
  assert.match(t.paragraphs[0]!,/낙폭을 줄였/);
  assert.ok(t.paragraphs[0]!.includes('5,180.00에서 5,246.43으로 낙폭을 줄였다'),t.paragraphs[0]!);
  assert.ok(t.sessionParagraph!.startsWith('코스피는 0.2% 내린 5,260.00에서 출발해 시가보다 13.57포인트 낮은 5,246.43에 마감했다.'),t.sessionParagraph!);
  // Open at the high: the high clause and the width are not printed next to the open sentence's same figure.
  const row={...kospiRow(d1224),open:5297.60};
  assert.equal(closeInRange(row,'종가는',true),'종가는 장중 저점보다 15.95포인트(0.30%) 높다.');
  assert.equal(openToClose('코스피',{...kospiRow(d1224)},true),'코스피는 1.3% 오른 5,293.32에서 출발해 시가보다 46.89포인트 낮은 5,246.43에 마감했다.');
  // Lead told the reversed open: the heading names prices, not the gap again.
  const r=clone(d1224);Object.assign(kospiRow(r),{open:5150,low:5100});
  assert.equal(koreaPressText(r).sessionHead,'코스피 시가 5,150.00, 종가 5,246.43');
});

test('collector: the previous close is kept only from an earlier dated row',async()=>{
  const list=(prevDate:string)=>JSON.stringify([{localTradedAt:'2026-12-24',closePrice:'5,246.43',openPrice:'5,293.32',highPrice:'5,297.60',lowPrice:'5,230.48',fluctuationsRatio:'0.44'},{localTradedAt:prevDate,closePrice:'5,223.44',fluctuationsRatio:'0.97'}]);
  const run=async(prevDate:string)=>(await collectKoreaIndexSessions('2026-12-24',(async()=>new Response(list(prevDate))) as unknown as typeof fetch)).rows[0]!;
  assert.equal((await run('2026-12-23')).prevClose,5223.44);
  assert.equal((await run('2026-12-24')).prevClose,null);
});

test('when the lead already told a reversed open, the session paragraph names KOSPI before its range and skips the open',()=>{
  const v=clone(d1224);Object.assign(kospiRow(v),{open:5150,low:5100});
  const t=koreaPressText(v);
  assert.match(t.paragraphs[0]!,/5,150\.00에서 출발했지만 상승 마감해/);
  assert.ok(t.sessionParagraph!.startsWith('코스피 종가는 장중 고점보다 51.17포인트(0.97%) 낮고'),t.sessionParagraph!);
  assert.ok(!t.sessionParagraph!.includes('5,150.00에서 출발'));
});
