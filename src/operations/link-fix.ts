/**
 * Link-only fix for already published posts (#196 follow-up, 2026-12-24). Run by src/operations/link-fix-run.ts.
 *
 * #315 stopped new articles from linking raw data endpoints (Yahoo chart/spark/trending JSON, Naver stock API,
 * FRED CSV, Treasury XML). The 61 posts published before the press layout (editorial-article-4q, 11/05–12/07)
 * cannot be re-rendered: the current renderer rebuilds them in the new layout (Korean text −45–60%, hero images
 * dropped). This transform edits only the raw-endpoint anchors of the live body and leaves every other byte as is:
 *  - a raw anchor whose series has a reader page (readerSourceUrl) keeps its tag; only the href value changes;
 *  - a raw anchor with no reader page that is the whole content of a source <li> becomes the #315 plain-text entry
 *    (<li data-source-plain="1" …>label</li>);
 *  - a raw anchor with no reader page anywhere else becomes <span data-source-plain="1">label</span>.
 * It refuses (ok:false) when the body is not one <article>, anchors are unbalanced or nested, an href is not a
 * plain double-quoted attribute, a raw anchor holds markup, a KNOWN raw endpoint (Yahoo query1/2, Naver stock API,
 * FRED fredgraph.csv, Treasury xml/csv) appears outside an <a> tag (text, HTML comments, attributes of other tags),
 * or any of the post-checks (visible text, Hangul count, images, raw links left) fails.
 * Not checked outside hrefs: other attributes of <a> tags themselves (e.g. data-* on an anchor) and generic
 * .json/.csv/.xml URLs, which readerSourceUrl treats as raw only when they are linked. Neither occurs in the 61 posts.
 * Running it on its own output changes nothing.
 */
import {readerSourceUrl} from '../publishers/source-links.js';

export interface LinkFixEdit {start:number;end:number;before:string;after:string;kind:'href'|'plain-li'|'plain-inline';from:string;to:string|null}
export type LinkFixResult=
  |{ok:true;html:string;changed:boolean;edits:LinkFixEdit[];rawBefore:number;rawAfter:number;mapped:number;plain:number;hangul:number;images:number}
  |{ok:false;reason:string};

const ANCHOR=/<a\b([^>]*)>((?:(?!<a\b|<\/a>)[\s\S])*)<\/a>/gi;
const RAW_HOST=/query[12]\.finance\.yahoo\.com|api\.stock\.naver\.com|m\.stock\.naver\.com\/api\/|fred\.stlouisfed\.org\/graph\/fredgraph\.csv|home\.treasury\.gov\/[^"'\s<]*\/(?:pages\/xml|daily-treasury-rates\.csv)/i;
const decodeAttr=(value:string)=>value.replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&');
const encodeAttr=(value:string)=>value.replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;');

/** A URL is raw when the #315 mapping would not link it as is. */
export const isRawSourceUrl=(url:string)=>readerSourceUrl(url)!==url;
export const hangulCount=(html:string)=>(html.replace(/<[^>]*>/g,'').match(/[\uAC00-\uD7A3]/g)??[]).length;
export const imageSources=(html:string)=>[...html.matchAll(/<img\b[^>]*>/gi)].map(match=>match[0]);
/** Visible text: tags removed, the few entities the renderer writes decoded, whitespace collapsed. */
export const visibleText=(html:string)=>decodeAttr(html.replace(/<[^>]*>/g,'')).replace(/\s+/g,' ').trim();
export function rawLinkCount(html:string):number{
  let count=0;for(const match of html.matchAll(/<a\b[^>]*\bhref="([^"]*)"/gi))if(isRawSourceUrl(decodeAttr(match[1]!)))count++;return count;
}

export function replaceRawSourceLinks(html:string):LinkFixResult{
  const body=html.trim();
  if(body!==html)return {ok:false,reason:'leading or trailing whitespace around <article> (unexpected storage form)'};
  if(!/^<article\b[^>]*>[\s\S]*<\/article>$/i.test(body)||(body.match(/<article\b/gi)??[]).length!==1)return {ok:false,reason:'body is not a single <article>'};
  const opens=(body.match(/<a\b/gi)??[]).length,closes=(body.match(/<\/a>/gi)??[]).length;
  if(opens!==closes)return {ok:false,reason:`unbalanced anchors (${opens} open, ${closes} close)`};
  const anchors=[...body.matchAll(ANCHOR)];
  if(anchors.length!==opens)return {ok:false,reason:'nested or unparsable anchors'};
  // A known raw endpoint outside any <a> tag (text, comments, other tags' attributes such as img src or data-*) would
  // survive the fix; refuse instead of half-fixing. Attributes of <a> tags are removed with the tag before this test.
  if(RAW_HOST.test(body.replace(/<a\b[^>]*>/gi,'')))return {ok:false,reason:'raw endpoint outside an anchor href'};
  const edits:LinkFixEdit[]=[];let rawBefore=0;
  for(const match of anchors){
    const tag=match[0],attrs=match[1]!,inner=match[2]!,start=match.index!;
    const hrefs=[...attrs.matchAll(/\shref\s*=\s*(["']?)([^"'\s>]*)\1/gi)];
    if(hrefs.length===0)continue;
    if(hrefs.length>1)return {ok:false,reason:`anchor at ${start} has ${hrefs.length} href attributes`};
    const quoted=attrs.match(/\shref="([^"]*)"/);
    const raw=hrefs[0]![2]!;
    if(!quoted){if(isRawSourceUrl(decodeAttr(raw)))return {ok:false,reason:`raw anchor at ${start} has an unquoted or single-quoted href`};continue}
    const from=decodeAttr(quoted[1]!),to=readerSourceUrl(from);
    if(to===from)continue;
    rawBefore++;
    if(/[<>]/.test(inner))return {ok:false,reason:`raw anchor at ${start} holds markup`};
    if(to!==null){
      const at=start+'<a'.length+attrs.indexOf(quoted[0])+' href="'.length,old=quoted[1]!,next=encodeAttr(to);
      edits.push({start:at,end:at+old.length,before:old,after:next,kind:'href',from,to});
      continue;
    }
    const li=body.slice(0,start).match(/<li\b([^>]*)>$/i),closesLi=body.startsWith('</li>',start+tag.length);
    if(li&&closesLi){
      if(/data-source-plain/i.test(li[1]!))return {ok:false,reason:`source item at ${start} is already marked plain but still links`};
      const liStart=start-li[0].length,end=start+tag.length+'</li>'.length;
      edits.push({start:liStart,end,before:body.slice(liStart,end),after:`<li data-source-plain="1"${li[1]}>${inner}</li>`,kind:'plain-li',from,to:null});
    }else{
      edits.push({start,end:start+tag.length,before:tag,after:`<span data-source-plain="1">${inner}</span>`,kind:'plain-inline',from,to:null});
    }
  }
  let out='',cursor=0;
  for(const edit of edits){if(edit.start<cursor)return {ok:false,reason:'overlapping edits'};out+=body.slice(cursor,edit.start)+edit.after;cursor=edit.end}
  out+=body.slice(cursor);
  const hangul=hangulCount(body),images=imageSources(body);
  if(visibleText(out)!==visibleText(body))return {ok:false,reason:'visible text would change'};
  if(hangulCount(out)!==hangul)return {ok:false,reason:'Hangul count would change'};
  const after=imageSources(out);if(after.length!==images.length||after.some((img,i)=>img!==images[i]))return {ok:false,reason:'images would change'};
  const rawAfter=rawLinkCount(out);if(rawAfter!==0)return {ok:false,reason:`${rawAfter} raw link(s) left after the fix`};
  return {ok:true,html:out,changed:edits.length>0,edits,rawBefore,rawAfter,mapped:edits.filter(edit=>edit.kind==='href').length,plain:edits.filter(edit=>edit.kind!=='href').length,hangul,images:images.length};
}

/**
 * Independent check that only link bytes differ: undo every edit on the output and compare with the input, and
 * require each replaced segment to be an href value, or a source <li>/<a> wrapper whose text is unchanged.
 */
export function onlyLinkBytesChanged(before:string,result:Extract<LinkFixResult,{ok:true}>):string|null{
  let rebuilt='',cursor=0,shift=0;
  for(const edit of result.edits){
    const outStart=edit.start+shift;
    if(result.html.slice(outStart,outStart+edit.after.length)!==edit.after)return `edit at ${edit.start} not found in the output`;
    rebuilt+=result.html.slice(cursor,outStart)+edit.before;cursor=outStart+edit.after.length;shift+=edit.after.length-edit.before.length;
    if(edit.kind==='href'&&!/^[^"<>]*$/.test(edit.before+edit.after))return `href edit at ${edit.start} touches more than an attribute value`;
    if(edit.kind==='plain-li'&&!/^<li\b[^>]*><a\b[^>]*>[^<>]*<\/a><\/li>$/i.test(edit.before))return `plain edit at ${edit.start} is not a single-link source item`;
    if(edit.kind==='plain-inline'&&!/^<a\b[^>]*>[^<>]*<\/a>$/i.test(edit.before))return `inline edit at ${edit.start} is not a text-only anchor`;
    if(edit.kind!=='href'&&visibleText(edit.before)!==visibleText(edit.after))return `edit at ${edit.start} changes its text`;
  }
  rebuilt+=result.html.slice(cursor);
  return rebuilt===before.trim()?null:'undoing the edits does not give back the original';
}
