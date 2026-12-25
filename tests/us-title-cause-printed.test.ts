// MOT-110 (Clark motus-intelligence#196): the 12/22 US close (Nasdaq -1.08%, all three down) was titled
// '3대 지수 하락·나스닥 1.1% 하락…AMD 5.8% 급락' with no cause, while the brokers' lines said chip export controls and an
// Nvidia credit downgrade. The title cause now also takes anchored event shapes and a stock-group step, and only from
// quotes the article prints (printedUSQuotes), with the direction and any percentage checked against the measured closes.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {usTitleCause,usTitle,usCloseTitle,type USTitleParts} from '../src/operations/market-deep-collect.js';
import {printedUSQuotes,usPressText} from '../src/publishers/press-article.js';
import type {USMarketDailyViewModel} from '../src/intelligence/daily-masters.js';

// The 12/22 session in the order the collector passes it (history.series: S&P 500, Nasdaq, Dow).
const NAMES=['S&P 500','나스닥','다우'],C1222=[-0.42,-1.08,-0.04];
// The four US broker lines of the 12/23 morning (ops-data 2026-12-23/us/live-unit.json): 신한, SK, KB, KB (stock note).
const SHINHAN="S&P, NVDA(-4.6%) 신용등급 'AA-' 강등+부정적 전망 제시에 추가 강등 우려";
const SK='엔비디아 신용등급 강등까지 겹치며 반도체주 급락, 3대 지수 5거래일 만에 하락';
const KB='중동지역 무력 충돌로 유가가 급등해 인플레 및 추가 금리인상 경계심이 높아진 점도 영향, 반도체 중심 하락';
const KB_NOTE='대중국 반도체 수출 규제 강화 법인이 하원에서도 통과된 가운데, 엔비디아 신용등급 강등 더해지며 증시 약세';
const LINES_1222=[SHINHAN,SK,KB,KB_NOTE];

test('12/22: the real broker lines give the cause, and the title stays within 65 characters', () => {
  assert.equal(usTitleCause(LINES_1222,C1222,NAMES),'엔비디아 신용등급 강등');
  // The order given in the order (Dow, S&P, Nasdaq) has no percentage to check, so it gives the same cause.
  assert.equal(usTitleCause(LINES_1222,[-0.04,-0.42,-1.08]),'엔비디아 신용등급 강등');
  // Only the SK line has an anchored shape: 신한 is a forecast, KB has no index, the KB note names China and a bare '증시'.
  for(const line of [SHINHAN,KB,KB_NOTE])assert.equal(usTitleCause([line],C1222,NAMES),null,line);
  const title=usTitle('12월 22일 ','엔비디아 신용등급 강등','3대 지수 하락·나스닥 1.1% 하락','AMD 5.8% 급락');
  assert.equal(title,'12월 22일 뉴욕증시 마감, 엔비디아 신용등급 강등에 3대 지수 하락·나스닥 1.1% 하락…AMD 5.8% 급락');
  assert.ok(title.length<=65);
});

const load=(name:string)=>JSON.parse(readFileSync(new URL(`../../tests/fixtures/${name}`,import.meta.url),'utf8')) as USMarketDailyViewModel;
const d23=load('us-view-20261223.json');
const PARTS:USTitleParts={prefix:'12월 22일 ',indexPhrase:'3대 지수 하락·나스닥 1.1% 하락',focus:'AMD 5.8% 급락',changes:C1222,names:NAMES};
const withSection=(view:USMarketDailyViewModel,key:string,paragraphs:Array<{text:string}>)=>({...view,deepSections:(view.deepSections??[]).map(item=>item.key===key?{...item,paragraphs}:item)}) as USMarketDailyViewModel;
// The us-causes section of the 12/23 live unit (4 brokers).
const LIVE_CAUSES=[
  {text:'MOTUS 정리: 증권사 4곳의 리포트를 대조하면 반도체(신한투자증권·SK증권·KB증권), AI 투자(신한투자증권·KB증권)가 공통으로 꼽힌 배경이다.'},
  {text:`신한투자증권은 「Daily Market Digest (12월 23일)」 보고서에서 “${SHINHAN}”라고 진단했다.`},
  {text:`SK증권은 「SK증권 아침에 슥_2026.12.23」 보고서에서 “${SK}”라고 진단했다.`},
  {text:`KB증권은 「12/23 KB 리서치 모닝코멘트」에서 “${KB}”이라고 진단했다.`},
];

test('the cause comes only from a quote the article prints', () => {
  // As published (KB lines only): the SK line was never collected into the article, so no cause.
  assert.ok(printedUSQuotes(d23).includes(KB_NOTE));
  assert.equal(usCloseTitle(d23,PARTS),'12월 22일 뉴욕증시 마감, 3대 지수 하락·나스닥 1.1% 하락…AMD 5.8% 급락');
  // The 4-broker run prints the SK line in the lead, so its cause reaches the title.
  const live=withSection(d23,'us-causes',LIVE_CAUSES);
  assert.ok(printedUSQuotes(live).includes(SK));
  assert.equal(usCloseTitle(live,PARTS),'12월 22일 뉴욕증시 마감, 엔비디아 신용등급 강등에 3대 지수 하락·나스닥 1.1% 하락…AMD 5.8% 급락');
  // The same line only in a broker summary ('요약:', never quoted in the article) gives nothing.
  const summary=withSection(d23,'us-broker-analysis',[{text:`SK증권은 12월 23일 「아침에 슥」 리포트에서 관련 분석을 내놨다. 요약: “${SK}”.`}]);
  assert.ok(!printedUSQuotes(summary).includes(SK));
  assert.equal(usCloseTitle(summary,PARTS),'12월 22일 뉴욕증시 마감, 3대 지수 하락·나스닥 1.1% 하락…AMD 5.8% 급락');
  // Nor in a stock note for a stock the article does not show.
  const note=withSection(d23,'us-sectors-stocks',[...(d23.deepSections??[]).find(item=>item.key==='us-sectors-stocks')!.paragraphs,{text:`어떤회사(ZZZZ)는 1.00달러로 0.50% 하락했다(야후 파이낸스 검색 40위). SK증권은 “${SK}”라고 설명했다.`}]);
  assert.ok(!printedUSQuotes(note).includes(SK));
  assert.equal(usCloseTitle(note,PARTS),'12월 22일 뉴욕증시 마감, 3대 지수 하락·나스닥 1.1% 하락…AMD 5.8% 급락');
});

test('natural anchored shapes give a cause that fits the day', () => {
  const D=[-1.4,-2.1,-0.9],U=[1.2,1.6,1.1];
  for(const [line,cause] of [
    ['美 반도체 수출통제 우려에 반도체주 급락, 나스닥 2%대 하락','반도체 수출통제 우려'],
    ['美 반도체 수출 규제 우려에 반도체주 급락하며 3대 지수 하락','반도체 수출규제 우려'],
    ['엔비디아 신용등급 강등에 3대 지수 하락','엔비디아 신용등급 강등'],
    ['미국 관세 부과에 3대 지수 일제히 하락 마감했다.','관세 부과'],
    ['미국 반도체 수출통제 강화로 기술주 약세, 나스닥 2.1% 하락','반도체 수출통제 강화'],
    ['AI 거품 우려에 빅테크 하락, 3대 지수 동반 하락','AI 거품 우려'],
    ['미국 CPI 쇼크에 3대 지수 급락','CPI 쇼크'],
  ] as const)assert.equal(usTitleCause([line],D,NAMES),cause,line);
  // '뉴욕증시 1% 넘게' must hold for all three: not when the Dow fell 0.9%.
  assert.equal(usTitleCause(['미국 고용 부담에 뉴욕증시 1% 넘게 하락'],[-1.4,-2.1,-1.1],NAMES),'고용 부담');
  assert.equal(usTitleCause(['미국 고용 부담에 뉴욕증시 1% 넘게 하락'],D,NAMES),null);
  for(const [line,cause] of [
    ['연준 금리 인하에 3대 지수 상승','금리 인하'],
    ['엔비디아 신용등급 상향에 반도체주 강세, 3대 지수 상승','엔비디아 신용등급 상향'],
    ['미국 관세 유예에 기술주 급등, 나스닥 1%대 상승','관세 유예'],
    ['연준 금리 인하 기대감에 반도체주 강세, 3대 지수 일제히 상승','금리 인하 기대감'],
  ] as const)assert.equal(usTitleCause([line],U,NAMES),cause,line);
});

test('negative probes: easing, recap, forecast, another market, wrong direction, wrong size, no owner, no index', () => {
  const D=[-1.4,-2.1,-0.9],U=[1.2,1.6,1.1];
  for(const line of [
    // easing, concession, negation, dismissal
    '엔비디아 신용등급 강등 우려 완화에 3대 지수 하락','엔비디아 신용등급 강등에도 3대 지수 하락','엔비디아 신용등급 강등 우려가 아닌 차익실현에 3대 지수 하락',
    '엔비디아 신용등급 강등 충격 제한적, 3대 지수 하락','반도체 수출통제 우려는 과도, 3대 지수 하락','수출통제 우려 일축에 3대 지수 하락',
    '엔비디아 신용등급 강등을 딛고 3대 지수 하락','반도체 수출통제 우려 덜며 3대 지수 하락','관세 우려 해소에 3대 지수 하락',
    // recap of an earlier day, past
    '전날 엔비디아 신용등급 강등에 3대 지수 하락','지난 19일 엔비디아 신용등급 강등에 3대 지수 하락','지난주 반도체 수출통제 우려에 3대 지수 하락',
    '간밤 엔비디아 신용등급 강등에 3대 지수 하락','작년 엔비디아 신용등급 강등에 3대 지수 하락','이틀 전 엔비디아 신용등급 강등에 3대 지수 하락',
    '엔비디아 신용등급 강등에 3대 지수 하락했으나 반등','엔비디아 신용등급 강등에 3대 지수 하락 후 상승분 반납',
    // forecast, hedge, question, condition
    '엔비디아 신용등급 강등에 3대 지수 하락 전망','엔비디아 신용등급 강등에 3대 지수 하락할 듯','엔비디아 신용등급 강등 시 3대 지수 하락',
    '엔비디아 신용등급 강등에 3대 지수 하락할까','엔비디아 신용등급 강등에 3대 지수 하락?','엔비디아 신용등급 강등된다면 3대 지수 하락',
    '엔비디아 신용등급 강등에 3대 지수 하락 가능성','엔비디아 신용등급 강등에 3대 지수 하락 압력','엔비디아 신용등급 강등에 3대 지수 하락 관측',
    // another market or index
    '엔비디아 신용등급 강등에 코스피 하락','엔비디아 신용등급 강등에 닛케이와 나스닥 하락','반도체 수출통제 우려에 대만 가권과 나스닥 하락',
    '반도체 수출통제 우려에 아시아 증시 하락','中 반도체 수출통제 우려에 3대 지수 하락','중국 신용등급 강등에 3대 지수 하락','일본 금리 인상에 3대 지수 하락',
    '엔비디아 신용등급 강등에 반도체지수 급락','엔비디아 신용등급 강등에 나스닥 선물 하락','엔비디아 신용등급 강등에 증시 약세',
    // an event with no US actor right before it (another country's curbs, tariffs or hikes stay out)
    '반도체 수출통제 강화로 기술주 약세, 나스닥 2.1% 하락','관세 부과에 3대 지수 하락','금리 인상에 3대 지수 하락','AI 투자 결정에 금리 인상에 3대 지수 하락',
    '노르웨이 금리 인상에 3대 지수 하락','한은 금리 인상에 3대 지수 하락','EU 관세 부과에 3대 지수 하락','멕시코 관세 인상에 3대 지수 하락',
    // a credit rating with no US owner, or someone else's
    '신용등급 강등에 3대 지수 하락','S&P 신용등급 강등에 3대 지수 하락','헝다 신용등급 강등에 3대 지수 하락',
    // wrong direction: index or group move, noun or event sign
    '엔비디아 신용등급 강등에 3대 지수 상승','엔비디아 신용등급 강등에 반도체주 급등, 3대 지수 하락','금리 인하 기대감에 3대 지수 하락',
    '연준 금리 인하에 3대 지수 하락','미국 관세 유예에 3대 지수 하락','엔비디아 신용등급 강등에 3대 지수 반등',
    // a percentage that does not fit the measured close
    '반도체 수출통제 우려에 반도체주 급락, 나스닥 3%대 하락','반도체 수출통제 우려에 나스닥 1.4% 하락','엔비디아 신용등급 강등에 3대 지수 2% 넘게 하락',
    '엔비디아 신용등급 강등에 3대 지수 1%대 하락','엔비디아 신용등급 강등에 다우 1% 넘게 하락',
    // not anchored: the cause after the index, inside a longer clause, or with a stray word before it
    '3대 지수 하락, 엔비디아 신용등급 강등','반도체주 급락, 엔비디아 신용등급 강등','특히 엔비디아 신용등급 강등에 3대 지수 하락',
    '엔비디아 신용등급 강등 소식 속 3대 지수 하락','엔비디아 신용등급 강등과 3대 지수 하락','엔비디아 신용등급 강등에 3대 지수 하락 이후 혼조',
  ])assert.equal(usTitleCause([line],D,NAMES),null,line);
  // An up day takes no down cause; a down cause on an up-shaped line is refused too.
  for(const line of ['엔비디아 신용등급 강등에 3대 지수 상승','반도체 수출통제 우려에 반도체주 급락, 나스닥 1%대 상승','연준 금리 인하에 3대 지수 상승할 듯'])assert.equal(usTitleCause([line],U,NAMES),null,line);
  // A named index with a percentage and no names to check it against: no cause (fail closed).
  assert.equal(usTitleCause(['美 반도체 수출통제 우려에 반도체주 급락, 나스닥 2%대 하락'],D),null);
  // Mixed days never get a cause. MO-111: a small same-direction day may (tests/us-mo111-small-move-title.test.ts), but
  // not this line: '반도체주 급락' is a sharp move with no size on a day no index moved 1%.
  assert.equal(usTitleCause([SK],[-0.4,-0.6,-0.1],NAMES),null);
  assert.equal(usTitleCause([SK],[-0.42,-1.08,0.04],NAMES),null);
  assert.equal(usTitleCause([SK],[0.42,1.08,0.04],NAMES),null);
});

test('review a34438b (B1): a stock group or the index never makes a foreign cause American; 관세 is not an actor', () => {
  const D=[-1.4,-2.1,-1.1];
  const lines=[
    '베이징 당국 발표로 수출 통제 우려에 기술주 하락, 3대 지수 하락','헝다 사태로 부채 우려에 AI주 하락, 3대 지수 하락',
    '칠레 사태로 부채 우려에 반도체주 하락, 3대 지수 하락','OPEC 감산으로 유가 부담에 기술주 하락, 3대 지수 하락',
    '한은 결정으로 금리 인상 우려에 기술주 하락, 3대 지수 하락','리크스방크 결정으로 금리 인상 우려에 기술주 약세, 나스닥 2.1% 하락',
    '삼성전자 실적 부진으로 반도체 우려에 반도체주 하락, 3대 지수 하락','TSMC 실적 부진으로 반도체 우려에 반도체주 하락, 3대 지수 하락',
    'SK하이닉스 실적 부진으로 반도체 우려에 반도체주 하락, 3대 지수 하락','ASML 실적 부진으로 반도체 우려에 반도체주 하락, 3대 지수 하락',
    '북한 도발으로 지정학 우려에 기술주 하락, 3대 지수 하락','이란 공습으로 지정학 우려에 기술주 하락, 3대 지수 하락','폴란드 총선으로 지정학 우려에 기술주 하락, 3대 지수 하락',
    '베트남 정부 발표로 관세 우려에 3대 지수 하락','EU 집행위 결정으로 관세 우려에 3대 지수 하락',
    '헝다 사태로 부채 우려에 미 증시 하락','베이징 당국 발표로 수출 통제 우려에 미 증시 하락',
  ];
  for(const line of lines)assert.equal(usTitleCause([line],D,NAMES),null,line);
  // The anchor in the cause clause itself still counts.
  assert.equal(usTitleCause(['미국 부채 우려에 기술주 하락, 3대 지수 하락'],D,NAMES),'부채 우려');
  assert.equal(usTitleCause([SK],C1222,NAMES),'엔비디아 신용등급 강등');
  assert.equal(usTitleCause(LINES_1222,C1222,NAMES),'엔비디아 신용등급 강등');
});

test('review a34438b (N1): a topic with its own sign takes only nouns of that sign', () => {
  const D=[-1.4,-2.1,-1.1],U=[1.2,1.6,1.1];
  for(const line of ['엔비디아 신용등급 강등 기대감에 3대 지수 상승','美 반도체 수출통제 기대감에 3대 지수 상승','美 수출 규제 호재에 3대 지수 상승','AI 버블 기대감에 3대 지수 상승',
    'AI 거품 호재에 3대 지수 상승','연준 금리 인상 기대감에 3대 지수 상승','미국 경기 침체 기대감에 3대 지수 상승','미국 관세 기대감에 3대 지수 상승','미국 관세 호재에 3대 지수 상승'])
    assert.equal(usTitleCause([line],U,NAMES),null,line);
  for(const line of ['연준 금리 인하 충격에 3대 지수 하락','연준 금리 인하 우려에 3대 지수 하락','연준 금리 인하 쇼크에 3대 지수 하락'])assert.equal(usTitleCause([line],D,NAMES),null,line);
  assert.equal(usTitleCause(['연준 금리 인하 기대감에 3대 지수 상승'],U,NAMES),'금리 인하 기대감');
  assert.equal(usTitleCause(['연준 금리 인상 우려에 3대 지수 하락'],D,NAMES),'금리 인상 우려');
});

test('review a34438b (N2): the dollar paragraph counts as printed only with the rates paragraph', () => {
  // 12/18 prints an IBK dollar-index quote under the rates heading.
  const d18=load('us-view-20261218.json'),fxQuote=(view:USMarketDailyViewModel)=>usPressText(view).fxParagraph?.match(/"([^"]+)"/)?.[1]?.trim();
  const q=fxQuote(d18);assert.ok(q);
  assert.ok(usPressText(d18).rateParagraph);
  assert.ok(printedUSQuotes(d18).includes(q!));
  // Without a 10-year reading there is no rates block, so the dollar paragraph is not printed and its quote does not count.
  const noRates={...d18,deepSections:(d18.deepSections??[]).filter(item=>item.key!=='us-rates-comment'),supportingMetrics:d18.supportingMetrics.filter(item=>!/10년물|10Y/.test(item.label))} as USMarketDailyViewModel;
  assert.equal(usPressText(noRates).rateParagraph,null);
  assert.equal(fxQuote(noRates),q);
  assert.ok(!printedUSQuotes(noRates).includes(q!));
});
