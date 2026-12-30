// Owner 2026-12-22 21:05 KST: GA4 measurement ID set in Blogger settings. The daily traffic input records
// (1) whether the gtag for that ID is really in the public pages (home + newest post), and
// (2) sessions by default channel group (Organic Search, Organic Social, Direct, Referral …) when a GA4 Data API
//     credential with the analytics.readonly scope is available. Without one the API part is NOT_CONFIGURED, not guessed.
// Writes data/traffic/<date>/ga4.json; never prints credentials and never fails the run.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createSign} from 'node:crypto';
import {SITE} from './search-notify.mjs';
const config=JSON.parse(readFileSync(new URL('../config/ga4.json',import.meta.url),'utf8'));
const home=SITE.endsWith('/')?SITE:SITE+'/';

export function tagState(html,id){
  const loader=new RegExp(`googletagmanager\\.com/gtag/js\\?id=${id}(?![A-Z0-9])`).test(html),config=new RegExp(`gtag\\(\\s*['"]config['"]\\s*,\\s*['"]${id}['"]`).test(html);
  return {loader,config,present:loader||config};
}
// 12/22 first run: the runner got HTTP 429 from Blogger for the home page. A 429/5xx is retried twice with a pause.
async function page(url,fetch,wait=ms=>new Promise(r=>setTimeout(r,ms))){
  let last;
  for(const pause of [0,20000,45000]){
    if(pause)await wait(pause);
    try{const r=await fetch(url,{signal:AbortSignal.timeout(20000),headers:{'user-agent':'Mozilla/5.0 (compatible; motus-traffic-check)'}});last={url,status:r.status,html:r.ok?await r.text():''};if(r.status!==429&&r.status<500)return last}
    catch(e){last={url,status:null,html:'',error:String(e.name??'ERROR')}}
  }
  return {...last,attempts:3};
}
const b64=value=>Buffer.from(typeof value==='string'?value:JSON.stringify(value)).toString('base64url');
/** Service-account key (GA4_SA_KEY, JSON) → short-lived read-only token by the JWT bearer grant (12/22 coordinator plan). */
async function serviceToken(raw,fetch,now){
  let key;try{key=JSON.parse(raw)}catch{return {source:'ga4-service-account',error:'GA4_SA_KEY_NOT_JSON'}}
  if(!key.client_email||!key.private_key)return {source:'ga4-service-account',error:'GA4_SA_KEY_FIELDS_MISSING'};
  const iat=Math.floor(now.getTime()/1000),scope='https://www.googleapis.com/auth/analytics.readonly';
  const unsigned=`${b64({alg:'RS256',typ:'JWT'})}.${b64({iss:key.client_email,scope,aud:'https://oauth2.googleapis.com/token',iat,exp:iat+3600})}`;
  const signature=createSign('RSA-SHA256').update(unsigned).sign(key.private_key).toString('base64url');
  const r=await fetch('https://oauth2.googleapis.com/token',{method:'POST',signal:AbortSignal.timeout(20000),body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:`${unsigned}.${signature}`})});
  if(!r.ok)return {source:'ga4-service-account',error:`OAUTH_${r.status}`};
  const j=await r.json();return {source:'ga4-service-account',access:j.access_token,scope:String(j.scope??scope)};
}
async function token(env,fetch,now=new Date()){
  if(env.GA4_SA_KEY)return serviceToken(env.GA4_SA_KEY,fetch,now);
  const pairs=[['GA4_CLIENT_ID','GA4_CLIENT_SECRET','GA4_REFRESH_TOKEN','ga4'],['SEARCH_CONSOLE_CLIENT_ID','SEARCH_CONSOLE_CLIENT_SECRET','SEARCH_CONSOLE_REFRESH_TOKEN','search-console']];
  for(const [id,secret,refresh,name] of pairs){
    if(!env[id]||!env[secret]||!env[refresh])continue;
    const r=await fetch('https://oauth2.googleapis.com/token',{method:'POST',signal:AbortSignal.timeout(20000),body:new URLSearchParams({client_id:env[id],client_secret:env[secret],refresh_token:env[refresh],grant_type:'refresh_token'})});
    if(!r.ok)return {source:name,error:`OAUTH_${r.status}`};
    const j=await r.json();
    return {source:name,access:j.access_token,scope:String(j.scope??'')};
  }
  return null;
}
async function api(url,access,fetch,body){
  const r=await fetch(url,{method:body?'POST':'GET',signal:AbortSignal.timeout(20000),headers:{authorization:`Bearer ${access}`,'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
  if(!r.ok){
    // MO-4 (12/30): 12/29~ every run ended 'GA4_403' with no reason, so whether the service account lacks property access
    // or the Data API is off in its Cloud project could not be told. Google's error body (status, reason, first 200
    // characters of the message) is kept; nothing that looks like a token or key is written.
    let detail=null;try{const e=(await r.json())?.error;if(e)detail={status:e.status??null,reason:(e.details??[]).map(d=>d?.reason).find(Boolean)??(e.errors??[])[0]?.reason??null,message:String(e.message??'').replace(/(?:ya29\.|AIza)[\w-]+/g,'[redacted]').slice(0,200)}}catch{}
    throw Object.assign(Error(`GA4_${r.status}`),{code:`GA4_${r.status}`,detail,api:new URL(url).host.split('.')[0]});
  }
  return r.json();
}
export function channelRows(report){
  return (report?.rows??[]).map(row=>({channel:row.dimensionValues?.[0]?.value??'',sessions:Number(row.metricValues?.[0]?.value??0),users:Number(row.metricValues?.[1]?.value??0)}))
    .filter(row=>row.channel).sort((a,b)=>b.sessions-a.sessions);
}
export async function collect({env=process.env,fetch=globalThis.fetch,now=new Date(),wait}={}){
  const out={at:now.toISOString(),measurementId:config.measurementId,tag:{},api:{state:'NOT_CONFIGURED'}};
  const homePage=await page(home,fetch,wait);
  // Blogger writes its links with single quotes (review b21d960); either quote is read. The first post link is a post page.
  const newest=(homePage.html.match(/href=(['"])(https:\/\/motusnova\.blogspot\.com\/\d{4}\/\d{2}\/[^'"#?]+\.html)\1/)??[])[2];
  const post=newest?await page(newest,fetch,wait):null;
  for(const [name,p] of [['home',homePage],['postPage',post]])if(p)out.tag[name]={url:p.url,status:p.status,...tagState(p.html,config.measurementId),...(p.error?{error:p.error}:{})};
  // PASS only when both pages were read and carry the tag; a page that was not read is NOT_TESTED, never PASS.
  const pages=[out.tag.home,out.tag.postPage],read=pages.filter(t=>t&&t.status===200);
  out.tag.state=read.some(t=>!t.present)?'FAIL':read.length===2?'PASS':'NOT_TESTED';
  let auth=null;try{auth=await token(env,fetch,now)}catch(e){auth={error:String(e.name??'ERROR')}}
  if(!auth)return out;
  if(auth.error){out.api={state:'FAILED',source:auth.source??null,error:auth.error};return out}
  if(!/analytics/.test(auth.scope)){out.api={state:'BLOCKED',source:auth.source,error:'INSUFFICIENT_SCOPE'};return out}
  try{
    let property=env.GA4_PROPERTY_ID??'';
    if(!property){const s=await api('https://analyticsadmin.googleapis.com/v1beta/accountSummaries',auth.access,fetch);property=(s.accountSummaries??[]).flatMap(a=>a.propertySummaries??[]).map(p=>String(p.property).replace('properties/',''))[0]??''}
    if(!property){out.api={state:'BLOCKED',source:auth.source,error:'NO_PROPERTY'};return out}
    const run=range=>api(`https://analyticsdata.googleapis.com/v1beta/properties/${property}:runReport`,auth.access,fetch,{dateRanges:[range],dimensions:[{name:'sessionDefaultChannelGroup'}],metrics:[{name:'sessions'},{name:'totalUsers'}]});
    const sources=async()=>channelRows(await api(`https://analyticsdata.googleapis.com/v1beta/properties/${property}:runReport`,auth.access,fetch,{dateRanges:[{startDate:'7daysAgo',endDate:'yesterday'}],dimensions:[{name:'sessionSource'}],metrics:[{name:'sessions'},{name:'totalUsers'}],limit:15}));
    out.api={state:'MEASURED',source:auth.source,yesterday:channelRows(await run({startDate:'yesterday',endDate:'yesterday'})),last7d:channelRows(await run({startDate:'7daysAgo',endDate:'yesterday'})),sources7d:await sources()};
  }catch(e){out.api={state:'FAILED',source:auth.source,error:String(e.code??e.name??'ERROR'),...(e.api?{call:e.api}:{}),...(e.detail?{detail:e.detail}:{})}}
  return out;
}
if(import.meta.url===`file://${process.argv[1]}`){
  const [dir]=process.argv.slice(2);
  try{const r=await collect();mkdirSync(dir,{recursive:true});writeFileSync(`${dir}/ga4.json`,JSON.stringify(r,null,1)+'\n');
    console.log(`ga4: tag ${r.tag.state} (home ${r.tag.home?.present} post ${r.tag.postPage?.present}) api ${r.api.state}${r.api.error?' '+r.api.error:''}${r.api.detail?` ${r.api.call} ${r.api.detail.status} ${r.api.detail.reason??''} ${r.api.detail.message}`:''}`);
  }catch(e){console.log(`::warning title=GA4 check failed::${e.code??e.name??'ERROR'}`)}
}
