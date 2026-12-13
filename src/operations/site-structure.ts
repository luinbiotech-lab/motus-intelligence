/**
 * Site structure for indexing (2026-12-14, owner "색인 문제는 무조건 해결").
 * - Consolidation: the daily report posts (label '리포트') only repeat the three daily articles plus a PDF link; they are
 *   returned to draft (reversible) so the blog has fewer near-duplicate pages.
 * - Archive page: Blogger label pages live under /search/, which the default Blogger robots.txt disallows, so category
 *   "hubs" give Googlebot no path to older posts. One static page (/p/...) lists every live article by category and month.
 */
export const REPORT_LABEL='리포트';
export const ARCHIVE_MARKER='data-motus-archive="v1"';
export const ARCHIVE_TITLE='MOTUS 전체 기사 모음';
const CATEGORIES=['국내증시','미국증시','AI 인텔리전스','주간 증시'] as const;
export type LivePost={postId:string;title:string;url:string;labels:string[];publishedAt:string};

export function consolidationCandidates(posts:LivePost[]):LivePost[]{
  return posts.filter(post=>post.labels.includes(REPORT_LABEL));
}

const esc=(value:string)=>value.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const kst=(iso:string)=>{const t=Date.parse(iso);return Number.isFinite(t)?new Date(t+9*3600_000):null};

export function buildArchivePage(posts:LivePost[],generatedAt:string):{html:string;count:number}{
  const articles=posts.filter(post=>!post.labels.includes(REPORT_LABEL)).sort((a,b)=>(Date.parse(b.publishedAt)||0)-(Date.parse(a.publishedAt)||0)||a.url.localeCompare(b.url));
  const groups=new Map<string,LivePost[]>();
  for(const post of articles){const category=CATEGORIES.find(name=>post.labels.includes(name))??'기타';groups.set(category,[...(groups.get(category)??[]),post])}
  const order=[...CATEGORIES,'기타'].filter(name=>groups.has(name));
  const nav=order.map(name=>`<a href="#${encodeURIComponent(name)}">${esc(name)} (${groups.get(name)!.length})</a>`).join(' · ');
  const sections=order.map(name=>{
    const months=new Map<string,LivePost[]>();
    for(const post of groups.get(name)!){const d=kst(post.publishedAt),key=d?`${d.getUTCFullYear()}년 ${d.getUTCMonth()+1}월`:'날짜 미상';months.set(key,[...(months.get(key)??[]),post])}
    const body=[...months].map(([month,items])=>`<h3>${esc(month)}</h3>\n<ul>\n${items.map(post=>{const d=kst(post.publishedAt);return `<li><a href="${esc(post.url)}">${esc(post.title)}</a>${d?` <span style="color:#777">${d.getUTCMonth()+1}/${d.getUTCDate()}</span>`:''}</li>`}).join('\n')}\n</ul>`).join('\n');
    return `<h2 id="${esc(encodeURIComponent(name))}">${esc(name)}</h2>\n${body}`;
  }).join('\n');
  const updated=kst(generatedAt);
  const html=`<div ${ARCHIVE_MARKER}>\n<p>MOTUS가 발행한 국내·미국 증시 마감, AI 산업, 주간 전망 기사 ${articles.length}편을 분야와 월별로 모았습니다.${updated?` (${updated.getUTCFullYear()}년 ${updated.getUTCMonth()+1}월 ${updated.getUTCDate()}일 갱신)`:''}</p>\n<p>${nav}</p>\n${sections}\n</div>`;
  return {html,count:articles.length};
}

const normalizePostUrl=(value:string)=>{try{const url=new URL(value.replace(/&amp;/g,'&'));if(url.hostname!=='motusnova.blogspot.com')return null;return `https://motusnova.blogspot.com${url.pathname}`}catch{return null}};

/**
 * Removes links to posts that were returned to draft (internal 404s): the enclosing list item when the link sits in one
 * (editorial related list), otherwise the link element itself (press related list). Other content is untouched.
 */
export function removeLinksTo(html:string,targets:Iterable<string>):{html:string;removed:number}{
  const wanted=new Set([...targets].map(normalizePostUrl).filter((url):url is string=>Boolean(url)));
  if(!wanted.size)return {html,removed:0};
  const hit=(fragment:string)=>[...fragment.matchAll(/href\s*=\s*["']([^"']+)["']/gi)].some(match=>{const url=normalizePostUrl(match[1]!);return url!==null&&wanted.has(url)});
  let removed=0;
  let out=html.replace(/<li\b[^>]*>(?:(?!<li\b|<\/li>)[\s\S])*<\/li>/gi,item=>{if(!hit(item))return item;removed++;return ''});
  out=out.replace(/<a\b[^>]*>(?:(?!<a\b|<\/a>)[\s\S])*<\/a>/gi,link=>{if(!hit(link))return link;removed++;return ''});
  return {html:out,removed};
}
export function linksTo(html:string,targets:Iterable<string>):boolean{
  return removeLinksTo(html,targets).removed>0;
}
