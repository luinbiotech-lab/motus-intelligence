// 12/22 21:05 KST: GA4 measurement ID G-YNMG66LK3L set in Blogger. The daily check records the tag and, when a credential
// with the analytics scope exists, sessions by channel.
import test from 'node:test';
import assert from 'node:assert/strict';

type Out={tag:{state:string;home?:{present:boolean};postPage?:{present:boolean}};api:{state:string;error?:string;call?:string;detail?:{status:string|null;reason:string|null;message:string};yesterday?:{channel:string;sessions:number}[]}};
const load=async()=>{const path='../../scripts/ga4-stats.mjs';return await import(path) as {collect:(a:{env:Record<string,string>;fetch:typeof fetch;wait?:(ms:number)=>Promise<void>})=>Promise<Out>;tagState:(h:string,id:string)=>{present:boolean}}};
const TAG='<script async src="https://www.googletagmanager.com/gtag/js?id=G-YNMG66LK3L"></script><script>gtag(\'config\', \'G-YNMG66LK3L\');</script>';
const HOME=`<html>${TAG}<a href="https://motusnova.blogspot.com/2026/12/12-22-221-517341-11.html">x</a></html>`;
const site=(html:string,extra:(url:string,init?:RequestInit)=>Response|null=()=>null)=>(async(url:string,init?:RequestInit)=>{
  const e=extra(String(url),init);if(e)return e;
  if(String(url).startsWith('https://motusnova.blogspot.com/'))return new Response(String(url).endsWith('/')?HOME:html);
  return new Response('no',{status:404});
}) as unknown as typeof fetch;

test('ga4: tag found on home and newest post, no credential means API NOT_CONFIGURED',async()=>{
  const {collect}=await load();
  const r=await collect({env:{},fetch:site(`<html>${TAG}</html>`)});
  assert.equal(r.tag.state,'PASS');assert.equal(r.api.state,'NOT_CONFIGURED');
});

test('ga4: a post without the tag fails the tag check',async()=>{
  const {collect}=await load();
  const r=await collect({env:{},fetch:site('<html>no tag</html>')});
  assert.equal(r.tag.state,'FAIL');assert.equal(r.tag.postPage?.present,false);
});

test('ga4: a token without the analytics scope is BLOCKED, not guessed',async()=>{
  const {collect}=await load();
  const env={SEARCH_CONSOLE_CLIENT_ID:'c',SEARCH_CONSOLE_CLIENT_SECRET:'s',SEARCH_CONSOLE_REFRESH_TOKEN:'r'};
  const r=await collect({env,fetch:site(`<html>${TAG}</html>`,url=>url.includes('oauth2')?Response.json({access_token:'t',scope:'https://www.googleapis.com/auth/webmasters.readonly'}):null)});
  assert.equal(r.api.state,'BLOCKED');assert.equal(r.api.error,'INSUFFICIENT_SCOPE');
});

test('ga4: channel sessions are read when the scope is there',async()=>{
  const {collect}=await load();
  const env={GA4_CLIENT_ID:'c',GA4_CLIENT_SECRET:'s',GA4_REFRESH_TOKEN:'r',GA4_PROPERTY_ID:'123'};
  const report={rows:[{dimensionValues:[{value:'Direct'}],metricValues:[{value:'4'},{value:'3'}]},{dimensionValues:[{value:'Organic Search'}],metricValues:[{value:'9'},{value:'8'}]}]};
  const r=await collect({env,fetch:site(`<html>${TAG}</html>`,url=>url.includes('oauth2')?Response.json({access_token:'t',scope:'https://www.googleapis.com/auth/analytics.readonly'}):url.includes(':runReport')?Response.json(report):null)});
  assert.equal(r.api.state,'MEASURED');assert.deepEqual(r.api.yesterday?.map(row=>row.channel),['Organic Search','Direct']);
});

test('ga4: Blogger single-quoted post link is followed; a post without the tag fails',async()=>{
  const {collect}=await load();
  const home=`<html>${TAG}<a href='https://motusnova.blogspot.com/2026/12/12-22-221-517341-11.html'>x</a></html>`;
  const f=(async(url:string)=>new Response(String(url).endsWith('/')?home:'<html>no tag</html>')) as unknown as typeof fetch;
  const r=await collect({env:{},fetch:f});
  assert.equal(r.tag.state,'FAIL');assert.equal(r.tag.postPage?.present,false);
});

test('ga4: no post link found is NOT_TESTED, never PASS from the home page alone',async()=>{
  const {collect}=await load();
  const f=(async()=>new Response(`<html>${TAG}</html>`)) as unknown as typeof fetch;
  assert.equal((await collect({env:{},fetch:f})).tag.state,'NOT_TESTED');
});

test('ga4: service-account key (GA4_SA_KEY) signs a JWT and reads channels and sources; no key material in the output',async()=>{
  const {collect}=await load();
  const {generateKeyPairSync,createVerify}=await import('node:crypto');
  const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
  const pem=privateKey.export({type:'pkcs8',format:'pem'}).toString();
  const env={GA4_SA_KEY:JSON.stringify({client_email:'luin-ga4-reader@p.iam.gserviceaccount.com',private_key:pem}),GA4_PROPERTY_ID:'123'};
  let assertion='';
  const report={rows:[{dimensionValues:[{value:'Organic Search'}],metricValues:[{value:'9'},{value:'8'}]}]};
  const r=await collect({env,fetch:site(`<html>${TAG}<a href='https://motusnova.blogspot.com/2026/12/a.html'>x</a></html>`,(url,init)=>{
    if(url.includes('oauth2')){assertion=new URLSearchParams(String(init?.body)).get('assertion')??'';return Response.json({access_token:'t'})}
    return url.includes(':runReport')?Response.json(report):null;
  })});
  const [h,p,sig]=assertion.split('.');
  assert.ok(createVerify('RSA-SHA256').update(`${h}.${p}`).verify(publicKey,Buffer.from(sig!,'base64url')));
  assert.equal(JSON.parse(Buffer.from(p!,'base64url').toString()).scope,'https://www.googleapis.com/auth/analytics.readonly');
  assert.equal(r.api.state,'MEASURED');
  const text=JSON.stringify(r);assert.ok(!/PRIVATE KEY|"123"/.test(text),text);
});

test('ga4: a 429 from Blogger is retried before the page counts as unread',async()=>{
  const {collect}=await load();let calls=0;
  const f=(async(url:string)=>{if(String(url).endsWith('/')&&++calls<3)return new Response('slow',{status:429});
    return new Response(String(url).endsWith('/')?HOME:`<html>${TAG}</html>`)}) as unknown as typeof fetch;
  const r=await collect({env:{},fetch:f,wait:async()=>{}});
  assert.equal(calls,3);assert.equal(r.tag.state,'PASS');
  const never=(async()=>new Response('slow',{status:429})) as unknown as typeof fetch;
  assert.equal((await collect({env:{},fetch:never,wait:async()=>{}})).tag.state,'NOT_TESTED');
});

// MO-4 (12/30): 12/29·12/30 runs ended 'GA4_403' without Google's reason. The two usual 403 bodies are kept so the fix is known.
test('ga4: a 403 keeps Google\'s status, reason and message (property access vs API disabled), no token',async()=>{
  const {collect}=await load();
  const env={GA4_CLIENT_ID:'c',GA4_CLIENT_SECRET:'s',GA4_REFRESH_TOKEN:'r',GA4_PROPERTY_ID:'123'};
  const oauth=(url:string)=>url.includes('oauth2')?Response.json({access_token:'t',scope:'https://www.googleapis.com/auth/analytics.readonly'}):null;
  const noAccess={error:{code:403,status:'PERMISSION_DENIED',message:'User does not have sufficient permissions for this property. To learn more about Property ID, see https://developers.google.com/analytics/devguides/reporting/data/v1/property-id.'}};
  let r=await collect({env,fetch:site(`<html>${TAG}</html>`,url=>oauth(url)??(url.includes(':runReport')?Response.json(noAccess,{status:403}):null))});
  assert.equal(r.api.state,'FAILED');assert.equal(r.api.error,'GA4_403');assert.equal(r.api.call,'analyticsdata');
  assert.equal(r.api.detail?.status,'PERMISSION_DENIED');assert.match(r.api.detail!.message,/sufficient permissions/);
  const disabled={error:{code:403,status:'PERMISSION_DENIED',message:'Google Analytics Data API has not been used in project 123456 before or it is disabled. key AIzaSyFAKE-key_1',details:[{'@type':'type.googleapis.com/google.rpc.ErrorInfo',reason:'SERVICE_DISABLED'}]}};
  r=await collect({env,fetch:site(`<html>${TAG}</html>`,url=>oauth(url)??(url.includes(':runReport')?Response.json(disabled,{status:403}):null))});
  assert.equal(r.api.detail?.reason,'SERVICE_DISABLED');assert.ok(!/AIza/.test(r.api.detail!.message),r.api.detail!.message);
  // A body that is not JSON still gives the code, without detail.
  r=await collect({env,fetch:site(`<html>${TAG}</html>`,url=>oauth(url)??(url.includes(':runReport')?new Response('denied',{status:403}):null))});
  assert.equal(r.api.error,'GA4_403');assert.equal(r.api.detail,undefined);
});
