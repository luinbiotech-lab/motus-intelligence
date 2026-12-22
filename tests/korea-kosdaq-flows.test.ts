// 12/22 length review: KOSDAQ investor flows (same Naver trend API, same session) follow the KOSPI flows sentence.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {koreaPressText} from '../src/publishers/press-article.js';
import type {KoreaMarketDailyViewModel} from '../src/intelligence/daily-masters.js';
import {withBrokerBrief,briefFixtureText} from './broker-fixture.js';
import {RepositoryInternalDailyBuilder} from '../src/operations/internal-live-daily.js';


const base=JSON.parse(readFileSync(new URL('../../tests/fixtures/korea-view-20261222-close.json',import.meta.url),'utf8')) as KoreaMarketDailyViewModel;
const flow=(label:string,value:string)=>({factId:'flow:x',group:'FLOW',label,displayValue:value,direction:value.startsWith('-')?'DOWN':'UP',source:{label:'네이버금융',url:'https://m.stock.naver.com/api/index/KOSDAQ/trend'}});

test('KOSDAQ flows are added after the KOSPI flows in the same form',()=>{
  const view={...base,kosdaqFlows:[flow('개인','+2,345억원'),flow('외국인','-1,200억원'),flow('기관','-1,010억원')]} as unknown as KoreaMarketDailyViewModel;
  const line=koreaPressText(view).paragraphs.find(p=>p.startsWith('유가증권시장에서 '))!;
  assert.ok(line.endsWith(' 코스닥시장에서는 개인이 2천345억원어치를 순매수했고, 외국인과 기관이 각각 1천200억원, 1천10억원어치를 순매도했다.'),line);
});

test('no KOSDAQ flows, or an incomplete set: the KOSPI sentence is unchanged',()=>{
  const plain=koreaPressText(base).paragraphs.find(p=>p.startsWith('유가증권시장에서 '))!;
  assert.ok(!plain.includes('코스닥시장에서는'));
  const partial={...base,kosdaqFlows:[flow('개인','+2,345억원')]} as unknown as KoreaMarketDailyViewModel;
  assert.equal(koreaPressText(partial).paragraphs.find(p=>p.startsWith('유가증권시장에서 ')),plain);
});
async function build(kosdaq:unknown|number){
 const morning='2026-10-14T23:45:00Z';
 const official={adapterId:'test-krx',async fetch(){return {requiredProviderAvailable:true,reasonCode:null,phase:'PRE_PUBLICATION' as const,audit:[],observations:[{field:'KOSPI' as const,observedDate:'2026-10-14',value:3000,provider:'KRX' as const,sourceUrl:'https://openapi.krx.co.kr/kospi',metricBasis:'SESSION_CLOSE' as const},{field:'KOSDAQ' as const,observedDate:'2026-10-14',value:900,provider:'KRX' as const,sourceUrl:'https://openapi.krx.co.kr/kosdaq',metricBasis:'SESSION_CLOSE' as const}]}}};
 const fetcher=(async(input:RequestInfo|URL)=>{const url=String(input);let data:unknown;
  if(url.includes('/index/KOSPI/price?'))data=[{localTradedAt:'2026-10-14',closePrice:'3000',fluctuationsRatio:'1'}];
  else if(url.includes('/index/KOSDAQ/price?'))data=[{localTradedAt:'2026-10-14',closePrice:'900',fluctuationsRatio:'-0.5'}];
  else if(url.includes('/index/KOSPI/basic'))data={localTradedAt:'2026-10-14T20:15:00+09:00',closePrice:'3000',fluctuationsRatio:'1',marketStatus:'CLOSE'};
  else if(url.includes('/index/KOSDAQ/basic'))data={localTradedAt:'2026-10-14T20:15:00+09:00',closePrice:'900',fluctuationsRatio:'-0.5',marketStatus:'CLOSE'};
  else if(url.includes('FX_USDKRW'))data={exchangeInfo:{localTradedAt:'2026-10-15T08:40:00+09:00',closePrice:'1343.10',fluctuations:'7.10'}};
  else if(url.includes('/index/KOSDAQ/trend')){if(typeof kosdaq==='number')return new Response('x',{status:kosdaq});data=kosdaq}
  else if(url.includes('/trend'))data={bizdate:'20261014',personalValue:'100',foreignValue:'200',institutionalValue:'-300'};
  else if(url.includes('/stocks/industry?'))data={stockListSortType:'INDUSTRY',marketStatus:'CLOSE',groups:[{no:1,name:'반도체',totalCount:3,changeRate:'2.4',riseCount:2,fallCount:1,steadyCount:0}]};
  else data={stocks:[{stockName:'대표 종목',fluctuationsRatio:'1.2',localTradedAt:'2026-10-14T20:20:18+09:00'}]};
  return new Response(JSON.stringify(data));}) as typeof fetch;
 const builder=new RepositoryInternalDailyBuilder(withBrokerBrief(fetcher,'2026-10-15'),{},official);builder.pdfText=async()=>briefFixtureText('3,000');const result=await builder.build('KOREA_MARKET',morning);
 assert.equal(result.state,'LIVE_READY',String(result.reason));assert.equal(result.payload?.session.observedDate,'2026-10-14');assert.equal(result.crossVerification?.verification,'VERIFIED');
 return result;
}
test('collector: distinct same-session KOSDAQ flows fill kosdaqFlows; KOSPI flows unchanged',async()=>{
  const result=await build({bizdate:'20261014',personalValue:'50',foreignValue:'-20',institutionalValue:'-30'});
  const view=result.payload!.unit.viewModel as KoreaMarketDailyViewModel;
  assert.deepEqual(view.investorFlows.map(item=>item.displayValue),['+100억원','+200억원','-300억원']);
  assert.deepEqual(view.kosdaqFlows?.map(item=>item.displayValue),['+50억원','-20억원','-30억원']);
});
test('collector: another session, the KOSPI figures, or HTTP 500 leave kosdaqFlows out and the article ready',async()=>{
  for(const [kosdaq,error] of [[{bizdate:'20261013',personalValue:'50',foreignValue:'-20',institutionalValue:'-30'},'CURRENT_SESSION_DATA_EXCLUDED'],[{bizdate:'20261014',personalValue:'100',foreignValue:'200',institutionalValue:'-300'},'KOSDAQ_FLOWS_EQUAL_KOSPI'],[500,null]] as Array<[unknown,string|null]>){
    const result=await build(kosdaq);
    assert.equal(result.state,'LIVE_READY',String(result.reason));
    const view=result.payload!.unit.viewModel as KoreaMarketDailyViewModel;
    assert.equal(view.kosdaqFlows,undefined);
    assert.equal(view.investorFlows.length,3);
    const entry=[...result.audit].reverse().find(item=>item.sourceId==='naver:flows:kosdaq');
    assert.equal(entry?.status,'FAILED');
    if(error)assert.equal(entry?.error,error);
  }
});
