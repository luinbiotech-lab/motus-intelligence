/**
 * Report-mode publish quality check on the daily publish path (Clark order #196 follow-up, 2026-12-26).
 * scripts/publish-quality-check.mjs (#355) measures links (≤10) and similarity to the latest 10 posts of the same
 * label (≤0.30). Here it runs in report mode only: the result is written as quality-check.json next to the run's
 * auto-publish.json and never changes, delays past the feed timeout, or blocks the publication. Any error (feed,
 * import, write) is recorded, not thrown.
 */
import {writeFile} from 'node:fs/promises';

export interface QualityCheckResult {state:string;mode:string;links:number;internalLinks:number;maxSimilarity:number|null;compared:number;problems:string[];[key:string]:unknown}
interface QualityModule {
  check(input:{html:string;others:Array<{url:string;title?:string;html:string}>;mode?:'report'|'enforce';selfUrl?:string|null}):QualityCheckResult;
  latestOfLabel(label:string,options?:{fetch?:typeof fetch;limit?:number}):Promise<Array<{url:string;title:string;html:string}>>;
}
/** The #355 script, loaded from the repository's scripts/ folder (dist/src/production → ../../../scripts). */
export async function loadQualityCheck():Promise<QualityModule> {
  return await import(new URL('../../../scripts/publish-quality-check.mjs',import.meta.url).href) as QualityModule;
}
export async function writeQualityReport(input:{html:string;label:string;outPath:string;fetch?:typeof fetch;selfUrl?:string|null}):Promise<QualityCheckResult|{state:'ERROR';mode:'report';label:string;error:string}> {
  let result:QualityCheckResult|{state:'ERROR';mode:'report';label:string;error:string};
  try{
    const module=await loadQualityCheck();
    let others:Array<{url:string;title:string;html:string}>=[],feedError:string|null=null;
    try{others=await module.latestOfLabel(input.label,input.fetch?{fetch:input.fetch}:{});if(!others.length)feedError='FEED_EMPTY'}catch(error){feedError=(error as {code?:string;name?:string}).code??(error as Error).name??'FEED_ERROR'}
    result={...module.check({html:input.html,others,mode:'report',selfUrl:input.selfUrl??null}),label:input.label,...(feedError?{feedError}:{})};
  }catch(error){result={state:'ERROR',mode:'report',label:input.label,error:error instanceof Error?error.message:String(error)}}
  try{await writeFile(input.outPath,JSON.stringify(result,null,1)+'\n','utf8')}catch{/* report only: a write failure never blocks publishing */}
  return result;
}
