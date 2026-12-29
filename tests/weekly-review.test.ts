import test from 'node:test';
import assert from 'node:assert/strict';
import {WEEKLY_TITLE_MAX,buildWeeklyArticle,collectWeeklyResearch,pdfSummarySentences,pickPdfOutlook,earningsName,earningsTableOrder,fiscalQuarterLabel,titleEarnings,headlineEvents,parseNasdaqEarnings,weeklyTitle,isWeeklyMarketReport,joinEvents,koreanEventName,parseForexFactory,parseMotusFeed,pickBrokerSentences,sparkCloses,summarySentences,weekWindow,weeklyQuote,type WeeklyEvidence,type WeeklyQuote,titleEarningsNames,collectCalendarShadow} from '../src/operations/weekly-review.js';
import type {EarningsEvent} from '../src/operations/weekly-review.js';
import {withOfficialSchedule,calendarRows} from '../src/operations/weekly-review.js';
import {officialSchedule,earlyCloseKst,secondThursday,KRX_HOLIDAY_NAMES} from '../src/operations/official-schedule.js';
import {koreaMarketHolidays} from '../src/operations/market-calendar.js';
import {renderWeeklyEditorialArticle} from '../src/publishers/editorial-article.js';

test('a weekend or weekday run reviews the last completed Monday-Friday week', () => {
  assert.deepEqual(weekWindow('2026-11-01'),{runDate:'2026-11-01',weekStart:'2026-10-26',weekEnd:'2026-10-30',nextStart:'2026-11-02',nextEnd:'2026-11-06'});
  assert.equal(weekWindow('2026-10-31').weekStart,'2026-10-26');
  // Monday's final attempt still reviews the week that just ended, not the one starting.
  assert.equal(weekWindow('2026-11-02').weekStart,'2026-10-26');
  assert.equal(weekWindow('2026-11-04').weekStart,'2026-10-26');
});

const ny=(date:string)=>Date.parse(date+'T13:30:00Z')/1000;
test('weekly change is the week\'s last close against the last close before Monday, by exchange date', () => {
  const series={symbol:'^GSPC',response:[{meta:{exchangeTimezoneName:'America/New_York',regularMarketPrice:105,regularMarketTime:Date.parse('2026-10-30T20:00:00Z')/1000},timestamp:['2026-10-22','2026-10-23','2026-10-26','2026-10-27','2026-10-28','2026-10-29','2026-10-30'].map(ny),indicators:{quote:[{close:[99,100,101,102,103,104,null]}]}}]};
  const closes=sparkCloses(series);
  assert.equal(closes.at(-1)!.close,105,'a null final weekend close takes that session\'s regular-market price');
  const quote=weeklyQuote({symbol:'^GSPC',label:'S&P 500',group:'US_INDEX',unit:'index'},closes,weekWindow('2026-11-01'))!;
  assert.equal(quote.priorCloseDate,'2026-10-23');assert.equal(quote.weekCloseDate,'2026-10-30');
  assert.equal(quote.changePct.toFixed(2),'5.00');assert.equal(quote.daily.length,5);
  // A week without its last sessions is not reported as a weekly result.
  assert.equal(weeklyQuote({symbol:'^GSPC',label:'S&P 500',group:'US_INDEX',unit:'index'},closes.slice(0,4),weekWindow('2026-11-01')),null);
  const yieldQuote=weeklyQuote({symbol:'^TNX',label:'미국 10년물 국채금리',group:'MACRO',unit:'yield'},[{date:'2026-10-23',close:4.98},{date:'2026-10-29',close:4.97},{date:'2026-10-30',close:4.93}],weekWindow('2026-11-01'))!;
  assert.equal(yieldQuote.changeBp,-5);
});

test('only weekly market, strategy and macro notes are used', () => {
  for(const title of ['[주식시황 위클리] 주간:知 - KOSPI 정상화 진행 중, 다르긴 다릅니다 (11월 1주)','THE GLOBAL 주간 증시 전략','[다음주 시장은?] 트럼프, Macro 변수를 주목할 때','10/30 Weekly Macro : 주요 이벤트 집중, 금융시장 향방에 주목'])assert.equal(isWeeklyMarketReport({title}),true,title);
  for(const title of ['Shinhan China Weekly(10월 5주차)','Global 헬스케어 Weekly(10월 5주차)','Kiwoom ETF Weekly (10/26)','[펀드 플로우 Weekly] 신흥국 주식형 펀드','[2027년 주식시장 전망과 전략] 이익이 변하면, 주도주도 변한다','Japan Weekly(10월 5주차)','10/26 Commodity Weekly','마켓레이더 - 믿음의 균열 (10월 30일)'])assert.equal(isWeeklyMarketReport({title}),false,title);
});

test('broker summaries give one review and one outlook sentence, never a fragment or another date range', () => {
  const html='<p><strong>주간 주식시장 Review</strong></p><p>- 주간(10/13~10/29) KOSPI, KOSDAQ 각각 +7.33%,-1.4% 등락. 급락분의 절반 정도 반등</p><p>- 반도체, IT하드웨어, 보험, 증권 업종 상승. 조선, 미디어, 기계 업종 하락</p>';
  const sentences=summarySentences(html);
  assert.deepEqual(pickBrokerSentences(sentences),{review:'반도체, IT하드웨어, 보험, 증권 업종 상승. 조선, 미디어, 기계 업종 하락',outlook:null});
  const macro='<p>다음 주 금융시장은 미국 중간선거와 주요 고용 및 경기지표 발표를 앞두고 변동성이 확대될 것으로 예상된다. 10 월 FOMC 에서 연준이 기준금리를 동결하고 인플레이션 경계감을 유지했다.</p>';
  const pick=pickBrokerSentences(summarySentences(macro));
  assert.equal(pick.outlook,'다음 주 금융시장은 미국 중간선거와 주요 고용 및 경기지표 발표를 앞두고 변동성이 확대될 것으로 예상된다.');
});

test('the economic calendar is kept only once it is on next week, in KST, with Korean names', () => {
  const window=weekWindow('2026-11-01');
  const lastWeek=[{title:'CB Consumer Confidence',country:'USD',date:'2026-10-27T10:00:00-04:00',impact:'Medium',forecast:'81.2',previous:'81.9'}];
  assert.equal(parseForexFactory(lastWeek,window).coversNextWeek,false);
  const feed=[
    {title:'ISM Manufacturing PMI',country:'USD',date:'2026-11-02T10:00:00-05:00',impact:'High',forecast:'49.5',previous:'49.1'},
    {title:'German Trade Balance',country:'EUR',date:'2026-11-02T02:00:00-05:00',impact:'Low',forecast:'',previous:''},
    {title:'Non-Farm Employment Change',country:'USD',date:'2026-11-06T08:30:00-05:00',impact:'High',forecast:'120K',previous:'98K'},
    {title:'Unemployment Rate',country:'USD',date:'2026-11-06T08:30:00-05:00',impact:'High',forecast:'4.4%',previous:'4.4%'},
    {title:'Caixin Services PMI',country:'CNY',date:'2026-11-04T20:45:00-05:00',impact:'Medium',forecast:'',previous:''},
  ];
  const {events,coversNextWeek}=parseForexFactory(feed,window);
  assert.equal(coversNextWeek,true);
  assert.deepEqual(events.map(item=>item.koreanTitle),['ISM 제조업 PMI','비농업 고용','실업률'],'low-impact and non-U.S. medium-impact releases are left out');
  assert.equal(events[1]!.kstLabel,'11/6(금) 22:30');
  assert.deepEqual(headlineEvents(events),['미국 ISM 지수','미국 고용보고서']);
  assert.equal(joinEvents(headlineEvents(events)),'미국 ISM 지수와 고용보고서');
  assert.deepEqual(koreanEventName('Core CPI m/m'),{name:'근원 소비자물가(CPI·전월비)',group:'CPI'});
  assert.deepEqual(koreanEventName('10-y Bond Auction'),{name:'10년물 국채 입찰',group:null});
});

test('the week\'s own MOTUS daily articles are linked; the weekly itself is not', () => {
  const entry=(title:string,published:string,url:string,term:string)=>({title:{$t:title},published:{$t:published},link:[{rel:'alternate',href:url}],category:[{term}]});
  const posts=parseMotusFeed({feed:{entry:[entry('뉴욕증시 3대 지수 하락…인텔 29% 급락','2026-10-31T09:22:42+09:00','https://motusnova.blogspot.com/2026/10/286-10-3.html','미국증시'),entry('[주간 증시] 지난주','2026-10-25T20:40:00+09:00','https://motusnova.blogspot.com/2026/10/w.html','주간 증시'),entry('코스피 반등','2026-10-26T06:30:00+09:00','https://motusnova.blogspot.com/2026/10/k.html','국내증시'),entry('오래된 글','2026-10-20T06:30:00+09:00','https://motusnova.blogspot.com/2026/10/o.html','국내증시')]}},weekWindow('2026-11-01'));
  assert.deepEqual(posts.map(item=>[item.title,item.category]),[['코스피 반등','KOREA_MARKET'],['뉴욕증시 3대 지수 하락…인텔 29% 급락','US_MARKET']]);
});

test('Clark M5 (12/13): the post\'s own label decides its category; a daily report is not an AI article', () => {
  const entry=(title:string,published:string,url:string,term:string)=>({title:{$t:title},published:{$t:published},link:[{rel:'alternate',href:url}],category:[{term}]});
  const posts=parseMotusFeed({feed:{entry:[
    entry('[데일리 리포트] 2026년 12월 1일 국내 증시·미국 증시·AI 핵심 정리','2026-10-27T05:40:00+09:00','https://motusnova.blogspot.com/2026/10/r.html','리포트'),
    entry('뉴욕증시 마감…엔비디아 AI 칩 우려에 급락','2026-10-28T06:45:00+09:00','https://motusnova.blogspot.com/2026/10/u.html','미국증시'),
    entry('코스피 마감, AI 반도체 강세','2026-10-28T17:10:00+09:00','https://motusnova.blogspot.com/2026/10/k2.html','국내증시'),
    entry('브로드컴 3.8% 상승…증권가가 짚은 AI 투자 쟁점','2026-10-29T12:30:00+09:00','https://motusnova.blogspot.com/2026/10/a.html','AI 인텔리전스')]}},weekWindow('2026-11-01'));
  assert.deepEqual(posts.map(item=>item.category),['DAILY_REPORT','US_MARKET','KOREA_MARKET','AI_INTELLIGENCE']);
});

const q=(label:string,group:WeeklyQuote['group'],changePct:number,weekClose:number,unit:WeeklyQuote['unit']='index',symbol=label):WeeklyQuote=>({symbol,label,group,unit,weekClose,weekCloseDate:'2026-10-30',priorClose:weekClose/(1+changePct/100),priorCloseDate:'2026-10-23',changePct,changeBp:unit==='yield'?-5:null,daily:[{date:'2026-10-29',close:weekClose*0.99},{date:'2026-10-30',close:weekClose}]});
function evidence(overrides:Partial<WeeklyEvidence>={}):WeeklyEvidence {
  return {window:weekWindow('2026-11-01'),collectedAt:'2026-11-01T11:40:00Z',audit:[],posts:[],
    quotes:[q('S&P 500','US_INDEX',-1.2,6700),q('나스닥','US_INDEX',-2.1,22500),q('다우존스','US_INDEX',-0.4,46000),q('코스피','KOREA_INDEX',3.2,5730.74),q('코스닥','KOREA_INDEX',-1.1,880),q('미국 10년물 국채금리','MACRO',-1,4.93,'yield'),q('원·달러 환율','MACRO',-0.5,1395.2,'fx'),
      q('엔비디아','US_STOCK',4,190,'price','NVDA'),q('인텔','US_STOCK',-25,24,'price','INTC'),q('애플','US_STOCK',1,260,'price','AAPL'),q('AMD','US_STOCK',-9,210,'price','AMD')],
    broker:[{broker:'유안타증권',title:'[주식시황 위클리] 주간:知',date:'2026-10-30',url:'https://stock.pstatic.net/stock-research/market/18/a.pdf',sentence:'반도체, IT하드웨어, 보험, 증권 업종 상승. 조선, 미디어, 기계 업종 하락',kind:'review'},
      {broker:'키움증권',title:'10/30 Weekly Macro',date:'2026-10-30',url:'https://stock.pstatic.net/stock-research/economy/39/b.pdf',sentence:'다음 주 금융시장은 미국 중간선거와 주요 고용 및 경기지표 발표를 앞두고 변동성이 확대될 것으로 예상된다.',kind:'outlook'}],
    calendar:parseForexFactory([{title:'ISM Manufacturing PMI',country:'USD',date:'2026-11-02T10:00:00-05:00',impact:'High',forecast:'49.5',previous:'49.1'},{title:'Non-Farm Employment Change',country:'USD',date:'2026-11-06T08:30:00-05:00',impact:'High',forecast:'120K',previous:'98K'}],weekWindow('2026-11-01')).events,calendarCoversNextWeek:true,...overrides};
}

test('the weekly article states only collected numbers, quotes brokers by name and previews next week', () => {
  const article=buildWeeklyArticle(evidence());
  assert.equal(article.readiness,'READY');
  assert.equal(article.title,'주간 증시 전망(11/2~11/6)｜미국 ISM 지수·고용보고서 주목…지난주 나스닥 2.1% 하락·코스피 3.2% 상승');
  assert.match(article.lead,/S&P 500 -1\.20%, 나스닥 -2\.10%, 다우존스 -0\.40%/);
  assert.match(article.lead,/미국 10년물 국채금리는 4\.93%로 한 주 사이 5bp 내렸다\./);
  assert.match(article.lead,/^이번 주\(11월 2~6일\)에는 미국 ISM 지수와 고용보고서가 예정돼 있다\./,'the lead opens with the week ahead');
  const html=renderWeeklyEditorialArticle(article).html;
  assert.match(html,/유안타증권은 10월 30일 「\[주식시황 위클리\] 주간:知」에서 “반도체, IT하드웨어, 보험, 증권 업종 상승\. 조선, 미디어, 기계 업종 하락”이라고 진단했다\./);
  assert.match(html,/11\/6\(금\) 22:30/);assert.match(html,/인텔\(INTC\)/);
  assert.match(html,/<table/);assert.doesNotMatch(html,/undefined|NaN/);
});

test('a week without next week\'s calendar waits unless it is the final attempt, and missing indexes always hold', () => {
  const early=buildWeeklyArticle(evidence({calendar:[],calendarCoversNextWeek:false}));
  assert.equal(early.readiness,'HOLD');assert.ok(early.reasons.includes('WEEKLY_CALENDAR_NOT_ON_NEXT_WEEK'));
  const final=buildWeeklyArticle(evidence({calendar:[],calendarCoversNextWeek:false}),{requireCalendar:false});
  assert.equal(final.readiness,'READY','broker outlook alone previews next week on the final attempt');
  assert.match(final.title,/^주간 증시 전망\(11\/2~11\/6\)｜주요 일정…지난주 /);
  const noKorea=buildWeeklyArticle(evidence({quotes:evidence().quotes.filter(item=>item.group!=='KOREA_INDEX')}),{requireCalendar:false});
  assert.ok(noKorea.reasons.includes('WEEKLY_KOREA_INDEX_MISSING'));
  const nothingAhead=buildWeeklyArticle(evidence({calendar:[],calendarCoversNextWeek:false,broker:evidence().broker.filter(item=>item.kind==='review')}),{requireCalendar:false});
  assert.ok(nothingAhead.reasons.includes('WEEKLY_NEXT_WEEK_EVIDENCE_MISSING'));
});

test('review fixes: a missing final bar is dropped, Sunday-evening Asia releases count as next week, tiny moves are not 0.0%', async () => {
  const {completeWeek}=await import('../src/operations/weekly-review.js');
  const late={...q('엔비디아','US_STOCK',4,190,'price','NVDA')},gap={...q('인텔','US_STOCK',-2,24,'price','INTC'),weekCloseDate:'2026-10-29'},holidayKr={...q('코스피','KOREA_INDEX',1,5000),weekCloseDate:'2026-10-29'};
  assert.deepEqual(completeWeek([late,gap,holidayKr]).map(item=>item.label),['엔비디아','코스피'],'a provider gap is dropped; a market-wide holiday is kept');
  const window=weekWindow('2026-11-01');
  const {events}=parseForexFactory([{title:'Caixin Manufacturing PMI',country:'CNY',date:'2026-11-01T20:45:00-05:00',impact:'High',forecast:'',previous:''},{title:'ISM Manufacturing PMI',country:'USD',date:'2026-11-02T10:00:00-05:00',impact:'High',forecast:'',previous:''}],window);
  assert.deepEqual(events.map(item=>item.kstLabel),['11/2(월) 10:45','11/3(화) 00:00']);assert.deepEqual(headlineEvents(events),['미국 ISM 지수','중국 차이신 PMI']);
  const flat=buildWeeklyArticle(evidence({quotes:evidence().quotes.map(item=>item.label==='나스닥'?{...item,changePct:-2.1}:item.label==='코스피'?{...item,changePct:0.03}:item)}));
  assert.match(flat.title,/코스피 0\.03% 상승/);
});

test('the U.S. election and key U.S. releases lead next week; untranslated foreign lines are dropped', () => {
  const {events}=parseForexFactory([
    {title:'ISM Manufacturing PMI',country:'USD',date:'2026-11-02T10:00:00-05:00',impact:'Medium',forecast:'54.7',previous:'54.5'},
    {title:'Congressional Elections',country:'USD',date:'2026-11-03T10:16:00-05:00',impact:'High',forecast:'',previous:''},
    {title:'Official Bank Rate',country:'GBP',date:'2026-11-05T07:00:00-05:00',impact:'High',forecast:'4.00%',previous:'3.75%'},
    {title:'BOE Gov Bailey Speaks',country:'GBP',date:'2026-11-05T07:00:00-05:00',impact:'High',forecast:'',previous:''},
    {title:'Non-Farm Employment Change',country:'USD',date:'2026-11-06T08:30:00-05:00',impact:'High',forecast:'63K',previous:'29K'},
  ],weekWindow('2026-11-01'));
  assert.deepEqual(events.map(item=>item.koreanTitle),['ISM 제조업 PMI','중간선거(상·하원 선거)','영란은행 기준금리 결정','비농업 고용']);
  assert.equal(events[1]!.kstLabel,'11/3(화) 미국 현지');
  assert.deepEqual(headlineEvents(events),['미국 중간선거','미국 고용보고서']);
  const article=buildWeeklyArticle(evidence({calendar:events}));
  assert.match(article.title,/｜미국 중간선거·고용보고서 주목…지난주 /);
  assert.match(article.lead,/미국 중간선거와 고용보고서가 예정돼 있다\./);
});

test('outlook first (owner 2026-11-16): the week ahead leads the post and large-cap earnings join the title', () => {
  const body={data:{rows:[
    {symbol:'NVDA',name:'NVIDIA Corporation',marketCap:'$4,012,345,678,901',time:'time-after-hours',fiscalQuarterEnding:'Oct/2026',epsForecast:'$1.20'},
    {symbol:'WMT',name:'Walmart Inc.',marketCap:'$812,000,000,000',time:'time-pre-market',fiscalQuarterEnding:'Oct/2026',epsForecast:'$0.60'},
    {symbol:'TINY',name:'Tiny Co',marketCap:'$2,000,000,000',time:'time-after-hours',fiscalQuarterEnding:'Sep/2026',epsForecast:''},
    {symbol:'BAD',name:'',marketCap:'N/A',time:'',fiscalQuarterEnding:'',epsForecast:''}]}};
  const rows=parseNasdaqEarnings(body,'2026-11-04');
  assert.deepEqual(rows.map(item=>[item.symbol,item.timing]),[['NVDA','AMC'],['WMT','BMO']],'small caps and malformed rows are dropped');
  assert.equal(rows[0]!.kstLabel,'11/5(목) 오전 (미국 11/4 장 마감 후)');
  assert.equal(rows[1]!.kstLabel,'11/4(수) 밤 (미국 장 시작 전)');
  assert.deepEqual(parseNasdaqEarnings({data:{rows:null}},'2026-11-04'),[]);
  const article=buildWeeklyArticle(evidence({earnings:rows}));
  // MO-82: Walmart (11/4 before the open) and Nvidia (11/4 after the close) are both known names, in Korean-time order.
  assert.equal(article.title,'주간 증시 전망(11/2~11/6)｜월마트·엔비디아 실적·ISM 지수·고용보고서 주목…지난주 나스닥 2.1% 하락·코스피 3.2% 상승');
  assert.ok(article.title.length<=WEEKLY_TITLE_MAX);
  assert.match(article.lead,/^이번 주\(11월 2~6일\)에는 엔비디아·월마트 실적 발표와 미국 ISM 지수·고용보고서가 예정돼 있다\./);
  const keys=article.sections.map(item=>item.key);
  assert.deepEqual(keys.slice(0,3),['weekly-calendar','weekly-earnings','weekly-broker-outlook'],'the week ahead comes before last week');
  assert.ok(keys.indexOf('weekly-scoreboard')>keys.indexOf('weekly-broker-outlook'));
  const html=renderWeeklyEditorialArticle({...article,heroImage:{url:'https://raw.githubusercontent.com/luinbiotech-lab/motus-intelligence/ops-data/data/weekly/2026-10-26/hero-0123456789ab.png',alt:'주간 증시 전망',width:1200,height:630}}).html;
  assert.match(html,/<img[^>]+data\/weekly\/2026-10-26\/hero-0123456789ab\.png/,'the weekly post carries its representative image');
  assert.match(html,/엔비디아\(NVDA\)/);assert.match(html,/4\.0조 달러/);assert.match(html,/Nasdaq 실적 발표 캘린더/);
  assert.doesNotMatch(html,/undefined|NaN/);
});

test('a long weekly title drops focus items instead of exceeding the limit', () => {
  const window=weekWindow('2026-11-01'),q=(label:string,changePct:number)=>({symbol:label,label,group:'US_INDEX',unit:'index',weekClose:1,weekCloseDate:'2026-10-30',priorClose:1,priorCloseDate:'2026-10-23',changePct,changeBp:null,daily:[]}) as WeeklyQuote;
  const title=weeklyTitle({nextStart:window.nextStart,nextEnd:window.nextEnd,earnings:['마이크로소프트·알파벳·메타 플랫폼스'],headline:['미국 소비자물가지수(CPI)','미국 생산자물가지수(PPI)'],usLead:q('S&P 500',2.51),kospi:q('코스피',-11.7)});
  assert.ok(title.length<=WEEKLY_TITLE_MAX,title);assert.match(title,/^주간 증시 전망\(11\/2~11\/6\)｜/);
});

// MO-29 / MOT-058: the 11/23~27 weekly had no 금통위 (11/26), no Thanksgiving holiday (11/26) or early close (11/27).
test('MO-29: next week\'s BOK 금통위 and NYSE holiday/early close come from the official tables, in KST', () => {
  const schedule=officialSchedule('2026-11-23','2026-11-27');
  assert.deepEqual(schedule.uncovered,[]);
  assert.deepEqual(schedule.items.map(item=>[item.date,item.kind]),[['2026-11-26','BOK_MPC'],['2026-11-26','NYSE_HOLIDAY'],['2026-11-27','NYSE_EARLY_CLOSE']]);
  assert.equal(schedule.items[2]!.kstClose,'11/28(토) 03:00','13:00 EST is 03:00 KST the next day');
  assert.equal(earlyCloseKst('2028-07-03'),'7/4(화) 02:00','13:00 EDT is 02:00 KST the next day');
  assert.deepEqual(officialSchedule('2026-11-30','2026-12-04').items,[],'a week with neither is empty, not an error');
});

test('MO-29: the 11/23 week table shows 금통위·휴장·조기 마감 and names each GDP line apart', () => {
  const window=weekWindow('2026-11-22'),raw=[
    {title:'Prelim GDP q/q',country:'USD',date:'2026-11-25T08:30:00-05:00',impact:'High',forecast:'3.5%',previous:'3.4%'},
    {title:'Prelim GDP Price Index q/q',country:'USD',date:'2026-11-25T08:30:00-05:00',impact:'Medium',forecast:'2.3%',previous:'2.3%'},
    {title:'Core PCE Price Index m/m',country:'USD',date:'2026-11-25T10:00:00-05:00',impact:'High',forecast:'0.2%',previous:'0.2%'}];
  const audit:Parameters<typeof withOfficialSchedule>[2]=[];
  const calendar=withOfficialSchedule(parseForexFactory(raw,window).events,window,audit);
  assert.deepEqual(audit.map(item=>[item.sourceId,item.status,item.count]),[['bok:mpc-schedule','PASS',1],['nyse:holiday-calendar','PASS',2],['krx:derivatives-schedule','PASS',0]]);
  const article=buildWeeklyArticle(evidence({window,calendar}));
  const table=article.sections.find(item=>item.key==='weekly-calendar')!.table!;
  const rows=table.rows.map(row=>row.slice(0,2).join(' | '));
  assert.deepEqual(rows,['11/25(수) 22:30 | 미국 국내총생산(GDP, 잠정치) ★','11/25(수) 22:30 | 미국 GDP 물가지수','11/26(목) | 한국 한은 금통위 기준금리 결정 ★','11/26(목) 00:00 | 미국 근원 PCE 물가(전월비) ★','11/26(목) 미국 현지 | 미국 뉴욕증시 휴장(추수감사절)','11/28(토) 03:00 | 미국 뉴욕증시 조기 마감(추수감사절 다음 날, 현지 13:00)']);
  assert.equal(new Set(rows.map(row=>row.split(' | ')[1])).size,rows.length,'no two rows read the same');
  assert.match(table.note!,/한국은행 발표 일정/);assert.match(table.note!,/NYSE 공식 일정/);
  assert.ok(article.sources.some(item=>/bok\.or\.kr/.test(item.url)));assert.ok(article.sources.some(item=>/theice\.com/.test(item.url)));
  // Title/lead priority is unchanged (PR #130 rule: U.S. high-impact first); 금통위 leads only when it is in the top two.
  assert.doesNotMatch(article.title,/금통위/);
});

test('MO-29: official rows survive the 20-row cap, and an uncovered year is a FAILED audit, not a guess', () => {
  const window=weekWindow('2026-11-22'),raw=Array.from({length:25},(_,i)=>({title:`Crude Oil Inventories`,country:'USD',date:`2026-11-2${3+(i%3)}T${String(8+(i%8)).padStart(2,'0')}:${String(i).padStart(2,'0')}:00-05:00`,impact:'Medium',forecast:'',previous:''}));
  const calendar=withOfficialSchedule(parseForexFactory(raw,window).events,window,[]);
  const kept=calendarRows(calendar);
  assert.equal(kept.length,20);assert.equal(kept.filter(item=>item.source).length,3);
  const later=weekWindow('2029-01-07'),audit:Parameters<typeof withOfficialSchedule>[2]=[];
  assert.deepEqual(withOfficialSchedule([],later,audit),[]);
  assert.deepEqual(audit.map(item=>[item.sourceId,item.status,item.error]),[['bok:mpc-schedule','FAILED','SCHEDULE_NOT_COVERED 2029-01-08~2029-01-12'],['nyse:holiday-calendar','FAILED','SCHEDULE_NOT_COVERED 2029-01-08~2029-01-12'],['krx:derivatives-schedule','FAILED','SCHEDULE_NOT_COVERED 2029-01-08~2029-01-12']]);
});

// MO-57: the 12/7~11 weekly had no 12/10 선물·옵션 동시만기 and no 12/11 코스피200 정기변경 (top '주간 증시 전망' posts had both).
test('MO-57: second-Thursday expiry and the KOSPI200 rebalance come from KRX rules, with no guess outside the checked months', () => {
  assert.deepEqual(['2026-12','2027-01','2027-02','2027-03','2027-04','2027-05'].map(secondThursday),['2026-12-10','2027-01-14','2027-02-11','2027-03-11','2027-04-08','2027-05-13']);
  const week=officialSchedule('2026-12-07','2026-12-11');
  assert.deepEqual(week.uncovered,[]);
  assert.deepEqual(week.items.map(item=>[item.date,item.kind,item.koreanTitle]),[['2026-12-10','KRX_EXPIRY','코스피200 선물·옵션 동시만기'],['2026-12-11','KOSPI200_REBALANCE','코스피200 정기변경 적용']]);
  assert.deepEqual(officialSchedule('2027-01-11','2027-01-15').items.map(item=>[item.date,item.kind,item.koreanTitle]),[['2027-01-14','BOK_MPC','한은 금통위 기준금리 결정'],['2027-01-14','KRX_EXPIRY','코스피200 옵션 만기']],'a non-quarterly month is options only');
  assert.deepEqual(officialSchedule('2027-03-08','2027-03-12').items.map(item=>item.koreanTitle),['코스피200 선물·옵션 동시만기']);
  // 2027-05-13 is 부처님오신날: KRX gives no holiday rule for monthly options, so May 2027 is reported as uncovered, not guessed.
  const may=officialSchedule('2027-05-10','2027-05-14');
  assert.equal(may.items.some(item=>item.kind==='KRX_EXPIRY'),false);
  assert.deepEqual(may.uncovered.filter(item=>item.source==='KRX'),[{source:'KRX',from:'2027-05-10',to:'2027-05-14'}]);
  assert.deepEqual(officialSchedule('2026-11-30','2026-12-04').items,[],'a week with none of them is still empty');
});

test('MO-57: the 12/7 week table shows 동시만기 and 정기변경 as official rows with the KRX note and sources', () => {
  const window=weekWindow('2026-12-06');
  assert.equal(window.nextStart,'2026-12-07');
  const raw=[{title:'CPI m/m',country:'USD',date:'2026-12-10T08:30:00-05:00',impact:'High',forecast:'0.3%',previous:'0.3%'}];
  const audit:Parameters<typeof withOfficialSchedule>[2]=[];
  const calendar=withOfficialSchedule(parseForexFactory(raw,window).events,window,audit);
  assert.deepEqual(audit.map(item=>[item.sourceId,item.status,item.count]),[['bok:mpc-schedule','PASS',0],['nyse:holiday-calendar','PASS',0],['krx:derivatives-schedule','PASS',2]]);
  const article=buildWeeklyArticle(evidence({window,calendar}));
  const table=article.sections.find(item=>item.key==='weekly-calendar')!.table!;
  const rows=table.rows.map(row=>row.slice(0,2).join(' | '));
  assert.ok(rows.includes('12/10(목) | 한국 코스피200 선물·옵션 동시만기'),rows.join('\n'));
  assert.ok(rows.includes('12/11(금) | 한국 코스피200 정기변경 적용'),rows.join('\n'));
  assert.ok(rows.indexOf('12/10(목) | 한국 코스피200 선물·옵션 동시만기')<rows.indexOf('12/11(금) | 한국 코스피200 정기변경 적용'));
  assert.match(table.note!,/한국거래소 규정·발표 기준/);
  assert.ok(article.sources.some(item=>/krx\.co\.kr/.test(item.url)));assert.ok(article.sources.some(item=>/mtn\.co\.kr/.test(item.url)));
  assert.doesNotMatch(article.title,/만기|정기변경/,'title priority is unchanged (Medium rows never lead)');
  assert.ok(calendarRows(calendar).filter(item=>item.source==='KRX').length===2);
});

test('MO-45: the weekly title leads with an earnings name Korean readers know, and English names read cleanly', () => {
  // The 11/30~12/4 rows as collected (ops-data data/weekly/2026-11-23/evidence.json).
  const body={data:{rows:[
    {symbol:'BHP',name:'BHP Group Limited',marketCap:'$178,525,585,000',time:'time-pre-market',fiscalQuarterEnding:'Dec/2026'},
    {symbol:'MRVL',name:'Marvell Technology, Inc.',marketCap:'$114,812,518,000',time:'time-after-hours',fiscalQuarterEnding:'Oct/2026'},
    {symbol:'CRM',name:'Salesforce, Inc.',marketCap:'$162,303,836,000',time:'time-after-hours',fiscalQuarterEnding:'Oct/2026'},
    {symbol:'BMO',name:'Bank Of Montreal',marketCap:'$110,999,085,000',time:'time-pre-market',fiscalQuarterEnding:'Oct/2026'},
    {symbol:'BNS',name:'Bank of Nova Scotia (The)',marketCap:'$103,520,068,000',time:'time-pre-market',fiscalQuarterEnding:'Oct/2026'},
    {symbol:'RY',name:'Royal Bank Of Canada',marketCap:'$261,089,018,000',time:'time-pre-market',fiscalQuarterEnding:'Oct/2026'},
    {symbol:'TD',name:'Toronto Dominion Bank (The)',marketCap:'$189,786,276,000',time:'time-pre-market',fiscalQuarterEnding:'Oct/2026'}]}};
  const rows=parseNasdaqEarnings(body,'2026-12-02');
  assert.deepEqual(titleEarnings(rows).slice(0,3).map(earningsName),['세일즈포스','마벨테크놀로지','Royal Bank of Canada'],'known names first, then market cap');
  assert.deepEqual(rows.map(earningsName),['BHP Group','마벨테크놀로지','세일즈포스','Bank of Montreal','Bank of Nova Scotia','Royal Bank of Canada','Toronto Dominion Bank']);
  const article=buildWeeklyArticle(evidence({earnings:rows}));
  // MO-82: both known names now share the title item, table (Korean-time) order; Royal Bank still never appears.
  assert.match(article.title,/｜세일즈포스·마벨테크놀로지 실적/);assert.doesNotMatch(article.title,/Royal Bank/);assert.ok(article.title.length<=WEEKLY_TITLE_MAX,article.title);
  assert.match(article.lead,/^이번 주\(11월 2~6일\)에는 세일즈포스·마벨테크놀로지 실적 발표/);
  const html=renderWeeklyEditorialArticle(article).html;
  assert.match(html,/Royal Bank of Canada\(RY\)/);assert.doesNotMatch(html,/\(The\)|Bank Of /);
  // With no known name the order stays market cap.
  assert.deepEqual(titleEarnings(rows.filter(item=>!item.koreanName)).map(item=>item.symbol).slice(0,2),['RY','TD']);
});

test('MO-82: the weekly title names two earnings when both are known names (12/14~12/18 week, Oracle first)', () => {
  // The 12/14~12/18 rows as collected (ops-data data/weekly/2026-12-07/evidence.json, earnings).
  const rows:EarningsEvent[]=[
    {date:'2026-12-14',symbol:'ORCL',name:'Oracle Corporation',koreanName:'오라클',marketCapUsd:292576690000,timing:'AMC',kstLabel:'12/15(화) 오전 (미국 12/14 장 마감 후)',fiscalQuarter:'Nov/2026'},
    {date:'2026-12-15',symbol:'BHP',name:'BHP Group Limited',koreanName:null,marketCapUsd:190301733000,timing:'UNKNOWN',kstLabel:'미국 12/15(화) (발표 시각 미정)',fiscalQuarter:'Sep/2026'},
    {date:'2026-12-17',symbol:'MU',name:'Micron Technology, Inc.',koreanName:'마이크론',marketCapUsd:803991260000,timing:'AMC',kstLabel:'12/18(금) 오전 (미국 12/17 장 마감 후)',fiscalQuarter:'Nov/2026'},
    {date:'2026-12-17',symbol:'ACN',name:'Accenture plc',koreanName:'액센추어',marketCapUsd:161047544000,timing:'BMO',kstLabel:'12/17(목) 밤 (미국 장 시작 전)',fiscalQuarter:'Nov/2026'}];
  assert.deepEqual(titleEarningsNames(titleEarnings(rows)),['오라클·마이크론'],'two largest known names, in Korean-time order');
  const article=buildWeeklyArticle(evidence({earnings:rows}));
  assert.match(article.title,/｜오라클·마이크론 실적·/);assert.ok(article.title.length<=WEEKLY_TITLE_MAX,article.title);
  assert.match(article.lead,/^이번 주\(11월 2~6일\)에는 마이크론·오라클 실적 발표/,'the lead is unchanged');
  // The 12/13 published title with the 12/14 rule: same items, Oracle added.
  const window=weekWindow('2026-12-13'),usLead={...q('다우존스','US_INDEX',-3.48,48993.88)},kospi={...q('코스피','KOREA_INDEX',-3.38,5064.32)};
  assert.equal(weeklyTitle({nextStart:window.nextStart,nextEnd:window.nextEnd,earnings:titleEarningsNames(titleEarnings(rows)),headline:['미국 PPI','소매판매'],usLead,kospi}),
    '주간 증시 전망(12/14~12/18)｜오라클·마이크론 실적·PPI·소매판매 주목…지난주 다우존스 3.5% 하락·코스피 3.4% 하락');
  // A second name readers do not know is never added; with no known name the single top row stays.
  assert.deepEqual(titleEarningsNames(titleEarnings(rows.filter(item=>item.symbol!=='MU'&&item.symbol!=='ACN'))),['오라클']);
  assert.deepEqual(titleEarningsNames(titleEarnings(rows.filter(item=>item.symbol==='BHP'))),['BHP Group']);
  assert.deepEqual(titleEarningsNames([]),[]);
  // A pair too long for the title falls back to one name instead of losing the earnings item.
  const long=rows.map(item=>item.koreanName?{...item,koreanName:item.koreanName+'테크놀로지홀딩스그룹'}:item);
  const fallback=buildWeeklyArticle(evidence({earnings:long}));
  assert.ok(fallback.title.length<=WEEKLY_TITLE_MAX,fallback.title);assert.match(fallback.title,/｜마이크론테크놀로지홀딩스그룹 실적/);
});

test('Clark M5 (12/7): CPI m/m and y/y rows say which is which, and FOMC projections read in Korean', () => {
  assert.equal(koreanEventName('CPI m/m').name,'소비자물가(CPI·전월비)');
  assert.equal(koreanEventName('CPI y/y').name,'소비자물가(CPI·전년비)');
  assert.equal(koreanEventName('Core CPI y/y').name,'근원 소비자물가(CPI·전년비)');
  assert.equal(koreanEventName('Prelim GDP q/q').name,'국내총생산(GDP, 잠정치)');
  assert.deepEqual(koreanEventName('FOMC Economic Projections'),{name:'FOMC 경제전망(점도표)',group:'FOMC'});
});

test('Clark M6 (12/7): a 3%+ KOSPI move on the last session is named after the weekly figure', () => {
  const kospi:WeeklyQuote={...q('코스피','KOREA_INDEX',6.63,5241.55),daily:[{date:'2026-12-03',close:5517.98},{date:'2026-12-04',close:5241.55}]};
  const quotes=evidence().quotes.map(item=>item.label==='코스피'?kospi:item);
  assert.match(buildWeeklyArticle(evidence({quotes})).lead,/다만 코스피는 주 마지막 거래일인 12월 4일 하루에만 5\.01% 내렸다\./);
  assert.doesNotMatch(buildWeeklyArticle(evidence()).lead,/주 마지막 거래일인/,'a 1% last-day move is not singled out');
  const down:WeeklyQuote={...kospi,changePct:-6.2};
  const lead=buildWeeklyArticle(evidence({quotes:evidence().quotes.map(item=>item.label==='코스피'?down:item)})).lead;
  assert.match(lead,/특히 코스피는 주 마지막 거래일인/,'same direction as the week is not a contrast');
  assert.doesNotMatch(lead,/다만 코스피는/);
  const noKosdaq=evidence({quotes}).quotes.filter(item=>item.label!=='코스닥');
  assert.doesNotMatch(buildWeeklyArticle(evidence({quotes:noKosdaq})).lead,/주 마지막 거래일인/,'no weekly KOSPI line, no last-day sentence');
});

test('review a37d777: a daily report is left out of the daily-article list; the articles stay', () => {
  const posts=[{title:'코스피 반등',url:'https://motusnova.blogspot.com/2026/10/k.html',publishedAt:'2026-10-27T08:10:00Z',category:'KOREA_MARKET' as const},
    {title:'[데일리 리포트] 2026년 10월 27일 국내 증시·미국 증시·AI 핵심 정리',url:'https://motusnova.blogspot.com/2026/10/r.html',publishedAt:'2026-10-27T20:40:00Z',category:'DAILY_REPORT' as const}];
  const article=buildWeeklyArticle(evidence({posts}));
  const section=article.sections.find(item=>item.key==='weekly-daily')!;
  assert.deepEqual(section.links!.map(link=>[link.label,link.meta]),[['코스피 반등','10월 27일(화) · 국내증시']]);
});

test('12/13 weekly draft: the earnings table follows Korean time, so a US pre-market release precedes a same-day after-close one', () => {
  const day=(date:string,rows:Array<Record<string,string>>)=>parseNasdaqEarnings({data:{rows}},date);
  const rows=[
    ...day('2026-12-14',[{symbol:'ORCL',name:'Oracle Corporation',marketCap:'$292,600,000,000',time:'time-after-hours',fiscalQuarterEnding:'Nov/2026'}]),
    ...day('2026-12-15',[{symbol:'BHP',name:'BHP Group Limited',marketCap:'$190,300,000,000',time:'time-not-supplied',fiscalQuarterEnding:'Sep/2026'}]),
    ...day('2026-12-17',[{symbol:'MU',name:'Micron Technology, Inc.',marketCap:'$804,000,000,000',time:'time-after-hours',fiscalQuarterEnding:'Nov/2026'},
      {symbol:'ACN',name:'Accenture plc',marketCap:'$161,000,000,000',time:'time-pre-market',fiscalQuarterEnding:'Nov/2026'}])];
  assert.deepEqual(earningsTableOrder(rows).map(item=>item.symbol),['ORCL','BHP','ACN','MU']);
  assert.equal(earningsName(rows.find(item=>item.symbol==='ACN')!),'액센추어','12/13: Korean readers know Accenture by its Korean name');
  assert.equal(fiscalQuarterLabel('Nov/2026'),'2026년 11월 마감');
  assert.equal(fiscalQuarterLabel(''),'-');
  assert.equal(fiscalQuarterLabel('FY2026'),'FY2026');
  const html=renderWeeklyEditorialArticle(buildWeeklyArticle(evidence({earnings:rows}))).html;
  assert.ok(html.indexOf('ACN')<html.indexOf('(MU)'),'Accenture (Korea 12/17 night) is listed before Micron (Korea 12/18 morning)');
  assert.match(html,/2026년 11월 마감/);assert.doesNotMatch(html,/Nov\/2026/);
});

/* MO-84 (12/14 주간 글, 루인 리뷰): 네이버 상세 요약이 지난주 업종 문장으로 끝나 전망 0 → 첨부 PDF 앞쪽 요약에서 원문 그대로 1문장. */
// pdftotext(비레이아웃) 출력 형태를 줄인 발췌. 실제 12/11 유안타 「반등의 조건 (12월 3주)」 2쪽에서 문장 3개만 옮김.
const YUANTA_PDF_EXCERPT=['11 December, 2026 Yuanta Research','','반등의 조건 (12월 3주)','•','',
  '주간(12/4~12/10) KOSPI와 KOSDAQ은 각각 3% 하락했습니다. FOMC와 브로드컴 실적, 엔비디아',
  '분기보고서 제출 등 주요 이벤트를 앞두고 외국인의 차익실현 매물이 출회됐습니다.','','•','',
  '결국 반등의 조건은 외국인 수급 복귀와 AI 관련 이익 불확실성 완화입니다. 다음 주에도 오라클과 마이크론 실적, 미국',
  '생산자물가 등 주요 이벤트가 남아 있어 변동성은 지속될 전망입니다.','\f• 본 자료는 투자자의 투자판단에 참고가 되는 정보제공을 목적으로 작성된 참고 자료입니다.'].join('\n');
const YUANTA_OUTLOOK='다음 주에도 오라클과 마이크론 실적, 미국 생산자물가 등 주요 이벤트가 남아 있어 변동성은 지속될 전망입니다.';
const YUANTA_SUMMARY='<p><strong>주간 주식시장 Review : 전주 급반등분 일부 이탈</strong></p><p>- 주간 KOSPI, KOSDAQ 각각 -3.4%, -3.1% 하락. 외국인 매도는 반도체와 대형주에 집중</p><p>- 비철금속, 철강, 통신 업종 상승. 반도체, IT하드웨어, 기계 업종 하락</p>';
const YUANTA_PDF='https://stock.pstatic.net/stock-research/market/18/20261211_market_774354000.pdf';

test('MO-84: a broker PDF gives the week-ahead sentence verbatim, not a last-week sentence that merely says 앞두고', () => {
  // Before: the Naver summary alone has no outlook (the 12/14 weekly article showed only 키움).
  assert.equal(pickBrokerSentences(summarySentences(YUANTA_SUMMARY)).outlook,null);
  const sentences=pdfSummarySentences(YUANTA_PDF_EXCERPT);
  assert.ok(sentences.includes('FOMC와 브로드컴 실적, 엔비디아 분기보고서 제출 등 주요 이벤트를 앞두고 외국인의 차익실현 매물이 출회됐습니다.'),'wrapped lines are joined');
  assert.ok(!sentences.some(text=>/본 자료/.test(text)),'compliance boilerplate is not a sentence');
  assert.equal(pickPdfOutlook(sentences),YUANTA_OUTLOOK);
  assert.equal(pickPdfOutlook(pdfSummarySentences('• 주간(12/4~12/10) KOSPI는 FOMC를 앞두고 외국인 매도에 3% 하락했습니다.')),null,'review-only PDF adds nothing');
  // Review 52cafdc: '이번 주' in a Friday note is the past week; the real outlook after it is the one picked.
  assert.equal(pickPdfOutlook(['이번 주 코스피는 FOMC 결과에 주목하며 외국인 순매도 속에 2.1% 하락했습니다.','다음 주에도 금리 경로에 대한 불확실성으로 코스피 변동성은 지속될 전망입니다.']),'다음 주에도 금리 경로에 대한 불확실성으로 코스피 변동성은 지속될 전망입니다.');
  for(const text of ['이번 주 증시는 금리 인상 가능성이 부각되며 약세를 이어갔다.','이번 주 반도체 업종은 마이크론 실적이 변수로 작용하며 급등했다.','다음 주를 앞두고 코스피는 관망세 속에 변동성이 주목받으며 하락했습니다.'])
    assert.equal(pickPdfOutlook([text]),null,text);
});

function researchFetcher(pdf:{ok:boolean}):typeof fetch {
  return (async (input:string|URL|Request)=>{
    const url=String(input);
    const body=(value:unknown)=>new Response(JSON.stringify(value),{status:200,headers:{'content-type':'application/json'}});
    if(url.startsWith('https://m.stock.naver.com/api/research/market?'))return body([{researchId:38487,title:'[주식시황 위클리] 주간:知 - 반등의 조건 (12월 3주)',brokerName:'유안타증권',writeDate:'2026-12-11'}]);
    if(url.startsWith('https://m.stock.naver.com/api/research/market/38487'))return body({researchContent:{attachUrl:YUANTA_PDF,content:YUANTA_SUMMARY}});
    if(url.startsWith('https://m.stock.naver.com/api/research/'))return body([]);
    if(url===YUANTA_PDF)return new Response(pdf.ok?new Uint8Array([37,80,68,70]):'gone',{status:pdf.ok?200:404});
    throw new Error('unexpected '+url);
  }) as typeof fetch;
}

test('MO-84: collectWeeklyResearch adds the PDF outlook with broker, date and PDF link, and audits the PDF read', async () => {
  const audit:Parameters<typeof collectWeeklyResearch>[2]=[];
  const quotes=await collectWeeklyResearch(weekWindow('2026-12-13'),researchFetcher({ok:true}),audit,8,async bytes=>{assert.equal(bytes.length,4);return YUANTA_PDF_EXCERPT});
  const outlook=quotes.find(item=>item.kind==='outlook');
  assert.deepEqual(outlook,{broker:'유안타증권',title:'[주식시황 위클리] 주간:知 - 반등의 조건 (12월 3주)',date:'2026-12-11',url:YUANTA_PDF,sentence:YUANTA_OUTLOOK,kind:'outlook'});
  assert.ok(quotes.some(item=>item.kind==='review'),'the summary review line is still used');
  assert.deepEqual(audit.find(item=>item.sourceId==='naver-research-pdf:market:38487'),{sourceId:'naver-research-pdf:market:38487',url:YUANTA_PDF,status:'PASS',count:1,error:null});
});

test('MO-84: an unreadable PDF adds no outlook and is audited as FAILED, the review stays', async () => {
  for(const [pdf,reader,error] of [[{ok:false},async()=>YUANTA_PDF_EXCERPT,'HTTP_404'],[{ok:true},async()=>{throw new Error('PDFTOTEXT_UNAVAILABLE')},'PDFTOTEXT_UNAVAILABLE']] as const){
    const audit:Parameters<typeof collectWeeklyResearch>[2]=[];
    const quotes=await collectWeeklyResearch(weekWindow('2026-12-13'),researchFetcher(pdf),audit,8,reader);
    assert.equal(quotes.filter(item=>item.kind==='outlook').length,0);
    assert.equal(quotes.filter(item=>item.kind==='review').length,1);
    assert.equal(audit.find(item=>item.sourceId==='naver-research-pdf:market:38487')?.error,error);
  }
});

// MO-99: the 12/27 post (refreshed 12/28 07:34 KST) quoted only 키움 Weekly Macro; the Korean weeklies are listed on Monday.
test('MO-99: collectWeeklyResearch traces each list\'s newest item and what became of every weekly-titled note in the window', async () => {
  const lists:Record<string,unknown[]>={
    market:[{researchId:38634,title:'마켓레이더 - 반도체 피해 가는 산타(12월 28일)',brokerName:'신한투자증권',writeDate:'2026-12-24'},
      {researchId:38571,title:'주간 증시 브리핑',brokerName:'유진투자증권',writeDate:'2026-12-21'}],
    invest:[{researchId:41250,title:'[Hana China Weekly] 화웨이와 CXMT 공급 확대가 더 시급해진 상황',brokerName:'하나증권',writeDate:'2026-12-24'},
      {researchId:41202,title:'12/21, Kiwoom Weekly_연말 한산함 속에서 수익률 따라잡기',brokerName:'키움증권',writeDate:'2026-12-21'}],
    economy:[{researchId:14165,title:'12/24 Weekly Macro : 연말 금융시장 동향과 주요 경제지표 점검',brokerName:'키움증권',writeDate:'2026-12-24'},
      {researchId:14160,title:'12/23 Weekly Credit : 연말 크레딧',brokerName:'키움증권',writeDate:'2026-12-23'}],
  };
  const fetcher=(async (input:string|URL|Request)=>{
    const url=String(input),body=(value:unknown)=>new Response(JSON.stringify(value),{status:200,headers:{'content-type':'application/json'}});
    const list=url.match(/^https:\/\/m\.stock\.naver\.com\/api\/research\/(market|invest|economy)\?/);if(list)return body(lists[list[1]!]);
    if(url.startsWith('https://m.stock.naver.com/api/research/economy/14165'))return body({researchContent:{attachUrl:null,content:'<p>- 다음 주는 미국 FOMC 의사록을 통해 2027년 연준의 추가 긴축 가능성을 점검하는 한 주가 될 전망이다.</p><p>- 이번 주 미국 증시는 연말 한산한 거래 속에 S&P 500이 1.2% 상승 마감했다.</p>'}});
    throw new Error('unexpected '+url);
  }) as typeof fetch;
  const audit:Parameters<typeof collectWeeklyResearch>[2]=[];
  const trace={window:{from:'',to:''},lists:[],candidates:[]} as NonNullable<Parameters<typeof collectWeeklyResearch>[5]>;
  const quotes=await collectWeeklyResearch(weekWindow('2026-12-28'),fetcher,audit,8,async()=>'',trace);
  assert.deepEqual(trace.window,{from:'2026-12-23',to:'2026-12-28'});
  assert.deepEqual(trace.lists,[{category:'market',count:2,newestWriteDate:'2026-12-24',newestResearchId:38634},{category:'invest',count:2,newestWriteDate:'2026-12-24',newestResearchId:41250},{category:'economy',count:2,newestWriteDate:'2026-12-24',newestResearchId:14165}]);
  assert.deepEqual(trace.candidates.map(row=>[row.researchId,row.verdict]),[[41250,'EXCLUDED_TOPIC'],[14165,'USED'],[14160,'EXCLUDED_TOPIC']],'daily notes and notes before the window are not listed');
  assert.ok(quotes.every(item=>item.broker==='키움증권'));
  // Without a trace the result is the same (the trace changes nothing the article uses).
  assert.deepEqual(await collectWeeklyResearch(weekWindow('2026-12-28'),fetcher,[],8,async()=>''),quotes);
});

// LUIN review MOTUS-392: the other verdicts, a failed or empty list, and nothing of the trace in the post.
test('MO-99: trace verdicts SAME_SERIES, NO_SENTENCE, DETAIL_FAILED, NOT_REACHED; a failed list is left out of lists', async () => {
  const good='<p>- 다음 주는 미국 FOMC 의사록을 통해 2027년 연준의 추가 긴축 가능성을 점검하는 한 주가 될 전망이다.</p><p>- 이번 주 미국 증시는 연말 한산한 거래 속에 S&P 500이 1.2% 상승 마감했다.</p>';
  const lists:Record<string,unknown[]|null>={
    market:null,
    invest:[{researchId:5,title:'Kiwoom Weekly_연말 공방전',brokerName:'키움증권',writeDate:'2026-12-28'},
      {researchId:4,title:'Kiwoom Weekly_연말 한산함',brokerName:'키움증권',writeDate:'2026-12-24'},
      {researchId:3,title:'주간 증시 브리핑',brokerName:'유진투자증권',writeDate:'2026-12-24'},
      {researchId:2,title:'Weekly Guide Book(2026/12/24)',brokerName:'신한투자증권',writeDate:'2026-12-23'},
      {researchId:1,title:'주간 시장 점검',brokerName:'하나증권',writeDate:'2026-12-23'}],
    economy:[],
  };
  const fetcher=(async (input:string|URL|Request)=>{
    const url=String(input),body=(value:unknown)=>new Response(JSON.stringify(value),{status:200,headers:{'content-type':'application/json'}});
    const list=url.match(/^https:\/\/m\.stock\.naver\.com\/api\/research\/(market|invest|economy)\?/);
    if(list){const rows=lists[list[1]!];return rows?body(rows):new Response('no',{status:403})}
    const id=Number(url.match(/\/invest\/(\d+)$/)?.[1]);
    if(id===5)return body({researchContent:{attachUrl:null,content:good}});
    if(id===3)return body({researchContent:{attachUrl:null,content:'<p>본 자료는 투자 판단의 참고용입니다.</p>'}});
    if(id===2)return new Response('gone',{status:500});
    throw new Error('unexpected '+url);
  }) as typeof fetch;
  const trace={window:{from:'',to:''},lists:[],candidates:[]} as NonNullable<Parameters<typeof collectWeeklyResearch>[5]>;
  // limit 1: once one note gives a review and an outlook, the rest are not reached.
  const audit:Parameters<typeof collectWeeklyResearch>[2]=[];
  await collectWeeklyResearch(weekWindow('2026-12-28'),fetcher,audit,1,async()=>'',trace);
  assert.deepEqual(trace.lists.map(row=>[row.category,row.count]),[['invest',5],['economy',0]],'the failed market list has no row; its FAILED stays in audit');
  assert.equal(audit.find(item=>item.sourceId==='naver-research:market')?.status,'FAILED');
  assert.deepEqual(trace.lists[1],{category:'economy',count:0,newestWriteDate:null,newestResearchId:null});
  assert.deepEqual(trace.candidates.map(row=>[row.researchId,row.verdict]),[[5,'USED'],[4,'NOT_REACHED'],[3,'NOT_REACHED'],[2,'NOT_REACHED'],[1,'NOT_REACHED']]);
  // A larger limit reaches every note.
  await collectWeeklyResearch(weekWindow('2026-12-28'),fetcher,[],8,async()=>'',trace);
  assert.deepEqual(trace.candidates.map(row=>[row.researchId,row.verdict]),[[5,'USED'],[4,'SAME_SERIES'],[3,'NO_SENTENCE'],[2,'DETAIL_FAILED'],[1,'DETAIL_FAILED']]);
});

test('MO-99: the research trace never reaches the weekly post', () => {
  const marker='TRACE-ONLY-주간 노트 제목';
  const base=evidence(),traced={...base,researchTrace:{window:{from:'2026-10-28',to:'2026-11-01'},lists:[{category:'invest' as const,count:1,newestWriteDate:'2026-10-30',newestResearchId:9}],candidates:[{category:'invest' as const,researchId:9,writeDate:'2026-10-30',broker:'테스트증권',title:marker,verdict:'EXCLUDED_TOPIC' as const}]}};
  const plain=renderWeeklyEditorialArticle(buildWeeklyArticle(base)).html,withTrace=renderWeeklyEditorialArticle(buildWeeklyArticle(traced)).html;
  assert.ok(!withTrace.includes(marker));
  assert.equal(withTrace,plain);
});

// MO-98: the 12/21~25 weekly table showed the NYSE 12/25 holiday only; KRX was closed that day too (and 12/31·1/1 next).
test('MO-98: KRX holidays come from the market calendar list into the weekly table, named only where certain', () => {
  assert.deepEqual(officialSchedule('2026-12-21','2026-12-25').items.filter(item=>item.kind==='KRX_HOLIDAY').map(item=>[item.date,item.koreanTitle]),[['2026-12-25','국내 증시 휴장(성탄절)']]);
  assert.deepEqual(officialSchedule('2026-12-28','2027-01-01').items.filter(item=>item.kind==='KRX_HOLIDAY').map(item=>[item.date,item.koreanTitle]),[['2026-12-31','국내 증시 휴장(연말 휴장)'],['2027-01-01','국내 증시 휴장(새해 첫날)']]);
  for(const date of Object.keys(KRX_HOLIDAY_NAMES))assert.ok(koreaMarketHolidays().includes(date),`named date ${date} must be a KRX holiday in market-calendar.ts`);
  assert.equal(officialSchedule('2027-07-19','2027-07-19').items[0]!.koreanTitle,'국내 증시 휴장','an unnamed holiday carries no guessed reason');
  assert.deepEqual(officialSchedule('2026-11-30','2026-12-04').items,[],'a week without one is still empty');
  assert.equal(officialSchedule('2029-01-01','2029-01-05').items.some(item=>item.kind==='KRX_HOLIDAY'),false,'an unverified year adds no holiday');
});

test('MO-98: the 12/28 week table shows 국내 휴장 12/31·1/1 next to the NYSE 1/1 row, with the KRX note and source', () => {
  const window=weekWindow('2026-12-27');
  assert.equal(window.nextStart,'2026-12-28');
  const raw=[{title:'CB Consumer Confidence',country:'USD',date:'2026-12-29T10:00:00-05:00',impact:'High',forecast:'',previous:''}];
  const audit:Parameters<typeof withOfficialSchedule>[2]=[];
  const calendar=withOfficialSchedule(parseForexFactory(raw,window).events,window,audit);
  assert.deepEqual(audit.find(item=>item.sourceId==='krx:derivatives-schedule')&&[audit.find(item=>item.sourceId==='krx:derivatives-schedule')!.status,audit.find(item=>item.sourceId==='krx:derivatives-schedule')!.count],['PASS',2]);
  const article=buildWeeklyArticle(evidence({window,calendar}));
  const table=article.sections.find(item=>item.key==='weekly-calendar')!.table!;
  const rows=table.rows.map(row=>row.slice(0,2).join(' | '));
  assert.ok(rows.includes('12/31(목) | 한국 국내 증시 휴장(연말 휴장)'),rows.join('\n'));
  assert.ok(rows.includes('1/1(금) | 한국 국내 증시 휴장(새해 첫날)'),rows.join('\n'));
  assert.ok(rows.some(row=>/뉴욕증시 휴장\(새해 첫날\)/.test(row)),rows.join('\n'));
  assert.match(table.note!,/국내 휴장은 한국거래소 휴장일 기준이다/);
  assert.doesNotMatch(table.note!,/만기·정기변경/,'the note names only what is in the table');
  assert.ok(article.sources.some(item=>item.label==='한국거래소 휴장일 안내'&&/krx\.co\.kr/.test(item.url)));
  assert.doesNotMatch(article.title,/휴장/,'title priority is unchanged (Medium rows never lead)');
  const christmas=withOfficialSchedule([],weekWindow('2026-12-20'),[]);
  assert.deepEqual(christmas.filter(item=>item.source==='KRX').map(item=>item.koreanTitle),['국내 증시 휴장(성탄절)']);
  assert.ok(christmas.some(item=>item.source==='NYSE'&&item.koreanTitle==='뉴욕증시 휴장(성탄절)'));
});

test('MO-95 calendar shadow keeps Nasdaq rows per next-week day and records a failure without throwing', async () => {
  const seen:string[]=[];
  const fetcher=(async(url:unknown)=>{seen.push(String(url));if(String(url).endsWith('2026-12-29'))return new Response('no',{status:403});return new Response(JSON.stringify({data:{rows:[{eventName:'x'}]}}),{status:200})}) as unknown as typeof fetch;
  const out=await collectCalendarShadow(weekWindow('2026-12-27'),fetcher);
  assert.equal(seen.length,out.length);
  assert.equal(out[0]?.date,'2026-12-28');
  assert.deepEqual([out[0]?.status,out[0]?.count],['PASS',1]);
  assert.deepEqual([out[1]?.status,out[1]?.error,out[1]?.rows.length],['FAILED','HTTP_403',0]);
});
