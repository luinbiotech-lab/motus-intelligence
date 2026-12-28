// 2026-12-26 (루치오 "모든 프로젝트에 적용 가능한 것을 깃허브에서 체크하고 다운로드받고 반영해"; 코디네이터: 검색 노출 점검 도구
// 1개로 색인 안 된 글의 원인 찾기): Google Lighthouse (GoogleChrome/lighthouse, Apache-2.0, pinned) SEO audits on indexed vs
// crawled-not-indexed posts from today's index-agent.json. A technical audit that fails only on the not-indexed group points
// at a fixable page cause; the same result on both groups rules page technique out and leaves content quality.
// Blogger/analytics requests are blocked so the audit's Chrome loads are not counted as page views (12/26). Read-only towards the blog. Usage: node scripts/seo-audit.mjs <data/traffic dir> <date> [perGroup=4]
import {readFileSync,writeFileSync,mkdtempSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
export const LIGHTHOUSE='lighthouse@13.9.1';
const POST_URL=/\/\d{4}\/\d{2}\/[^/]+\.html$/;
export function pick(agent,perGroup=4){
 const of=cause=>agent.urls.filter(u=>u.cause===cause&&POST_URL.test(String(u.url))).slice(0,perGroup).map(u=>u.url);
 return {indexed:of('INDEXED'),notIndexed:of('CRAWLED_NOT_INDEXED')};
}
export function failures(report){
 const ids=report.categories.seo.auditRefs.map(r=>r.id);
 return ids.filter(id=>{const s=report.audits[id]?.score;return s!==null&&s!==undefined&&s<1});
}
// Audits that fail on every not-indexed page but on no indexed page are the candidate causes; the rest are shared.
export function compareGroups(results){
 const ok=r=>!r.error,fail=(g)=>results.filter(r=>r.group===g&&ok(r));
 const idx=fail('indexed'),not=fail('notIndexed');
 const all=new Set(results.filter(ok).flatMap(r=>r.failures));
 const share=(list,id)=>list.length?list.filter(r=>r.failures.includes(id)).length/list.length:null;
 const audits=[...all].sort().map(id=>({id,indexedFailRate:share(idx,id),notIndexedFailRate:share(not,id)}));
 const state=!idx.length||!not.length?'NOT_TESTED':'MEASURED';
 return {state,measured:{indexed:idx.length,notIndexed:not.length},audits,
  candidateCauses:state==='MEASURED'?audits.filter(a=>a.notIndexedFailRate===1&&a.indexedFailRate===0).map(a=>a.id):[],
  shared:audits.filter(a=>a.notIndexedFailRate>0&&a.indexedFailRate>0).map(a=>a.id)};
}
// The CI failures carried only the command line, so the reason was lost. Keep the exit code and Lighthouse's own last
// error lines (for example a 429 from Blogger towards the runner).
export function describeError(e){
 const lines=String(e.stderr??'').split('\n').map(l=>l.trim()).filter(Boolean);
 const telling=lines.filter(l=>/error|status code|timed? ?out|refused/i.test(l));
 const tail=(telling.length?telling:lines).slice(-2).join(' | ');
 const code=e.status??e.signal??e.code??'?';
 return `exit ${code}: ${tail||String(e.message??e).split('\n')[0]}`.slice(0,300);
}
function audit(url){
 const out=join(mkdtempSync(join(tmpdir(),'lh-')),'r.json');
 execFileSync('npx',['--yes',LIGHTHOUSE,url,'--only-categories=seo','--output=json',`--output-path=${out}`,'--quiet','--blocked-url-patterns=*://www.blogger.com/*','--blocked-url-patterns=*://*.blogger.com/*','--blocked-url-patterns=*://www.google-analytics.com/*','--blocked-url-patterns=*://www.googletagmanager.com/*',`--chrome-flags=--headless=new --no-sandbox ${process.env.LH_CHROME_FLAGS??''}`.trim()],{stdio:['ignore','ignore','pipe'],maxBuffer:16*1024*1024,timeout:50_000});
 const r=JSON.parse(readFileSync(out,'utf8'));
 return {score:r.categories.seo.score,failures:failures(r),finalUrl:r.finalDisplayedUrl};
}
if(import.meta.url===pathToFileURL(process.argv[1]??'').href){
 const [dir,date,per='4']=process.argv.slice(2);
 if(!dir||!date){console.log('usage: node scripts/seo-audit.mjs <dir> <date> [perGroup]');process.exit(2)}
 let agent;try{agent=JSON.parse(readFileSync(`${dir}/${date}/index-agent.json`,'utf8'))}catch{agent=null}
 const groups=agent?pick(agent,Number(per)):{indexed:[],notIndexed:[]};
 // Install once before the first URL so the download does not eat the first audit's 50 seconds.
 let installed=true;try{execFileSync('npx',['--yes',LIGHTHOUSE,'--version'],{stdio:'ignore',timeout:150_000})}catch{installed=false}
 const results=[];
 for(const [group,urls] of Object.entries(groups))for(const url of urls){
  try{results.push({group,url,...audit(url)})}catch(e){results.push({group,url,error:describeError(e)})}
 }
 const r={tool:LIGHTHOUSE,installed,indexAgent:agent?'PRESENT':'MISSING',...compareGroups(results),results};
 writeFileSync(`${dir}/${date}/seo-audit.json`,JSON.stringify(r,null,1)+'\n');
 console.log(`seo-audit ${date}: ${r.state}/${r.measured?.indexed}+${r.measured?.notIndexed} candidate ${JSON.stringify(r.candidateCauses)} shared ${JSON.stringify(r.shared)}`);
}
