import test from 'node:test';
import assert from 'node:assert/strict';

// MO-113: on 12/24 KST the AI article printed AMD +2.52% and the U.S. article AMD -3.43% for the same 12/23 session,
// both from Yahoo spark. The raw bars were not kept, so the cause could not be found. Each run now records,
// per symbol, the session bar, the bar it was compared with and where the close came from.
const day=(d:string)=>Date.parse(d+'T14:30:00Z')/1000;

test('sessionChanges keeps the compared bar and the close source', async () => {
  const {sessionChanges}=await import('../src/operations/market-attention.js');
  const body={spark:{result:[
    {symbol:'AMD',response:[{meta:{shortName:'AMD',instrumentType:'EQUITY',exchangeTimezoneName:'America/New_York'},timestamp:[day('2026-12-22'),day('2026-12-23')],indicators:{quote:[{close:[504.95,487.62]}]}}]},
    {symbol:'NVDA',response:[{meta:{shortName:'NVIDIA',instrumentType:'EQUITY',exchangeTimezoneName:'America/New_York',regularMarketPrice:190,regularMarketTime:Date.parse('2026-12-23T21:00:00Z')/1000},timestamp:[day('2026-12-22'),day('2026-12-23')],indicators:{quote:[{close:[200,null]}]}}]},
  ]}};
  const changes=await sessionChanges(['AMD','NVDA'],'2026-12-23',(async()=>Response.json(body)) as typeof fetch);
  const amd=changes.get('AMD')!,nvda=changes.get('NVDA')!;
  assert.equal(amd.previousDate,'2026-12-22');
  assert.equal(amd.previousClose,504.95);
  assert.equal(amd.closeSource,'bar');
  assert.equal(nvda.closeSource,'regular-market');
  assert.ok(Math.abs(amd.changePct-(487.62/504.95-1)*100)<1e-9,'the printed change itself is unchanged');
});

test('the AI bellwether audit carries one bar line per symbol, once per run', async () => {
  const {collectAIBellwethers}=await import('../src/operations/market-attention.js');
  const bar=(symbol:string,prev:number,close:number)=>({symbol,response:[{meta:{shortName:symbol,instrumentType:'EQUITY',exchangeTimezoneName:'America/New_York'},timestamp:[day('2026-12-22'),day('2026-12-23')],indicators:{quote:[{close:[prev,close]}]}}]});
  const body={spark:{result:[bar('AMD',504.95,487.62),bar('NVDA',180,187.85),bar('MSFT',480,481.34)]}};
  const result=await collectAIBellwethers(['2026-12-23'],(async()=>Response.json(body)) as typeof fetch,['AMD','NVDA','MSFT']);
  assert.equal(result.sessionDate,'2026-12-23');
  assert.equal(result.audit.length,1);
  assert.deepEqual(result.audit[0]!.bars,[
    'AMD 2026-12-23 487.62(bar) / 2026-12-22 504.95 = -3.43%',
    'NVDA 2026-12-23 187.85(bar) / 2026-12-22 180.00 = +4.36%',
    'MSFT 2026-12-23 481.34(bar) / 2026-12-22 480.00 = +0.28%',
  ]);
  assert.equal(result.stocks.find(stock=>stock.symbol==='AMD')!.changePct.toFixed(2),'-3.43','stocks are unchanged');
});

test('the bar lines reach the persisted deep audit entry (AI run)', async () => {
  const {collectAIDeep}=await import('../src/operations/market-deep-collect.js');
  const bar=(symbol:string,prev:number,close:number)=>({symbol,response:[{meta:{shortName:symbol,instrumentType:'EQUITY',exchangeTimezoneName:'America/New_York'},timestamp:[day('2026-12-22'),day('2026-12-23')],indicators:{quote:[{close:[prev,close]}]}}]});
  const fetcher=(async(url:string|URL)=>{const text=String(url);if(text.includes('/v7/finance/spark')){const symbols=new URL(text).searchParams.get('symbols')!.split(',');return Response.json({spark:{result:symbols.map((symbol,i)=>bar(symbol,100,100+i))}})}return new Response('not found',{status:404})}) as typeof fetch;
  const audit:any[]=[];
  await collectAIDeep({operationDate:'2026-12-24',candidateUSSessions:['2026-12-23'],at:'2026-12-24T04:03:06.146Z',fetcher,audit});
  const entry=audit.find(item=>item.sourceId==='deep:yahoo:spark:ai-bellwethers');
  assert.ok(entry,'bellwether audit recorded');
  assert.equal(entry.observedDate,'2026-12-23');
  assert.ok(Array.isArray(entry.bars)&&entry.bars.some((line:string)=>line.startsWith('AMD 2026-12-23 ')),JSON.stringify(entry));
});
