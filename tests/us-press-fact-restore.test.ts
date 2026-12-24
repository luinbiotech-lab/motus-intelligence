// MOT-102 (12/24 length review): after the press layout (12/7) the US close fell from 1,700~2,300 to 1,050~1,330 Korean
// characters. #285 restored Korea and AI facts; these tests pin the US facts restored from the stored view models of the
// published 12/18, 12/22, 12/23 and 12/24 units (ops-data data/operations/<date>/us/published-unit.json, viewModel).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {usPressText,usFxParagraph,usScheduleLine,usWeekSentence,usNasdaqPeak,usSectorSentence,renderUSPressArticle} from '../src/publishers/press-article.js';
import {aiTonePhrasesIn} from '../src/quality/ai-tone.js';
import {evaluateEditorialQuality} from '../src/production/editorial-quality.js';
import type {USMarketDailyViewModel} from '../src/intelligence/daily-masters.js';

const load=(name:string)=>JSON.parse(readFileSync(new URL(`../../tests/fixtures/${name}`,import.meta.url),'utf8')) as USMarketDailyViewModel;
const d18=load('us-view-20261218.json'),d22=load('us-view-20261222.json'),d23=load('us-view-20261223.json'),d24=load('us-view-20261224.json');
const all=(view:USMarketDailyViewModel)=>{const t=usPressText(view);return [...t.paragraphs,...t.sectorParagraphs,t.rateParagraph??'',t.fxParagraph??'',t.scheduleParagraph??''].join('\n')};
const korean=(html:string)=>(html.replace(/<(script|style|svg)[\s\S]*?<\/\1>/g,'').replace(/<[^>]+>/g,' ').match(/[가-힣]/g)??[]).length;
const withSection=(view:USMarketDailyViewModel,key:string,paragraphs:Array<{text:string;source?:{label:string}}>)=>({...view,deepSections:(view.deepSections??[]).map(item=>item.key===key?{...item,paragraphs}:item)}) as USMarketDailyViewModel;

test('broker quotes stay in the two base slots: the extra-quote feature was removed (round 4 on 5b2ca00)', () => {
  // 12/18 had a third KB line ('칩 유출 의혹 … 엔비디아 +11.8%'); it is not printed, as on main.
  const quotes=usPressText(d18).paragraphs.filter(line=>/^\S+증권(?:은|는) .*"[^"]+"/.test(line));
  assert.equal(quotes.length,2,JSON.stringify(quotes));
  assert.doesNotMatch(all(d18),/칩 유출 의혹/);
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
