import test from 'node:test';
import assert from 'node:assert/strict';
import {datalabErrorDetail,datalabRunState,datalabWithRetry,type DatalabReply} from '../src/operations/traffic.js';

const noWait=async()=>{};

test('DataLab 400 keeps status, masked body head and attempts after one retry (MO-110)', async () => {
  let calls=0;
  const body='{"errorMessage":"Invalid parameter (keywordGroups)","errorCode":"400", "key":"SECRET-ID-1234"}';
  const out=await datalabWithRetry(async():Promise<DatalabReply>=>{calls++;return {ok:false,status:400,body}},['SECRET-ID-1234','abcd-secret'],noWait);
  assert.equal(calls,2);
  assert.deepEqual(out,{error:'HTTP 400',status:400,detail:'{"errorMessage":"Invalid parameter (keywordGroups)","errorCode":"400", "key":"***"}',attempts:2});
  assert.ok(!JSON.stringify(out).includes('SECRET-ID-1234'));
});

test('DataLab: a first failure followed by success returns the series, not an error (MO-110)', async () => {
  const replies:DatalabReply[]=[{ok:false,status:400,body:'x'},{ok:true,results:[{keyword:'뉴욕증시',series:[['2026-12-31',52.3]]}]}];
  let waited=0;
  const out=await datalabWithRetry(async()=>replies.shift()!,[],async()=>{waited++});
  assert.equal(waited,1);
  assert.deepEqual(out,[{keyword:'뉴욕증시',series:[['2026-12-31',52.3]]}]);
});

test('DataLab: success on the first call makes one request and never waits (MO-110)', async () => {
  let calls=0;
  const out=await datalabWithRetry(async()=>{calls++;return {ok:true,results:[]}},[],async()=>{throw new Error('must not wait')});
  assert.equal(calls,1);
  assert.deepEqual(out,[]);
});

test('DataLab error detail: 200 characters, whitespace collapsed, empty body is null (MO-110)', () => {
  assert.equal(datalabErrorDetail('',['k']),null);
  assert.equal(datalabErrorDetail('  \n ',['k']),null);
  assert.equal(datalabErrorDetail('a\n\n  b',[]),'a b');
  assert.equal(datalabErrorDetail('x'.repeat(500),[])!.length,200);
  // Short or empty secret strings are not used as masks (would shred ordinary text).
  assert.equal(datalabErrorDetail('abc error',['','ab']),'abc error');
});

test('DataLab run state is PARTIAL when any article reply is an error (MO-110, MOT-153)', () => {
  assert.deepEqual(datalabRunState([[{keyword:'코스피',series:[]}],[]]),{state:'PASS',failed:0});
  assert.deepEqual(datalabRunState([[],{error:'HTTP 400',status:400,detail:null,attempts:2},{error:'HTTP 400'}]),{state:'PARTIAL',failed:2});
  assert.deepEqual(datalabRunState([]),{state:'PASS',failed:0});
});

test('DataLab: a retry that throws keeps the first HTTP failure instead of aborting (MO-110, Codex #405)', async () => {
  let calls=0;
  const out=await datalabWithRetry(async():Promise<DatalabReply>=>{calls++;if(calls===1)return {ok:false,status:400,body:'{"errorCode":"400"}'};throw new Error('timeout KEY-9999')},['KEY-9999'],noWait);
  assert.equal(calls,2);
  assert.deepEqual(out,{error:'HTTP 400',status:400,detail:'{"errorCode":"400"}',attempts:2});
  // Both attempts throw → one per-article failure with the masked message, still no throw.
  const both=await datalabWithRetry(async()=>{throw new Error('fetch failed KEY-9999')},['KEY-9999'],noWait);
  assert.deepEqual(both,{error:'REQUEST_FAILED',status:0,detail:'Error: fetch failed ***',attempts:2});
  // A first throw followed by success still returns the series.
  let n=0;
  assert.deepEqual(await datalabWithRetry(async()=>{if(n++===0)throw new Error('x');return {ok:true,results:[]}},[],noWait),[]);
});
