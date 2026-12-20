import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

type Mod={notify:(a:{dir:string;bingKey?:string;fetch:typeof fetch})=>Promise<null|{url:string;websub:{feed:string;status?:number;ok:boolean}[];bing:{state:string;status?:number;detail?:string}}>};
const load=async()=>{const path='../../scripts/search-notify.mjs';return await import(path) as Mod};
const unit=(state:string,url='https://motusnova.blogspot.com/2026/12/x.html')=>{const d=mkdtempSync(join(tmpdir(),'sn-'));writeFileSync(join(d,'auto-publish.json'),JSON.stringify({state,publicPostUrl:url}));return d};

test('search notify: WebSub ping for both feeds; Bing skipped without a key', async () => {
  const calls:{url:string;body:string}[]=[];
  const f=(async(url:string,init:{body:string})=>{calls.push({url,body:init.body});return new Response(null,{status:204})}) as unknown as typeof fetch;
  const r=await (await load()).notify({dir:unit('PUBLISHED'),fetch:f});
  assert.equal(r?.websub.length,2);assert.ok(r?.websub.every(w=>w.ok));
  assert.equal(r?.bing.state,'NOT_CONFIGURED');
  assert.equal(calls.length,2);assert.ok(calls.every(c=>c.url==='https://pubsubhubbub.appspot.com/'&&c.body.includes('hub.mode=publish')));
  assert.ok(calls[0]!.body.includes(encodeURIComponent('https://motusnova.blogspot.com/feeds/posts/default')));
});

test('search notify: Bing gets the new URL with the key; the key never lands in the record', async () => {
  const seen:string[]=[];
  const f=(async(url:string,init:{body:string})=>{seen.push(url);if(url.includes('bing.com'))return new Response('bad key SECRETKEY',{status:400});return new Response(null,{status:204})}) as unknown as typeof fetch;
  const r=await (await load()).notify({dir:unit('PUBLISHED'),bingKey:'SECRETKEY',fetch:f});
  assert.ok(seen.some(u=>u.startsWith('https://ssl.bing.com/webmaster/api.svc/json/SubmitUrlBatch?apikey=')));
  assert.equal(r?.bing.state,'FAILED');assert.ok(!JSON.stringify(r).includes('SECRETKEY'));
});

test('search notify: nothing when not PUBLISHED; foreign URL rejected', async () => {
  const f=(async()=>{throw new Error('no call')}) as unknown as typeof fetch;
  const m=await load();
  assert.equal(await m.notify({dir:unit('HOLD'),fetch:f}),null);
  await assert.rejects(m.notify({dir:unit('PUBLISHED','https://evil.example/x.html'),fetch:f}),/BAD_URL/);
});
