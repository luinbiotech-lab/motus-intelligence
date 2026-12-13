/**
 * node dist/src/motus-site-structure-cli.js [--execute]
 * Applies config/site-structure.json (see operations/site-structure.ts): returns '리포트' posts to draft after backing up
 * their body, then creates or refreshes the archive page. Writes under data/daily-report/site-structure/ (persisted to
 * ops-data by the daily report workflow). Without --execute and MOTUS_LIVE_PUBLISH_ENABLED=true it changes nothing.
 */
import {appendFile,mkdir,readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {GoogleBloggerApiAdapter,type BloggerPublishingConfig} from './services/blogger.js';
import {ARCHIVE_MARKER,ARCHIVE_TITLE,buildArchivePage,consolidationCandidates} from './operations/site-structure.js';

const execute=process.argv.includes('--execute')&&process.env.MOTUS_LIVE_PUBLISH_ENABLED==='true';
const settings=JSON.parse(await readFile(resolve('config/site-structure.json'),'utf8')) as {revertReportPosts?:boolean;archivePage?:boolean;maxReverts?:number};
const root=join('data','daily-report','site-structure'),at=new Date().toISOString();
const result:Record<string,unknown>={at,execute,settings:{revertReportPosts:settings.revertReportPosts===true,archivePage:settings.archivePage===true}};
const finish=async(code=0)=>{if(execute){await mkdir(root,{recursive:true});await writeFile(join(root,'last-run.json'),JSON.stringify(result,null,1)+'\n','utf8')}console.log(JSON.stringify(result));process.exit(code)};
if(!execute){result.state='SIMULATED';await finish()}
const blogId=process.env.BLOGGER_BLOG_ID?.trim();
if(!blogId||!process.env.BLOGGER_REFRESH_TOKEN){result.state='HOLD';result.reason='BLOGGER_CREDENTIALS_MISSING';await finish()}
const raw=JSON.parse(await readFile(resolve('config/publishing.json'),'utf8')) as {blogger:BloggerPublishingConfig};
const config={...raw.blogger,blogId:blogId!,credentialAvailable:true},google=new GoogleBloggerApiAdapter();
let failed=false;
// Evidence for the archive page rationale: the live robots.txt (default Blogger: Disallow: /search).
try{const robots=await fetch('https://motusnova.blogspot.com/robots.txt',{signal:AbortSignal.timeout(15000)});result.robotsTxt={status:robots.status,text:(await robots.text()).slice(0,600)}}catch(error){result.robotsTxt={error:String(error).slice(0,200)}}
let live:Awaited<ReturnType<typeof google.listLivePosts>>;
try{live=await google.listLivePosts(config)}catch(error){result.state='FAILED';result.reason=`LIVE_POST_LIST: ${String(error instanceof Error?error.message:error).slice(0,200)}`;await finish(0);throw error}
result.livePostsBefore=live.length;
if(settings.revertReportPosts===true){
  const candidates=consolidationCandidates(live).slice(0,Math.max(0,settings.maxReverts??40)),reverted:string[]=[],errors:string[]=[];
  await mkdir(join(root,'reverted'),{recursive:true});
  for(const post of candidates){
    try{
      const before=await google.readPost(post.postId,config);
      if(before.status!=='PUBLISHED'||!before.labels.includes('리포트')){errors.push(`${post.postId}: not a published report (${before.status})`);continue}
      await writeFile(join(root,'reverted',`${post.postId}.json`),JSON.stringify({postId:post.postId,title:before.title,url:before.url,labels:before.labels,publishedAt:before.publishedAt??null,content:before.content,revertedAt:new Date().toISOString(),restore:'publishDraftPost(postId) returns it to the same permalink'},null,1)+'\n','utf8');
      const after=await google.revertPost(post.postId,config);
      if(after.status!=='DRAFT'){errors.push(`${post.postId}: readback ${after.status}`);continue}
      await appendFile(join(root,'ledger.jsonl'),JSON.stringify({at:new Date().toISOString(),event:'REVERTED_TO_DRAFT',postId:post.postId,url:post.url,title:post.title,attemptId:process.env.GITHUB_RUN_ID??'LOCAL'})+'\n','utf8');
      reverted.push(post.url);
    }catch(error){errors.push(`${post.postId}: ${String(error instanceof Error?error.message:error).slice(0,160)}`)}
  }
  result.consolidation={candidates:candidates.length,reverted:reverted.length,errors};
  if(errors.length)failed=true;
  if(reverted.length)live=await google.listLivePosts(config);
}
if(settings.archivePage===true){
  try{
    const page=buildArchivePage(live,at),pages=await google.listPages(config);
    // Marker first; the title is a fallback so a rewritten attribute never makes a second page.
    const existing=pages.find(item=>item.content.includes(ARCHIVE_MARKER))??pages.find(item=>item.title===ARCHIVE_TITLE||item.title==='MOTUS Archive')??null;
    let saved=existing&&existing.content.trim()===page.html.trim()&&existing.status==='LIVE'?existing:null;
    if(!saved){
      // A new page gets an ASCII title first so its permalink is /p/motus-archive.html, then the Korean title.
      if(!existing){const created=await google.upsertPage({pageId:null,title:'MOTUS Archive',content:page.html},config);saved=await google.upsertPage({pageId:created.pageId,title:ARCHIVE_TITLE,content:page.html},config)}
      else saved=await google.upsertPage({pageId:existing.pageId,title:ARCHIVE_TITLE,content:page.html},config);
    }
    if(!saved.content.includes(ARCHIVE_MARKER)||saved.status!=='LIVE'||!saved.url)throw new Error(`archive page readback: status ${saved.status}, url ${saved.url}`);
    result.archivePage={pageId:saved.pageId,url:saved.url,articles:page.count,changed:saved!==existing};
    await mkdir(root,{recursive:true});await writeFile(join(root,'archive-page.json'),JSON.stringify({pageId:saved.pageId,url:saved.url,articles:page.count,at},null,1)+'\n','utf8');
  }catch(error){failed=true;result.archivePage={error:String(error instanceof Error?error.message:error).slice(0,300)}}
}
result.state=failed?'PARTIAL':'DONE';
await finish(0);
