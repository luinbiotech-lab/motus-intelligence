// 2026-12-26 (유입·색인 방, MOTUS 방과 함께): pre-publish check for the two causes the index agent found in the 38
// 'crawled, not indexed' posts — too many links (about 30 per post; top Naver posts have 5-8) and posts of the same label
// that are mostly the same template (digits removed, 8-character shingle Jaccard 0.34-0.39 on average).
// Measures one rendered article against the latest posts of its label (public Blogger feed). mode=report never blocks;
// mode=enforce returns FAIL so the caller can hold the publish. MOTUS 방 wires it in (first use: 12/28 feature).
// Usage: node scripts/publish-quality-check.mjs <article.html> <label> [report|enforce] [--json out.json]
import {readFileSync,writeFileSync} from 'node:fs';
export const LIMITS={maxLinks:10,maxSimilarity:0.30,compareWith:10};
const BLOG='https://motusnova.blogspot.com';
export function plainText(html){
 return String(html).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g,' ').replace(/<[^>]+>/g,' ')
  .replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/\s+/g,' ').trim();
}
export const links=html=>[...String(html).matchAll(/<a\b[^>]*\bhref\s*=\s*["']([^"']+)["']/gi)].map(m=>m[1]).filter(h=>!h.startsWith('#'));
export function shingles(text,n=8){const t=text.replace(/[\d.,%]+/g,'#');const s=new Set();for(let i=0;i+n<=t.length;i++)s.add(t.slice(i,i+n));return s}
export function jaccard(a,b){if(!a.size||!b.size)return 0;let i=0;for(const x of a)if(b.has(x))i++;return i/(a.size+b.size-i)}
export function check({html,others,limits=LIMITS,mode='report',selfUrl=null}){
 const linkList=links(html),own=shingles(plainText(html));
 const sims=others.filter(o=>!selfUrl||o.url!==selfUrl).map(o=>({url:o.url,title:o.title,similarity:Math.round(jaccard(own,shingles(plainText(o.html)))*1000)/1000})).sort((x,y)=>y.similarity-x.similarity);
 const max=sims[0]?.similarity??null;
 const problems=[];if(linkList.length>limits.maxLinks)problems.push(`LINKS_${linkList.length}_OVER_${limits.maxLinks}`);
 if(max!==null&&max>limits.maxSimilarity)problems.push(`SIMILARITY_${max}_OVER_${limits.maxSimilarity}`);
 const state=others.length===0?'NOT_TESTED_SIMILARITY':problems.length?(mode==='enforce'?'FAIL':'WARN'):'PASS';
 return {state:others.length===0&&problems.length?(mode==='enforce'?'FAIL':'WARN'):state,mode,limits,links:linkList.length,
  internalLinks:linkList.filter(h=>h.includes('motusnova.blogspot.com')).length,chars:plainText(html).length,maxSimilarity:max,closest:sims.slice(0,3),compared:sims.length,problems};
}
export async function latestOfLabel(label,{fetch=globalThis.fetch,limit=LIMITS.compareWith}={}){
 const r=await fetch(`${BLOG}/feeds/posts/default/-/${encodeURIComponent(label)}?alt=json&max-results=${limit}`,{signal:AbortSignal.timeout(20000)});
 if(!r.ok)throw Object.assign(Error(`FEED_${r.status}`),{code:`FEED_${r.status}`});
 const j=await r.json();return (j?.feed?.entry??[]).map(e=>({url:e.link?.find(l=>l.rel==='alternate')?.href??'',title:e.title?.$t??'',html:e.content?.$t??''}));
}
if(import.meta.url===`file://${process.argv[1]}`){
 const args=process.argv.slice(2),jsonAt=args.indexOf('--json'),out=jsonAt>=0?args.splice(jsonAt,2)[1]:null;
 const [file,label,mode='report']=args;
 if(!file||!label){console.log('usage: node scripts/publish-quality-check.mjs <article.html> <label> [report|enforce] [--json out.json]');process.exit(2)}
 let others=[],feedError=null;try{others=await latestOfLabel(label)}catch(e){feedError=e.code??e.name}
 const r={...check({html:readFileSync(file,'utf8'),others,mode}),label,...(feedError?{feedError}:{})};
 if(out)writeFileSync(out,JSON.stringify(r,null,1)+'\n');
 console.log(`publish-quality-check ${label}: ${r.state} links ${r.links} maxSimilarity ${r.maxSimilarity??'-'} ${r.problems.join(',')||''}${feedError?` feed ${feedError}`:''}`);
 if(r.state==='FAIL'){console.log(`::error title=Publish quality check failed::${r.problems.join(',')}`);process.exitCode=1}
 else if(r.state==='WARN')console.log(`::warning title=Publish quality check::${r.problems.join(',')}`);
}
