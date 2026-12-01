/** Helpers for the daily traffic analysis input (owner request 2026-11-04). */
export interface ContentFeatures {textLength:number;imageCount:number;chartCount:number;headingCount:number;tableCount:number;linkCount:number}
/**
 * Section headings. Naver SmartEditor bodies have no <h2>-<h4>: writers mark sections with quotation components or
 * large-font paragraphs (MOT-037, read-only probe of five 11/7 competitor posts: se-quotation 0-6, se-fs-fs24 0-7,
 * <h1-4> only in the page chrome). Those are counted for SmartEditor bodies; other HTML counts h1-h4/role=heading.
 */
export function headingCount(html:string):number {
  if(!/se-component\b/.test(html))return (html.match(/<h[1-4]\b|role="heading"/gi)??[]).length;
  const quotations=(html.match(/se-component se-quotation\b/g)??[]).length;
  const largeParagraphs=html.split(/se-text-paragraph\b/).slice(1).filter(part=>/se-fs-fs(?:2[4-9]|[3-9]\d)\b/.test(part.split(/<\/p>/)[0]??'')).length;
  return quotations+largeParagraphs;
}

/** Plain features of an article body (HTML). */
export function contentFeatures(html:string):ContentFeatures {
  const text=html.replace(/<(script|style)[\s\S]*?<\/\1>/gi,' ').replace(/<[^>]+>/g,' ').replace(/&[a-z#0-9]+;/gi,' ').replace(/\s+/g,' ').trim();
  return {textLength:text.length,imageCount:(html.match(/<img\b/gi)??[]).length,chartCount:(html.match(/<svg\b/gi)??[]).length,headingCount:headingCount(html),tableCount:(html.match(/<table\b/gi)??[]).length,linkCount:(html.match(/<a\s[^>]*href=/gi)??[]).length};
}
/** Search keywords for an article: the category's market phrase and the headline's first words without figures. */
export function articleKeywords(title:string,labels:string[]):string[] {
  // Weekly outlook (owner 2026-11-16, MOT-051): the title's first words are not a search phrase; use the phrases people type.
  if(labels.some(label=>/주간/.test(label)))return ['주간 증시 전망','이번주 증시 전망'];
  const base=labels.some(label=>/국내증시/.test(label))?'코스피 마감':labels.some(label=>/미국증시/.test(label))?'뉴욕증시 마감':labels.some(label=>/AI/.test(label))?'AI 뉴스':labels.some(label=>/주간/.test(label))?'주간 증시 전망':null;
  const head=(title.split(/…|\.\.\.|,|·/)[0]??'').replace(/\[[^\]]*\]/g,' ').replace(/[\d.,]+%?|[▲▼+\-−%()]/g,' ').split(/\s+/).filter(word=>word.length>=2&&!/^(급락해|급등해|상승해|하락해|마감|기록)$/.test(word)).slice(0,3).join(' ').trim();
  return [...new Set([base,head].filter((item):item is string=>Boolean(item&&item.length>=2)))];
}


/**
 * MO-37 (11/26): the collector runs on a GitHub runner; Google sometimes answers its fetches with the bot-check page
 * (302 → www.google.com/sorry/… → 429). That is a block on the collector, not what Googlebot sees, so such a chain is
 * RATE_LIMITED (not measured) and must be left out of every redirect-chain and canonical judgement.
 */
export type ChainHop={status:number;location:string|null};
export type ChainMeasurement='MEASURED'|'RATE_LIMITED';
export function isGoogleBotCheck(location:string|null,base?:string):boolean {
  if(!location)return false;
  try{const url=new URL(location,base);return /(^|\.)google\.[a-z.]+$/i.test(url.hostname)&&/^\/sorry(\/|$)/i.test(url.pathname)}catch{return false}
}
export function chainMeasurement(hops:readonly ChainHop[],start?:string):{measurement:ChainMeasurement;reason?:string} {
  let current=start;
  for(const hop of hops){
    if(isGoogleBotCheck(hop.location,current))return {measurement:'RATE_LIMITED',reason:'GOOGLE_SORRY_REDIRECT'};
    if(current&&isGoogleBotCheck(current))return {measurement:'RATE_LIMITED',reason:'GOOGLE_SORRY_REDIRECT'};
    if(hop.status===429)return {measurement:'RATE_LIMITED',reason:'HTTP_429'};
    if(hop.location){try{current=new URL(hop.location,current).href}catch{/* keep */}}
  }
  return {measurement:'MEASURED'};
}
/** Counts per measurement, so the report can say "14건 중 n건 측정 안 됨" without reading every chain. */
export function chainSummary(chains:ReadonlyArray<{measurement?:ChainMeasurement;error?:string}>):{total:number;measured:number;rateLimited:number;errors:number} {
  return {total:chains.length,measured:chains.filter(chain=>chain.measurement==='MEASURED').length,rateLimited:chains.filter(chain=>chain.measurement==='RATE_LIMITED').length,errors:chains.filter(chain=>chain.error!==undefined).length};
}
