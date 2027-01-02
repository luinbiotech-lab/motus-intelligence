/**
 * Publish one feature article (src/operations/feature-post.ts) exactly once.
 *   node dist/src/motus-feature-cli.js --slug <slug> [--execute]
 * Without --execute (or without MOTUS_LIVE_PUBLISH_ENABLED=true) nothing is sent to Blogger. A post with the same title
 * and the feature label that is already live is never duplicated; an earlier draft of it is reused.
 * Runs from .github/workflows/motus-feature-post.yml (workflow_dispatch only).
 * A feature with post.json `builder` is built in the run from fetched data (feature-builders.ts), only inside its
 * notBefore/notAfter window; the built body is written to data/features/<slug>/body.built.html for review (the
 * workflow uploads it) and a HOLD from the builder publishes nothing.
 */
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {existsSync} from 'node:fs';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {FEATURE_LABEL,FEATURE_ROOT,featureProblems,loadFeature,withRevisionNote,findLivePost} from './operations/feature-post.js';
import {buildFeatureHtml} from './operations/feature-builders.js';
import {lastSessionOfYear,SCORECARD_2026} from './operations/annual-scorecard.js';
import {mkdir} from 'node:fs/promises';
import {heroCardHtml,renderHeroPng,validHeroPng} from './publishers/hero-card.js';
import {applyCorrection,type PostCorrection} from './operations/post-correction.js';
import {GoogleBloggerApiAdapter,isPublicBloggerPostUrl,type BloggerPublishingConfig} from './services/blogger.js';

const args=process.argv.slice(2),slug=args[args.indexOf('--slug')+1]??'';
const execute=args.includes('--execute')&&process.env.MOTUS_LIVE_PUBLISH_ENABLED==='true';
// --revise corrects the live article of this slug in place (same permalink, title and labels). It needs post.json
// revisionNote, skips the publish window, and writes the replaced body to data/features/<slug>/previous.html.
const revise=args.includes('--revise');
const done=(result:Record<string,unknown>,code=0):never=>{console.log(JSON.stringify({slug,...result}));process.exit(code)};
// content/features/<slug>/correction.json: fix one published post in place instead of publishing a feature.
const correctionFile=join(FEATURE_ROOT,slug,'correction.json');
if(/^[a-z0-9-]{3,60}$/.test(slug)&&existsSync(correctionFile)){
  const correction=JSON.parse(await readFile(correctionFile,'utf8')) as PostCorrection;
  const raw=JSON.parse(await readFile(resolve('config/publishing.json'),'utf8')) as {blogger:BloggerPublishingConfig};
  const config={...raw.blogger,blogId:(process.env.BLOGGER_BLOG_ID??'').trim(),credentialAvailable:true,publishAsDraft:true};
  const google=new GoogleBloggerApiAdapter();
  try{
    const before=await google.readPost(correction.postId,config);
    if(before.status!=='PUBLISHED'||before.url!==correction.url||before.title!==correction.title.from)done({state:'HOLD',reasons:['LIVE_POST_DOES_NOT_MATCH'],status:before.status,url:before.url,title:before.title,publishCallCount:0},1);
    const fixed=applyCorrection(before.content,correction);
    const dir=join('data','features',slug);await mkdir(dir,{recursive:true});
    await writeFile(join(dir,'previous.html'),before.content,'utf8');
    if(fixed.problems.length)done({state:'HOLD',reasons:fixed.problems,publishCallCount:0},1);
    const html=withRevisionNote(fixed.html,correction.note);
    await writeFile(join(dir,'body.built.html'),html,'utf8');
    if(!execute)done({state:'SIMULATED',title:correction.title.to,chars:html.length,publishCallCount:0});
    await google.patchPostContent(before.postId,{title:correction.title.to,content:html,labels:before.labels},config);
    const after=await google.readPost(before.postId,config);
    if(after.status!=='PUBLISHED'||after.url!==before.url||after.title!==correction.title.to||!after.content.includes('data-revision-note'))throw new Error('readback after correction does not match');
    done({state:'REVISED',postId:after.postId,publicPostUrl:after.url,publishCallCount:1});
  }catch(error){done({state:'FAILED',reason:error instanceof Error?error.message:String(error)},1)}
}
const post=await loadFeature(slug).catch((error:unknown)=>done({state:'FAILED',reason:error instanceof Error?error.message:String(error)},1));
// --render-hero (run once by the author, the PNG is committed): the newspaper-style card of the other formats.
if(args.includes('--render-hero')){
  const issueDate=(post.notBefore??new Date().toISOString()).slice(0,10);
  const bytes=await renderHeroPng(heroCardHtml({category:'feature',issueDate,storeDate:issueDate,title:post.title,moves:[]}));
  if(!bytes||!validHeroPng(bytes))done({state:'FAILED',reason:'hero image not rendered (Korean font or browser missing)'},1);
  await writeFile(join(FEATURE_ROOT,slug,'hero.png'),bytes!);done({state:'HERO_RENDERED',bytes:bytes!.length});
}
const heroImage=existsSync(join(FEATURE_ROOT,slug,'hero.png'));
let built:Record<string,unknown>|null=null;
if(post.builder){
  // Window first: a built feature fetches nothing before notBefore or after notAfter.
  if(!revise&&post.notBefore&&Date.now()<Date.parse(post.notBefore))done({state:'HOLD',reasons:['BEFORE_NOT_BEFORE'],notBefore:post.notBefore,publishCallCount:0},1);
  if(!revise&&post.notAfter&&Date.now()>Date.parse(post.notAfter))done({state:'HOLD',reasons:['AFTER_NOT_AFTER'],notAfter:post.notAfter,publishCallCount:0},1);
  const result=await buildFeatureHtml(post,new Date().toISOString());
  if(result.state==='HOLD')done({state:'HOLD',reasons:result.reasons,audit:result.audit,publishCallCount:0},1);
  else{post.html=result.html;built=result.summary;const dir=join('data','features',slug);await mkdir(dir,{recursive:true});await writeFile(join(dir,'body.built.html'),result.html,'utf8');await writeFile(join(dir,'build.json'),JSON.stringify({...result.summary,audit:result.audit},null,2),'utf8')}
}
if(revise){
  if(!post.revisionNote)done({state:'HOLD',reasons:['REVISION_NOTE_MISSING'],publishCallCount:0},1);
  // The scorecard is only revised with the year's last New York session.
  if(built&&built.usSessionDate!==lastSessionOfYear('US',SCORECARD_2026.year))done({state:'HOLD',reasons:['US_FINAL_SESSION_NOT_AVAILABLE:'+String(built.usSessionDate)],publishCallCount:0},1);
  post.html=withRevisionNote(post.html,post.revisionNote!);
  if(built)await writeFile(join('data','features',slug,'body.built.html'),post.html,'utf8');
}
const problems=featureProblems(post,{heroRequired:process.env.MOTUS_HERO_IMAGE!=='off',heroOnDisk:heroImage});
if(problems.length)done({state:'HOLD',reasons:problems,publishCallCount:0},1);
if(!revise&&post.notBefore&&Date.now()<Date.parse(post.notBefore))done({state:'HOLD',reasons:['BEFORE_NOT_BEFORE'],notBefore:post.notBefore,publishCallCount:0},1);
// Future-tense manuscripts go stale: past notAfter the feature is held instead of published late.
if(!revise&&post.notAfter&&Date.now()>Date.parse(post.notAfter))done({state:'HOLD',reasons:['AFTER_NOT_AFTER'],notAfter:post.notAfter,publishCallCount:0},1);
if(!execute)done({state:'SIMULATED',title:post.title,labels:post.labels,chars:post.html.length,...(built?{built}:{}),publishCallCount:0});
const raw=JSON.parse(await readFile(resolve('config/publishing.json'),'utf8')) as {blogger:BloggerPublishingConfig};
const config={...raw.blogger,blogId:(process.env.BLOGGER_BLOG_ID??'').trim(),credentialAvailable:true,publishAsDraft:true};
const google=new GoogleBloggerApiAdapter();
try{
  const same=await google.findMatchingPosts({title:post.title,label:FEATURE_LABEL},config);
  const live=await findLivePost(same,postId=>google.readPost(postId,config));
  if(revise){
    if(!live)done({state:'HOLD',reasons:['NO_LIVE_POST_TO_REVISE'],matches:same.map(item=>item.status),publishCallCount:0},1);
    const before=await google.readPost(live!.postId,config);
    if(before.status!=='PUBLISHED'||!before.content.includes(`data-feature="${post.slug}"`))throw new Error('live post is not this feature');
    const dir=join('data','features',slug);await mkdir(dir,{recursive:true});await writeFile(join(dir,'previous.html'),before.content,'utf8');
    await google.patchPostContent(before.postId,{title:before.title,content:post.html,labels:before.labels},config);
    const after=await google.readPost(before.postId,config);
    if(after.status!=='PUBLISHED'||after.url!==before.url||after.title!==before.title||!after.content.includes('data-revision-note'))throw new Error('readback after revise does not match');
    done({state:'REVISED',postId:after.postId,publicPostUrl:after.url,...(built?{built}:{}),publishCallCount:1});
  }
  if(live)done({state:'SKIP',reason:'same title already published',postId:live.postId,publicPostUrl:live.url,publishCallCount:0});
  const draft=same.find(item=>item.status==='DRAFT');
  const postId=draft?(await google.patchPostContent(draft.postId,{title:post.title,content:post.html,labels:post.labels},config)).postId:(await google.insertDraftContent({title:post.title,content:post.html,labels:post.labels},config)).postId;
  const result=await google.publishDraftPost(postId,config),after=await google.readPost(postId,config);
  if(after.status!=='PUBLISHED'||!isPublicBloggerPostUrl(after.url)||after.url!==result.publicPostUrl||after.title!==post.title)throw new Error('readback after publish does not match (status, permalink or title)');
  if(!after.content.includes(`data-feature="${post.slug}"`))throw new Error('stored content is missing the feature marker');
  done({state:'PUBLISHED',postId,publicPostUrl:after.url,title:post.title,...(built?{built}:{}),publishCallCount:1});
}catch(error){done({state:'FAILED',reason:error instanceof Error?error.message:String(error)},1)}
