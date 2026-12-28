import {createHash} from 'node:crypto';
import type {SplitPublicationUnit} from '../intelligence/split-daily-production.js';
import type {AIIntelligenceDailyViewModel} from '../intelligence/daily-masters.js';
import type {DailyCategory} from '../operations/daily-orchestrator.js';
import type {InternalSourceAuditEntry} from '../operations/internal-live-daily.js';
import type {KoreaCrossVerificationArtifact} from '../operations/korea-official.js';
import {validateLiveDailyPayload,type LiveDailyPayload} from '../operations/live-daily.js';
import {evaluateEditorialQuality,publisherConcentrationWarning} from './editorial-quality.js';
import {readerSourceUrl} from '../publishers/source-links.js';
import {expandSourceGroup,readerSourceLabel} from '../publishers/press-article.js';

export type LiveSourceMode='internal'|'http'|'snapshot';
export interface ProductionVerificationArtifact {
 schemaVersion:'1.1';category:DailyCategory;operationDate:string;observedDate:string;sourceMode:LiveSourceMode;
 verification:'VERIFIED'|'REVIEW_REQUIRED'|'FAILED';unresolvedConflicts:string[];
 provenancePass:boolean;sourceDiversityPass:boolean;sourceLinksPass:boolean;mobilePass:boolean;editorialQualityPass:boolean;leakagePass:boolean;
 duplicateCheck:'PENDING_REMOTE';duplicateUncertainty:boolean;articleFingerprint:string;
 commerceEnabled:false;verifiedAt:string;expiresAt:string;sourceAuditIds:string[];sourceAuditFingerprint:string;crossVerificationFingerprint:string|null;crossVerification:KoreaCrossVerificationArtifact|null;
 editorialWarnings?:string[];
}
/** Sources that can corroborate the article's core claims; supplementary context is excluded. */
export function coreEvidenceSources<T extends {url:string;role?:'SUPPLEMENTARY'}>(sources:readonly T[]):T[]{return sources.filter(source=>source.role!=='SUPPLEMENTARY')}
export function buildProductionVerification(payload:LiveDailyPayload,sourceMode:LiveSourceMode,audit:InternalSourceAuditEntry[],verifiedAt:string,crossVerification:KoreaCrossVerificationArtifact|null=null,operationDate=payload.unit.observedDate,
  /** Freshness is judged at this time. An owner-requested re-render of a published post passes the publishing run's verification time. */
  freshnessAt=verifiedAt):ProductionVerificationArtifact {
 const unit=payload.unit,reasons=validateLiveDailyPayload(unit.category,payload,freshnessAt),urls=unit.viewModel.sources.map(source=>source.url),passed=new Set(audit.filter(item=>item.status==='PASS').map(item=>canonical(item.url))),html=unit.render.html;
 const coreSources=coreEvidenceSources(unit.viewModel.sources),sourceDomains=new Set(coreSources.map(source=>providerDomain(source.url))),sourceDiversityPass=sourceDomains.size>=2;
 const provenancePass=sourceMode!=='snapshot'&&urls.length>0&&urls.every(url=>passed.has(canonical(url)))&&sourceDiversityPass;
 // 12/27 Korea template variation: a grouped line ('네이버페이 증권: 코스피 일별 시세, 투자자 수급') names each of its labels.
 const plainSources=new Set([...html.matchAll(/<li\b[^>]*data-source-plain="1"[^>]*>([^<]*)<\/li>/gi)].flatMap(match=>{const text=decodeText(match[1]!);return [text,...(/data-source-group="1"/.test(match[0])?expandSourceGroup(text)??[]:[])]}));
 const renderedLinks=new Set([...html.matchAll(/<a\b[^>]*href=["'](https?:\/\/[^"']+)["']/gi)].map(match=>canonical(decode(match[1]!)))),sourceLinksPass=urls.length>0&&unit.viewModel.sources.every(source=>sourceShown(source,renderedLinks,plainSources))&&sourceLinked(unit.viewModel.sources,renderedLinks);
 const mobilePass=/max-width\s*:\s*100%/i.test(html)&&/(overflow-x\s*:\s*hidden|word-break\s*:\s*keep-all)/i.test(html);
 const quality=evaluateEditorialQuality(unit.title,html),editorialQualityPass=quality.pass;
 const concentration=unit.category==='AI_INTELLIGENCE'?publisherConcentrationWarning(coreSources.map(item=>item.publisher).filter((value):value is string=>Boolean(value)),(unit.viewModel as AIIntelligenceDailyViewModel).issues.length===1):null,editorialWarnings=[...quality.notes,...(concentration?[concentration]:[])];
 const leakagePass=!/(eventId|themeId|companyId|publicationId|verificationStatus|confidenceScore|claimId|reportId|fixture|placeholder)/i.test(html);
 if(unit.category==='KOREA_MARKET'&&crossVerification?.verification!=='VERIFIED')reasons.push('Korea official cross-verification failed');if(!sourceDiversityPass)reasons.push('independent source diversity failed');if(!provenancePass)reasons.push('production provenance audit failed');if(!sourceLinksPass)reasons.push('public source links failed');if(!mobilePass)reasons.push('mobile validation failed');if(!editorialQualityPass)reasons.push(...quality.reasons.map(reason=>'editorial quality: '+reason));if(concentration?.includes('requires editorial review'))reasons.push('editorial quality: publisher concentration requires editorial review');if(!leakagePass)reasons.push('public leakage validation failed');
 const unresolvedConflicts=[...new Set(reasons)],verification=unresolvedConflicts.length?'REVIEW_REQUIRED':'VERIFIED';
 const sourceAuditIds=audit.filter(item=>item.status==='PASS').map(item=>item.sourceId).sort();
 return {schemaVersion:'1.1',category:unit.category,operationDate,observedDate:unit.observedDate,sourceMode,verification,unresolvedConflicts,provenancePass,sourceDiversityPass,sourceLinksPass,mobilePass,editorialQualityPass,leakagePass,duplicateCheck:'PENDING_REMOTE',duplicateUncertainty:true,articleFingerprint:'sha256:'+createHash('sha256').update(html).digest('hex'),commerceEnabled:false,verifiedAt,expiresAt:new Date(Date.parse(verifiedAt)+90*60*1000).toISOString(),sourceAuditIds,sourceAuditFingerprint:fingerprint(audit),crossVerificationFingerprint:crossVerification?fingerprint(crossVerification):null,crossVerification,...(editorialWarnings.length?{editorialWarnings}:{})};
}
export function candidateFromVerification(unit:SplitPublicationUnit,artifact:ProductionVerificationArtifact,at=artifact.verifiedAt){const mismatch=artifact.schemaVersion!=='1.1'||artifact.sourceMode!=='internal'||artifact.category!==unit.category||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(artifact.operationDate)||artifact.observedDate!==unit.observedDate||artifact.articleFingerprint!=='sha256:'+unit.contentFingerprint||!artifact.sourceAuditFingerprint||Date.parse(at)>Date.parse(artifact.expiresAt);return {unit,operationDate:artifact.operationDate,verification:mismatch?'FAILED' as const:artifact.verification,unresolvedConflicts:mismatch?[...artifact.unresolvedConflicts,'verification artifact is stale, non-internal, or context/fingerprint mismatched']:artifact.unresolvedConflicts,duplicateUncertainty:artifact.duplicateUncertainty||artifact.duplicateCheck==='PENDING_REMOTE',provenancePass:artifact.provenancePass,sourceLinksPass:artifact.sourceLinksPass,publicationFingerprint:artifact.articleFingerprint,commerceEnabled:false as const}}
// One company is one source. 'blog.google' and 'deepmind.google' are both Google's own channels (as are google.com and
// googleblog.com), so they cannot satisfy the two-source rule by themselves (12/28).
export function providerDomain(value:string){try{const host=new URL(value).hostname.toLowerCase();if(/(?:^|\.)(?:google|google\.com|googleblog\.com|blog\.google)$/.test(host)||host.endsWith('.google'))return 'google';return host.split('.').slice(-2).join('.')}catch{return ''}}
function canonical(value:string){try{const url=new URL(value);url.hash='';if(url.pathname.length>1)url.pathname=url.pathname.replace(/\/+$/,'');return url.toString()}catch{return value}}
function decode(value:string){return value.replaceAll('&amp;','&').replaceAll('&#39;',"'").replaceAll('&quot;','"')}
function fingerprint(value:unknown){return 'sha256:'+createHash('sha256').update(JSON.stringify(value)).digest('hex')}
const decodeText=(value:string)=>value.replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&amp;/g,'&');
/**
 * #196 (12/24): a source passes when the article links it, links its reader page (readerSourceUrl), or, for a raw data
 * endpoint with no reader page, prints its attribution as a plain-text entry of the source list.
 */
/** #196 (12/26 review): plain-text entries never stand alone; when any source has a linkable page, at least one source must be linked. */
function sourceLinked(sources:{url:string;label:string}[],links:Set<string>):boolean{
  const linkable=sources.filter(source=>/^https?:\/\//.test(source.url));
  if(!linkable.length)return true;
  return linkable.some(source=>links.has(canonical(source.url))||(readerSourceUrl(source.url)!==null&&links.has(canonical(readerSourceUrl(source.url)!))));
}
function sourceShown(source:{url:string;label:string},links:Set<string>,plain:Set<string>):boolean{
  if(links.has(canonical(source.url)))return true;
  const reader=readerSourceUrl(source.url);
  if(reader!==null&&links.has(canonical(reader)))return true;
  // #196 link budget (12/26): a source outside the anchor budget, or a second source of an already linked domain, is
  // listed by name as plain text; the name must still be on the page.
  return plain.has(readerSourceLabel(source.label))||plain.has(source.label);
}
