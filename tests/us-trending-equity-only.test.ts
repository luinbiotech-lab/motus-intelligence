import assert from 'node:assert/strict';
import test from 'node:test';
import {collectUSAttention} from '../src/operations/market-attention.js';

// 12/18 session (published 12/19): symbols, classes and last two closes as Yahoo's spark feed returned them on 2026-12-21.
const REAL:Record<string,[string|undefined,string,number,number]>={
  ANT:['EQUITY','Anthropic, PBC',137.5,155.07],RGTI:['EQUITY','Rigetti Computing, Inc.',11.25,13.21],SMR:['EQUITY','NuScale Power Corporation',2.68,3.1],
  FSELX:['MUTUALFUND','Fidelity Select Semiconductors ',49.36,42.79],FBGRX:['MUTUALFUND','Fidelity Blue Chip Growth Fund',264.2,262.1],
  SPY:['ETF','State Street SPDR S&P 500 ETF T',719.14,727.39],TSM:['EQUITY','Taiwan Semiconductor Manufactur',357.07,355.06],
};
const at=(date:string)=>Math.floor(Date.parse(date+'T21:00:00Z')/1000);
const fetcher=(trending:string[],data=REAL)=>(async(input:Parameters<typeof fetch>[0])=>{
  const url=String(input);
  if(url.includes('/trending/'))return Response.json({finance:{result:[{quotes:trending.map(symbol=>({symbol}))}]}});
  if(url.includes('/screener/'))return Response.json({finance:{result:[{quotes:[{symbol:'TSM',marketCap:1e12,quoteType:'EQUITY'}]}]}});
  const symbols=decodeURIComponent(url.split('symbols=')[1]!.split('&')[0]!).split(',');
  return Response.json({spark:{result:symbols.map(symbol=>{const [instrumentType,shortName,previous,close]=data[symbol]??['ETF',symbol,100,101];
    return {symbol,response:[{meta:{shortName,...(instrumentType?{instrumentType}:{}),exchangeTimezoneName:'America/New_York'},timestamp:[at('2026-12-17'),at('2026-12-18')],indicators:{quote:[{close:[previous,close]}]}}]}})}});
}) as typeof fetch;

test('MOT-094: mutual funds and ETFs in the trending list are not stocks',async()=>{
  const result=await collectUSAttention('2026-12-18',fetcher(['ANT','RGTI','SMR','FSELX','SPY','FBGRX']));
  assert.deepEqual(result.stocks.map(stock=>stock.symbol),['ANT','RGTI','SMR','TSM']);
  // Yahoo's own ranks are kept, and the exclusion is recorded without counting as a source failure.
  assert.deepEqual(result.stocks.map(stock=>stock.trendingRank),[1,2,3,null]);
  const excluded=result.audit.find(row=>row.sourceId.startsWith('yahoo:trending:excluded-non-equity'));
  assert.equal(excluded?.sourceId,'yahoo:trending:excluded-non-equity:FSELX=MUTUALFUND,SPY=ETF,FBGRX=MUTUALFUND');
  assert.equal(excluded?.status,'PASS');assert.equal(excluded?.count,3);
});

test('MOT-094: a symbol whose class Yahoo does not state is excluded; sector ETFs are still collected',async()=>{
  const result=await collectUSAttention('2026-12-18',fetcher(['ANT','RGTI'],{...REAL,RGTI:[undefined,'Rigetti Computing, Inc.',11.25,13.21]}));
  assert.deepEqual(result.stocks.map(stock=>stock.symbol),['ANT','TSM']);
  assert.ok(result.audit.some(row=>row.sourceId.endsWith('RGTI=UNKNOWN')));
  assert.equal(result.sectors.length,11);
});

test('MOT-094: no exclusion row when every trending symbol is a stock',async()=>{
  const result=await collectUSAttention('2026-12-18',fetcher(['ANT','SMR']));
  assert.ok(!result.audit.some(row=>row.sourceId.includes('excluded')));
});

test('review 0b6bcc1: Yahoo stating no class at all is a visible failure, not a silent empty list',async()=>{
  const none=Object.fromEntries(Object.entries(REAL).map(([symbol,[,name,previous,close]])=>[symbol,[undefined,name,previous,close]])) as typeof REAL;
  const result=await collectUSAttention('2026-12-18',fetcher(['ANT','RGTI','SMR'],none));
  assert.equal(result.stocks.length,0);
  const row=result.audit.find(item=>item.sourceId==='yahoo:spark:instrument-type');
  assert.equal(row?.status,'FAILED');assert.equal(row?.error,'YAHOO_INSTRUMENT_TYPE_MISSING');
  assert.ok(!(await collectUSAttention('2026-12-18',fetcher(['ANT','RGTI','SMR']))).audit.some(item=>item.sourceId==='yahoo:spark:instrument-type'));
});
