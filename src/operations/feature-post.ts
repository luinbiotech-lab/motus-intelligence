/**
 * One-off feature articles (owner 2026-12-25: year-end and new-year features). A feature is a hand-checked manuscript
 * in content/features/<slug>/ (post.json + body.html), published once by motus-feature-cli. Every figure in it must be
 * sourced in the manuscript itself; this module only checks the form the blog requires.
 * A post.json with `builder` has no body.html: the body is built when the workflow runs, from data fetched in that run
 * (src/operations/feature-builders.ts), and is held when the data is not complete.
 */
import {existsSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {aiTonePhrasesIn} from '../quality/ai-tone.js';

export const FEATURE_ROOT='content/features';
export const FEATURE_LABEL='증시 특집';
/** The representative image is rendered once (motus-feature-cli --render-hero) and kept next to the manuscript. */
export const featureHeroUrl=(slug:string)=>`https://raw.githubusercontent.com/luinbiotech-lab/motus-intelligence/main/${FEATURE_ROOT}/${slug}/hero.png`;
export interface FeaturePost {slug:string;title:string;labels:string[];html:string;notBefore:string|null;notAfter?:string|null;builder?:string|null;revisionNote?:string|null}

// Raw data endpoints were removed from every post (#315); a manuscript must not bring them back.
const RAW_ENDPOINT=/query[12]\.finance\.yahoo\.com|m\.stock\.naver\.com\/api|\/api\/|\.json\b/i;

export function featureProblems(post:FeaturePost,options:{heroRequired?:boolean;heroOnDisk?:boolean}={}):string[] {
  const out:string[]=[];
  // MOT-052 format standard: every article format carries a representative image (here the committed hero.png).
  if((options.heroRequired??true)&&(!post.html.includes(`src="${featureHeroUrl(post.slug)}"`)||options.heroOnDisk===false))out.push('HERO_IMAGE_MISSING');
  if(!/^[a-z0-9-]{3,60}$/.test(post.slug))out.push('SLUG_FORMAT');
  if(post.title.length<20||post.title.length>65)out.push('TITLE_LENGTH');
  if(!post.labels.includes(FEATURE_LABEL))out.push('LABEL_MISSING');
  const article=post.html.match(/<article\b[^>]*data-product="motus-feature"[^>]*>[\s\S]*<\/article>/i);
  if(!article)out.push('ARTICLE_WRAPPER');
  if(!post.html.includes(`data-feature="${post.slug}"`))out.push('FEATURE_MARKER');
  if(/<script\b|<iframe\b|\son[a-z]+=/i.test(post.html))out.push('UNSAFE_HTML');
  if(/href="http:\/\//i.test(post.html))out.push('INSECURE_LINK');
  for(const href of post.html.match(/href="[^"]*"/g)??[])if(RAW_ENDPOINT.test(href)){out.push('RAW_ENDPOINT_LINK');break}
  const tone=aiTonePhrasesIn(post.html);if(tone.length)out.push(`AI_TONE:${tone.join('|')}`);
  if(post.notBefore!==null&&Number.isNaN(Date.parse(post.notBefore)))out.push('NOT_BEFORE_FORMAT');
  if(post.notAfter!=null&&Number.isNaN(Date.parse(post.notAfter)))out.push('NOT_AFTER_FORMAT');
  return out;
}

export async function loadFeature(slug:string,root=FEATURE_ROOT):Promise<FeaturePost> {
  const dir=join(root,slug);
  if(!/^[a-z0-9-]{3,60}$/.test(slug)||!existsSync(join(dir,'post.json')))throw new Error(`feature ${slug} not found`);
  const meta=JSON.parse(await readFile(join(dir,'post.json'),'utf8')) as {title?:unknown;labels?:unknown;notBefore?:unknown;notAfter?:unknown;builder?:unknown;revisionNote?:unknown};
  if(typeof meta.title!=='string'||!Array.isArray(meta.labels)||!meta.labels.every(item=>typeof item==='string'))throw new Error('post.json needs title and labels');
  const builder=typeof meta.builder==='string'?meta.builder:null;
  if(!builder&&!existsSync(join(dir,'body.html')))throw new Error(`feature ${slug} not found`);
  // A built feature never falls back to a stale manuscript: its html stays empty until the builder fills it.
  return {slug,title:meta.title,labels:meta.labels as string[],html:builder?'':await readFile(join(dir,'body.html'),'utf8'),notBefore:typeof meta.notBefore==='string'?meta.notBefore:null,notAfter:typeof meta.notAfter==='string'?meta.notAfter:null,builder,revisionNote:typeof meta.revisionNote==='string'?meta.revisionNote:null};
}

/** A correction of a live article says so under the representative image (owner request 2027-01-01 to republish). */
export function withRevisionNote(html:string,note:string):string {
  const text=note.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  if(!html.includes('</figure>'))throw new Error('revision note needs the article figure');
  return html.replace('</figure>',`</figure>\n<p data-revision-note="true" style="font-size:14px;line-height:1.7;color:#555;background:#f5f6f8;padding:10px 12px;margin:0 0 1.4em;word-break:keep-all">${text}</p>`);
}

/** The list call can leave a live post's status out (readPost asks for the ADMIN view), so each non-draft match is read back. */
export async function findLivePost<T extends {postId:string;status:string;url:string|null}>(matches:T[],read:(postId:string)=>Promise<T>):Promise<T|null> {
  for(const item of matches){if(item.status==='DRAFT')continue;const post=await read(item.postId);if(post.status==='PUBLISHED'&&post.url)return post}
  return null;
}
