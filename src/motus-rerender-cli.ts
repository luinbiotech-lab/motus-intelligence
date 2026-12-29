/**
 * Owner-requested correction (PR #198, 2026-12-11): rebuild an already published daily article from the facts it was
 * published with, using the current renderer, so that motus:republish can replace the SAME post in place.
 *
 * Collecting again for a past date would not reproduce the article: the official AI pages, broker lists and search
 * rankings have moved on since. Instead the unit that was actually published (published-unit.json, checked against the
 * ledger fingerprint) is rendered again, and verified against the source audit that the publishing run persisted to
 * ops-data (found by its `ops: persist <run>/<attempt>` commit). Nothing is fetched and nothing is published here.
 */
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync} from 'node:fs';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import type {SplitPublicationUnit} from './intelligence/split-daily-production.js';
import type {AIIntelligenceDailyViewModel,KoreaMarketDailyViewModel,USMarketDailyViewModel,DailyMasterRenderResult} from './intelligence/daily-masters.js';
import {renderAIEditorialArticle,renderKoreaEditorialArticle,renderUSEditorialArticle} from './publishers/editorial-article.js';
import {buildProductionVerification} from './production/verification-artifact.js';
import {publicationIdentity,readPublishLedger,type PublishLedgerEntry} from './production/publication-operation.js';
import type {InternalSourceAuditEntry} from './operations/internal-live-daily.js';
import type {KoreaCrossVerificationArtifact} from './operations/korea-official.js';
import {correctAIView,type AICorrectionResult} from './operations/ai-correction.js';
import {linkFixProtection} from './operations/link-fix-run.js';
import {removeRetractedQuotes} from './operations/retracted-quotes.js';
import {correctUSTitle} from './operations/us-title-correction.js';
import {heroMoves,prepareHeroImage} from './publishers/hero-card.js';

const args=process.argv.slice(2),value=(flag:string)=>{const index=args.indexOf(flag);return index>=0?args[index+1]:undefined};
const date=value('--date')??'',name=value('--category')??'',ref=value('--ops-ref')??'origin/ops-data';
const categories={ai:'AI_INTELLIGENCE',us:'US_MARKET',korea:'KOREA_MARKET'} as const;
if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!(name in categories))throw new Error('--date YYYY-MM-DD and --category ai|us|korea required');
const category=categories[name as keyof typeof categories],root=join(process.cwd(),'data','operations',date,name),at=new Date().toISOString();
const stop=async(reason:string):Promise<never>=>{const result={mode:'RERENDER_PUBLISHED',date,category,state:'HOLD',reasonCode:reason,publishCallCount:0};await writeFile(join(root,'live-collection.json'),JSON.stringify(result,null,2)+'\n','utf8').catch(()=>undefined);console.error(JSON.stringify(result));process.exit(1)};

const ledger=await readPublishLedger(root),identity=publicationIdentity(date,category);
const last=[...ledger].reverse().find(entry=>(entry.publicationIdentity??entry.identity)===identity&&(entry.event==='PUBLISHED'||entry.event==='REPUBLISHED')&&entry.publicPostUrl) as (PublishLedgerEntry&{fingerprint?:string})|undefined;
if(!last)await stop('no published post recorded for this operation date and category');
// Link fix (#196, 2026-12-24): a re-render would replace the allowlisted old post's body in a new layout.
const linkFixed=linkFixProtection([last!.postId]);if(linkFixed)await stop('link-fix: '+linkFixed);
const unitPath=join(root,'published-unit.json');
if(!existsSync(unitPath))await stop('published-unit.json missing');
const published=JSON.parse(await readFile(unitPath,'utf8')) as SplitPublicationUnit;
if('sha256:'+published.contentFingerprint!==last!.fingerprint)await stop('published-unit.json is not the article the ledger recorded as published (fingerprint mismatch)');

// The source audit of the run that published (or last republished) the post, as persisted to ops-data by that run.
const git=(...argv:string[])=>execFileSync('git',argv,{encoding:'utf8',maxBuffer:64*1024*1024});
// A run can be re-run (attempt 2 re-collects and persists its own audit), so the commit is the one whose verification
// carries the published article's fingerprint, not simply the newest commit of that run.
const showAt=(sha:string,file:string)=>{try{return git('show',`${sha}:data/operations/${date}/${name}/${file}`)}catch{return null}};
const candidates=git('log',ref,'--format=%H','--grep',`^ops: persist ${last!.attemptId}/`).split('\n').map(line=>line.trim()).filter(line=>/^[0-9a-f]{40}$/.test(line));
const commit=candidates.find(sha=>{const text=showAt(sha,'verification.json');try{return text?(JSON.parse(text) as {articleFingerprint?:string}).articleFingerprint===last!.fingerprint:false}catch{return false}})??'';
if(!commit)await stop(`ops-data commit of run ${last!.attemptId} with the published fingerprint not found`);
const show=(file:string)=>showAt(commit,file);
const auditText=show('live-source-audit.json');if(!auditText)await stop('source audit of the publishing run not found');
const audit=JSON.parse(auditText!) as {entries?:InternalSourceAuditEntry[]};
// 12/14: a correction is judged fresh at the time the article was first verified, not today. Otherwise a post
// older than the 2-day AI (4-day market) window can never be corrected ('stale or future observed date').
const originalVerifiedAt=(()=>{try{return (JSON.parse(show('verification.json')??'{}') as {verifiedAt?:string}).verifiedAt??null}catch{return null}})();
if(!originalVerifiedAt||!Number.isFinite(Date.parse(originalVerifiedAt)))await stop('verification time of the publishing run not found');
const crossText=category==='KOREA_MARKET'?show('cross-verification.json'):null,cross=crossText?JSON.parse(crossText) as KoreaCrossVerificationArtifact:null;

// 12/12 (12/10 AI article): the rules added after publication (#209 body-only partnership, #210 regional availability)
// are applied to the stored facts, so a correction does not republish the same false headline. Nothing new is added.
let correction:AICorrectionResult|null=null;
if(category==='AI_INTELLIGENCE'){try{correction=correctAIView(published.viewModel as AIIntelligenceDailyViewModel)}catch(error){await stop((error as Error).message)}}
// 12/27: a broker quote found unsupported after publication is left out of the same post's re-render.
const retraction=category==='AI_INTELLIGENCE'?removeRetractedQuotes((correction?.view??published.viewModel) as AIIntelligenceDailyViewModel,date):null;
// 12/29: a US headline ending in a '0.0%' stock move. The hero card prints the title too, so it is drawn again; if that
// fails the image with the wrong headline is left out.
const usTitle=category==='US_MARKET'?correctUSTitle(published.viewModel as USMarketDailyViewModel):null;
if(usTitle){
  const section=(usTitle.view.deepSections??[]).find(item=>item.bars?.length);
  const hero=await prepareHeroImage({category:'us',issueDate:usTitle.view.issueDate,storeDate:date,title:usTitle.view.title,moves:heroMoves(section?.bars),...(section?.title?{movesTitle:section.title}:{})});
  if(hero)usTitle.view.heroImage=hero;else delete usTitle.view.heroImage;
}
const view=usTitle?.view??retraction?.view??correction?.view??published.viewModel;
const render:DailyMasterRenderResult=category==='AI_INTELLIGENCE'?renderAIEditorialArticle(view as AIIntelligenceDailyViewModel):category==='US_MARKET'?renderUSEditorialArticle(view as USMarketDailyViewModel):renderKoreaEditorialArticle(view as KoreaMarketDailyViewModel);
// A correction may leave a single AI item: the article is already public, and dropping a false item is the correction
// itself, so the published unit's readiness is kept (the two-item rule is for new articles only).
const corrected=correction?{title:view.title,itemCount:(view as AIIntelligenceDailyViewModel).issues.length,sourceCount:new Set(view.sources.map(source=>source.url)).size,viewModel:structuredClone(view)}:{};
const unit:SplitPublicationUnit={...structuredClone(published),...(retraction?.removed.length?{viewModel:structuredClone(view)}:{}),...corrected,...(usTitle?{title:usTitle.titleAfter,viewModel:structuredClone(view)}:{}),render,contentFingerprint:createHash('sha256').update(render.html).digest('hex'),publicationState:'PREVIEW_READY',publicPostUrl:null,draftPostId:null};
const verification=buildProductionVerification({schemaVersion:'1.0',session:{state:'COMPLETED',observedDate:unit.observedDate,completedAt:at},unit},'internal',audit.entries??[],at,cross,date,originalVerifiedAt!);
const writes=[writeFile(join(root,'live-unit.json'),JSON.stringify(unit,null,2)+'\n','utf8'),writeFile(join(root,'live-source-audit.json'),auditText!,'utf8'),writeFile(join(root,'verification.json'),JSON.stringify(verification,null,2)+'\n','utf8')];
if(crossText)writes.push(writeFile(join(root,'cross-verification.json'),crossText,'utf8'));
await Promise.all(writes);
const result={mode:'RERENDER_PUBLISHED',date,observedDate:unit.observedDate,category,state:verification.verification==='VERIFIED'?'LIVE_READY':'HOLD',reasonCode:verification.verification==='VERIFIED'?null:verification.unresolvedConflicts.join('; '),verification:verification.verification,sourceRun:last!.attemptId,sourceCommit:commit,previousFingerprint:last!.fingerprint,fingerprint:'sha256:'+unit.contentFingerprint,...(correction?{correction:{titleBefore:correction.titleBefore,titleAfter:correction.titleAfter,changes:correction.changes}}:{}),...(retraction?.removed.length?{retractedQuotes:retraction.removed}:{}),...(usTitle?{correction:{titleBefore:usTitle.titleBefore,titleAfter:usTitle.titleAfter}}:{}),publishCallCount:0};
await writeFile(join(root,'live-collection.json'),JSON.stringify(result,null,2)+'\n','utf8');console.log(JSON.stringify(result));
if(result.state!=='LIVE_READY')process.exit(1);
