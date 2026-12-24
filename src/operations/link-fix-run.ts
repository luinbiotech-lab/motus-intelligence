/**
 * Link-only fix of the 61 old-layout posts (#196 follow-up, owner approval 2026-12-24 "61편 링크 수정해").
 * One run = at most one PATCH, in this order:
 *   1. execute the pending post planned by an EARLIER run (its backup is therefore already on ops-data):
 *      GET (Blogger is the source of truth) -> sha256(live) must equal the persisted backup -> the transform of the
 *      live body must equal the persisted proposal -> PATCH (article only, title and labels as read) -> byte readback,
 *      no raw link left, Hangul and image counts unchanged -> LINKFIXED;
 *   2. plan the next allowlisted post: GET, back up (original.json + sha256), transform, write proposal + audit.
 * Limits are enforced here, not only by the dispatch timing: at most perDay LINKFIXED per KST day, at least
 * minIntervalMinutes since the last LINKFIXED, and any HOLD or FAILED stops the rest of that KST day.
 * Revert restores the backup only while the live body is still exactly the link-fixed body. With force it restores the
 * backup even when the live body changed after the fix, which also discards those later changes (they stay in the
 * live GET of the failed revert attempt only if the operator saved it; check the post first).
 * A post that ends FAILED after a PATCH is never retried or restored automatically: compare the live post with
 * <root>/<postId>/original.json (the exact pre-fix body) and proposed.html, and restore by hand-dispatched revert
 * only once the ledger shows LINKFIXED, or by an owner-approved manual PATCH of original.json content.
 * A post whose ledger already has LINKFIXED, REVERTED or FAILED is never executed again from a pending file.
 */
import {createHash} from 'node:crypto';
import {existsSync,readFileSync} from 'node:fs';
import {appendFile,mkdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {hangulCount,imageSources,rawLinkCount,replaceRawSourceLinks} from './link-fix.js';

// Not under data/daily-report: motus-daily-report.yml hydrates and re-uploads that whole tree, and the ops-data merge
// replaces non-array JSON/HTML, so an overlapping daily-report persist could roll pending/backup files back (review B1).
export const LINK_FIX_ROOT='data/link-fix';
export const LINK_FIX_CONFIG='config/link-fix.json';
export interface LinkFixPost {postId:string;url:string;operationDate?:string;category?:string}
export interface LinkFixConfig {enabled:boolean;perDay:number;minIntervalMinutes:number;posts:LinkFixPost[]}
export type LinkFixEvent='PLANNED'|'LINKFIXED'|'SKIPPED'|'HOLD'|'FAILED'|'REVERTED';
export interface LinkFixLedgerEntry {at:string;event:LinkFixEvent;postId:string;url?:string;reason?:string;attemptId?:string;[key:string]:unknown}
export interface LinkFixPending {postId:string;url:string;title:string;labels:string[];originalSha256:string;proposedSha256:string;plannedAt:string;plannedAttemptId:string;rawBefore:number;mapped:number;plain:number;hangul:number;images:number}
export interface LinkFixPostRead {postId:string;title:string;content:string;status:string;url:string|null;labels:string[]}
export interface LinkFixAdapter {
  readPost(postId:string):Promise<LinkFixPostRead>;
  patchPostContent(postId:string,input:{title:string;content:string;labels:string[]}):Promise<LinkFixPostRead>;
}
export interface LinkFixDeps {root:string;config:LinkFixConfig;adapter:LinkFixAdapter;now:()=>Date;attemptId:string;log?:(line:string)=>void}

export const sha256=(value:string)=>'sha256:'+createHash('sha256').update(value).digest('hex');
export const kstDay=(at:string|Date)=>new Date(new Date(at).getTime()+9*3600e3).toISOString().slice(0,10);
const message=(error:unknown)=>(error instanceof Error?error.message:String(error)).slice(0,200);
const article=(html:string)=>html.match(/<article\b[^>]*>[\s\S]*<\/article>/i)?.[0]??null;

export function parseLinkFixConfig(raw:unknown):LinkFixConfig{
  const value=raw as Partial<LinkFixConfig>;
  const posts=Array.isArray(value.posts)?value.posts.filter((post):post is LinkFixPost=>Boolean(post)&&/^\d+$/.test(String(post.postId))&&/^https:\/\/motusnova\.blogspot\.com\/\d{4}\/\d{2}\/[\w.-]+\.html$/.test(String(post.url))):[];
  if(new Set(posts.map(post=>post.postId)).size!==posts.length)throw new Error('link-fix config: duplicate postId');
  return {enabled:value.enabled===true,perDay:Math.min(10,Math.max(0,Number(value.perDay??10)||0)),minIntervalMinutes:Math.max(30,Number(value.minIntervalMinutes??30)||30),posts};
}
/** The allowlist, read synchronously so other CLIs (rerender, republish, backfill revert) can guard with it. */
export function loadLinkFixConfig(cwd=process.cwd()):LinkFixConfig{
  const path=join(cwd,LINK_FIX_CONFIG);if(!existsSync(path))return {enabled:false,perDay:0,minIntervalMinutes:30,posts:[]};
  return parseLinkFixConfig(JSON.parse(readFileSync(path,'utf8')));
}
export function readLinkFixLedgerSync(root:string):LinkFixLedgerEntry[]{
  const path=join(root,'ledger.jsonl');if(!existsSync(path))return [];
  return readFileSync(path,'utf8').split('\n').filter(Boolean).map(line=>JSON.parse(line) as LinkFixLedgerEntry).sort((a,b)=>a.at.localeCompare(b.at));
}
/** True when the post is link-fixed now (its last LINKFIXED is not followed by a REVERTED). */
export function isLinkFixed(ledger:LinkFixLedgerEntry[],postId:string):boolean{
  const last=[...ledger].reverse().find(entry=>entry.postId===postId&&(entry.event==='LINKFIXED'||entry.event==='REVERTED'));
  return last?.event==='LINKFIXED';
}
/**
 * Guard for every path that would overwrite a post body (rerender/republish, backfill revert): an allowlisted post
 * may be link-fixed at any time, so it is refused whether or not the fix has run yet.
 */
export function linkFixProtection(postIds:Array<string|null|undefined>,cwd=process.cwd()):string|null{
  const config=loadLinkFixConfig(cwd),ledger=readLinkFixLedgerSync(join(cwd,LINK_FIX_ROOT));
  for(const id of postIds){
    if(!id)continue;const postId=String(id);
    if(isLinkFixed(ledger,postId))return `post ${postId} is link-fixed (${LINK_FIX_ROOT}/ledger.jsonl); its body must not be replaced`;
    if(config.posts.some(post=>post.postId===postId))return `post ${postId} is on the link-fix allowlist (${LINK_FIX_CONFIG}); its body must not be replaced`;
  }
  return null;
}

/** Why no PATCH may happen now, or null. */
export function executeBlock(ledger:LinkFixLedgerEntry[],config:LinkFixConfig,now:Date):string|null{
  const today=kstDay(now),todays=ledger.filter(entry=>kstDay(entry.at)===today);
  const stop=todays.find(entry=>entry.event==='HOLD'||entry.event==='FAILED');
  if(stop)return `stopped for ${today} KST: ${stop.event} ${stop.postId}${stop.reason?' ('+stop.reason+')':''}`;
  const fixed=todays.filter(entry=>entry.event==='LINKFIXED').length;
  if(fixed>=config.perDay)return `daily limit reached (${fixed}/${config.perDay} LINKFIXED on ${today} KST)`;
  const last=[...ledger].reverse().find(entry=>entry.event==='LINKFIXED');
  if(last){const minutes=(now.getTime()-new Date(last.at).getTime())/60000;if(minutes<config.minIntervalMinutes)return `last LINKFIXED ${minutes.toFixed(1)} min ago (< ${config.minIntervalMinutes})`}
  return null;
}

export interface LinkFixRunResult {state:string;executed?:Record<string,unknown>;planned?:Record<string,unknown>;remaining:number;patchCallCount:number}

export async function runLinkFix(deps:LinkFixDeps):Promise<LinkFixRunResult>{
  const {root,config,adapter,now,attemptId}=deps,log=deps.log??(()=>undefined);
  await mkdir(root,{recursive:true});
  const ledgerPath=join(root,'ledger.jsonl'),pendingPath=join(root,'pending.json');
  const ledger=readLinkFixLedgerSync(root);
  const record=async(entry:Omit<LinkFixLedgerEntry,'at'|'attemptId'>)=>{const line={at:now().toISOString(),attemptId,...entry} as LinkFixLedgerEntry;ledger.push(line);await appendFile(ledgerPath,JSON.stringify(line)+'\n','utf8');log(JSON.stringify(line))};
  // An object, not an array: the ops-data merge unions arrays.
  const readPending=async():Promise<LinkFixPending|null>=>existsSync(pendingPath)?((JSON.parse(await readFile(pendingPath,'utf8')) as {item?:LinkFixPending|null}).item??null):null;
  const writePending=(item:LinkFixPending|null)=>writeFile(pendingPath,JSON.stringify({updatedAt:now().toISOString(),item},null,2)+'\n','utf8');
  const allowed=new Map(config.posts.map(post=>[post.postId,post]));
  const remaining=()=>config.posts.filter(post=>!ledger.some(entry=>entry.postId===post.postId&&['LINKFIXED','HOLD','FAILED','REVERTED'].includes(entry.event))&&!ledger.some(entry=>entry.postId===post.postId&&entry.event==='SKIPPED'&&entry.terminal===true)).length;
  const result:LinkFixRunResult={state:'NOOP',remaining:remaining(),patchCallCount:0};
  if(!config.enabled){result.state='DISABLED';return result}

  // 1. Execute the pending post.
  let pending=await readPending();
  if(pending){
    const block=executeBlock(ledger,config,now());
    if(block){result.state=block.startsWith('stopped for')?'STOPPED_FOR_DAY':'WAIT';result.executed={postId:pending.postId,reason:block};return result}
    const item:LinkFixPending=pending;
    const fail=async(event:'HOLD'|'FAILED'|'SKIPPED',reason:string,extra:Record<string,unknown>={})=>{await record({event,postId:item.postId,url:item.url,reason,...extra});await writePending(null);pending=null;result.executed={postId:item.postId,event,reason}};
    const originalPath=join(root,item.postId,'original.json'),proposedPath=join(root,item.postId,'proposed.html');
    const prior=[...ledger].reverse().find(entry=>entry.postId===item.postId&&(entry.event==='LINKFIXED'||entry.event==='REVERTED'||entry.event==='FAILED'));
    if(prior)await fail('HOLD',`pending post already has ${prior.event} in the ledger (stale pending file)`);
    else if(!allowed.has(item.postId)||allowed.get(item.postId)!.url!==item.url)await fail('HOLD','pending post is not on the allowlist (or its URL differs)');
    else if(item.plannedAttemptId===attemptId)await fail('HOLD','pending post was planned by this run; its backup is not yet persisted');
    else if(!existsSync(originalPath)||!existsSync(proposedPath))await fail('HOLD','backup or proposal missing on ops-data');
    else{
      const backup=JSON.parse(await readFile(originalPath,'utf8')) as {content:string;sha256:string};
      const proposed=await readFile(proposedPath,'utf8');
      if(sha256(backup.content)!==backup.sha256||backup.sha256!==item.originalSha256)await fail('HOLD','persisted backup hash mismatch');
      else if(sha256(proposed)!==item.proposedSha256)await fail('HOLD','persisted proposal hash mismatch');
      else{
        let before:LinkFixPostRead|null=null;
        try{before=await adapter.readPost(item.postId)}catch(error){await fail('HOLD','live read failed: '+message(error))}
        if(!before){/* recorded above */}
        else if(before.status!=='PUBLISHED'||before.url!==item.url)await fail('HOLD','live status or permalink differs from the allowlist');
        else if(sha256(before.content)===item.proposedSha256){
          // A previous run patched it but its persist was lost: count it, so the daily limit and revert see it.
          await record({event:'LINKFIXED',postId:item.postId,url:item.url,recovered:true,originalSha256:item.originalSha256,afterSha256:item.proposedSha256,rawBefore:item.rawBefore,rawAfter:0,mapped:item.mapped,plain:item.plain,hangul:item.hangul,images:item.images});
          await writePending(null);pending=null;result.executed={postId:item.postId,event:'LINKFIXED',recovered:true,url:item.url};
        }
        else if(sha256(before.content)!==item.originalSha256)await fail('SKIPPED','live body changed since the persisted backup; re-plan',{liveSha256:sha256(before.content)});
        else{
          const again=replaceRawSourceLinks(before.content);
          if(!again.ok||again.html!==proposed)await fail('HOLD','transform of the live body differs from the persisted proposal');
          else{
            const content=article(proposed);
            if(content!==proposed)await fail('HOLD','proposal is not exactly one <article>');
            else{
              result.patchCallCount++;
              try{
                const after=await adapter.patchPostContent(item.postId,{title:before.title,content,labels:before.labels});
                const problems:string[]=[];
                if(after.status!=='PUBLISHED')problems.push('status '+after.status);
                if(after.url!==item.url)problems.push('permalink changed');
                if(after.title!==before.title)problems.push('title changed');
                if(JSON.stringify(after.labels)!==JSON.stringify(before.labels))problems.push('labels changed');
                if(after.content!==proposed)problems.push('readback bytes differ from the proposal');
                if(rawLinkCount(after.content)!==0)problems.push(`${rawLinkCount(after.content)} raw link(s) after patch`);
                if(hangulCount(after.content)!==hangulCount(before.content))problems.push(`Hangul ${hangulCount(before.content)}->${hangulCount(after.content)}`);
                if(imageSources(after.content).length!==imageSources(before.content).length)problems.push(`img ${imageSources(before.content).length}->${imageSources(after.content).length}`);
                if(problems.length)await fail('FAILED','readback: '+problems.join('; '),{afterSha256:sha256(after.content)});
                else{
                  await record({event:'LINKFIXED',postId:item.postId,url:item.url,originalSha256:item.originalSha256,afterSha256:sha256(after.content),rawBefore:item.rawBefore,rawAfter:0,mapped:item.mapped,plain:item.plain,hangul:item.hangul,images:item.images});
                  await writePending(null);pending=null;result.executed={postId:item.postId,event:'LINKFIXED',url:item.url,rawBefore:item.rawBefore,mapped:item.mapped,plain:item.plain};
                }
              }catch(error){await fail('FAILED','patch or readback: '+message(error))}
            }
          }
        }
      }
    }
  }
  // A HOLD or FAILED just recorded stops the day before anything else is read.
  const stopped=ledger.find(entry=>kstDay(entry.at)===kstDay(now())&&(entry.event==='HOLD'||entry.event==='FAILED'));
  if(stopped){result.state='STOPPED_FOR_DAY';result.remaining=remaining();return result}

  // 2. Plan the next post (at most 5 reads; clean posts are skipped for good).
  if(!pending){
    const done=new Set(ledger.filter(entry=>['LINKFIXED','HOLD','FAILED','REVERTED'].includes(entry.event)||(entry.event==='SKIPPED'&&entry.terminal===true)).map(entry=>entry.postId));
    let reads=0;
    for(const post of config.posts){
      if(done.has(post.postId))continue;if(reads>=5)break;reads++;
      let live:LinkFixPostRead;
      try{live=await adapter.readPost(post.postId)}catch(error){await record({event:'HOLD',postId:post.postId,url:post.url,reason:'live read failed: '+message(error)});break}
      if(live.status!=='PUBLISHED'||live.url!==post.url){await record({event:'HOLD',postId:post.postId,url:post.url,reason:'live status or permalink differs from the allowlist'});break}
      const fixed=replaceRawSourceLinks(live.content);
      if(!fixed.ok){await record({event:'HOLD',postId:post.postId,url:post.url,reason:'transform refused: '+fixed.reason});break}
      if(!fixed.changed){await record({event:'SKIPPED',postId:post.postId,url:post.url,reason:'no raw source link in the live body',terminal:true});continue}
      const dir=join(root,post.postId);await mkdir(dir,{recursive:true});
      const at=now().toISOString(),originalSha256=sha256(live.content),proposedSha256=sha256(fixed.html);
      await writeFile(join(dir,'original.json'),JSON.stringify({postId:post.postId,url:post.url,title:live.title,labels:live.labels,content:live.content,sha256:originalSha256,savedAt:at},null,2)+'\n','utf8');
      await writeFile(join(dir,'proposed.html'),fixed.html,'utf8');
      await writeFile(join(dir,'audit.json'),JSON.stringify({postId:post.postId,url:post.url,plannedAt:at,attemptId,originalSha256,proposedSha256,rawBefore:fixed.rawBefore,rawAfter:fixed.rawAfter,mapped:fixed.mapped,plain:fixed.plain,hangul:fixed.hangul,images:fixed.images,edits:fixed.edits.map(edit=>({kind:edit.kind,start:edit.start,from:edit.from,to:edit.to,before:edit.before,after:edit.after}))},null,2)+'\n','utf8');
      const item:LinkFixPending={postId:post.postId,url:post.url,title:live.title,labels:live.labels,originalSha256,proposedSha256,plannedAt:at,plannedAttemptId:attemptId,rawBefore:fixed.rawBefore,mapped:fixed.mapped,plain:fixed.plain,hangul:fixed.hangul,images:fixed.images};
      await writePending(item);
      await record({event:'PLANNED',postId:post.postId,url:post.url,originalSha256,proposedSha256,rawBefore:fixed.rawBefore,mapped:fixed.mapped,plain:fixed.plain});
      result.planned={postId:post.postId,url:post.url,rawBefore:fixed.rawBefore,mapped:fixed.mapped,plain:fixed.plain};
      break;
    }
  }
  const held=ledger.find(entry=>kstDay(entry.at)===kstDay(now())&&(entry.event==='HOLD'||entry.event==='FAILED'));
  result.state=held?'STOPPED_FOR_DAY':result.executed?.event==='LINKFIXED'?'LINKFIXED':result.planned?'PLANNED':result.executed?String(result.executed.event):remaining()===0?'COMPLETE':'NOOP';
  result.remaining=remaining();
  return result;
}

/** Restore the persisted backup of one link-fixed post. Refuses when the live body is no longer the fixed body unless force. */
export async function revertLinkFix(deps:LinkFixDeps,postId:string,force=false):Promise<Record<string,unknown>>{
  const {root,adapter,now,attemptId}=deps;
  if(!/^\d+$/.test(postId))throw new Error('--revert <numeric postId>');
  const ledger=readLinkFixLedgerSync(root);
  const fixed=[...ledger].reverse().find(entry=>entry.postId===postId&&entry.event==='LINKFIXED');
  if(!fixed||!isLinkFixed(ledger,postId))throw new Error(`post ${postId} is not link-fixed`);
  const backup=JSON.parse(await readFile(join(root,postId,'original.json'),'utf8')) as {url:string;content:string;sha256:string};
  if(sha256(backup.content)!==backup.sha256||backup.sha256!==fixed.originalSha256)throw new Error('backup hash mismatch');
  const before=await adapter.readPost(postId);
  if(before.url!==backup.url)throw new Error('permalink differs from the backup');
  const drifted=sha256(before.content)!==fixed.afterSha256;
  if(drifted&&!force)throw new Error('live body changed after the link fix; refusing to overwrite (use force to restore the backup anyway)');
  const failed=async(reason:string):Promise<never>=>{await appendFile(join(root,'ledger.jsonl'),JSON.stringify({at:now().toISOString(),attemptId,event:'FAILED',postId,url:backup.url,reason:'revert: '+reason,forced:drifted})+'\n','utf8');throw new Error('revert failed: '+reason)};
  let after:LinkFixPostRead;
  try{after=await adapter.patchPostContent(postId,{title:before.title,content:backup.content,labels:before.labels})}catch(error){return failed('patch or readback: '+message(error))}
  if(after.status!=='PUBLISHED'||after.url!==backup.url||after.title!==before.title||JSON.stringify(after.labels)!==JSON.stringify(before.labels))return failed('readback status, permalink, title or labels differ');
  if(after.content!==backup.content)return failed('readback after revert differs from the backup');
  const entry={at:now().toISOString(),attemptId,event:'REVERTED' as const,postId,url:backup.url,forced:drifted};
  await appendFile(join(root,'ledger.jsonl'),JSON.stringify(entry)+'\n','utf8');
  return entry;
}
