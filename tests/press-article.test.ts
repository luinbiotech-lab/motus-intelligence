import test from 'node:test';
import assert from 'node:assert/strict';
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

test('the 11/30 close reads as a wire report: lead, index, flows, one complete quote, stocks, FX (owner card 2026-12-01)',()=>{
  const t=koreaPressText(view());
  assert.deepEqual(t.dek,['외국인 2조9천억원 순매수…사흘째 올라 10거래일 중 최고치','삼성전기·SK하이닉스 11%대 올라 지수 웃돌아']);
  assert.equal(t.paragraphs[0],'외국인이 2조9천억원 넘게 사들인 가운데 코스피가 6% 넘게 올라 5,220선에서 장을 마쳤다.');
  assert.equal(t.paragraphs[1],'30일 유가증권시장에서 코스피는 전 거래일보다 6.21% 오른 5,221.17로 마감했다. 3거래일 연속 상승으로, 최근 10거래일 종가 가운데 가장 높다. 코스닥지수는 3.89% 오른 736.55로 거래를 마쳤다.');
  assert.equal(t.paragraphs[2],'유가증권시장에서 외국인은 2조9천124억원어치를 순매수했다. 개인과 기관은 각각 2조7천481억원, 1조205억원어치를 순매도했다.');
  // The truncated Yonhap quote ('4..') is skipped; the complete Infomax quote is used.
  assert.equal(t.paragraphs[3],'연합인포맥스는 "코스피가 증권시장안정펀드(증안펀드) 확대 가동 기대감에 힘입어 \'5천피\'를 훌쩍 웃돈 채 마감했다"고 전했다.');
  assert.equal(t.stockHead,'삼성전기·SK하이닉스 강세…검색 상위 6종목 모두 올라');
  assert.match(t.stockParagraphs.join(' '),/삼성전기가 11\.57% 오른 91만6천원, SK하이닉스가 11\.53% 오른 123만8천원에 마감했다/);
  assert.match(t.stockParagraphs.join(' '),/iM증권은 지난 27일 낸 현대차 보고서에서 투자의견 '매수'와 목표주가 60만원을 제시했다\./);
  assert.equal(t.fxParagraph,'원·달러 환율은 1,328.3원으로 전 거래일보다 9.2원 내렸다. 외국인 순매수와 원화 강세가 같은 날 나타났다.');
  assert.deepEqual(t.keyPoints,['지수: KOSPI 5,221.17, KOSDAQ 736.55.','수급: 개인 -27,481억원, 외국인 +29,124억원, 기관 -10,205억원.','검색 1위 삼성전자 +6.37%.']);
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
  assert.equal(t.closing,'다음 거래일에는 외국인 매도세가 이어질지가 관심이다.');
});
