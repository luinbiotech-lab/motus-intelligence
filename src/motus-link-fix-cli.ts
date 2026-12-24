/**
 * Link-only fix of the allowlisted old posts (config/link-fix.json; logic in src/operations/link-fix-run.ts).
 *   (no flag)                    execute the pending post planned by an earlier run, then plan the next one
 *   --revert <postId> [--force]  restore the backed-up original body of one link-fixed post
 * Runs only from .github/workflows/motus-link-fix.yml (workflow_dispatch), after ops-data is hydrated.
 */
import {existsSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {GoogleBloggerApiAdapter,type BloggerPublishingConfig} from './services/blogger.js';
import {LINK_FIX_ROOT,loadLinkFixConfig,revertLinkFix,runLinkFix,type LinkFixAdapter} from './operations/link-fix-run.js';

const args=process.argv.slice(2),value=(flag:string)=>{const i=args.indexOf(flag);return i>=0?args[i+1]:undefined};
// A runner that did not hydrate the ledger would forget the daily limit and the pacing: refuse.
if(process.env.GITHUB_ACTIONS==='true'&&!existsSync(join(process.cwd(),'data','.ops-data-hydrated'))){console.log(JSON.stringify({state:'HOLD',reason:'ops-data was not hydrated',patchCallCount:0}));process.exit(1)}
const config=loadLinkFixConfig();
const raw=JSON.parse(await readFile(resolve('config/publishing.json'),'utf8')) as {blogger:BloggerPublishingConfig};
const blogger={...raw.blogger,blogId:(process.env.BLOGGER_BLOG_ID??'').trim(),credentialAvailable:true,publishAsDraft:true};
const google=new GoogleBloggerApiAdapter();
const adapter:LinkFixAdapter={
  readPost:id=>google.readPost(id,blogger),
  // patchPostContent itself sends only the <article> part.
  patchPostContent:async(id,input)=>{await google.patchPostContent(id,input,blogger);return google.readPost(id,blogger)},
};
const deps={root:resolve(LINK_FIX_ROOT),config,adapter,now:()=>new Date(),attemptId:`${process.env.GITHUB_RUN_ID??'LOCAL'}/${process.env.GITHUB_RUN_ATTEMPT??'1'}`,log:(line:string)=>console.log(line)};
const revert=value('--revert');
if(revert!==undefined){
  const entry=await revertLinkFix(deps,revert,args.includes('--force'));
  console.log(JSON.stringify({state:'REVERTED',...entry}));
}else{
  const result=await runLinkFix(deps);
  console.log(JSON.stringify(result));
  if(result.state==='STOPPED_FOR_DAY')process.exitCode=1;
}
