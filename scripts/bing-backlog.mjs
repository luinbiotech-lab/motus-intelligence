// Owner 2026-12-16 (cmsg_01R62FGsC9ageVEy6eMC78BYJyWLfrN3JNLXX51pN47zWJ "색인검색 성공률 확대시키자"): every published post
// should reach a search engine from the cloud. Google has no request-indexing API, but Bing's URL Submission API accepts
// existing URLs. Once a day this submits not-yet-submitted posts from the blog sitemap, within Bing's remaining daily
// quota (capped), and records them in data/daily-report/search-backlog/bing-submitted.json so nothing is sent twice.
// Never fails the run; without BING_WEBMASTER_API_KEY it records NOT_CONFIGURED.
import {readFileSync,existsSync,writeFileSync,mkdirSync} from 'node:fs';
import {SITE} from './search-notify.mjs';
export const LEDGER='data/daily-report/search-backlog/bing-submitted.json';
const API='https://ssl.bing.com/webmaster/api.svc/json/';
// 2026-12-24: a post already sent is sent again when its sitemap <lastmod> is newer than when we last sent it, so Bing
// recrawls posts that a later job actually updated on Blogger (backfill, repair, republish). #315 changed the renderer only;
// live posts were not republished (no lastmod after 04:03Z on 12/24). sentAt[url] records each send; posts sent
// before this change have no sentAt and count as sent at LEGACY_SENT_AT. New posts still go first.
export const LEGACY_SENT_AT='2026-12-24T07:30:00Z';
export function sitemapEntries(xml){
 const seen=new Map();
 for(const m of xml.matchAll(/<url>([\s\S]*?)<\/url>/g)){
  const loc=/<loc>\s*([^<\s]+)\s*<\/loc>/.exec(m[1])?.[1]?.replace(/&amp;/g,'&');const lastmod=/<lastmod>\s*([^<\s]+)\s*<\/lastmod>/.exec(m[1])?.[1]??null;
  if(loc&&/^https:\/\/motusnova\.blogspot\.com\/\d{4}\/\d{2}\/[^?#]+\.html$/.test(loc)&&!seen.has(loc))seen.set(loc,lastmod);
 }
 return [...seen].map(([url,lastmod])=>({url,lastmod}));
}
export function changedSince(entries,ledger){
 const done=new Set(ledger.submitted??[]),sentAt=ledger.sentAt??{};
 return entries.filter(e=>done.has(e.url)&&e.lastmod&&Date.parse(e.lastmod)>Date.parse(sentAt[e.url]??LEGACY_SENT_AT)).map(e=>e.url);
}
export function sitemapUrls(xml){
 return [...new Set([...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map(m=>m[1].replace(/&amp;/g,'&'))
  .filter(u=>/^https:\/\/motusnova\.blogspot\.com\/\d{4}\/\d{2}\/[^?#]+\.html$/.test(u)))];
}
export async function sitemapPosts({fetch=globalThis.fetch,entries=false}={}){
 const get=async u=>{const r=await fetch(u,{signal:AbortSignal.timeout(20000)});if(!r.ok)throw Object.assign(Error('SITEMAP_'+r.status),{code:'SITEMAP_'+r.status});return r.text();};
 const root=await get(`${SITE}sitemap.xml`);
 const pages=[...root.matchAll(/<sitemap>\s*<loc>\s*([^<\s]+)/g)].map(m=>m[1].replace(/&amp;/g,'&')).filter(u=>u.startsWith(SITE));
 const parse=xml=>entries?sitemapEntries(xml):sitemapUrls(xml);
 if(!pages.length)return parse(root);
 const out=[];for(const p of pages.slice(0,20))out.push(...parse(await get(p)));
 if(!entries)return [...new Set(out)];
 const seen=new Map();for(const e of out)if(!seen.has(e.url))seen.set(e.url,e);return [...seen.values()];
}
export async function quota(key,{fetch=globalThis.fetch}={}){
 const r=await fetch(`${API}GetUrlSubmissionQuota?siteUrl=${encodeURIComponent(SITE)}&apikey=${encodeURIComponent(key)}`,{signal:AbortSignal.timeout(15000)});
 if(!r.ok)return null;const j=await r.json().catch(()=>null);const d=j?.d??j;return Number.isFinite(d?.DailyQuota)?d.DailyQuota:null;
}
export async function run({key,ledger,cap=50,fetch=globalThis.fetch,now=new Date()}){
 if(!key)return {state:'NOT_CONFIGURED',at:now.toISOString()};
 const done=new Set(ledger.submitted??[]);
 const entries=await sitemapPosts({fetch,entries:true}),posts=entries.map(e=>e.url);
 const fresh=posts.filter(u=>!done.has(u)),changed=changedSince(entries,ledger),todo=[...fresh,...changed];
 const q=await quota(key,{fetch});const n=Math.min(todo.length,cap,q??10);
 if(!n)return {state:'NOTHING_TO_SUBMIT',at:now.toISOString(),posts:posts.length,pending:todo.length,changed:changed.length,quota:q};
 const batch=todo.slice(0,n);
 const r=await fetch(`${API}SubmitUrlBatch?apikey=${encodeURIComponent(key)}`,{method:'POST',headers:{'content-type':'application/json; charset=utf-8'},
  body:JSON.stringify({siteUrl:SITE,urlList:batch}),signal:AbortSignal.timeout(20000)});
 const detail=r.ok?undefined:(await r.text().catch(()=>'')).slice(0,200).split(key).join('***').split(encodeURIComponent(key)).join('***');
 return {state:r.ok?'SUBMITTED':'FAILED',status:r.status,at:now.toISOString(),posts:posts.length,pending:todo.length-(r.ok?n:0),changed:changed.length,
  resubmitted:r.ok?batch.filter(u=>done.has(u)).length:0,quota:q,submitted:r.ok?batch:[],...(detail?{detail}:{})};
}
if(import.meta.url===`file://${process.argv[1]}`){
 try{
  const ledger=existsSync(LEDGER)?JSON.parse(readFileSync(LEDGER,'utf8')):{submitted:[],runs:[]};
  const r=await run({key:process.env.BING_WEBMASTER_API_KEY,ledger});
  if(r.submitted?.length){const old=new Set(ledger.submitted??[]);ledger.submitted=[...(ledger.submitted??[]),...r.submitted.filter(u=>!old.has(u))];
   ledger.sentAt={...(ledger.sentAt??{}),...Object.fromEntries(r.submitted.map(u=>[u,r.at]))};}
  ledger.runs=[...(ledger.runs??[]),{...r,submitted:r.submitted?.length??0}].slice(-60);
  mkdirSync('data/daily-report/search-backlog',{recursive:true});writeFileSync(LEDGER,JSON.stringify(ledger,null,1)+'\n');
  console.log(`bing-backlog: ${r.state} sent ${r.submitted?.length??0} (re-sent ${r.resubmitted??0} changed) pending ${r.pending??'-'} quota ${r.quota??'-'}`);
 }catch(e){console.log(`::warning title=Bing backlog failed::${e.code??e.name??'ERROR'}`);}
}
