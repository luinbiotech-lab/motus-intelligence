/**
 * Features whose body is built at run time (post.json `builder`). Each builder fetches its own data in the run and
 * returns HOLD with reasons when anything it needs is missing; the CLI then publishes nothing.
 */
import {collectAnnualScorecard,renderAnnualScorecard,SCORECARD_2026,type ScorecardAudit,type ScorecardDeps} from './annual-scorecard.js';
import type {FeaturePost} from './feature-post.js';

export type FeatureBuildResult={state:'READY';html:string;summary:Record<string,unknown>;audit:ScorecardAudit[]}|{state:'HOLD';reasons:string[];audit:ScorecardAudit[]};
export const FEATURE_BUILDERS=['annual-scorecard-2026'] as const;

export async function buildFeatureHtml(post:FeaturePost,at:string,deps:ScorecardDeps={}):Promise<FeatureBuildResult> {
  if(post.builder==='annual-scorecard-2026'){
    if(post.slug!==SCORECARD_2026.slug)return {state:'HOLD',reasons:['BUILDER_SLUG_MISMATCH'],audit:[]};
    const result=await collectAnnualScorecard(at,SCORECARD_2026,deps);
    if(result.state==='HOLD')return result;
    const {data}=result;
    return {state:'READY',html:renderAnnualScorecard(data,post.title),audit:data.audit,summary:{koreaFinalDate:data.koreaFinalDate,usSessionDate:data.usSessionDate,rows:data.rows.map(row=>({key:row.key,base:row.base,latest:row.latest,changePct:Number(row.changePct.toFixed(4)),baseSource:row.baseSource,latestSource:row.latestSource,...(row.baseCheck?{baseCheck:row.baseCheck}:{}),...(row.latestCheck?{latestCheck:row.latestCheck}:{})}))}};
  }
  return {state:'HOLD',reasons:['UNKNOWN_BUILDER:'+String(post.builder)],audit:[]};
}
