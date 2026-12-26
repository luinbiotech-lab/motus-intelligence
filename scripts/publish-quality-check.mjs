// 2026-12-26 (유입·색인 방, MOTUS 방과 함께): pre-publish check for the two causes the index agent found in the 38
// 'crawled, not indexed' posts — too many links (about 30 per post; top Naver posts have 5-8) and posts of the same label
// that are mostly the same template (digits removed, 8-character shingle Jaccard 0.34-0.39 on average).
// Measures one rendered article against the latest posts of its label (public Blogger feed). mode=report never blocks;
// mode=enforce returns FAIL so the caller can hold the publish. MOTUS 방 wires it in (first use: 12/28 feature).
// Usage: node scripts/publish-quality-check.mjs <article.html> <label> [report|enforce] [--json out.json] [--self-url URL]
// Note: on 12/26 originals about 83% of current-style posts exceed a limit, so daily posts start in report mode.
import {readFileSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
export const LIMITS={maxLinks:10,maxSimilarity:0.30,compareWith:10};
const BLOG='https://motusnova.blogspot.com';
const cp=(n,raw)=>Number.isInteger(n)&&n>=0&&n<=0x10ffff?String.fromCodePoint(n):raw;
export function plainText(html){
 return String(html).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi,' ').replace(/<[^>]+>/g,' ')
  .replace(/&nbsp;/g,' ').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#(\d+);/g,(m,n)=>cp(Number(n),m)).replace(/&#x([0-9a-f]+);/gi,(m,n)=>cp(parseInt(n,16),m)).replace(/&amp;/g,'&').replace(/\s+/g,' ').trim();
}
export const links=html=>[...String(html).replace(/<!--[\s\S]*?-->|<script[\s\S]*?<\/script>/gi,' ').matchAll(/<a\b[^>]*\bhref\s*=\s*["']([^"']+)["']/gi)].map(m=>m[1].trim()).filter(h=>h&&!h.startsWith('#')); // mailto:/javascript: count as links too
export function shingles(text,n=8){const t=text.replace(/[\d.,%]+/g,'#');const s=new Set();for(let i=0;i+n<=t.length;i++)s.add(t.slice(i,i+n));return s}
export function jaccard(a,b){if(!a.size||!b.size)return 0;let i=0;for(const x of a)if(b.has(x))i++;return i/(a.size+b.size-i)}
export function check({html,others,limits=LIMITS,mode='report',selfUrl=null}){
 const linkList=links(html),own=shingles(plainText(html));
 // The post itself is never a comparison: by URL when given; without a URL, identical text is taken as the post itself.
 const ownText=plainText(html);
 const sims=others.filter(o=>selfUrl?o.url!==selfUrl:plainText(o.html)!==ownText).map(o=>({url:o.url,title:o.title,similarity:Math.round(jaccard(own,shingles(plainText(o.html)))*1000)/1000})).sort((x,y)=>y.similarity-x.similarity);
 const max=sims[0]?.similarity??null;
 const problems=[];if(linkList.length>limits.maxLinks)problems.push(`LINKS_${linkList.length}_OVER_${limits.maxLinks}`);
 if(max!==null&&max>limits.maxSimilarity)problems.push(`SIMILARITY_${max}_OVER_${limits.maxSimilarity}`);
 const state=problems.length?(mode==='enforce'?'FAIL':'WARN'):sims.length===0?'NOT_TESTED_SIMILARITY':'PASS';
 return {state,mode,limits,links:linkList.length,internalLinks:linkList.filter(h=>h.includes('motusnova.blogspot.com')||h.startsWith('/')).length,chars:ownText.length,maxSimilarity:max,closest:sims.slice(0,3),compared:sims.length,problems};
}
export async function latestOfLabel(label,{fetch=globalThis.fetch,limit=LIMITS.compareWith}={}){
 const r=await fetch(`${BLOG}/feeds/posts/default/-/${encodeURIComponent(label)}?alt=json&max-results=${limit}`,{signal:AbortSignal.timeout(20000)});
 if(!r.ok)throw Object.assign(Error(`FEED_${r.status}`),{code:`FEED_${r.status}`});
 const j=await r.json();return (j?.feed?.entry??[]).map(e=>({url:e.link?.find(l=>l.rel==='alternate')?.href??'',title:e.title?.$t??'',html:e.content?.$t??e.summary?.$t??''}));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const args=process.argv.slice(2),opt=k=>{const i=args.indexOf(k);return i>=0?args.splice(i,2)[1]:null},out=opt('--json'),selfUrl=opt('--self-url');
 const [file,label,mode='report']=args;
 if(!file||!label){console.log('usage: node scripts/publish-quality-check.mjs <article.html> <label> [report|enforce] [--json out.json] [--self-url URL]');process.exit(2)}
 let others=[],feedError=null;try{others=await latestOfLabel(label);if(!others.length)feedError='FEED_EMPTY'}catch(e){feedError=e.code??e.name}
 // A feed problem leaves similarity NOT_TESTED (fail-open); the link limit still applies.
 const r={...check({html:readFileSync(file,'utf8'),others,mode,selfUrl}),label,...(feedError?{feedError}:{})};
 if(out)writeFileSync(out,JSON.stringify(r,null,1)+'\n');
 console.log(`publish-quality-check ${label}: ${r.state} links ${r.links} maxSimilarity ${r.maxSimilarity??'-'} ${r.problems.join(',')||''}${feedError?` feed ${feedError}`:''}`);
 if(r.state==='FAIL'){console.log(`::error title=Publish quality check failed::${r.problems.join(',')}`);process.exitCode=1}
 else if(r.state==='WARN')console.log(`::warning title=Publish quality check::${r.problems.join(',')}`);
}
