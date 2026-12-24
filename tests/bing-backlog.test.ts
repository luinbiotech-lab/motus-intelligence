import test from 'node:test';
import assert from 'node:assert/strict';

type Run=(a:{key?:string;ledger:{submitted?:string[]};cap?:number;fetch:typeof fetch})=>Promise<{state:string;submitted?:string[];pending?:number;quota?:number|null;detail?:string}>;
const load=async()=>{const path='../../scripts/bing-backlog.mjs';return await import(path) as {run:Run;sitemapUrls:(x:string)=>string[]}};
const S='https://motusnova.blogspot.com/';
const index=`<sitemapindex><sitemap><loc>${S}sitemap.xml?page=1</loc></sitemap></sitemapindex>`;
const page=(n:number)=>`<urlset>${Array.from({length:n},(_,i)=>`<url><loc>${S}2026/12/p${i}.html</loc></url>`).join('')}<url><loc>${S}p/motus-archive.html</loc></url></urlset>`;
const fake=(n:number,quota:number,calls:{url:string;body?:string|undefined}[],ok=true)=>(async(url:string,init?:{body?:string})=>{
  calls.push({url:String(url),body:init?.body});
  if(String(url).endsWith('sitemap.xml'))return new Response(index);
  if(String(url).includes('sitemap.xml?page='))return new Response(page(n));
  if(String(url).includes('GetUrlSubmissionQuota'))return new Response(JSON.stringify({d:{DailyQuota:quota,MonthlyQuota:quota*30}}));
  return ok?new Response('{"d":null}'):new Response('bad apikey=SECRET',{status:400});
}) as unknown as typeof fetch;

test('bing backlog: without a key nothing is fetched', async () => {
  const {run}=await load();const calls:{url:string}[]=[];
  const r=await run({ledger:{},fetch:fake(3,10,calls)});
  assert.equal(r.state,'NOT_CONFIGURED');assert.equal(calls.length,0);
});
test('bing backlog: posts only, skips the ledger, capped by quota', async () => {
  const {run}=await load();const calls:{url:string;body?:string|undefined}[]=[];
  const r=await run({key:'K',ledger:{submitted:[`${S}2026/12/p0.html`]},fetch:fake(30,8,calls)});
  assert.equal(r.state,'SUBMITTED');assert.equal(r.submitted!.length,8);assert.equal(r.pending,21);
  assert.ok(!r.submitted!.includes(`${S}2026/12/p0.html`));assert.ok(r.submitted!.every(u=>/\/2026\/12\/p\d+\.html$/.test(u)));
  const body=JSON.parse(calls.find(c=>c.url.includes('SubmitUrlBatch'))!.body!);assert.equal(body.siteUrl,S);assert.equal(body.urlList.length,8);
});
test('bing backlog: a failed submit masks the key and records nothing as sent', async () => {
  const {run}=await load();const calls:{url:string}[]=[];
  const r=await run({key:'SECRET',ledger:{},fetch:fake(2,10,calls,false)});
  assert.equal(r.state,'FAILED');assert.deepEqual(r.submitted,[]);assert.ok(!r.detail!.includes('SECRET'));assert.equal(r.pending,2);
});
test('bing backlog: re-sends a sent post whose sitemap lastmod is newer than its last send, new posts first', async () => {
  const {run}=await load() as unknown as {run:(a:object)=>Promise<{state:string;submitted:string[];changed:number;resubmitted:number}>};
  const lm=(i:number)=>i===0?'2026-12-24T09:00:00Z':i===1?'2026-12-20T00:00:00Z':'2026-12-24T09:00:00Z';
  const xml=`<urlset>${[0,1,2,3].map(i=>`<url><loc>${S}2026/12/p${i}.html</loc><lastmod>${lm(i)}</lastmod></url>`).join('')}</urlset>`;
  const calls:{url:string;body?:string|undefined}[]=[];
  const f=(async(url:string,init?:{body?:string})=>{calls.push({url:String(url),body:init?.body});
    if(String(url).endsWith('sitemap.xml'))return new Response(index);
    if(String(url).includes('sitemap.xml?page='))return new Response(xml);
    if(String(url).includes('GetUrlSubmissionQuota'))return new Response(JSON.stringify({d:{DailyQuota:3}}));
    return new Response('{"d":null}');}) as unknown as typeof fetch;
  // p0 sent before the cutoff (legacy) and changed after → re-send; p1 sent, unchanged → skip; p2 sent after its lastmod → skip; p3 new.
  const ledger={submitted:[`${S}2026/12/p0.html`,`${S}2026/12/p1.html`,`${S}2026/12/p2.html`],sentAt:{[`${S}2026/12/p2.html`]:'2026-12-24T10:00:00Z'}};
  const r=await run({key:'K',ledger,fetch:f});
  assert.equal(r.state,'SUBMITTED');assert.deepEqual(r.submitted,[`${S}2026/12/p3.html`,`${S}2026/12/p0.html`]);
  assert.equal(r.changed,1);assert.equal(r.resubmitted,1);
});
