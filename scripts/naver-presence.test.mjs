import test from 'node:test';import assert from 'node:assert/strict';
import {OTHER_BLOGS,collect,isOurNaverPost,isOurs,presenceOf,summarize} from './naver-presence.mjs';
const URL_A='https://motusnova.blogspot.com/2026/12/12-22-221-517341-11.html';
test('our exact post and any of our posts are found by rank, m. and ?m=1 variants included',()=>{
 const items=[{link:'https://news.example.com/a',title:'<b>코스피</b>'},{link:'https://m.motusnova.blogspot.com/2026/12/other.html'},{link:URL_A+'?m=1'}];
 const p=presenceOf(items,URL_A);
 assert.equal(p.exactRank,3);assert.equal(p.siteRank,2);assert.deepEqual(p.top3Hosts,['news.example.com','m.motusnova.blogspot.com','motusnova.blogspot.com']);
 assert.equal(isOurs('https://motusnova.blogspot.com.evil.com/x'),false);
 assert.deepEqual(presenceOf([],URL_A),{exactRank:null,siteRank:null,siteLinks:[],top3Hosts:[]});
});
test('collect queries each feed title, keeps the key out of the output and summarizes',async()=>{
 const calls=[];
 const fetch=async(u,o)=>{calls.push([u,o]);
  if(u.includes('/feeds/posts/default'))return {ok:true,json:async()=>({feed:{entry:[{title:{$t:'글 하나'},link:[{rel:'alternate',href:URL_A}]},{title:{$t:'글 둘'},link:[{rel:'alternate',href:'https://motusnova.blogspot.com/2026/12/b.html'}]}]}})};
  if(u.includes('/search/v1/blog?'))return u.includes(encodeURIComponent('글 둘'))?{ok:true,json:async()=>({items:[{link:'https://blog.naver.com/x/1',bloggerlink:'blog.naver.com/x'},{link:'https://blog.naver.com/divine_calling/223',bloggerlink:'blog.naver.com/divine_calling'}]})}:{ok:true,json:async()=>({items:[]})};
  if(u.includes(encodeURIComponent('글 하나')))return {ok:true,json:async()=>({total:5,items:[{link:URL_A}]})};
  return {ok:false,status:429,json:async()=>({})};
 };
 const r=await collect({id:'ID_X',secret:'SECRET_Y',fetch,now:new Date('2026-12-24T00:00:00Z')});
 assert.equal(r.state,'MEASURED');assert.deepEqual(r.summary,{posts:2,measured:1,exactFound:1,siteFound:1,blogMeasured:2,naverBlogFound:1});
 assert.deepEqual(r.errors,['webkr:HTTP_429']);assert.equal(r.posts[1].naverBlogRank,2);assert.equal(r.posts[0].naverBlogRank,null);assert.equal(r.daum.state,'BLOCKED');
 assert.equal(calls.find(c=>c[0].includes('webkr'))[1].headers['X-NCP-APIGW-API-KEY'],'SECRET_Y');
 assert.equal(JSON.stringify(r).includes('SECRET_Y'),false);
});
test('no key means NOT_CONFIGURED without any request',async()=>{
 let n=0;const r=await collect({fetch:async()=>{n++}});assert.equal(r.state,'NOT_CONFIGURED');assert.equal(n,0);
 assert.deepEqual(summarize([{error:'x'}]),{posts:1,measured:0,exactFound:0,siteFound:0,blogMeasured:0,naverBlogFound:0});
});
test('webkr 401 (not subscribed) still measures the blog search and reports PARTIAL',async()=>{
 const fetch=async u=>u.includes('/feeds/')?{ok:true,json:async()=>({feed:{entry:[{title:{$t:'t'},link:[{rel:'alternate',href:URL_A}]}]}})}:u.includes('webkr')?{ok:false,status:401}:{ok:true,json:async()=>({items:[{link:URL_A}]})};
 const r=await collect({id:'i',secret:'s',fetch});
 assert.equal(r.state,'PARTIAL');assert.deepEqual(r.errors,['webkr:HTTP_401']);assert.equal(r.posts[0].blogSiteRank,1);
});
test('only the divine_calling blog itself counts as our Naver blog',()=>{
 assert.equal(isOurNaverPost({link:'https://blog.naver.com/divine_calling/2236'}),true);
 assert.equal(isOurNaverPost({bloggerlink:'blog.naver.com/divine_calling'}),true);
 assert.equal(isOurNaverPost({link:'https://blog.naver.com/divine_calling2/1',bloggerlink:'blog.naver.com/divine_calling2'}),false);
});
test('a separate webkr key is used only for webkr',async()=>{
 const seen={};const fetch=async(u,o)=>{if(u.includes('/feeds/'))return {ok:true,json:async()=>({feed:{entry:[{title:{$t:'t'},link:[{rel:'alternate',href:URL_A}]}]}})};
  seen[u.includes('webkr')?'web':'blog']=o.headers['X-NCP-APIGW-API-KEY-ID'];return {ok:true,json:async()=>({items:[]})}};
 await collect({id:'BLOG_ID',secret:'b',webId:'WEB_ID',webSecret:'w',fetch});
 assert.deepEqual(seen,{web:'WEB_ID',blog:'BLOG_ID'});
});
test('another blog is measured against its own host and feed',async()=>{
 const SPEC='https://spec-insight.blogspot.com/2026/12/a.html';const urls=[];
 const fetch=async u=>{urls.push(u);if(u.includes('/feeds/'))return {ok:true,json:async()=>({feed:{entry:[{title:{$t:'t'},link:[{rel:'alternate',href:SPEC}]}]}})};
  return {ok:true,json:async()=>({items:[{link:URL_A},{link:SPEC}]})}};
 const r=await collect({id:'i',secret:'s',fetch,blog:OTHER_BLOGS.spec,limit:10});
 assert.match(urls[0],/^https:\/\/spec-insight\.blogspot\.com\/feeds\/.*max-results=10/);
 assert.equal(r.posts[0].exactRank,2);assert.equal(r.posts[0].siteRank,2);assert.equal(r.posts[0].blogSiteRank,2);
 assert.equal(isOurs(URL_A,'spec-insight.blogspot.com'),false);
});

test('our Naver blog RSS → posted list (own blog only, CDATA, entities)',async()=>{
  const {parseNaverRss,naverBlogPosts}=await import('./naver-presence.mjs');
  const xml=`<rss><channel><item><title>
<![CDATA[12월 28일 코스피 마감 &amp; 미국]]></title><link>https://blog.naver.com/divine_calling/224000000001?fromRss=true&trackingCode=rss</link><category><![CDATA[증시 브리핑]]></category><pubDate>Mon, 28 Dec 2026 18:20:00 +0900</pubDate></item><item><title>남의 글</title><link>https://blog.naver.com/divine_callingx/1</link><pubDate>Mon, 28 Dec 2026 18:20:00 +0900</pubDate></item></channel></rss>`;
  assert.deepEqual(parseNaverRss(xml),[{title:'12월 28일 코스피 마감 & 미국',link:'https://blog.naver.com/divine_calling/224000000001',category:'증시 브리핑',publishedAt:'2026-12-28T09:20:00.000Z'}]);
  assert.equal((await naverBlogPosts(async()=>({ok:false,status:403}))).state,'FAILED');
  assert.equal((await naverBlogPosts(async()=>({ok:true,text:async()=>xml}))).count,1);
});
