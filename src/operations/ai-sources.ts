/**
 * Official AI source registry and evidence helpers (free, no LLM).
 *
 * Every candidate must come from an official publisher channel, link to that publisher's own domain,
 * carry a verifiable publication date, and contain enough first-party text to state facts. When an
 * article page refuses automated access (e.g. HTTP 403), the publisher's own RSS body is used as the
 * fallback evidence and recorded as such; such RSS-only items may support an issue but never lead it.
 */

/** Only OFFICIAL_PAGE (article body paragraphs) is lead-grade; every other basis is summary-grade. */
export type AIEvidenceBasis='OFFICIAL_PAGE'|'OFFICIAL_PAGE_SUMMARY'|'OFFICIAL_RSS_FULLTEXT'|'OFFICIAL_RSS_SUMMARY';

export interface OfficialAISource {
  id:string;publisher:string;url:string;domains:string[];
  /** true when the channel also publishes non-AI news and items must pass the AI relevance filter */
  aiFilter:boolean;
  kind:'rss'|'anthropic-index';
  /** true: an item is taken only when its headline announces something (isAnnouncementHeadline) */
  announcementsOnly?:boolean;
}

export const OFFICIAL_AI_SOURCES:OfficialAISource[]=[
  {id:'openai',publisher:'OpenAI',url:'https://openai.com/news/rss.xml',domains:['openai.com'],aiFilter:false,kind:'rss'},
  {id:'google-ai',publisher:'Google AI',url:'https://blog.google/technology/ai/rss/',domains:['blog.google'],aiFilter:false,kind:'rss'},
  {id:'google-deepmind',publisher:'Google DeepMind',url:'https://deepmind.google/blog/rss.xml',domains:['deepmind.google','blog.google'],aiFilter:false,kind:'rss'},
  {id:'nvidia',publisher:'NVIDIA',url:'https://blogs.nvidia.com/feed/',domains:['blogs.nvidia.com','nvidia.com'],aiFilter:false,kind:'rss'},
  {id:'nvidia-newsroom',publisher:'NVIDIA',url:'https://nvidianews.nvidia.com/releases.xml',domains:['nvidianews.nvidia.com','nvidia.com'],aiFilter:true,kind:'rss'},
  {id:'microsoft',publisher:'Microsoft',url:'https://blogs.microsoft.com/feed/',domains:['blogs.microsoft.com','microsoft.com'],aiFilter:true,kind:'rss'},
  {id:'microsoft-source',publisher:'Microsoft',url:'https://news.microsoft.com/source/feed/',domains:['news.microsoft.com','microsoft.com'],aiFilter:true,kind:'rss'},
  {id:'aws-news',publisher:'Amazon AWS',url:'https://aws.amazon.com/blogs/aws/feed/',domains:['aws.amazon.com'],aiFilter:true,kind:'rss'},
  {id:'aws-whats-new',publisher:'Amazon AWS',url:'https://aws.amazon.com/about-aws/whats-new/recent/feed/',domains:['aws.amazon.com'],aiFilter:true,kind:'rss'},
  {id:'meta',publisher:'Meta',url:'https://about.fb.com/news/feed/',domains:['about.fb.com'],aiFilter:true,kind:'rss'},
  {id:'anthropic',publisher:'Anthropic',url:'https://www.anthropic.com/news',domains:['anthropic.com'],aiFilter:false,kind:'anthropic-index'},
  // 12/28: with eight companies, 12/27 (SKIP) and 12/28 (HOLD) had fewer than two publishers with a new announcement.
  // These feeds were read that day; mistral.ai serves its RSS as text/plain. The two-provider rule is unchanged.
  // They also carry essays, surveys and engineering notes, so only headlines that announce something are taken.
  {id:'mistral',publisher:'Mistral AI',url:'https://mistral.ai/news/rss',domains:['mistral.ai'],aiFilter:false,kind:'rss',announcementsOnly:true},
  {id:'cloudflare',publisher:'Cloudflare',url:'https://blog.cloudflare.com/rss/',domains:['blog.cloudflare.com','cloudflare.com'],aiFilter:true,kind:'rss',announcementsOnly:true},
  {id:'salesforce',publisher:'Salesforce',url:'https://www.salesforce.com/news/feed/',domains:['salesforce.com'],aiFilter:true,kind:'rss',announcementsOnly:true},
];

export interface FeedItem {title:string;link:string;publishedAt:string;summary:string;fullText:string}

export function decodeText(value:string):string {
  return value.replace(/<!\[CDATA\[|\]\]>/g,'').replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,' ').replace(/<[^>]+>/g,' ')
    .replace(/&lt;/gi,'<').replace(/&gt;/gi,'>').replace(/&#(x[0-9a-f]+|[0-9]+);/gi,(entity,digits:string)=>{const code=digits[0]!.toLowerCase()==='x'?parseInt(digits.slice(1),16):Number(digits);return code>0&&code<=0x10ffff?String.fromCodePoint(code):entity})
    .replace(/<[^>]+>/g,' ').replace(/&nbsp;|&#160;/gi,' ').replace(/&apos;/gi,"'").replace(/&quot;/gi,'"').replace(/&amp;/gi,'&').replace(/\s+/g,' ').trim();
}

function tag(block:string,names:string[]):string {
  for(const name of names){const escaped=name.replace(':','\\:');const match=block.match(new RegExp(`<${escaped}\\b[^>]*>([\\s\\S]*?)<\\/${escaped}>`,'i'));if(match)return match[1]!}
  return '';
}

export function parseFeed(xml:string):FeedItem[] {
  return [...xml.matchAll(/<(item|entry)\b[\s\S]*?<\/\1>/gi)].map(match=>{
    const block=match[0],href=block.match(/<link\b[^>]*href=["']([^"']+)["']/i)?.[1]??decodeText(tag(block,['link']));
    return {title:decodeText(tag(block,['title'])),link:href.trim(),publishedAt:decodeText(tag(block,['pubDate','published','updated','dc:date'])),summary:decodeText(tag(block,['description','summary'])),fullText:decodeText(tag(block,['content:encoded','content']))};
  }).filter(item=>item.title&&/^https:\/\//.test(item.link));
}

/** Links from the Anthropic news index, excluding category/landing pages. */
export function parseAnthropicIndex(html:string):string[] {
  const category=new Set(['announcements','features','product','policy','research','company','events','press','customers']);
  const slugs=[...html.matchAll(/href=["'](?:https:\/\/www\.anthropic\.com)?\/news\/([a-z0-9][a-z0-9-]{2,})["']/gi)].map(match=>match[1]!.toLowerCase()).filter(slug=>!category.has(slug));
  return [...new Set(slugs)].map(slug=>`https://www.anthropic.com/news/${slug}`);
}

export function isOfficialLink(link:string,domains:string[]):boolean {
  try{const url=new URL(link);if(url.protocol!=='https:')return false;const host=url.hostname.toLowerCase();return domains.some(domain=>host===domain||host.endsWith('.'+domain))}catch{return false}
}

const AI_TERMS=/\b(?:ai|a\.i\.|artificial intelligence|machine learning|generative|genai|llms?|large language models?|foundation models?|frontier models?|agents?|agentic|copilot|gemini|gemma|claude|chatgpt|gpt-?\d|llama|bedrock|sagemaker|nova|inference|training|gpus?|accelerated computing|supercomput\w*|data cent(?:er|re)s?|ai factor(?:y|ies)|neural|deep learning|reasoning models?|multimodal)\b/i;
const NON_NEWS=/\b(?:how to|hands-on|step[- ]by[- ]step|tutorial|walkthrough|best practices|deep dive into|getting started|webinar|podcast|career advice|recipe|quiz)\b/i;

/**
 * 12/14 (Monday HOLD): 'AlphaFold Kinome: mapping the internal wiring of the cell' (DeepMind) and Google's Search Live
 * Gemini 4 post were dropped as NOT_AI_RELEVANT. A publisher whose every post is about its AI work counts as relevant,
 * DeepMind's own model names count as AI terms, and the article's own URL slug is read with the title.
 */
const AI_NATIVE_PUBLISHERS=new Set(['Google DeepMind','OpenAI','Anthropic','Mistral AI']);
const AI_MODEL_NAMES=/\b(?:alphafold|alphaevolve|alphageometry|alphaproteo|alphagenome|alphaearth|alphago|alphazero|alphadev|gemini|gemma|veo|imagen|genie|lyria|weathernext|graphcast)\b/i;
export function urlSlugWords(link:string):string {
  try{const last=new URL(link).pathname.split('/').filter(Boolean).at(-1)??'';return decodeURIComponent(last).replace(/\.[a-z]+$/i,'').replace(/[-_]+/g,' ')}catch{return ''}
}
export function isAIRelevant(title:string,text:string,context:{publisher?:string;link?:string}={}):boolean {
  if(context.publisher&&AI_NATIVE_PUBLISHERS.has(context.publisher))return true;
  const head=`${title} ${context.link?urlSlugWords(context.link):''}`;
  return AI_TERMS.test(head)||AI_MODEL_NAMES.test(head)||(text.match(new RegExp(AI_TERMS.source,'gi'))??[]).length>=3;
}
/** Mixed-topic channels (newsroom, corporate blog, product updates) must name AI in the headline itself. */
const AI_HEADLINE=/\b(?:agentforce|workers ai|le chat|ai|a\.i\.|artificial intelligence|machine learning|generative|genai|llms?|large language models?|foundation models?|frontier models?|ai agents?|agentic|copilot|gemini|gemma|claude|chatgpt|gpt-?\d|llama|bedrock|sagemaker|amazon nova|amazon q|trainium|inferentia|gpus?|supercomput\w*|ai factor(?:y|ies)|deep learning|reasoning models?|multimodal|blackwell|vera rubin|dgx|omniverse)\b/i;
/** Mixed-topic channels (newsroom, corporate blog, product updates) must name AI explicitly in the headline. */
export function isAIHeadline(title:string):boolean {return AI_HEADLINE.test(title)}
export function isNewsLike(title:string):boolean {return !NON_NEWS.test(title)}
const ESSAY_HEADLINE=/^\s*(?:\[|why\b|how\b|what\b|survey\b|report\b|study\b|\d+\s+(?:ways|things|lessons|reasons|trends|shifts)\b)|\b(?:survey|interview|editorial|infographic)\b/i;
const ANNOUNCEMENT_VERB=/\b(?:introduc(?:es?|ed|ing)|announc(?:es?|ed|ing)|launch(?:es|ed|ing)?|unveil(?:s|ed|ing)?|releas(?:es?|ed|ing)|(?:now|generally) available|general availability|acquir(?:es?|ed|ing)|partners? with)\b/i;
/** For channels that mix announcements with essays: the headline itself has to say something was announced. */
// A research or report 'release' is not a product, and a headline naming another company's model is a reseller adding it
// (it would read as '<the channel> 공개'). Both are left out for these sources.
const RESEARCH_RELEASE=/\b(?:research|report|study|index|survey|findings)\b/i;
const OTHER_MAKERS_MODEL=/\b(?:claude|anthropic|openai|chatgpt|gpt-?[\w.]*|gemini|gemma|llama)\b/i;
export function isAnnouncementHeadline(title:string):boolean {return !ESSAY_HEADLINE.test(title)&&!RESEARCH_RELEASE.test(title)&&!OTHER_MAKERS_MODEL.test(title)&&ANNOUNCEMENT_VERB.test(title)}

const PUBLICATION_DATE_TEXT=/\\?"publicationDateText\\?"\s*:\s*\\?"((?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.? \d{1,2}, 20\d{2})/i;
/** Date-only `publicationDateText` (e.g. "December 21, 2026"), pinned to 12:00 UTC like a printed date line. */
function publicationDateText(html:string):string|null {
  const raw=html.match(PUBLICATION_DATE_TEXT)?.[1];if(!raw)return null;
  const parsed=Date.parse(raw.replace(/\.? (\d{1,2}), /,' $1, ')+' 12:00:00 UTC');return Number.isFinite(parsed)?new Date(parsed).toISOString():null;
}
/** Publication date stated by the article page itself (meta, JSON-LD or <time>). */
export function pagePublishedDate(html:string):string|null {return pagePublishedDateDetail(html)?.iso??null}

/** Page publication date plus whether it came from a timestamped structured field (meta / JSON-LD / time) rather than a printed date-only line. */
export function pagePublishedDateDetail(html:string):{iso:string;structured:boolean}|null {
  const patterns=[
    /<meta\b[^>]*(?:property|name|itemprop)=["'](?:article:published_time|og:article:published_time|datePublished|publish[-_]?date|date)["'][^>]*content=["']([^"']+)["']/i,
    /<meta\b[^>]*content=["']([^"']+)["'][^>]*(?:property|name|itemprop)=["'](?:article:published_time|datePublished)["']/i,
    /"datePublished"\s*:\s*"([^"]+)"/i,
  ];
  for(const pattern of patterns){const raw=html.match(pattern)?.[1];if(raw&&Number.isFinite(Date.parse(raw)))return {iso:new Date(Date.parse(raw)).toISOString(),structured:/T\d{2}:\d{2}/.test(raw)}}
  // 12/25 (MOT, AI SKIP): openai.com article pages carry no meta/JSON-LD date. Their first <time datetime> sits in a
  // related-article card or an embedded agent transcript far down the page, so every OpenAI page failed as
  // AI_PUBLICATION_DATE_MISMATCH. The page's own `publicationDateText` field (Next.js page data) is the article date.
  const publication=publicationDateText(html);if(publication)return {iso:publication,structured:false};
  const time=html.match(/<time\b[^>]*datetime=["']([^"']+)["']/i)?.[1];if(time&&Number.isFinite(Date.parse(time)))return {iso:new Date(Date.parse(time)).toISOString(),structured:/T\d{2}:\d{2}/.test(time)};
  const text=decodeText(html.slice(0,60000)).match(/\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.? (\d{1,2}), (20\d{2})\b/);
  if(text){const parsed=Date.parse(`${text[1]} ${text[2]}, ${text[3]} 12:00:00 UTC`);if(Number.isFinite(parsed))return {iso:new Date(parsed).toISOString(),structured:false}}
  return null;
}

export type PageDateSource='meta'|'jsonld'|'time'|'text';
export interface PageDateCandidate {source:PageDateSource;raw:string;iso:string|null;offset:number;inLink:boolean;block:'aside'|'footer'|'related'|null}
export interface PageDateDiagnostics {chosen:{source:PageDateSource;raw:string;iso:string;offset:number;offsetBasis:'html'|'decoded'}|null;candidates:PageDateCandidate[]}

const DATE_SCAN_LIMIT=60000;
/** Log size cap for a diagnostic date string (a malformed attribute could otherwise dump a long run of markup). */
const RAW_LOG_LIMIT=100;
const capRaw=(raw:string)=>raw.length>RAW_LOG_LIMIT?raw.slice(0,RAW_LOG_LIMIT)+'…':raw;
const PRINTED_DATE_SOURCE='\\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\\.? (\\d{1,2}), (20\\d{2})\\b';
const isOpen=(scope:string,open:RegExp,close:RegExp)=>{let lastOpen=-1,lastClose=-1;for(const match of scope.matchAll(open))lastOpen=match.index!;for(const match of scope.matchAll(close))lastClose=match.index!;return lastOpen>lastClose};

/**
 * Diagnostics only (Clark M10 12/24, motus-intelligence#196): which date pagePublishedDateDetail chose, from which field
 * and at what offset, and the first five date-like strings in the scanned head of the page with whether each sits in a
 * link or an aside/footer/related block. It never changes the chosen date; it exists so a real run records the page
 * structure behind an AI_PUBLICATION_DATE_MISMATCH. `block:'related'` is a heuristic: a class/id naming related,
 * recommended or "more" content opened within the 3,000 characters before the date.
 */
export function pageDateDiagnostics(html:string):PageDateDiagnostics {
  const head=html.slice(0,DATE_SCAN_LIMIT),found:Array<{source:PageDateSource;raw:string;offset:number}>=[];
  const collect=(source:PageDateSource,pattern:RegExp,group=1)=>{for(const match of head.matchAll(pattern))found.push({source,raw:match[group]??match[0],offset:match.index!})};
  collect('meta',/<meta\b[^>]*(?:property|name|itemprop)=["'](?:article:published_time|og:article:published_time|datePublished|publish[-_]?date|date)["'][^>]*content=["']([^"']+)["']/gi);
  collect('meta',/<meta\b[^>]*content=["']([^"']+)["'][^>]*(?:property|name|itemprop)=["'](?:article:published_time|datePublished)["']/gi);
  collect('jsonld',/\\?"datePublished\\?"\s*:\s*\\?"([^"\\]+)/gi);
  collect('time',/<time\b[^>]*datetime=["']([^"']+)["']/gi);
  collect('text',new RegExp(PRINTED_DATE_SOURCE,'g'),0);
  const unique=new Map<string,typeof found[number]>();for(const item of found)if(!unique.has(item.source+':'+item.offset))unique.set(item.source+':'+item.offset,item);
  const candidates=[...unique.values()].sort((a,b)=>a.offset-b.offset).slice(0,5).map(item=>{
    const before=head.slice(0,item.offset),near=before.slice(-3000);
    const parsed=item.source==='text'?Date.parse(item.raw.replace(/\.? (\d{1,2}), /,' $1, ')+' 12:00:00 UTC'):Date.parse(item.raw);
    return {...item,raw:capRaw(item.raw),iso:Number.isFinite(parsed)?new Date(parsed).toISOString():null,inLink:isOpen(before,/<a\b[^>]*href=/gi,/<\/a>/gi),
      block:isOpen(before,/<aside\b/gi,/<\/aside>/gi)?'aside' as const:isOpen(before,/<footer\b/gi,/<\/footer>/gi)?'footer' as const:/(?:class|id)=["'][^"']*(?:related|recommend|more-stories|more-news|read-more)/i.test(near)?'related' as const:null};
  });
  const detail=pagePublishedDateDetail(html);if(!detail)return {chosen:null,candidates};
  // Same order as pagePublishedDateDetail: the first pattern that yields a parseable date wins.
  const order:Array<[PageDateSource,RegExp]>=[
    ['meta',/<meta\b[^>]*(?:property|name|itemprop)=["'](?:article:published_time|og:article:published_time|datePublished|publish[-_]?date|date)["'][^>]*content=["']([^"']+)["']/i],
    ['meta',/<meta\b[^>]*content=["']([^"']+)["'][^>]*(?:property|name|itemprop)=["'](?:article:published_time|datePublished)["']/i],
    ['jsonld',/"datePublished"\s*:\s*"([^"]+)"/i],
    ['jsonld',PUBLICATION_DATE_TEXT],
    ['time',/<time\b[^>]*datetime=["']([^"']+)["']/i],
  ];
  for(const [source,pattern] of order){if(pattern===PUBLICATION_DATE_TEXT){const match=html.match(pattern);if(match&&publicationDateText(html))return {chosen:{source,raw:capRaw(match[1]!),iso:detail.iso,offset:match.index!,offsetBasis:'html'},candidates};continue}const match=html.match(pattern),raw=match?.[1];if(raw&&Number.isFinite(Date.parse(raw)))return {chosen:{source,raw:capRaw(raw),iso:detail.iso,offset:match!.index!,offsetBasis:'html'},candidates}}
  const decoded=decodeText(head),text=decoded.match(new RegExp(PRINTED_DATE_SOURCE)),raw=text?.[0]??'',offset=raw?head.indexOf(raw):-1;
  return {chosen:{source:'text',raw:capRaw(raw),iso:detail.iso,offset:offset>=0?offset:text?.index??-1,offsetBasis:offset>=0?'html':'decoded'},candidates};
}

export function pageTitle(html:string):string {
  return decodeText(html.match(/<meta\b[^>]*property=["']og:title["'][^>]*content=["']([^"']+)["']/i)?.[1]??html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1]??'').replace(/\s*[|\\-–—]\s*(?:Anthropic|OpenAI|NVIDIA.*|Microsoft.*|AWS.*|Meta)\s*$/i,'').trim();
}

/** Main-body paragraphs of an official page (navigation and short fragments removed). */
export function pageBodyText(html:string,max=4000):string {
  const scope=html.match(/<article\b[\s\S]*?<\/article>/i)?.[0]??html.match(/<main\b[\s\S]*?<\/main>/i)?.[0]??html;
  const paragraphs=[...scope.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map(match=>decodeText(match[1]!)).filter(value=>value.length>=60&&!/cookie|subscribe|sign up|privacy policy|all rights reserved/i.test(value));
  return [...new Set(paragraphs)].join(' ').slice(0,max);
}

/** Publication dates agree when they fall on the same or adjacent UTC day (time-zone stamping differences). */
export function datesAgree(a:string,b:string):boolean {
  const left=Date.parse(a),right=Date.parse(b);
  return Number.isFinite(left)&&Number.isFinite(right)&&Math.abs(left-right)<=36*3600000;
}
