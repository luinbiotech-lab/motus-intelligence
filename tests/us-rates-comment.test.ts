import test from 'node:test';
import assert from 'node:assert/strict';
import {composeRatesComment} from '../src/operations/market-deep-sections.js';
import type {BrokerResearchBundle} from '../src/operations/broker-briefs.js';

// 20 sessions ending 2026-11-12: 4.80% … 4.88, 4.98, 5.10 (owner screenshot 2026-11-13: '5.10% +12bp').
const dates=['10-15','10-16','10-19','10-20','10-21','10-22','10-23','10-26','10-27','10-28','10-29','10-30','11-02','11-03','11-04','11-05','11-06','11-09','11-10','11-11','11-12'];
const values=[4.80,4.82,4.81,4.79,4.83,4.85,4.84,4.86,4.85,4.83,4.84,4.86,4.85,4.87,4.86,4.84,4.85,4.86,4.88,4.98,5.10];
const points=dates.map((d,i)=>({date:'2026-'+d,value:values[i]!}));
const report={kind:'economy',date:'2026-11-13',title:'11/13 Weekly Macro',broker:'키움증권',analysts:'',url:'https://example.com/kiwoom.pdf',summary:['미국 10월 소매판매 둔화는 미 국채금리의 추가 상승 압력을 제한하는 요인으로 작용할 것으로 보인다.'],targetPrice:null,rating:null,stockCode:null,company:null} as unknown as BrokerResearchBundle['economy'][number];
const bundle:BrokerResearchBundle={briefs:[{report:{...report,kind:'morning',broker:'SK증권',title:'SK증권 아침에 슥',url:'https://example.com/sk.pdf',summary:[]} as never,statements:[],digests:[],events:[{region:'US',text:'미국: 생산자물가지수, 윌리엄스 연은 총재 연설'},{region:'US',text:'미국: 주택착공'}]}],company:[],industry:[],economy:[report],audit:[]};
const indexes=[{name:'S&P 500',changePct:-0.35},{name:'나스닥',changePct:-0.39},{name:'다우',changePct:-0.36}];

test('the rate comment reads the move against the prior session, a week and 20 sessions, with a sourced cause', ()=>{
  const section=composeRatesComment({points,sessionDate:'2026-11-12',indexes,bundle})!;
  assert.equal(section.key,'us-rates-comment');
  const [fact,cause,reading,next]=section.paragraphs.map(p=>p.text);
  assert.equal(fact,'미국 10년물 국채금리는 11월 12일 5.10%로 전 거래일(11월 11일 4.98%)보다 12bp 올랐다. 5거래일 전(11월 5일 4.84%)과 비교하면 +26bp이다. 최근 20거래일 범위 4.79%~5.10%에서 최고치다. 5거래일 연속 상승이다.');
  assert.match(cause!,/^키움증권은 「11\/13 Weekly Macro」에서 금리에 대해 “미국 10월 소매판매 둔화는 미 국채금리의/);
  assert.equal(section.paragraphs[1]!.source?.url,'https://example.com/kiwoom.pdf');
  assert.equal(reading,'금리가 12bp 오르면서 성장주 가치평가에 부담이 된 것으로 보인다(나스닥 -0.39%, S&P 500 -0.35%).');
  assert.equal(next,'다음 거래일에는 10년물 금리가 5.25%를 넘어서는지, 5.00% 아래로 내려가는지가 관심사다. 금리에 영향을 줄 일정으로는 미국: 생산자물가지수, 윌리엄스 연은 총재 연설(SK증권 집계)이 예정돼 있다.');
  // Owner rule: no sentence without a number or a named source.
  for(const p of section.paragraphs)assert.ok(/\d/.test(p.text)||p.source,p.text);
});

test('without a source that explains the move it says so, and a stale value is labelled with its own date', ()=>{
  const section=composeRatesComment({points:points.slice(0,-1),sessionDate:'2026-11-12',indexes,bundle:null})!;
  const texts=section.paragraphs.map(p=>p.text);
  assert.match(texts[0]!,/11월 11일 4\.98%로 전 거래일\(11월 10일 4\.88%\)보다 10bp 올랐다\. 이 값은 11월 11일 고시분으로, 11월 12일 정규장 값은 아직 고시되지 않았다\./);
  assert.ok(!texts.some(text=>/원인 미확인|수집되지 않았다/.test(text)),'no source -> no meta sentence (2026-11-22)');
  // The index reading is only made when the yield is from the same session.
  assert.ok(!texts.some(text=>/풀이된다|보인다|어렵다|만들어졌다|가능성이 있다/.test(text)));
});

test('a small move is not read as the driver; a wire sentence about rates is quoted when no broker explains it', ()=>{
  const flat=[...points.slice(0,-1),{date:'2026-11-12',value:5.00}];
  const section=composeRatesComment({points:flat,sessionDate:'2026-11-12',indexes:[{name:'나스닥',changePct:1.6}],bundle:null,wire:[{publisher:'연합뉴스',title:'뉴욕증시, 국채금리 안정에 상승',url:'https://example.com/yna',publishedAt:'2026-11-12T21:30:00Z',sentence:'국채금리가 안정되며 기술주가 올랐다.',feed:'x'}]})!;
  const texts=section.paragraphs.map(p=>p.text);
  assert.ok(texts.includes('연합뉴스는 금리 흐름에 대해 “국채금리가 안정되며 기술주가 올랐다”고 전했다.'),texts.join('\n'));
  assert.ok(texts.includes('금리 움직임(+2bp)이 크지 않아 이날 지수 등락(나스닥 +1.60%)을 금리로 설명하기는 어렵다.'),texts.join('\n'));
  assert.match(texts.at(-1)!,/10년물 금리가 5\.00%선 위를 지키는지가 관심사다\.$/);
});

import {createFirstSplitDailyProductionRun} from '../src/intelligence/split-daily-production.js';
import type {USMarketDailyViewModel} from '../src/intelligence/daily-masters.js';
import {renderUSEditorialArticle} from '../src/publishers/editorial-article.js';
test('the rate comment is printed once in the rates section, in wire wording', ()=>{
  const unit=createFirstSplitDailyProductionRun().units.find(item=>item.category==='US_MARKET')!;
  const view=structuredClone(unit.viewModel) as USMarketDailyViewModel;
  assert.ok(view.supportingMetrics.length);
  view.deepSections=[...(view.deepSections??[]),composeRatesComment({points,sessionDate:'2026-11-12',indexes,bundle})!];
  const html=renderUSEditorialArticle(view).html,macro=html.indexOf('data-section="us-rates"'),next=html.indexOf('data-section=',macro+20);
  assert.ok(macro>0);
  const section=html.slice(macro,html.indexOf('</section>',macro)).replace(/<[^>]+>/g,'');
  assert.match(section,/전 거래일\(11월 11일 4\.98%\)보다/);
  assert.match(section,/부담이 된 것으로 보인다/);
  assert.match(section,/가 관심사다\./);
  assert.doesNotMatch(section,/MOTUS 해석|전망 아님|확인 지점/);
  assert.equal((html.replace(/<[^>]+>/g,'').match(/5거래일 전\(11월 5일/g)??[]).length,1);
  assert.match(section,/5거래일 전\(11월 5일 4\.84%\)보다는 26bp 높다/);assert.doesNotMatch(section,/과 비교하면|\+26bp이다/);
});

// MO-90: the 12/15 session quoted IBK's Santa-rally returns twice and the 12/16 session quoted Shinhan's market wrap, each
// as '금리에 대해'. Real sentences from ops-data 2026-12-16/us and 2026-12-17/us published-unit.json.
test('MO-90: stock returns and a market wrap are not rate quotes, and one report is quoted once', ()=>{
  const brief=(broker:string,title:string,url:string,texts:string[])=>({report:{...report,kind:'morning',broker,title,url,summary:[]} as never,statements:texts.map(text=>({region:'US',text})),digests:[],events:[]}) as unknown as BrokerResearchBundle['briefs'][number];
  const santa=brief('IBK투자증권',"[Global Markets Monitor] Who's Coming to Town: Santa or Satan?",'https://example.com/ibk.pdf',[
    '1950년 이후 산타 랠리 기간 중 S&P500의 평균 수익률은 +1.25%를 기록했다',
    '1950년 이후 산타 랠리 진입 직전 S&P500의 연초 대비 수익률이 -10% 이하였던 12개년의 산타 랠리 평균 수익률은 +3.17%로 전체 기간 평균(+1.25%)을 크게 상회했다',
  ]);
  const s1=composeRatesComment({points,sessionDate:'2026-11-12',indexes,bundle:{briefs:[santa],company:[],industry:[],economy:[],audit:[]}})!;
  assert.ok(!s1.paragraphs.some(p=>/산타 랠리/.test(p.text)),s1.paragraphs.map(p=>p.text).join('\n'));
  const shinhan=brief('신한투자증권','Daily Market Digest (12월 17일)','https://example.com/shinhan.pdf',[
    '미국 시장은 유가·금리 압박에도 반도체 중심 호재 유입에 장중 상승폭 확대 마감. S&P500 +1.2%, NASDAQ +1.5%, Dow +0.4%, SOX(+6.0%)20선 돌파',
    'Bowman 연준 부의장은 물가 목표에도 신용경색 우려 따른 점진적 금리 인상 지지',
    '미 국채금리는 연준 인사 발언에 10년물 중심으로 상승',
  ]);
  const s2=composeRatesComment({points,sessionDate:'2026-11-12',indexes,bundle:{briefs:[shinhan],company:[],industry:[],economy:[],audit:[]}})!;
  const quoted=s2.paragraphs.filter(p=>/금리에 대해/.test(p.text));
  assert.equal(quoted.length,1,quoted.map(p=>p.text).join('\n'));
  assert.doesNotMatch(quoted[0]!.text,/S&P500 \+1\.2%/);
  assert.match(quoted[0]!.text,/^신한투자증권은 「Daily Market Digest \(12월 17일\)」에서 금리에 대해 “Bowman 연준 부의장은/);
  // Two different reports may still each give one quote; a bond-yield sentence still counts.
  const s3=composeRatesComment({points,sessionDate:'2026-11-12',indexes,bundle:{briefs:[shinhan],company:[],industry:[],economy:[report],audit:[]}})!;
  assert.deepEqual(s3.paragraphs.filter(p=>/금리에 대해/.test(p.text)).map(p=>p.source?.url),['https://example.com/shinhan.pdf','https://example.com/kiwoom.pdf']);
});
