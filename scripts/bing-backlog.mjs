// Owner 2026-12-16 (cmsg_01R62FGsC9ageVEy6eMC78BYJyWLfrN3JNLXX51pN47zWJ "색인검색 성공률 확대시키자"): every published post
// should reach a search engine from the cloud. Google has no request-indexing API, but Bing's URL Submission API accepts
// existing URLs. Once a day this submits not-yet-submitted posts from the blog sitemap, within Bing's remaining daily
// quota (capped), and records them in data/daily-report/search-backlog/bing-submitted.json so nothing is sent twice.
// Never fails the run; without BING_WEBMASTER_API_KEY it records NOT_CONFIGURED.
import {readFileSync,existsSync,writeFileSync,mkdirSync} from 'node:fs';
import {SITE} from './search-notify.mjs';
export const LEDGER='data/daily-report/search-backlog/bing-submitted.json';
const API='https://ssl.bing.com/webmaster/api.svc/json/';
export function sitemapUrls(xml){
 return [...new Set([...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map(m=>m[1].replace(/&amp;/g,'&'))
  .filter(u=>/^https:\/\/motusnova\.blogspot\.com\/\d{4}\/\d{2}\/[^?#]+\.html$/.test(u)))];
}
export async function sitemapPosts({fetch=globalThis.fetch}={}){
 const get=async u=>{const r=await fetch(u,{signal:AbortSignal.timeout(20000)});if(!r.ok)throw Object.assign(Error('SITEMAP_'+r.status),{code:'SITEMAP_'+r.status});return r.text();};
 const root=await get(`${SITE}sitemap.xml`);
 const pages=[...root.matchAll(/<sitemap>\s*<loc>\s*([^<\s]+)/g)].map(m=>m[1].replace(/&amp;/g,'&')).filter(u=>u.startsWith(SITE));
 if(!pages.length)return sitemapUrls(root);
 const out=[];for(const p of pages.slice(0,20))out.push(...sitemapUrls(await get(p)));return [...new Set(out)];
}
export async function quota(key,{fetch=globalThis.fetch}={}){
 const r=await fetch(`${API}GetUrlSubmissionQuota?siteUrl=${encodeURIComponent(SITE)}&apikey=${encodeURIComponent(key)}`,{signal:AbortSignal.timeout(15000)});
 if(!r.ok)return null;const j=await r.json().catch(()=>null);const d=j?.d??j;return Number.isFinite(d?.DailyQuota)?d.DailyQuota:null;
}
export async function run({key,ledger,cap=50,fetch=globalThis.fetch,now=new Date()}){
 if(!key)return {state:'NOT_CONFIGURED',at:now.toISOString()};
 const done=new Set(ledger.submitted??[]);
 const posts=await sitemapPosts({fetch});const todo=posts.filter(u=>!done.has(u));
 const q=await quota(key,{fetch});const n=Math.min(todo.length,cap,q??10);
 if(!n)return {state:'NOTHING_TO_SUBMIT',at:now.toISOString(),posts:posts.length,pending:todo.length,quota:q};
 const batch=todo.slice(0,n);
 const r=await fetch(`${API}SubmitUrlBatch?apikey=${encodeURIComponent(key)}`,{method:'POST',headers:{'content-type':'application/json; charset=utf-8'},
  body:JSON.stringify({siteUrl:SITE,urlList:batch}),signal:AbortSignal.timeout(20000)});
 const detail=r.ok?undefined:(await r.text().catch(()=>'')).slice(0,200).replace(key,'***');
 return {state:r.ok?'SUBMITTED':'FAILED',status:r.status,at:now.toISOString(),posts:posts.length,pending:todo.length-(r.ok?n:0),quota:q,submitted:r.ok?batch:[],...(detail?{detail}:{})};
}
if(import.meta.url===`file://${process.argv[1]}`){
 try{
  const ledger=existsSync(LEDGER)?JSON.parse(readFileSync(LEDGER,'utf8')):{submitted:[],runs:[]};
  const r=await run({key:process.env.BING_WEBMASTER_API_KEY,ledger});
  if(r.submitted?.length)ledger.submitted=[...(ledger.submitted??[]),...r.submitted];
  ledger.runs=[...(ledger.runs??[]),{...r,submitted:r.submitted?.length??0}].slice(-60);
  mkdirSync('data/daily-report/search-backlog',{recursive:true});writeFileSync(LEDGER,JSON.stringify(ledger,null,1)+'\n');
  console.log(`bing-backlog: ${r.state} sent ${r.submitted?.length??0} pending ${r.pending??'-'} quota ${r.quota??'-'}`);
 }catch(e){console.log(`::warning title=Bing backlog failed::${e.code??e.name??'ERROR'}`);}
}
