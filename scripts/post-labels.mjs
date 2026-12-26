// 2026-12-26: URL → labels/published from the public MOTUS feed, for index-agent's per-category index rate (국내증시
// overlap experiment from 12/28, MOTUS room). Read-only public feed. Usage: node scripts/post-labels.mjs <out.json>
import {writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
export const FEED='https://motusnova.blogspot.com/feeds/posts/default?alt=json&max-results=150';
export function parse(feed){
 return Object.fromEntries((feed?.feed?.entry??[]).map(e=>{const url=(e.link??[]).find(l=>l.rel==='alternate')?.href;
  return url?[url,{labels:(e.category??[]).map(c=>c.term),published:e.published?.$t??null}]:null}).filter(Boolean));
}
export async function fetchAll(get=url=>fetch(url).then(r=>{if(!r.ok)throw new Error(`HTTP ${r.status}`);return r.json()}),max=20){
 const out={};let start=1;
 for(let page=0;page<max;page++){const f=await get(`${FEED}&start-index=${start}`);const n=f?.feed?.entry?.length??0;if(!n)break;Object.assign(out,parse(f));start+=n}
 return out;
}
if(import.meta.url===pathToFileURL(process.argv[1]??'').href){
 const out=process.argv[2];if(!out){console.log('usage: node scripts/post-labels.mjs <out.json>');process.exit(2)}
 try{const posts=await fetchAll();writeFileSync(out,JSON.stringify({state:'PASS',count:Object.keys(posts).length,posts})+'\n');console.log(`post-labels: ${Object.keys(posts).length}`)}
 catch(e){writeFileSync(out,JSON.stringify({state:'FAIL',error:String(e.message??e).slice(0,160),posts:{}})+'\n');console.log('post-labels: FAIL')}
}
