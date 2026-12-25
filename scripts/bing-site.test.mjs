import test from 'node:test';import assert from 'node:assert/strict';
import {run} from './bing-site.mjs';
const A='https://luin-ai-briefing.blogspot.com/';
const fake=(state,calls)=>(async(url,init)=>{const m=/svc\/json\/(\w+)/.exec(url)[1];calls.push({m,body:init?.body,url});
  if(m==='GetUserSites')return new Response(JSON.stringify({d:state.added?[{Url:A,IsVerified:state.verified,AuthenticationCode:'ABC123'}]:[]}));
  if(m==='AddSite'){state.added=true;return new Response('{"d":null}')}
  if(m==='VerifySite'){state.verified=state.tagInTheme;return new Response(JSON.stringify({d:state.tagInTheme}))}
  return new Response('x',{status:400})});
test('bing site: refuses sites that are not ours and runs nothing without a key', async () => {
  const calls=[];assert.equal((await run('add','https://example.com',{key:'K',fetch:fake({},calls)})).state,'REFUSED');assert.equal(calls.length,0);
  assert.equal((await run('add',A,{fetch:fake({},calls)})).state,'NOT_CONFIGURED');assert.equal(calls.length,0);
});
test('bing site: add once, returns the meta tag; verify only after the tag is in the theme; key never in output', async () => {
  const st={added:false,verified:false,tagInTheme:false},calls=[];
  const a=await run('add','https://luin-ai-briefing.blogspot.com',{key:'SECRETK',fetch:fake(st,calls)});
  assert.equal(a.state,'ADDED');assert.equal(a.metaTag,'<meta name="msvalidate.01" content="ABC123" />');
  assert.equal(JSON.parse(calls.find(c=>c.m==='AddSite').body).siteUrl,A);
  const again=await run('add',A,{key:'SECRETK',fetch:fake(st,calls)});assert.equal(calls.filter(c=>c.m==='AddSite').length,1);assert.equal(again.added,true);
  assert.equal((await run('verify',A,{key:'SECRETK',fetch:fake(st,calls)})).state,'NOT_VERIFIED');
  st.tagInTheme=true;assert.equal((await run('verify',A,{key:'SECRETK',fetch:fake(st,calls)})).state,'VERIFIED');
  assert.ok(!JSON.stringify([a,again]).includes('SECRETK'));
});
