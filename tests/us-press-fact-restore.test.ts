// MOT-102 (12/24 length review): after the press layout (12/7) the US close fell from 1,700~2,300 to 1,050~1,330 Korean
// characters. #285 restored Korea and AI facts; these tests pin the US facts restored from the stored view models of the
// published 12/18, 12/22, 12/23 and 12/24 units (ops-data data/operations/<date>/us/published-unit.json, viewModel).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {usPressText,usExtraQuote,usFxParagraph,usScheduleLine,usWeekSentence,usNasdaqPeak,usSectorSentence,renderUSPressArticle} from '../src/publishers/press-article.js';
import {aiTonePhrasesIn} from '../src/quality/ai-tone.js';
import {evaluateEditorialQuality} from '../src/production/editorial-quality.js';
import type {USMarketDailyViewModel} from '../src/intelligence/daily-masters.js';

const load=(name:string)=>JSON.parse(readFileSync(new URL(`../../tests/fixtures/${name}`,import.meta.url),'utf8')) as USMarketDailyViewModel;
const d18=load('us-view-20261218.json'),d22=load('us-view-20261222.json'),d23=load('us-view-20261223.json'),d24=load('us-view-20261224.json');
const all=(view:USMarketDailyViewModel)=>{const t=usPressText(view);return [...t.paragraphs,...t.sectorParagraphs,t.rateParagraph??'',t.fxParagraph??'',t.scheduleParagraph??''].join('\n')};
const korean=(html:string)=>(html.replace(/<(script|style|svg)[\s\S]*?<\/\1>/g,'').replace(/<[^>]+>/g,' ').match(/[가-힣]/g)??[]).length;
const withSection=(view:USMarketDailyViewModel,key:string,paragraphs:Array<{text:string;source?:{label:string}}>)=>({...view,deepSections:(view.deepSections??[]).map(item=>item.key===key?{...item,paragraphs}:item)}) as USMarketDailyViewModel;

test('broker quotes past the first two are printed only when checked against the session data', () => {
  const text=all(d18);
  // Re-review 5e8f590 B1: '…우려 완화되며 엔비디아 +11.8%' eases a worry, so it is 진단, not the collector's 경계.
  assert.ok(text.includes('KB증권은 "칩 유출 의혹 관련 러트닉 상무장관 의회 청문회 출석, 젠슨 황 사법처리 우려 완화되며 엔비디아 +11.8%"라고 진단했다.'),text);
  assert.doesNotMatch(text,/엔비디아 \+11\.8%"라고 경계했다/);
  // 12/22 KB: '상승탄력은 다소 둔화' and '10년물 국채금리 5% 다시 상회' are claims no measured index owns, so the line is not an extra.
  assert.equal(usPressText(d22).paragraphs.filter(line=>line.includes('산타랠리 기대 증가')).length,0);
  assert.doesNotMatch(all(d22),/中 반도체 수출통제법/);
  assert.doesNotMatch(all(d24),/미중 무역휴전 6개월 연장/);
  assert.ok(usPressText(d18).paragraphs.filter(line=>/^(?:SK|KB)증권은 /.test(line)).length<=4);
});

// Each injected line comes from a note dated the morning after the 12/17 session, so only the content check decides.
const MORNING={label:'KB증권 12/18 KB 리서치 모닝코멘트 (12월 18일)'};
const inject=(text:string,view:USMarketDailyViewModel=d18,label=MORNING)=>{const causes=(view.deepSections??[]).find(item=>item.key==='us-causes')!;
  // The existing extras are removed so the injected line is the only candidate past the first two.
  return withSection(view,'us-causes',[...causes.paragraphs.filter(p=>!/칩 유출 의혹|달러인덱스|무역휴전/.test(p.text)),{text,source:label}])};
test('an extra quote about the US session from the morning note is printed, with our own verb (control)', () => {
  // 12/17 session: 마이크론 +7.24%, 나스닥 +4.14%, SOX +8.65%.
  assert.ok(all(inject('KB증권은 “마이크론 7% 넘게 급등, 나스닥 상승 견인”이라고 경계했다.')).includes('KB증권은 "마이크론 7% 넘게 급등, 나스닥 상승 견인"이라고 진단했다.'));
  assert.equal(usExtraQuote(d18,'KB증권은 "반도체주 강세 속 나스닥 상승"이라고 진단했다.'),'KB증권은 "반도체주 강세 속 나스닥 상승"이라고 진단했다.');
  // 12/21 session (d22): the streak is checked against the closes, the 10-year move (+4bp) against the yield.
  assert.ok(usExtraQuote(d22,'KB증권은 "3대 지수 4거래일 연속 상승하며 산타랠리 기대 증가"라고 진단했다.'));
  assert.ok(usExtraQuote(d22,'KB증권은 "10년물 국채금리 상승에도 나스닥 상승"이라고 진단했다.'));
  assert.ok(usExtraQuote(d22,'KB증권은 "필수소비재 2% 넘게 하락, 나스닥 강보합"이라고 진단했다.'));
  // 12/22 session (all down, AMD -5.80%): a line ending on a fall with no easing is 경계했다.
  assert.equal(usExtraQuote(d23,'KB증권은 "반도체 수출 규제 부담에 AMD 약세"라고 진단했다.'),'KB증권은 "반도체 수출 규제 부담에 AMD 약세"라고 경계했다.');
  assert.equal(usExtraQuote(d23,'KB증권은 "반도체 우려 완화에도 AMD 약세"라고 경계했다.'),'KB증권은 "반도체 우려 완화에도 AMD 약세"라고 진단했다.');
  // The same line from an older note is not an extra.
  assert.doesNotMatch(all(inject('KB증권은 “마이크론 7% 넘게 급등, 나스닥 상승 견인”이라고 경계했다.',d18,{label:'KB증권 (12월 16일)'})),/마이크론 7% 넘게/);
});
test('re-review 5e8f590: every probe and the real 12/15 and 11/25 lines are refused', () => {
  const real=[
    // 12/15 유진투자증권 (Korean airline stocks)
    '유진투자증권은 “2)국제유가 급락 & 항공주 신고가. 美 하원 대이란 군사행동 제한 결의안 통과·네타냐후 총리 퇴진에 중동 긴장 완화에 WTI -5% 급락. 유류비 부담 완화 기대에 대한항공·진에어 등 항공주 52주 신고가 기록”이라고 경계했다.',
    // 11/25 키움증권 (PDF spacing, forward valuation)
    '키움증권은 11월 25일 아침 리포트 「[미국은 지금] 증시는 왜 과민해졌나: 수급의 공백」에서 “S&P 500 의 12MF PER 은 10 월 6 일 19.2 배에서 16.6 배로 낮아져 내년 EPS 성장률 급락(+14.9% → -1.0%)을 반영했다”라고 진단했다.',
    // 12/15 유진투자증권 (PDF spacing: '3 조 달러', '3 대 지수')
    '유진투자증권은 “엔비디아 시총 3 조 달러 하회 & 3 대 지수 -1%대 하락”이라고 진단했다.',
  ];
  // 12/17 session in d18: 3대 지수 all up (나스닥 +4.14%), 엔비디아 +11.75%, AMD +11.60%; 애플·TSMC are not in the day's data.
  const probes=[
    // wrong sign or size against the measured data
    '반도체 매물에 나스닥 2% 급락','AMD 약세에 반도체주 부진','엔비디아 +5.2% 상승','3대 지수 일제히 하락',
    // a claim with no measured owner, or about a stock not in the day's data
    '메모리주 낙폭 확대, 엔비디아 강세','애플 3% 급등에 대형주 강세','TSMC 강세 속 반도체주 반등','메타버스 관련주 강세','인텔리전스 서비스주 강세',
    // an earlier day or a recap
    '15일 급락 이후 엔비디아 반등','지난 금요일 이후 나스닥 상승','전 거래일 상승 이어 나스닥 강세','나스닥 급등분 되돌림 없이 상승',
    // forecasts
    '엔비디아 강세가 이어질 수 있다','내년 나스닥 상승 기대','향후 엔비디아 주가 강세','다음 거래일 나스닥 상승 기대','연말 S&P 500 목표치 상향','나스닥 반등은 일시적인 듯',
    // other markets, Korean names and the won
    '니케이 지수와 나스닥 동반 상승','TOPIX 약세 속 나스닥 상승','독일 증시와 나스닥 동반 강세','영국 증시 약세에도 나스닥 상승','Kospi rebound, 나스닥 상승','에코프로·포스코퓨처엠 급등에 나스닥 상승','원 · 달러 환율 하락에 나스닥 상승',
    // earlier probes (review cdc86de)
    '홍콩 증시는 기술주 매도에 3% 급락','삼성전자·SK하이닉스 등 반도체주 신고가 기록','원화 약세 지속되며 외국인 매도세 확대','다음 주 FOMC에서 금리 인상이 유력하다는 관측','내일 발표될 고용지표에 관심이 쏠릴 것으로 보임','엔비디아 실적 발표 예정, 변동성 확대 우려','지난 16일 급락 이후 이틀째 반등세 이어감','이에 나스닥은 2% 넘게 올랐다','또한 엔비디아 강세','한편 S&P 500 강세 지속','최근 미국 디젤 가격은 갤런당 5.5달러로 소폭 하락','WTI 5% 급락에 정유주 약세','코스피는 반도체 강세에 2% 넘게 올랐다','전날 낙폭 과대 인식에 나스닥 매수세 유입','1) 엔비디아 강세 지속',
  ].map(body=>`KB증권은 “${body}”라고 진단했다.`);
  for(const text of [...real,...probes])assert.equal(usExtraQuote(d18,text.replace(/[“”]/g,'"')),null,text);
  // End to end for the real lines. (A probe that reads as a session cause, e.g. 'TOPIX 약세 속 나스닥 상승', can still take one
  // of the first two slots through usCauseLine; filtering those base slots is the separate N2 follow-up.)
  for(const text of real)assert.ok(!all(inject(text)).includes(text.match(/“([^”]+)”/)![1]!.slice(0,14)),text);
  // '…라고 전망했다' is never an extra, even about a measured US stock.
  assert.doesNotMatch(all(inject('KB증권은 “마이크론 7% 넘게 급등, 나스닥 상승 견인”이라고 전망했다.')),/마이크론 7% 넘게/);
});

test('round 3 (bc21d6f): a claim belongs only to the subject right before it, and every claim must check', () => {
  // 12/21 session (d22): 나스닥 +0.52%, 필수소비재 -2.11%, SOX -0.67%, 10-year +4bp, 3대 지수 4 sessions up, 포드 +5.40%;
  // 엔비디아 is not in the day's data.
  const probes=[
    // B1: a claim attributed across other words, or to a subject not measured
    '나스닥 상승 속 필수소비재 강세','3대 지수 상승 속 반도체주 강세','엔비디아 급등에 한미반도체 동반 강세','나스닥 상승에 브라질 증시도 강세','캐나다 증시도 강세 속 나스닥 상승',
    // B1: rates checked against the measured 10-year move (+4bp is not 급등)
    '국채금리 급등에 나스닥 하락','10년물 국채금리 급등','금리 하락에 나스닥 상승',
    // B2: unsigned sizes and negations
    '나스닥 9% 급등','포드 1% 상승','나스닥 상승 반납','반등 실패한 나스닥','나스닥 하락세 멈춰','필수소비재 낙폭 만회','나스닥 약세 탈출',
    // N1: levels, milestones and streaks
    '나스닥 25,000선 회복','다우 50,000선 돌파','Vistra 신고가 경신','3대 지수 7거래일 연속 상승',
  ];
  for(const body of probes)assert.equal(usExtraQuote(d22,`KB증권은 "${body}"라고 진단했다.`),null,body);
});

test('a broker line already quoted is not quoted again in the rates paragraph (12/23 KB)', () => {
  const line='중동지역 무력 충돌로 유가가 급등해 인플레 및 추가 금리인상 경계심이 높아진 점도 영향, 반도체 중심 하락';
  assert.equal(all(d23).split(line).length-1,1);
  const t=usPressText(d22),kb='3대 지수 4거래일 연속 상승하며 산타랠리 기대 증가';
  assert.equal([...t.paragraphs,t.rateParagraph??''].join(' ').split(kb).length-1,1);
});

test('DXY and VIX closes are printed with their provider, and the dollar line only when it agrees', () => {
  assert.equal(usFxParagraph(d18),'야후 파이낸스에 따르면 달러인덱스(DXY)는 106.03으로 전 거래일보다 0.55% 내렸고, 변동성지수(VIX)는 20.38로 14.26% 내렸다. IBK투자증권은 보고서에서 "달러인덱스, 증시 반등에 따른 위험자산 선호 심리 회복으로 하락"이라고 진단했다.');
  assert.equal(usFxParagraph(d24),'야후 파이낸스에 따르면 달러인덱스(DXY)는 106.35로 전 거래일보다 0.18% 올랐고, 변동성지수(VIX)는 15.68로 7.76% 내렸다.');
  // The dollar line is printed once, in the rates section, not also among the causes.
  assert.equal(all(d18).split('달러인덱스, 증시 반등에').length-1,1);
  // DXY up while the line says '하락': the line is left out.
  const up={...d18,supportingMetrics:d18.supportingMetrics.map(item=>/^DXY/.test(item.label)?{...item,change:'+0.55%'}:item)} as USMarketDailyViewModel;
  assert.doesNotMatch(all(up),/달러인덱스, 증시 반등/);
  // No measured DXY or VIX (the collector drops a stale one): nothing is printed.
  assert.equal(usFxParagraph({...d18,supportingMetrics:d18.supportingMetrics.filter(item=>!/^(?:DXY|VIX)/.test(item.label))} as USMarketDailyViewModel),null);
  assert.match(usFxParagraph({...d18,supportingMetrics:d18.supportingMetrics.filter(item=>!/^VIX/.test(item.label))} as USMarketDailyViewModel)!,/^야후 파이낸스에 따르면 달러인덱스\(DXY\)는 106\.03으로 전 거래일보다 0\.55% 내렸다\./);
  // Review cdc86de (4): two decimals always ('17' → '17.00'), and an unchanged close reads '전 거래일과 같았다'.
  const flat={...d22,supportingMetrics:d22.supportingMetrics.map(item=>/^DXY/.test(item.label)?{...item,change:'0.00%'}:item)} as USMarketDailyViewModel;
  assert.equal(usFxParagraph(flat),'야후 파이낸스에 따르면 달러인덱스(DXY)는 106.14로 전 거래일과 같았고, 변동성지수(VIX)는 17.00으로 2.24% 내렸다.');
});

test('a dollar line from an older note is not printed as this session', () => {
  const causes=(d18.deepSections??[]).find(item=>item.key==='us-causes')!;
  const old=withSection(d18,'us-causes',causes.paragraphs.map(p=>/달러인덱스/.test(p.text)?{...p,source:{label:'IBK투자증권 [IBKS Daily] (12월 16일)'}}:p));
  assert.doesNotMatch(usFxParagraph(old)!,/IBK투자증권/);
});

test('the broker US calendar line is printed from the morning note only, and a cut bullet is never printed', () => {
  assert.equal(usScheduleLine(d24),'SK증권은 24일 보고서에서 미국 주요 일정으로 신규 실업수당청구건수를 제시했다.');
  assert.equal(usScheduleLine(d22),null,'12/22 bullets are cut sentences, not events');
  const risks=(d24.deepSections??[]).find(item=>item.key==='us-risks')!;
  const mixed=withSection(d24,'us-risks',[{text:'예정 일정(SK증권 집계): 미국: 국제 에너지 기구(IEA) 월간 보고서, 중 - 중국 신규 대출',source:{label:'SK증권 SK증권 아침에 슥_2026.12.24 (12월 24일)'}}]);
  // Review cdc86de (6): a non-US release (IEA) under '미국:' is not a US event, and it ends the list.
  assert.equal(usScheduleLine(mixed),null);
  const usFirst=withSection(d24,'us-risks',[{text:'예정 일정(SK증권 집계): 미국: 근원 생산자물가지수, OPEC 월간 보고서, 소매판매',source:{label:'SK증권 SK증권 아침에 슥_2026.12.24 (12월 24일)'}}]);
  assert.equal(usScheduleLine(usFirst),'SK증권은 24일 보고서에서 미국 주요 일정으로 근원 생산자물가지수를 제시했다.');
  const stale=withSection(d24,'us-risks',risks.paragraphs.map(p=>p.text.startsWith('예정 일정')?{...p,source:{label:'SK증권 SK증권 아침에 슥_2026.12.22 (12월 22일)'}}:p));
  assert.equal(usScheduleLine(stale),null);
  assert.match(renderUSPressArticle(d24).html,/data-section="us-rates"><h2[\s\S]*SK증권은 24일 보고서에서 미국 주요 일정으로/);
  // Review cdc86de (6): without the 10-year paragraph and its heading, the FX and schedule lines are not rendered headless.
  const noRate={...d24,deepSections:(d24.deepSections??[]).filter(item=>item.key!=='us-rates-comment'),supportingMetrics:d24.supportingMetrics.filter(item=>!/10년물|10Y/.test(item.label))} as USMarketDailyViewModel;
  assert.doesNotMatch(renderUSPressArticle(noRate).html,/data-section="us-rates"|미국 주요 일정으로|달러인덱스\(DXY\)는/);
});

test('five-session moves and the Nasdaq high are printed only from facts on the printed close', () => {
  assert.ok(all(d24).includes('최근 5거래일 기준으로는 다우지수가 4.57%, S&P 500지수가 7.04%, 나스닥지수가 8.32% 올랐다.'));
  assert.ok(all(d18).includes('최근 5거래일 기준으로는 S&P 500지수가 2.13%, 나스닥지수가 4.65% 올랐고 다우지수는 0.36% 내렸다.'));
  assert.ok(all(d24).includes('나스닥지수는 같은 기간 종가 고점(10월 6일 27,599.79)보다 9.31% 낮다.'));
  // Review cdc86de (5): the gap is written like fromPeak (Number(), no trailing zero).
  const z={...d24,narrative:{...d24.narrative!,facts:d24.narrative!.facts.map(line=>line.startsWith('나스닥')?line.replace('9.31% 낮다','9.30% 낮다'):line)}} as USMarketDailyViewModel;
  assert.ok(all(z).includes('보다 9.3% 낮다.'));
  const order=[{key:'dow-jones',close:1},{key:'sp500',close:2},{key:'nasdaq',close:3}];
  assert.equal(usWeekSentence(d24,order),null,'closes that do not match the facts print nothing');
  assert.equal(usNasdaqPeak(d24,{close:1}),null);
});

test('on a mixed sector day the other falling sectors are listed', () => {
  assert.ok(all(d22).includes('반면 필수소비재는 2.11% 내렸고 부동산(0.81%)·유틸리티(0.30%)·소재(0.22%)도 내렸다.'));
  assert.equal(usSectorSentence([{label:'기술',value:2},{label:'금융',value:-1},{label:'에너지',value:-2}],1),'S&P 500 업종 ETF 3종 가운데 1종이 올랐다. 기술이 2.00% 올라 가장 강했다. 반면 에너지는 2.00% 내렸고 금융(1.00%)도 내렸다.');
});

test('a stock named in the notes is printed with its close even under 5%', () => {
  const sec=(d24.deepSections??[]).find(item=>item.key==='us-sectors-stocks')!;
  const v=withSection(d24,'us-sectors-stocks',[...sec.paragraphs,{text:'세일즈포스(CRM)는 182.88달러로 4.93% 하락했다(리포트·기사 언급 종목).'}]);
  assert.ok(usPressText(v).sectorParagraphs.join(' ').includes('보고서·기사에 언급된 종목 가운데 세일즈포스(CRM)는 4.93% 내린 182.88달러에 마감했다.'));
});

test('restored units pass the AI-tone and editorial gates and are longer', () => {
  const before:Record<string,number>={'us-view-20261218.json':1372,'us-view-20261222.json':1209,'us-view-20261223.json':1346,'us-view-20261224.json':1102};
  for(const [name,view] of [['us-view-20261218.json',d18],['us-view-20261222.json',d22],['us-view-20261223.json',d23],['us-view-20261224.json',d24]] as const){
    const html=renderUSPressArticle(view).html;
    assert.deepEqual(aiTonePhrasesIn(html),[],name);
    const q=evaluateEditorialQuality(view.title,html);assert.ok(q.pass,`${name}: ${q.reasons.join(', ')}`);
    assert.ok(korean(html)>before[name]!,`${name}: ${korean(html)} vs ${before[name]}`);
    assert.doesNotMatch(html,/MOTUS 분석|MOTUS 정리|요약:|예정 일정\(/);
  }
});
