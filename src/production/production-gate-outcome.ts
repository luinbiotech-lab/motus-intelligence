export type ProductionGateDisposition='PUBLISHED'|'EXISTING_SESSION_POST'|'NO_SESSION'|'FAILED';
export interface ProductionGateAssessment {disposition:ProductionGateDisposition;ok:boolean;message:string;url:string|null}
const SAME_SESSION_REASONS=new Set(['ALREADY_PUBLISHED_SAME_SESSION','ALREADY_PUBLISHED_IN_PERSISTED_LEDGER']);
/** 12/12 (Clark audit, run 48921694011): GitHub delivered Friday's 18:40 KST Korea backup at Saturday 11:51 KST; the
 * operation date was a non-trading day, so there was no article to publish. A slot with no market session is not a
 * failed publication — but only when nothing was attempted. */
// KOREA_MORNING_EDITION_RETIRED is deliberately NOT here (review 0b62366): on a trading day it reaches auto-publish.json
// only when the slot has no evening-edition article, so its red is the alarm for a missed evening edition.
const NO_SESSION_REASONS=new Set(['KOREA_OPERATION_DATE_HOLIDAY']);
/** GitHub job success does not imply a new article. A duplicate skip is success only
 * when a concrete previously published public Blogger URL and post ID are present. */
export function assessProductionGateOutcome(outcome:Record<string,unknown>):ProductionGateAssessment {
 const url=typeof outcome.publicPostUrl==='string'?outcome.publicPostUrl:null;
 const validUrl=!!url&&/^https:\/\/motusnova\.blogspot\.com\/20\d\d\/\d\d\/[a-zA-Z0-9_-]+\.html(?:\?.*)?$/.test(url);
 const postId=typeof outcome.postId==='string'?outcome.postId:typeof outcome.draftPostId==='string'?outcome.draftPostId:null;
 const validPostId=!!postId&&/^\d+$/.test(postId);
 if(outcome.state==='PUBLISHED'){
  if(!validUrl||!validPostId)return {disposition:'FAILED',ok:false,message:'New publication lacks verified public URL or post ID',url:null};
  return {disposition:'PUBLISHED',ok:true,message:'New Blogger post published',url};
 }
 if(outcome.state==='SKIP'&&SAME_SESSION_REASONS.has(String(outcome.reasonCode))){
  const session=outcome.sessionDate;
  if(!validUrl||!validPostId||typeof session!=='string'||!/^20\d{2}-\d{2}-\d{2}$/.test(session))
   return {disposition:'FAILED',ok:false,message:'Existing-session SKIP lacks post ID, public URL or session date',url:null};
  return {disposition:'EXISTING_SESSION_POST',ok:true,message:'No new post: a Blogger article already exists for the market session '+session,url};
 }
 if(outcome.state==='SKIP'&&NO_SESSION_REASONS.has(String(outcome.reasonCode))&&!Number(outcome.publishCallCount??0)&&!Number(outcome.insertCallCount??0))
  return {disposition:'NO_SESSION',ok:true,message:'No article for this slot: '+String(outcome.reasonCode),url:null};
 return {disposition:'FAILED',ok:false,message:'Production publication not completed',url:null};
}
