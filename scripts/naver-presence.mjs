// Coordinator 2026-12-24 ("MOTUS 유입·색인 늘리기": 하루 유입 300, 현재 38): Google is measured by Search Console URL
// inspection and Bing by its Webmaster API, but nothing measured whether Naver — the largest Korean search engine —
// shows our posts at all. This records, for the latest posts in the public feed, whether a Naver web-document search
// for the post's own title returns a motusnova.blogspot.com link in the top 10 (read-only, existing API Hub search key).
// Writes data/traffic/<date>/naver-presence.json; never prints the key and never fails the run.
// Daum has no search key in this repository, so it is recorded as BLOCKED, not guessed.
import {writeFileSync,mkdirSync} from 'node:fs';
const BLOG='https://motusnova.blogspot.com';
const HOST='motusnova.blogspot.com';
const API='https://naverapihub.apigw.ntruss.com/search/v1/webkr';
const BLOG_API='https://naverapihub.apigw.ntruss.com/search/v1/blog';
// Our Naver blog (daily summaries are posted there by hand, with a link back to the article).
export const NAVER_BLOG='blog.naver.com/divine_calling';
// 2026-12-26 (블로그 방 제안): what is actually on our Naver blog, from its public RSS, so the draft collection can mark
// posts as published without a manual "올렸음" tap. Titles/links of our own blog only.
export const NAVER_RSS='https://rss.blog.naver.com/divine_calling.xml';
const unxml=v=>String(v??'').trim().replace(/^<!\[CDATA\[|\]\]>$/g,'').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&amp;/g,'&').trim();
export function parseNaverRss(xml,limit=30){
 return [...String(xml??'').matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0,limit).map(([,item])=>{const tag=name=>unxml(item.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`))?.[1]);
  const t=Date.parse(tag('pubDate'));return {title:tag('title'),link:tag('link').split('?')[0],category:tag('category')||null,publishedAt:Number.isFinite(t)?new Date(t).toISOString():null}}).filter(p=>p.title&&new RegExp(`(^|//|\\.)${NAVER_BLOG.replace(/[.]/g,'\\.')}(/|$)`).test(p.link));
}
export async function naverBlogPosts(fetchImpl=globalThis.fetch){
 try{const r=await fetchImpl(NAVER_RSS,{signal:AbortSignal.timeout(20000)});if(!r.ok)return {state:'FAILED',error:`HTTP ${r.status}`,posts:[]};const posts=parseNaverRss(await r.text());return {state:'PASS',count:posts.length,posts}}
 catch(e){return {state:'FAILED',error:String(e?.name??'ERROR'),posts:[]}}
}
export const isOurNaverPost=item=>[item?.link,item?.bloggerlink].some(value=>new RegExp(`(^|//|\\s)${NAVER_BLOG.replace(/[.]/g,'\\.')}(/|\\?|$)`).test(String(value??'')));
const strip=text=>String(text??'').replace(/<[^>]+>/g,'').replace(/&quot;/g,'"').replace(/&amp;/g,'&').trim();
export const isOurs=(link,host=HOST)=>{try{const url=new URL(String(link));return url.hostname===host||url.hostname===`m.${host}`}catch{return false}};
// 2026-12-24: the same measurement for the owner's other two Blogger sites (Naver Search Advisor registration of all three).
export const OTHER_BLOGS={spec:'https://spec-insight.blogspot.com',ai:'https://luin-ai-briefing.blogspot.com'};
export const samePost=(link,url)=>{try{const a=new URL(String(link)),b=new URL(String(url));return a.pathname===b.pathname}catch{return false}};
// One title's result (other sites' titles/links are not kept: the persist secret scan must never trip on them): where (1-based) our exact post and any of our posts first appear in the top results.
export function presenceOf(items,url,host=HOST){
 const list=(Array.isArray(items)?items:[]).map((item,index)=>({rank:index+1,link:String(item.link??''),title:strip(item.title)}));
 const ours=list.filter(item=>isOurs(item.link,host));
 return {exactRank:ours.find(item=>samePost(item.link,url))?.rank??null,siteRank:ours[0]?.rank??null,siteLinks:ours.map(item=>item.link),top3Hosts:list.slice(0,3).map(item=>{try{return new URL(item.link).hostname}catch{return null}})};
}
export function summarize(posts){
 const measured=posts.filter(post=>!post.error);
 const blog=posts.filter(post=>!post.blogError&&'naverBlogRank' in post);
 return {posts:posts.length,measured:measured.length,exactFound:measured.filter(post=>post.exactRank).length,siteFound:measured.filter(post=>post.siteRank).length,
  blogMeasured:blog.length,naverBlogFound:blog.filter(post=>post.naverBlogRank).length};
}
// webkr needs its own API Hub Application (one API per Application), so it may use its own key; blog search keeps the old one.
export async function collect({id,secret,webId=id,webSecret=secret,fetch=globalThis.fetch,now=new Date(),limit=20,blog=BLOG}){
 const host=new URL(blog).hostname;
 const out={state:'MEASURED',at:now.toISOString(),engine:'naver-webkr+blog',daum:{state:'BLOCKED',reason:'NO_SEARCH_KEY'},errors:[]};
 if(!id||!secret)return {...out,state:'NOT_CONFIGURED'};
 const feed=await fetch(`${blog}/feeds/posts/default?alt=json&max-results=${limit}`,{signal:AbortSignal.timeout(20000)});
 if(!feed.ok)return {...out,state:'FAILED',errors:[`FEED_${feed.status}`]};
 const entries=((await feed.json())?.feed?.entry??[]).map(entry=>({title:entry.title?.$t??'',url:entry.link?.find(link=>link.rel==='alternate')?.href??'',published:entry.published?.$t??''})).filter(entry=>entry.title&&entry.url);
 const posts=[];
 for(const entry of entries){
  try{
   const response=await fetch(`${API}?query=${encodeURIComponent(entry.title)}&display=10`,{headers:{'X-NCP-APIGW-API-KEY-ID':webId,'X-NCP-APIGW-API-KEY':webSecret},signal:AbortSignal.timeout(20000)});
   if(!response.ok)posts.push({...entry,error:`HTTP_${response.status}`});
   else{const body=await response.json();posts.push({...entry,total:Number(body.total)||0,...presenceOf(body.items,entry.url,host)})}
  }catch(error){posts.push({...entry,error:String(error?.name??'ERROR')})}
  // 2026-12-24 first run: the API Hub application answers 401 for webkr (only blog search is subscribed), so the blog
  // search is recorded too: does our Naver blog summary (or the article itself) show in the top 10 for the title?
  try{
   const response=await fetch(`${BLOG_API}?query=${encodeURIComponent(entry.title)}&display=10&sort=sim`,{headers:{'X-NCP-APIGW-API-KEY-ID':id,'X-NCP-APIGW-API-KEY':secret},signal:AbortSignal.timeout(20000)});
   const post=posts.at(-1);
   if(!response.ok)post.blogError=`HTTP_${response.status}`;
   else{const items=(await response.json())?.items??[];
    post.naverBlogRank=items.findIndex(item=>isOurNaverPost(item))+1||null;
    post.blogSiteRank=items.findIndex(item=>isOurs(item.link,host))+1||null}
  }catch(error){posts.at(-1).blogError=String(error?.name??'ERROR')}
 }
 out.posts=posts;out.summary=summarize(posts);
 const errors=[...new Set(posts.flatMap(post=>[post.error&&`webkr:${post.error}`,post.blogError&&`blog:${post.blogError}`]).filter(Boolean))];out.errors=errors;
 if(posts.length&&out.summary.measured===0&&out.summary.blogMeasured===0)out.state='FAILED';
 else if(posts.length&&out.summary.measured===0)out.state='PARTIAL';
 return out;
}
if(import.meta.url===`file://${process.argv[1]}`){
 const [dir]=process.argv.slice(2);
 try{const id=process.env.NAVER_SEARCH_CLIENT_ID?.trim(),secret=process.env.NAVER_SEARCH_CLIENT_SECRET?.trim();
 const wid=process.env.NAVER_WEBKR_CLIENT_ID?.trim(),wsecret=process.env.NAVER_WEBKR_CLIENT_SECRET?.trim(),pair=Boolean(wid&&wsecret);
 const webId=pair?wid:id,webSecret=pair?wsecret:secret;
 const r=await collect({id,secret,webId,webSecret});
 r.naverBlog=await naverBlogPosts();
 r.others={};for(const [key,blog] of Object.entries(OTHER_BLOGS)){try{const o=await collect({id,secret,webId,webSecret,blog,limit:10});r.others[key]={blog,state:o.state,summary:o.summary,errors:o.errors,posts:o.posts}}catch(e){r.others[key]={blog,state:'FAILED',errors:[String(e?.name??'ERROR')]}}}mkdirSync(dir,{recursive:true});writeFileSync(`${dir}/naver-presence.json`,JSON.stringify(r,null,1)+'\n');
  const s=r.summary;console.log(`naver-presence: ${r.state} web exact ${s?.exactFound??'-'}/${s?.measured??'-'} site ${s?.siteFound??'-'}/${s?.measured??'-'} naver-blog ${s?.naverBlogFound??'-'}/${s?.blogMeasured??'-'} errors ${r.errors?.join(',')||'-'}`);
  for(const [key,o] of Object.entries(r.others??{}))console.log(`naver-presence ${key}: ${o.state} web site ${o.summary?.siteFound??'-'}/${o.summary?.measured??'-'} errors ${o.errors?.join(',')||'-'}`);
 }catch(e){console.log(`::warning title=Naver presence failed::${e.code??e.name??'ERROR'}`);}
}
