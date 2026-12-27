import test from 'node:test';
import assert from 'node:assert/strict';
import {pinKoreaWording} from '../src/publishers/press-article.js';
// 12/27 Korea template variation: these tests check the facts of the first wording (korea-wording.test.ts covers all three).
pinKoreaWording(0);
import {eokWon,eokWonRounded,wonPrice,ro,koreaPressText,renderKoreaPressArticle} from '../src/publishers/press-article.js';
import type {KoreaMarketDailyViewModel} from '../src/intelligence/daily-masters.js';

const src={label:'네이버금융',url:'https://m.stock.naver.com/api/index/KOSPI/trend'};
// Figures of the 2026-11-30 close article as published (ops-data f8adbce).
function view(over:Partial<KoreaMarketDailyViewModel>={}):KoreaMarketDailyViewModel {
  return {publicationId:'t:korea',issueDate:'2026-11-30',issueNumber:1,sessionDate:'2026-11-30',edition:'SAME_DAY_CLOSE',title:'11월 30일 코스피 마감, 6.21% 급등해 5,221.17…검색 1위 삼성전자 6.4% 급등',subtitle:'',category:'KOREA_MARKET',canonicalLabel:'korea-market',displayLabel:'국내증시',marketSummary:'',
    indexMetrics:[{factId:'i1',group:'INDEX',label:'KOSPI',displayValue:'5,221.17',direction:'UP',source:src},{factId:'i2',group:'INDEX',label:'KOSDAQ',displayValue:'736.55',direction:'UP',source:src}],
    fxAndSupporting:[{factId:'f',group:'FX',label:'원·달러 환율(기사 작성 시점)',displayValue:'1,328.3',direction:'DOWN',source:src}],
    investorFlows:[{factId:'a',group:'FLOW',label:'개인',displayValue:'-27,481억원',direction:'DOWN',source:src},{factId:'b',group:'FLOW',label:'외국인',displayValue:'+29,124억원',direction:'UP',source:src},{factId:'c',group:'FLOW',label:'기관',displayValue:'-10,205억원',direction:'DOWN',source:src}],
    sectors:[],movers:[{factId:'m',group:'MOVER',label:'형지엘리트',displayValue:'+29.97',direction:'UP',source:src}],research:[],marketCommentary:['자료 기준 문장'],checkpoints:[],sources:[{label:'연합인포맥스',url:'https://news.einfomax.co.kr/news/articleView.html?idxno=4447270',publisher:'연합인포맥스'}],
    narrative:{facts:['코스피는 5,221.17로 마감해 전 거래일보다 6.21% 상승했다. 최근 10거래일 종가 가운데 가장 높은 수준이다.','코스닥은 736.55로 마감해 전 거래일보다 3.89% 상승했다.'],analysis:['코스피는 3거래일 연속 상승하며 5,000선 위로 올라섰다.']},
    deepSections:[
      {key:'korea-causes',title:'상승·하락 요인',role:'news',paragraphs:[
        {text:'연합뉴스는 11월 30일 마감 기사 「코스피, 증안펀드 기대감에 6.2% 급등」에서 “30일 코스피가 증권시장안정펀드(증안펀드) 가동 기대감과 AI 관련 저가 매수세에 힘입어 6% 이상 오르며 4..”라고 전했다.'},
        {text:'연합인포맥스는 11월 30일 마감 기사 「[증시-마감] 증안펀드 기대에 코스피 6%대 급등」에서 “코스피가 증권시장안정펀드(증안펀드) 확대 가동 기대감에 힘입어 \'5천피\'를 훌쩍 웃돈 채 마감했다”라고 전했다.',source:{label:'연합인포맥스',url:'https://news.einfomax.co.kr/news/articleView.html?idxno=4447270',kind:'article'}}]},
      {key:'korea-stocks',title:'업종과 종목: 투자자 검색 상위',role:'data',bars:[{label:'삼성전자',value:6.37},{label:'SK하이닉스',value:11.53},{label:'삼성전기',value:11.57},{label:'두산에너빌리티',value:7.18},{label:'현대차',value:4.28},{label:'삼성SDI',value:4.31}],paragraphs:[
        {text:'MOTUS 정리: 투자자 검색 상위 6종목 가운데 6종목이 올랐다.'},
        {text:'검색 5위 현대차는 280,500원으로 4.28% 상승했다.',report:{company:'현대차',broker:'iM증권',analysts:'리서치센터',date:'2026-11-27',title:'내수가 반등하고',rating:'Buy',target:'600,000'}},
        {text:'이 밖의 검색 상위 종목: 삼성전자(1위, 190,500원, +6.37%), SK하이닉스(2위, 1,238,000원, +11.53%), 삼성전기(3위, 916,000원, +11.57%), 두산에너빌리티(4위, 47,050원, +7.18%), 삼성SDI(6위, 472,000원, +4.31%).'}]},
      {key:'korea-fx-comment',title:'환율 해설',role:'analysis',paragraphs:[{text:'원·달러 환율은 기사 작성 시점 1,328.3원으로 전일보다 9.2원(0.69%) 내렸다(원화 강세).'}]}],
    ...over} as KoreaMarketDailyViewModel;
}

test('Korean money and price wording follows press style',()=>{
  assert.equal(eokWon(29124),'2조9천124억원');assert.equal(eokWon(-10205),'1조205억원');assert.equal(eokWon(500),'500억원');assert.equal(eokWonRounded(29124),'2조9천억원');
  assert.equal(wonPrice(190500),'19만500원');assert.equal(wonPrice(1238000),'123만8천원');assert.equal(wonPrice(47050),'4만7천50원');assert.equal(wonPrice(600000),'60만원');
  assert.equal(ro('5,221.17'),'5,221.17로');assert.equal(ro('6,803.90'),'6,803.90으로');assert.equal(ro('736.53'),'736.53으로');assert.equal(ro('삼성전자'),'삼성전자로');
});

test('a round trillion never prints as "1조억원" (MO-68, 12/8 국내 글 외국인 -10,064억원)',()=>{
  assert.equal(eokWon(10000),'1조원');assert.equal(eokWon(-20000),'2조원');assert.equal(eokWon(10064),'1조64억원');assert.equal(eokWon(20064),'2조64억원');
  assert.equal(eokWonRounded(10064),'1조원');assert.equal(eokWonRounded(10500),'1조원');assert.equal(eokWonRounded(11000),'1조1천억원');assert.equal(eokWonRounded(20064),'2조원');assert.equal(eokWonRounded(9999),'9천900억원');
  // Flows of the 2026-12-08 close article as published (ops-data data/operations/2026-12-09/korea/published-unit.json).
  const flows=[{factId:'a',group:'FLOW',label:'개인',displayValue:'-2,172억원',direction:'DOWN',source:src},{factId:'b',group:'FLOW',label:'외국인',displayValue:'-10,064억원',direction:'DOWN',source:src},{factId:'c',group:'FLOW',label:'기관',displayValue:'+3,078억원',direction:'UP',source:src}];
  const t=koreaPressText(view({investorFlows:flows} as Partial<KoreaMarketDailyViewModel>));
  const all=[...t.dek,...t.paragraphs].join(' ');
  assert.doesNotMatch(all,/조억원/);
  assert.match(t.paragraphs[0]!,/외국인이 1조원 넘게 판 가운데/);
  assert.match(all,/외국인과 개인은 각각 1조64억원, 2천172억원어치를 순매도했다/);
  assert.doesNotMatch(renderKoreaPressArticle(view({investorFlows:flows} as Partial<KoreaMarketDailyViewModel>)).html,/조억원/);
});

test('the 11/30 close reads as a wire report: lead, index, flows, one complete quote, stocks, FX (owner card 2026-12-01)',()=>{
  const t=koreaPressText(view());
  assert.deepEqual(t.dek,['외국인 2조9천억원 순매수…사흘째 올라 10거래일 중 최고치','삼성전기·SK하이닉스 11%대 올라 지수 웃돌아']);
  assert.equal(t.paragraphs[0],'외국인이 2조9천억원 넘게 사들인 가운데 코스피가 6% 넘게 올라 5,220선에서 장을 마쳤다.');
  assert.equal(t.paragraphs[1],'30일 유가증권시장에서 코스피는 전 거래일보다 6.21% 오른 5,221.17로 마감했다. 3거래일 연속 상승으로, 최근 10거래일 종가 가운데 가장 높다. 코스닥지수는 3.89% 오른 736.55로 거래를 마쳤다.');
  assert.equal(t.paragraphs[2],'유가증권시장에서 외국인은 2조9천124억원어치를 순매수했다. 개인과 기관은 각각 2조7천481억원, 1조205억원어치를 순매도했다.');
  // The truncated Yonhap quote ('4..') is skipped; the complete Infomax quote is used.
  assert.equal(t.paragraphs[3],'연합인포맥스는 "코스피가 증권시장안정펀드(증안펀드) 확대 가동 기대감에 힘입어 \'5천피\'를 훌쩍 웃돈 채 마감했다"고 전했다.');
  assert.equal(t.stockHead,'삼성전기·SK하이닉스 강세…투자자 관심 6종목 모두 올라');
  // MOT-060 / Luin 2026-12-01: Naver's daily row moves with after-hours trading, so no won price is printed as a close.
  assert.match(t.stockParagraphs.join(' '),/관측 시각을 확인하지 못한 넥스트레이드 포함 시세 기준으로 삼성전기가 11\.57%, SK하이닉스가 11\.53% 올랐다\./);
  assert.doesNotMatch(t.stockParagraphs.join(' '),/\d+만[\d천]*원(?:에|으로|로)? ?마감|190,500|19만500원|123만8천원/);
  assert.match(t.stockParagraphs.join(' '),/iM증권은 지난 27일 낸 현대차 보고서에서 투자의견 '매수'와 목표주가 60만원을 제시했다\./);
  assert.equal(t.fxParagraph,'원·달러 환율은 1,328.3원으로 전 거래일보다 9.2원(0.69%) 내렸다. 외국인 순매수 속에 원화도 강세를 보였다.');
  assert.deepEqual(t.keyPoints,['지수: KOSPI 5,221.17, KOSDAQ 736.55.','수급: 개인 -27,481억원, 외국인 +29,124억원, 기관 -10,205억원.','검색 1위 삼성전자 +6.37%(넥스트레이드 포함 시세, 관측 시각 미확인).']);
});

test('the press layout has no card-layout devices, labels or method notes',()=>{
  const html=renderKoreaPressArticle(view()).html,plain=html.replace(/<[^>]+>/g,' ');
  assert.match(html,/data-layout="press-article-1"/);assert.match(html,/MOTUS 마켓데스크/);assert.match(html,/<figcaption/);assert.match(html,/<table/);
  assert.doesNotMatch(plain,/MOTUS 분석|MOTUS 정리|해석\(추정\)|관전 포인트|전망 아님|원인 미확인|오늘의 핵심|What Moves the World|자료 기준 문장|세션|확인 대상/);
  assert.doesNotMatch(plain,/형지엘리트/,'limit-up movers without context are not printed');
  assert.match(html,/data-section="editorial-lead"/);
  assert.match(html,/max-width:100%/);assert.match(html,/overflow-x:hidden/);
  assert.ok(html.lastIndexOf('<section')===html.indexOf('<section data-section="sources"'),'the source list is the last section');
});

test('a falling day reads as a fall and names the sellers first only by size',()=>{
  const v=view({indexMetrics:[{factId:'i1',group:'INDEX',label:'KOSPI',displayValue:'4,968.48',direction:'DOWN',source:src}],investorFlows:[{factId:'a',group:'FLOW',label:'외국인',displayValue:'-15,516억원',direction:'DOWN',source:src},{factId:'b',group:'FLOW',label:'개인',displayValue:'+3,892억원',direction:'UP',source:src},{factId:'c',group:'FLOW',label:'기관',displayValue:'+6,834억원',direction:'UP',source:src}],narrative:{facts:['코스피는 4,968.48로 마감해 전 거래일보다 2.59% 하락했다.'],analysis:[]},deepSections:[]});
  const t=koreaPressText(v);
  assert.equal(t.paragraphs[0],'외국인이 1조5천억원 넘게 판 가운데 코스피가 2% 넘게 내려 4,960선에서 장을 마쳤다.');
  assert.equal(t.paragraphs[2],'유가증권시장에서 기관과 개인은 각각 6천834억원, 3천892억원어치를 순매수했다. 외국인은 1조5천516억원어치를 순매도했다.');
  assert.equal(t.closing,null); // benchmark 2026-12-16: no any-day filler closing
});

import {readFileSync} from 'node:fs';
import {usPressText,renderUSPressArticle,pressRateFact} from '../src/publishers/press-article.js';
import type {USMarketDailyViewModel} from '../src/intelligence/daily-masters.js';
// The 2026-11-26 US close article as published (ops-data data/operations/2026-11-26/us/published-unit.json viewModel).
const us=():USMarketDailyViewModel=>JSON.parse(readFileSync(new URL('../../tests/fixtures/us-20261126-view.json',import.meta.url),'utf8'));

test('US close reads as a wire close report built only from the published figures',()=>{
  const t=usPressText(us());
  assert.deepEqual(t.dek,['3대 지수 혼조…나스닥 0.62% 하락','오라클 5% 넘게 급락, 10년물 금리 4.85%로 하락']);
  // Clark M5 (12/12): a mixed day names which indexes rose and which fell before the sectors.
  assert.equal(t.paragraphs[0],'25일(현지시간) 뉴욕증시 3대 지수가 혼조세로 마감했다. 다우지수는 0.33% 올랐고, S&P 500지수와 나스닥지수는 각각 0.25%, 0.62% 내렸다. 업종별로는 소재가 2.07% 올라 가장 강했고 기술은 0.83% 내려 가장 약했다.');
  assert.equal(t.paragraphs[1],'뉴욕증권거래소(NYSE)에서 다우존스 산업평균지수는 전 거래일보다 0.33% 오른 50,182.95에, S&P 500지수는 0.25% 내린 7,182.78에, 기술주 중심의 나스닥 종합지수는 0.62% 내린 23,585.80에 장을 마쳤다. 26일(현지시간)은 추수감사절로 휴장한다.');
  // MOT-102: the Nasdaq's high and the five-session moves from the composer's facts follow (fixture narrative.facts).
  assert.equal(t.paragraphs[2],'S&P 500지수는 이틀 연속 내렸고 최근 63거래일 종가 고점(10월 6일 7,818.93)보다 8.14% 낮은 수준이다. 나스닥지수는 같은 기간 종가 고점(10월 6일 27,599.79)보다 14.54% 낮다. 최근 5거래일 기준으로는 다우지수가 0.03%, S&P 500지수가 1.92%, 나스닥지수가 3.46% 내렸다.');
  assert.match(t.sectorParagraphs[1]!,/^시가총액 상위 종목 가운데 오라클\(ORCL\)은 5\.13% 내린 103\.88달러에 마감했다\./);
  assert.match(t.rateParagraph!,/^미국 10년물 국채금리는 11월 25일 4\.85%로 전 거래일\(11월 24일 4\.91%\)보다 6bp 내렸다\. 5거래일 전\(11월 18일 5\.07%\)보다는 22bp 낮다\./);
  // Older runs stored labelled reading/forecast lines; they never reach the article.
  assert.doesNotMatch(t.rateParagraph!,/MOTUS|해석|전망 아님|확인 지점|관전 포인트/);
});

test('US press article has no labels, boxes or method notes and ends with the sources section',()=>{
  const html=renderUSPressArticle(us()).html,text=html.replace(/<[^>]+>/g,' ');
  assert.match(html,/data-product="motus-us-market" data-layout="press-article-1" data-history-status="verified"/);
  assert.doesNotMatch(text,/MOTUS 분석|MOTUS 해석|MOTUS 정리|관전 포인트|전망 아님|확인 대상|확인점|원인 미확인|추정\)|핵심 요약|앞으로 확인할 것/);
  assert.match(text,/자료: 야후 파이낸스·세인트루이스 연방준비은행\(FRED\)·미국 재무부/);
  assert.ok(html.lastIndexOf('data-section="sources"')>html.lastIndexOf('data-section="related"'));
  assert.equal(pressRateFact('5거래일 전(11월 5일 4.84%)과 비교하면 +26bp이다. 최근 20거래일 범위 4.79%~5.10%에서 최고치다. 5거래일 연속 상승이다.'),'5거래일 전(11월 5일 4.84%)보다는 26bp 높다. 최근 20거래일 범위(4.79~5.10%)의 최고치다. 닷새 연속 상승이다.');
});

import {aiPressText,renderAIPressArticle} from '../src/publishers/press-article.js';
import type {AIIntelligenceDailyViewModel} from '../src/intelligence/daily-masters.js';
// The 2026-11-26 AI article as published (ops-data data/operations/2026-11-26/ai/published-unit.json viewModel).
const ai=():AIIntelligenceDailyViewModel=>JSON.parse(readFileSync(new URL('../../tests/fixtures/ai-20261126-view.json',import.meta.url),'utf8'));

test('AI daily reads as a news report: stock moves, broker quotes, then the official announcements as facts',()=>{
  const t=aiPressText(ai());
  assert.equal(t.dek[0],'AI 대표 종목 10개 중 8개 하락…오라클 5.13%·엔비디아 3.91% 약세');
  assert.equal(t.paragraphs[0],'25일(현지시간) 미국 증시에서 AI 대표 종목 10개 가운데 8개가 내렸다. 오라클이 5.13%, 엔비디아가 3.91% 내렸고 메타는 3.40% 올랐다.');
  assert.ok(t.paragraphs.includes('SK증권은 26일 아침 보고서에서 "AI 회의론 속 저가 매수 유입에 혼조 마감"이라고 진단했다.'));
  assert.ok(t.paragraphs.some(p=>p.includes('IBK투자증권은 아모텍 목표주가로 2만5천원을 제시했다.')));
  // PR #198: iM증권's reports were listed with no source in this article, so they are not printed.
  assert.ok(!t.paragraphs.some(p=>p.includes('iM증권')));
  assert.match(t.newsParagraphs[0]!,/^오픈AI는 24일\(한국 시간\) 공식 블로그에 「GPT-6 models demonstrate intrinsic protein-design capabilities」 제목의 글을 올렸다\./);
  // Market issue day: the template readings of each announcement are not printed.
  assert.ok(!t.newsParagraphs.some(p=>/과금 구조|매출로 이어지지는/.test(p)));
});

test('AI press article has no labels, boxes, method notes or forward-check lines',()=>{
  const html=renderAIPressArticle(ai()).html,text=html.replace(/<[^>]+>/g,' ');
  assert.match(html,/data-product="motus-ai-intelligence" data-layout="press-article-1"/);
  assert.doesNotMatch(text,/MOTUS 분석|MOTUS 정리|MOTUS 해석|공식 AI 채널 \d+곳|확인 지점|확인할 필요|관전 포인트|앞으로 확인할 것|오늘의 AI 발표|요약문 없이/);
  assert.equal((html.match(/<img/g)??[]).length,1,'one picture: the stock chart');
  assert.ok(html.lastIndexOf('data-section="sources"')>html.lastIndexOf('data-section="related"'));
});

import {hedge,watchLine} from '../src/publishers/press-article.js';
import {AI_EVENT_TEMPLATES} from '../src/operations/ai-generic-synthesis.js';
/** Every “…” quote in the article must appear verbatim inside a “…” quote of the view's attributed paragraphs. */
function quotesFromView(view:{deepSections?:Array<{paragraphs:Array<{text:string}>}>}):string[] {return (view.deepSections??[]).flatMap(section=>section.paragraphs.flatMap(p=>[...p.text.matchAll(/“([^”]+)”/g)].map(m=>m[1]!)))}
function printedQuotes(html:string):string[] {return [...html.replace(/<[^>]+>/g,' ').replace(/&quot;/g,'"').replace(/&amp;/g,'&').matchAll(/["“]([^"”]{8,})["”]/g)].map(m=>m[1]!)}

test('Luin 2026-12-01: every quote printed in the US and AI articles is verbatim from an attributed source quote; summaries are not quoted',()=>{
  for(const [view,html] of [[us(),renderUSPressArticle(us()).html],[ai(),renderAIPressArticle(ai()).html]] as const){
    const source=quotesFromView(view as never),printed=printedQuotes(html);
    assert.ok(printed.length>=2,'quotes are printed');
    // 12/22: a research list marker ('2)') is dropped before the verbatim sentence; nothing else may change.
    for(const quote of printed)assert.ok(source.map(original=>original.replace(/^\d\)\s*/,'')).some(original=>original.replace(/\.$/,'')===quote||original.startsWith(quote)),`not verbatim: ${quote}`);
  }
  const text=renderUSPressArticle(us()).html;
  assert.doesNotMatch(text,/10월 PCE 물가는 전월대비 0\.3%/,'the iM증권 요약 line is not turned into a direct quote');
});

test('Luin 2026-12-01: every AI reading template is printed only with an interpretive or modal ending, and every watch item becomes an indicator line',()=>{
  const ctx={place:'카자흐스탄',product:'Amazon Bedrock',orgs:'폭스바겐·마이크로소프트'};
  for(const [type,template] of Object.entries(AI_EVENT_TEMPLATES)){
    const sentences=template.analysis(ctx as never).split(/(?<=다\.)\s+/).filter(text=>!/다음 확인|확인해야|지켜봐야|확인 지점/.test(text));
    const kept=sentences.map(hedge).filter((text):text is string=>Boolean(text));
    assert.ok(kept.length>=1,`${type}: a reading survives`);
    for(const text of kept)assert.match(text,/(?:풀이된다|보인다|수 있다|어렵다|봐야 한다|여지가 있다)\.$/,`${type}: ${text}`);
    assert.match(watchLine(template.watch)??'',/^앞으로는 .+(?:이|가) 관심이다\.$/,`${type} watch`);
  }
});

test('Luin L2 2026-12-02: one reading paragraph never repeats the same interpretive ending',async()=>{
  const {renderAIPressArticle:render}=await import('../src/publishers/press-article.js');
  for(const [type,template] of Object.entries(AI_EVENT_TEMPLATES)){
    const issue={headline:'엔비디아, 발표',whatHappened:['엔비디아는 2026년 11월 24일(한국 시간) 공식 블로그에 「T」 제목의 발표를 게시했다.'],coreContent:'',whyItMatters:'MOTUS 분석: '+template.analysis({place:'카자흐스탄',product:'Amazon Bedrock',orgs:'폭스바겐·마이크로소프트'} as never),relatedCompaniesIndustries:[],marketConnection:null,institutionView:null,evidenceRefs:[]};
    const html=render({...ai(),deepSections:[],issues:[issue],whatToWatch:[{headline:'엔비디아 발표',watchFor:template.watch,validityHorizon:'NEXT_30_DAYS'}]} as never).html;
    for(const p of html.match(/<p\b[^>]*>[^<]*<\/p>/g)??[])assert.ok((p.match(/풀이된다/g)??[]).length<=1,`${type}: ${p}`);
  }
});

test('US close names the Philadelphia Semiconductor index when the collector supplied it for the session (Clark M6)',()=>{
  const view=us();
  const withSox={...view,supportingMetrics:[...view.supportingMetrics,{label:'SOX (필라델피아 반도체지수)',value:'7,012.34',change:'-6.40%',direction:'DOWN' as const}]};
  const text=usPressText(withSox);
  assert.match(text.paragraphs.join(' '),/필라델피아 반도체지수\(SOX\)는 6\.40% 내린 7,012\.34에 마감했다/);
  assert.match(text.dek.join(' '),/필라델피아 반도체지수 6\.40% 급락/);
  assert.doesNotMatch(usPressText(view).paragraphs.join(' '),/SOX/);
});

// Owner request 2026-12-08 (blog promotion): every press article ends with the Telegram channel link.
test('press articles end with the Telegram channel link, after (not inside) the sources section',()=>{
  const htmls=[renderKoreaPressArticle(view()).html,renderUSPressArticle(us()).html,renderAIPressArticle(ai()).html];
  for(const html of htmls){
    const sources=html.slice(html.indexOf('data-section="sources"'));
    assert.match(sources,/<\/section><div data-section="telegram"[^>]*>[\s\S]*?<a href="https:\/\/t\.me\/motus_briefing"[^>]*>텔레그램 채널 MOTUS 브리핑 구독하기<\/a><p[^>]*>(RSS 리더를 쓴다면 MOTUS RSS 주소\(motusnova\.blogspot\.com\/feeds\/posts\/default\)를 추가해 새 기사를 받아 볼 수 있다\.|RSS motusnova\.blogspot\.com\/feeds\/posts\/default)<\/p><\/div>/);
    // #196 link budget (12/26): the RSS address is printed as text, so the subscribe box spends one anchor.
    assert.equal((html.slice(html.indexOf('data-section="telegram"')).match(/<a\s/g)??[]).length,1);
  }
});

// MOT-099 (owner 2026-12-22 '이미지는 당연히 하나씩은'): the Korea press post had 0 <img> since 12/7 (flows chart is inline SVG).
test('MOT-099: the Korea press post carries the day\'s hero card as an image, and only a MOTUS ops-data URL', () => {
  const heroImage={url:'https://raw.githubusercontent.com/luinbiotech-lab/motus-intelligence/ops-data/data/operations/2026-11-30/korea/hero-abc.png',alt:'국내증시 11월 30일',width:1200,height:630};
  const result=renderKoreaPressArticle(view({heroImage} as Partial<KoreaMarketDailyViewModel>));
  assert.equal((result.html.match(/<img /g)??[]).length>=1,true);
  assert.match(result.html,/<figure data-section="hero"[^>]*><img src="https:\/\/raw\.githubusercontent\.com\/luinbiotech-lab\/motus-intelligence\/ops-data\/[^"]+hero-abc\.png"/);
  assert.ok(result.html.indexOf('data-section="hero"')<result.html.indexOf('data-section="editorial-lead"'),'the picture sits above the body');
  assert.ok(result.renderedSections.includes('hero'));
  const foreign=renderKoreaPressArticle(view({heroImage:{...heroImage,url:'https://example.com/x.png'}} as Partial<KoreaMarketDailyViewModel>));
  assert.doesNotMatch(foreign.html,/data-section="hero"/,'an image outside ops-data is never embedded');
  assert.doesNotMatch(renderKoreaPressArticle(view()).html,/data-section="hero"/,'no card rendered → no empty figure');
});

test('a broker report from the session day reads 이날, not 지난 N일 (12/24 daily M5, 12/23 article)',()=>{
  const v=view();const session=(v.sessionDate??v.issueDate)!;
  for(const section of v.deepSections??[])for(const p of section.paragraphs??[])if(p.report)p.report={...p.report,date:session};
  const text=koreaPressText(v).stockParagraphs.join(' ');
  assert.match(text,/iM증권은 이날 낸 현대차 보고서에서/);
  assert.doesNotMatch(text,/지난 \d+일 낸/);
});

test('im-not-ai G-1/D-11: interpretive endings rotate and 앞으로는 is printed once per article', async () => {
  const {varyReadings}=await import('../src/publishers/press-article.js');
  const out=varyReadings([
    ['A는 신호로 풀이된다. 의미가 커지는 것으로 보인다. 앞으로는 계약 규모가 관심이다.'],
    ['B는 조건이 되는 것으로 풀이된다. 신뢰도의 기준으로 보인다.'],
    ['C는 과금 구조에 달린 것으로 풀이된다. 앞으로는 가격이 관심이다.'],
  ]).flat().join(' ');
  assert.equal((out.match(/풀이된다/g)??[]).length,2);
  assert.equal((out.match(/앞으로는/g)??[]).length,1);
  assert.match(out,/가격이 관심이다/);
  // every reading stays interpretive: no hedged sentence was turned into a plain assertion
  assert.equal((out.match(/로 (?:풀이된다|해석된다|보인다|읽힌다)\./g)??[]).length,5);
});
