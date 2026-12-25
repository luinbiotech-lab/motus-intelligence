import test from 'node:test';
import assert from 'node:assert/strict';

type Out={state:string;userSites?:{url:string;verified:boolean}[];crawl?:{date:string;InIndex:number|null}[];traffic?:{date:string;Clicks:number|null}[];summary?:{inIndex:number|null;clicks7d:number|null;impressions7d:number|null};errors?:string[];aiPerformance?:{state:string}};
const load=async()=>{const path='../../scripts/bing-stats.mjs';return await import(path) as {collect:(a:{key?:string;fetch:typeof fetch})=>Promise<Out>;wcfDate:(v:unknown)=>string|null}};
const ms=(d:string)=>`/Date(${Date.parse(d+'T08:00:00Z')}-0800)/`;
const fake=(calls:string[],failTraffic=false)=>(async(url:string)=>{calls.push(String(url));
  if(String(url).includes('GetUserSites'))return new Response(JSON.stringify({d:[{Url:'https://motusnova.blogspot.com/',IsVerified:true,AuthenticationCode:'X'},{Url:'https://luin-ai-briefing.blogspot.com/',IsVerified:false}]}));
  if(String(url).includes('GetCrawlStats'))return new Response(JSON.stringify({d:[{Date:ms('2026-12-18'),InIndex:40,CrawledPages:12},{Date:ms('2026-12-17'),InIndex:31,CrawledPages:9}]}));
  return failTraffic?new Response('no',{status:400}):new Response(JSON.stringify({d:[{Date:ms('2026-12-17'),Clicks:1,Impressions:20},{Date:ms('2026-12-18'),Clicks:2,Impressions:35}]}));
}) as unknown as typeof fetch;

test('bing stats: no key, nothing fetched', async () => {
  const {collect}=await load();const calls:string[]=[];assert.equal((await collect({fetch:fake(calls)})).state,'NOT_CONFIGURED');assert.equal(calls.length,0);
});
test('bing stats: rows sorted by date, summary from the latest crawl row and 7-day sums; AI performance is BLOCKED', async () => {
  const {collect,wcfDate}=await load();const calls:string[]=[];const r=await collect({key:'K',fetch:fake(calls)});
  assert.equal(wcfDate(ms('2026-12-18')),'2026-12-18');assert.equal(r.state,'MEASURED');
  assert.deepEqual(r.crawl!.map(x=>x.date),['2026-12-17','2026-12-18']);assert.deepEqual(r.summary,{inIndex:40,crawledPages:12,crawlDate:'2026-12-18',clicks7d:3,impressions7d:55} as never);
  assert.equal(r.aiPerformance!.state,'BLOCKED');
});
test('bing stats: one failing endpoint is recorded without the key; the other still counts', async () => {
  const {collect}=await load();const r=await collect({key:'SECRETKEY',fetch:fake([],true)});
  assert.equal(r.state,'MEASURED');assert.deepEqual(r.errors,['BING_GetRankAndTrafficStats_400']);assert.equal(r.summary!.clicks7d,null);assert.ok(!JSON.stringify(r).includes('SECRETKEY'));
});
test('bing stats: records which sites the key covers, url and verified only', async () => {
  const {collect}=await load();const r=await collect({key:'K',fetch:fake([])});
  assert.deepEqual(r.userSites,[{url:'https://motusnova.blogspot.com/',verified:true},{url:'https://luin-ai-briefing.blogspot.com/',verified:false}]);
  assert.ok(!JSON.stringify(r).includes('AuthenticationCode'));
});
