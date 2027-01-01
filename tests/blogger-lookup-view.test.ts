import test from 'node:test';import assert from 'node:assert/strict';
import {GoogleBloggerApiAdapter} from '../src/services/blogger.js';

// MOT-181: the list call without the ADMIN view left status out, so a live post was not recognised as published.
test('both lookup requests ask for the ADMIN view',async()=>{
  const urls:URL[]=[],fetcher=(async(input:RequestInfo|URL)=>{const url=new URL(String(input));if(url.hostname==='www.googleapis.com')urls.push(url);
    return new Response(JSON.stringify(url.hostname==='oauth2.googleapis.com'?{access_token:'t',expires_in:3600}:{items:[]}),{status:200,headers:{'content-type':'application/json'}})}) as typeof fetch;
  await new GoogleBloggerApiAdapter(name=>name==='TOKEN'?'access':undefined,fetcher).findMatchingPosts({title:'t',label:'l'},{blogId:'1',credentialEnvironmentVariable:'TOKEN'} as never);
  assert.deepEqual(urls.map(url=>[url.searchParams.get('status'),url.searchParams.get('view')]),[['draft','ADMIN'],['live','ADMIN']]);
});
