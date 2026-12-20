// Owner 2026-12-16 (cmsg_01R62FGsC9ageVEy6eMC78BYKc9Dv2CNdcU62kY1ah1NTM): register new articles with search engines
// from the cloud only, never through the owner's PC or browser. Google has no public "request indexing" API (URL
// Inspection API is read-only, the Indexing API is limited to JobPosting/BroadcastEvent, sitemap ping retired 2023), so:
//  1) WebSub publish ping for the blog feeds (Google's sitemap guide recommends WebSub for RSS/Atom feeds);
//  2) Bing URL Submission API for the new URL when BING_WEBMASTER_API_KEY is configured (otherwise NOT_CONFIGURED).
// Sitemap resubmission stays in the OS Search Console keeper. Runs only in the run that published; never fails it.
import {readFileSync,existsSync,writeFileSync} from 'node:fs';
export const SITE='https://motusnova.blogspot.com/';
export const FEEDS=[`${SITE}feeds/posts/default`,`${SITE}atom.xml`];
export const HUB='https://pubsubhubbub.appspot.com/';
export function articleUrl(dir){
 const ap=JSON.parse(readFileSync(`${dir}/auto-publish.json`,'utf8'));
 if(ap.state!=='PUBLISHED')return null;
 const url=ap.publicPostUrl;
 if(typeof url!=='string'||!/^https:\/\/motusnova\.blogspot\.com\/\S+\.html$/.test(url))throw Object.assign(Error('BAD_URL'),{code:'BAD_URL'});
 return url;
}
export async function websubPing(feed,{fetch=globalThis.fetch}={}){
 const r=await fetch(HUB,{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},
  body:new URLSearchParams({'hub.mode':'publish','hub.url':feed}).toString(),signal:AbortSignal.timeout(15000)});
 return {feed,status:r.status,ok:r.status===204||r.status===200};
}
export async function bingSubmit(url,key,{fetch=globalThis.fetch}={}){
 if(!key)return {state:'NOT_CONFIGURED'};
 const r=await fetch(`https://ssl.bing.com/webmaster/api.svc/json/SubmitUrlBatch?apikey=${encodeURIComponent(key)}`,{method:'POST',
  headers:{'content-type':'application/json; charset=utf-8'},body:JSON.stringify({siteUrl:SITE,urlList:[url]}),signal:AbortSignal.timeout(15000)});
 const text=(await r.text().catch(()=>'')).slice(0,200);
 return {state:r.ok?'SUBMITTED':'FAILED',status:r.status,...(r.ok?{}:{detail:text.replace(key,'***')})};
}
export async function notify({dir,bingKey,fetch=globalThis.fetch}){
 const url=articleUrl(dir);if(!url)return null;
 const websub=[];for(const feed of FEEDS){try{websub.push(await websubPing(feed,{fetch}))}catch(e){websub.push({feed,ok:false,error:String(e.code??e.name??'ERROR')})}}
 let bing;try{bing=await bingSubmit(url,bingKey,{fetch})}catch(e){bing={state:'FAILED',error:String(e.code??e.name??'ERROR')}}
 return {url,at:new Date().toISOString(),websub,bing};
}
if(import.meta.url===`file://${process.argv[1]}`){
 const [dir]=process.argv.slice(2),record=`${dir}/search-notify.json`;
 if(existsSync(record)){console.log('search-notify: already done; skipped');process.exit(0);}
 try{
  const r=await notify({dir,bingKey:process.env.BING_WEBMASTER_API_KEY});
  if(!r){console.log('search-notify: not PUBLISHED; skipped');process.exit(0);}
  writeFileSync(record,JSON.stringify(r,null,1)+'\n');
  console.log(`search-notify: websub ${r.websub.map(w=>w.status??w.error).join(',')} bing ${r.bing.state}`);
 }catch(e){console.log(`::warning title=Search notify failed::${e.code??e.name??'ERROR'}`);process.exit(0);}
}
