/**
 * Publish one feature article (src/operations/feature-post.ts) exactly once.
 *   node dist/src/motus-feature-cli.js --slug <slug> [--execute]
 * Without --execute (or without MOTUS_LIVE_PUBLISH_ENABLED=true) nothing is sent to Blogger. A post with the same title
 * and the feature label that is already live is never duplicated; an earlier draft of it is reused.
 * Runs from .github/workflows/motus-feature-post.yml (workflow_dispatch only).
 */
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {existsSync} from 'node:fs';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {FEATURE_LABEL,FEATURE_ROOT,featureProblems,loadFeature} from './operations/feature-post.js';
import {heroCardHtml,renderHeroPng,validHeroPng} from './publishers/hero-card.js';
import {GoogleBloggerApiAdapter,isPublicBloggerPostUrl,type BloggerPublishingConfig} from './services/blogger.js';

const args=process.argv.slice(2),slug=args[args.indexOf('--slug')+1]??'';
const execute=args.includes('--execute')&&process.env.MOTUS_LIVE_PUBLISH_ENABLED==='true';
const done=(result:Record<string,unknown>,code=0):never=>{console.log(JSON.stringify({slug,...result}));process.exit(code)};
const post=await loadFeature(slug).catch((error:unknown)=>done({state:'FAILED',reason:error instanceof Error?error.message:String(error)},1));
// --render-hero (run once by the author, the PNG is committed): the newspaper-style card of the other formats.
if(args.includes('--render-hero')){
  const issueDate=(post.notBefore??new Date().toISOString()).slice(0,10);
  const bytes=await renderHeroPng(heroCardHtml({category:'feature',issueDate,storeDate:issueDate,title:post.title,moves:[]}));
  if(!bytes||!validHeroPng(bytes))done({state:'FAILED',reason:'hero image not rendered (Korean font or browser missing)'},1);
  await writeFile(join(FEATURE_ROOT,slug,'hero.png'),bytes!);done({state:'HERO_RENDERED',bytes:bytes!.length});
}
const heroImage=existsSync(join(FEATURE_ROOT,slug,'hero.png'));
const problems=featureProblems(post,{heroRequired:process.env.MOTUS_HERO_IMAGE!=='off',heroOnDisk:heroImage});
if(problems.length)done({state:'HOLD',reasons:problems,publishCallCount:0},1);
if(post.notBefore&&Date.now()<Date.parse(post.notBefore))done({state:'HOLD',reasons:['BEFORE_NOT_BEFORE'],notBefore:post.notBefore,publishCallCount:0},1);
// Future-tense manuscripts go stale: past notAfter the feature is held instead of published late.
if(post.notAfter&&Date.now()>Date.parse(post.notAfter))done({state:'HOLD',reasons:['AFTER_NOT_AFTER'],notAfter:post.notAfter,publishCallCount:0},1);
if(!execute)done({state:'SIMULATED',title:post.title,labels:post.labels,chars:post.html.length,publishCallCount:0});
const raw=JSON.parse(await readFile(resolve('config/publishing.json'),'utf8')) as {blogger:BloggerPublishingConfig};
const config={...raw.blogger,blogId:(process.env.BLOGGER_BLOG_ID??'').trim(),credentialAvailable:true,publishAsDraft:true};
const google=new GoogleBloggerApiAdapter();
try{
  const same=await google.findMatchingPosts({title:post.title,label:FEATURE_LABEL},config);
  const live=same.find(item=>item.status==='PUBLISHED'&&item.url);
  if(live)done({state:'SKIP',reason:'same title already published',postId:live.postId,publicPostUrl:live.url,publishCallCount:0});
  const draft=same.find(item=>item.status==='DRAFT');
  const postId=draft?(await google.patchPostContent(draft.postId,{title:post.title,content:post.html,labels:post.labels},config)).postId:(await google.insertDraftContent({title:post.title,content:post.html,labels:post.labels},config)).postId;
  const result=await google.publishDraftPost(postId,config),after=await google.readPost(postId,config);
  if(after.status!=='PUBLISHED'||!isPublicBloggerPostUrl(after.url)||after.url!==result.publicPostUrl||after.title!==post.title)throw new Error('readback after publish does not match (status, permalink or title)');
  if(!after.content.includes(`data-feature="${post.slug}"`))throw new Error('stored content is missing the feature marker');
  done({state:'PUBLISHED',postId,publicPostUrl:after.url,title:post.title,publishCallCount:1});
}catch(error){done({state:'FAILED',reason:error instanceof Error?error.message:String(error)},1)}
