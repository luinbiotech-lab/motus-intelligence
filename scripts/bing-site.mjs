// 2026-12-26 (루치오 "이젠 이런거 니가 직접해"): add a blog to the Bing Webmaster account with the existing API key and
// verify it, instead of asking the owner to use the Bing web UI. Only blogs we run are allowed (ALLOWED). Blogger cannot
// host files or DNS, so verification is the msvalidate.01 meta tag in the theme <head>; 'add' prints that tag (it is
// public in the page anyway), 'verify' asks Bing to check it. Never prints the API key.
// Usage: BING_WEBMASTER_API_KEY=… node scripts/bing-site.mjs add|verify|status <siteUrl>
const API='https://ssl.bing.com/webmaster/api.svc/json/';
export const ALLOWED=['https://luin-ai-briefing.blogspot.com/','https://motusnova.blogspot.com/','https://spec-insight.blogspot.com/'];
const mask=(t,key)=>String(t).split(key).join('***').split(encodeURIComponent(key)).join('***').replace(/[\r\n]+/g,' ').replace(/::/g,': :');
async function call(method,key,{fetch,body,query=''}){
 const url=`${API}${method}?apikey=${encodeURIComponent(key)}${query}`;
 const r=await fetch(url,body?{method:'POST',headers:{'content-type':'application/json; charset=utf-8'},body:JSON.stringify(body),signal:AbortSignal.timeout(20000)}:{signal:AbortSignal.timeout(20000)});
 const text=await r.text().catch(()=>'');
 if(!r.ok)throw Object.assign(Error(`BING_${method}_${r.status}`),{code:`BING_${method}_${r.status}`,detail:mask(text.slice(0,200),key)});
 try{const j=JSON.parse(text);return j?.d??j}catch{return null}
}
export async function siteStatus(site,key,{fetch=globalThis.fetch}={}){
 const sites=await call('GetUserSites',key,{fetch});const s=(Array.isArray(sites)?sites:[]).find(x=>String(x?.Url).replace(/\/?$/,'/')===site);
 return s?{site,added:true,verified:s.IsVerified===true,metaTag:s.AuthenticationCode?`<meta name="msvalidate.01" content="${s.AuthenticationCode}" />`:null}:{site,added:false,verified:false,metaTag:null};
}
export async function run(action,siteArg,{key,fetch=globalThis.fetch}={}){
 if(!key)return {state:'NOT_CONFIGURED'};
 const site=String(siteArg??'').replace(/\/?$/,'/');
 if(!ALLOWED.includes(site))return {state:'REFUSED',reason:'NOT_OUR_SITE',site};
 if(action==='add'){const before=await siteStatus(site,key,{fetch});if(!before.added)await call('AddSite',key,{fetch,body:{siteUrl:site}});return {state:'ADDED',...await siteStatus(site,key,{fetch})}}
 if(action==='verify'){const before=await siteStatus(site,key,{fetch});if(!before.added)return {state:'NOT_ADDED',...before};
  if(before.verified)return {state:'VERIFIED',...before};
  const ok=await call('VerifySite',key,{fetch,body:{siteUrl:site}});return {state:ok===true?'VERIFIED':'NOT_VERIFIED',...await siteStatus(site,key,{fetch})}}
 if(action==='status')return {state:'STATUS',...await siteStatus(site,key,{fetch})};
 return {state:'REFUSED',reason:'UNKNOWN_ACTION'};
}
if(import.meta.url===`file://${process.argv[1]}`){
 const [action,site]=process.argv.slice(2);
 try{const r=await run(action,site,{key:process.env.BING_WEBMASTER_API_KEY});console.log(JSON.stringify(r));if(['REFUSED','NOT_CONFIGURED'].includes(r.state))process.exitCode=1}
 catch(e){console.log(`::error title=Bing site ${action} failed::${e.code??e.name??'ERROR'} ${e.detail??''}`);process.exitCode=1}
}
