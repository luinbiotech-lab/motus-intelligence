/**
 * AI rewrite trial (12/27, coordinator 12/26 22:22-22:23 KST, verification room PASS 12/26 13:31Z): one week of AI
 * posts whose body paragraphs are rewritten from the same facts before publication.
 *
 *   draft  --date D --category ai              writes polish-draft.json (body paragraph index + plain text, fingerprint)
 *   apply  --date D --category ai --polished F  puts the rewritten text into the same <p> elements only, runs
 *                                               scripts/polish-guard.mjs --facts on the whole article, rebuilds the
 *                                               verification and writes it only when it is VERIFIED.
 *   result --date D --category ai --state S    records TIMEOUT / NO_DRAFT without touching the article.
 *
 * Anything else (missing file, other fingerprint, guard FAIL, verification not VERIFIED) leaves the original article
 * untouched, so the publish step publishes the original. Every outcome is written to polish-result.json.
 */
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync,mkdtempSync,writeFileSync} from 'node:fs';
import {readFile,rename,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import type {SplitPublicationUnit} from './intelligence/split-daily-production.js';
import {buildProductionVerification} from './production/verification-artifact.js';
import type {InternalSourceAuditEntry} from './operations/internal-live-daily.js';

/** Body paragraphs of the press layout (lead included): 17px text, plain content without inline tags. */
const BODY=/<p((?: data-section="editorial-lead")? style="font-size:17px;line-height:1\.85[^"]*")>([^<>]*)<\/p>/g;
const decode=(text:string)=>text.replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&amp;/g,'&');
const encode=(text:string)=>text.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
export interface PolishParagraph {index:number;text:string}
export function bodyParagraphs(html:string):PolishParagraph[] {return [...html.matchAll(BODY)].map((match,index)=>({index,text:decode(match[2]!)}))}
/** Replaces the text of the indexed body paragraphs; tags, attributes, tables and links stay byte-identical. */
export function applyParagraphs(html:string,replacements:Record<string,string>):{html:string;changed:number[]} {
  const count=bodyParagraphs(html).length;
  for(const [key,value] of Object.entries(replacements)){
    const index=Number(key);
    if(!Number.isInteger(index)||index<0||index>=count)throw new Error(`paragraph ${key} does not exist`);
    if(typeof value!=='string'||!value.trim())throw new Error(`paragraph ${key} is empty`);
    if(/[<>]/.test(value))throw new Error(`paragraph ${key} contains markup`);
    if(value.length>2000)throw new Error(`paragraph ${key} is too long`);
  }
  const changed:number[]=[];let at=-1;
  const out=html.replace(BODY,(whole,attrs:string,inner:string)=>{at++;const next=replacements[String(at)];if(next===undefined)return whole;const text=encode(next.trim());if(text===inner)return whole;changed.push(at);return `<p${attrs}>${text}</p>`});
  return {html:out,changed};
}
export const sha256=(text:string)=>createHash('sha256').update(text).digest('hex');

const args=process.argv.slice(2),command=args[0],value=(flag:string)=>{const index=args.indexOf(flag);return index>=0?args[index+1]:undefined};
if(command&&['draft','apply','result'].includes(command)){
  const date=value('--date')??'',name=value('--category')??'';
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||name!=='ai')throw new Error('--date YYYY-MM-DD and --category ai required (trial: AI posts only)');
  const root=join(process.cwd(),'data','operations',date,name),unitPath=join(root,'live-unit.json'),started=value('--started')??null,at=new Date().toISOString();
  const minutes=started&&Number.isFinite(Date.parse(started))?Math.round((Date.parse(at)-Date.parse(started))/6000)/10:null;
  // Review 5116fa6: a later run of the same date must not erase an earlier run's outcome, so each run also keeps its own file.
  const runId=process.env.GITHUB_RUN_ID??null;
  const record=async(state:string,extra:Record<string,unknown>={})=>{const result={trial:'ai-rewrite-20261228',date,category:'AI_INTELLIGENCE',state,minutes,at,runId,...extra},text=JSON.stringify(result,null,2)+'\n';await writeFile(join(root,'polish-result.json'),text,'utf8');if(runId&&/^\d+$/.test(runId))await writeFile(join(root,`polish-result-${runId}.json`),text,'utf8');console.log(JSON.stringify(result));return result};
  const live=existsSync(join(root,'live-collection.json'))?JSON.parse(await readFile(join(root,'live-collection.json'),'utf8')) as {state?:string}:null;
  const unit=existsSync(unitPath)?JSON.parse(await readFile(unitPath,'utf8')) as SplitPublicationUnit:null;
  if(command==='result'){await record(value('--state')??'TIMEOUT',{reason:value('--reason')??null})}
  else if(live?.state!=='LIVE_READY'||!unit?.render?.html){await record('NOT_READY',{reason:`live state ${live?.state??'missing'}`})}
  else if(command==='draft'){
    const paragraphs=bodyParagraphs(unit.render.html);
    await writeFile(join(root,'polish-draft.json'),JSON.stringify({trial:'ai-rewrite-20261228',date,category:'AI_INTELLIGENCE',title:unit.title,fingerprint:'sha256:'+unit.contentFingerprint,rules:'POLISH-STEP.md; rewrite from the same facts, guard: node scripts/polish-guard.mjs before.html after.html --facts',paragraphs,html:unit.render.html},null,2)+'\n','utf8');
    console.log(JSON.stringify({draft:join(root,'polish-draft.json'),paragraphs:paragraphs.length}));
  } else {
    const file=value('--polished');
    if(!file||!existsSync(file))await record('NO_POLISHED');
    else{
      let polished:{fingerprint?:string;paragraphs?:Record<string,string>};
      try{polished=JSON.parse(await readFile(file,'utf8'))}catch(error){polished={};await record('INVALID',{reason:(error as Error).message});process.exit(0)}
      if(polished.fingerprint!=='sha256:'+unit.contentFingerprint)await record('STALE',{reason:'polished.json was written for another article version'});
      else{
        let next:{html:string;changed:number[]}|null=null;
        try{next=applyParagraphs(unit.render.html,polished.paragraphs??{})}catch(error){await record('INVALID',{reason:(error as Error).message})}
        if(next&&!next.changed.length)await record('UNCHANGED');
        else if(next){
          const dir=mkdtempSync(join(tmpdir(),'polish-'));writeFileSync(join(dir,'before.html'),unit.render.html);writeFileSync(join(dir,'after.html'),next.html);
          let guard:{verdict?:string;problems?:string[]}={};
          try{guard=JSON.parse(execFileSync('node',[join(process.cwd(),'scripts','polish-guard.mjs'),join(dir,'before.html'),join(dir,'after.html'),'--facts','--json'],{encoding:'utf8'}))}catch(error){const out=(error as {stdout?:string}).stdout;try{guard=JSON.parse(out??'')}catch{guard={verdict:'FAIL',problems:['guard did not run']}}}
          if(guard.verdict!=='PASS')await record('GUARD_FAIL',{changed:next.changed,guard});
          else{
            const audit=JSON.parse(await readFile(join(root,'live-source-audit.json'),'utf8')) as {entries?:InternalSourceAuditEntry[];sourceMode?:string};
            const original=JSON.parse(await readFile(join(root,'verification.json'),'utf8')) as {verifiedAt?:string;verification?:string};
            const render={...unit.render,html:next.html},candidate:SplitPublicationUnit={...unit,render,contentFingerprint:sha256(next.html)};
            // Freshness is judged at the original verification time: the facts are the ones collected by this run.
            const verification=buildProductionVerification({schemaVersion:'1.0',session:{state:'COMPLETED',observedDate:candidate.observedDate,completedAt:at},unit:candidate},'internal',audit.entries??[],at,null,date,original.verifiedAt??at);
            if(original.verification!=='VERIFIED'||verification.verification!=='VERIFIED')await record('VERIFY_FAIL',{changed:next.changed,guard,unresolved:verification.unresolvedConflicts});
            else{
              // Review 5116fa6: every file is written to a temporary name first and then renamed, so a failure while writing
              // leaves the original unit and verification together (a half-written pair would HOLD the original too).
              const planPath=join(root,'editorial-plan.json'),plan=existsSync(planPath)?JSON.parse(await readFile(planPath,'utf8')):null;if(plan)plan.articleFingerprint=verification.articleFingerprint;
              const files:[string,unknown][]=[[unitPath,candidate],[join(root,'verification.json'),verification],...(plan?[[planPath,plan] as [string,unknown]]:[])];
              await writeFile(join(root,'live-unit.before-polish.json'),JSON.stringify(unit,null,2)+'\n','utf8');
              for(const [path,data] of files)await writeFile(path+'.polish-tmp',JSON.stringify(data,null,2)+'\n','utf8');
              for(const [path] of files)await rename(path+'.polish-tmp',path);
              await record('APPLIED',{changed:next.changed,guard,previousFingerprint:'sha256:'+unit.contentFingerprint,fingerprint:'sha256:'+candidate.contentFingerprint});
            }
          }
        }
      }
    }
  }
}
