/**
 * Representative image for each article (owner 2026-11-07, traffic review: posts had no image, so search results,
 * feeds and share previews showed none). A 1200x630 card is drawn from facts the article itself carries (label,
 * date, title, the session's largest charted moves), rendered to PNG with headless Chromium and stored next to the
 * unit in ops-data, which the persist job pushes; the article links it from the public repository.
 *
 * Off unless MOTUS_HERO_IMAGE=on (production workflow only). Any failure (no Chromium, no Korean font, render error)
 * returns null and the article is published without an image, never with a broken one built from guesses.
 */
import {createHash} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {koreanFontInstalled} from '../reports/pdf-render.js';

export const HERO_WIDTH=1200,HERO_HEIGHT=630;
export const HERO_BASE_URL='https://raw.githubusercontent.com/luinbiotech-lab/motus-intelligence/ops-data/';
export type HeroCategory='us'|'korea'|'ai'|'weekly'|'feature';
/** issueDate is shown on the card; storeDate is the operation date whose ops-data folder holds the file. */
export interface HeroInput {category:HeroCategory;issueDate:string;storeDate:string;title:string;moves:Array<{label:string;value:number}>;movesTitle?:string}
export const HERO_LABEL:Record<HeroCategory,string>={us:'미국증시',korea:'국내증시',ai:'AI 인텔리전스',weekly:'주간 증시 전망',feature:'증시 특집'};
export interface HeroImage {url:string;alt:string;width:number;height:number}

const esc=(value:string)=>value.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const dateKo=(iso:string)=>`${Number(iso.slice(0,4))}년 ${Number(iso.slice(5,7))}월 ${Number(iso.slice(8,10))}일`;
const pct=(value:number)=>`${value>0?'+':value<0?'−':''}${Math.abs(value).toFixed(2)}%`;

/** The largest moves among the article's charted rows (at most three, biggest absolute change first). */
export function heroMoves(rows:Array<{label:string;value:number}>|undefined):Array<{label:string;value:number}> {
  return (rows??[]).filter(row=>Number.isFinite(row.value)).sort((a,b)=>Math.abs(b.value)-Math.abs(a.value)).slice(0,3);
}

/** Self-contained card markup. Deterministic: the same input always yields the same bytes of HTML. */
export function heroCardHtml(input:HeroInput):string {
  // 2026-12-01 owner (press design, "AI가 작성한 것처럼 보이는 편집디자인"): a light newspaper-style card — no dark
  // panel, English slogan or coloured label chip. Category, date, title and the largest moves in plain type.
  const titleSize=input.title.length>34?50:input.title.length>24?58:64;
  const tiles=input.moves.map(move=>`<div class="tile"><div class="tl">${esc(move.label.length>14?move.label.slice(0,13)+'…':move.label)}</div><div class="tv" style="color:${move.value>0?'#d22':move.value<0?'#1a5fd1':'#777'}">${pct(move.value)}</div></div>`).join('');
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><style>
*{box-sizing:border-box;margin:0}html,body{width:${HERO_WIDTH}px;height:${HERO_HEIGHT}px}
body{font-family:'Noto Sans CJK KR','Noto Sans KR',sans-serif;background:#fff;color:#1a1a1a;padding:52px 64px;display:flex;flex-direction:column;justify-content:space-between;overflow:hidden}
.top{display:flex;justify-content:space-between;align-items:baseline;font-size:24px;color:#777;border-bottom:3px solid #1a1a1a;padding-bottom:14px}
.top b{color:#0b5cad;font-weight:700}
h1{font-family:'Noto Serif CJK KR','Noto Serif KR',serif;font-size:${titleSize}px;line-height:1.3;font-weight:700;letter-spacing:-.02em;word-break:keep-all;overflow-wrap:anywhere;max-height:${titleSize*1.3*3}px;overflow:hidden}
.tiles{display:flex;border-top:1px solid #ddd}.tile{flex:1;padding:16px 4px 0}.tile+.tile{border-left:1px solid #ddd;padding-left:22px}
.mt{font-size:20px;color:#777;margin-bottom:6px}
.tl{font-size:24px;color:#444;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.tv{font-size:40px;font-weight:700;margin-top:2px}
</style></head><body><div class="top"><b>MOTUS · ${esc(HERO_LABEL[input.category])}</b><span>${esc(dateKo(input.issueDate))}</span></div>
<h1>${esc(input.title)}</h1>
${input.moves.length&&input.movesTitle?`<div><div class="mt">${esc(chartTitle(input.movesTitle))}</div><div class="tiles">${tiles}</div></div>`:`<div class="tiles">${tiles}</div>`}</body></html>`;
}

export function heroFileName(input:HeroInput):string {
  return `hero-${createHash('sha256').update(heroCardHtml(input)).digest('hex').slice(0,12)}.png`;
}

type Browser={newPage:(options:Record<string,unknown>)=>Promise<{setContent:(html:string,options:{waitUntil:string})=>Promise<void>;screenshot:(options:Record<string,unknown>)=>Promise<Uint8Array>}>;close:()=>Promise<void>};
/** PNG bytes of the card, or null when no headless Chromium or Korean font is available. */
export async function renderHeroPng(html:string):Promise<Uint8Array|null> {
  if(!koreanFontInstalled())return null;
  let chromium:{launch:()=>Promise<Browser>};
  try{chromium=((await import('playwright-core' as string)) as {chromium:typeof chromium}).chromium}catch{try{chromium=((await import('playwright' as string)) as {chromium:typeof chromium}).chromium}catch{return null}}
  const browser=await chromium.launch();
  try{const page=await browser.newPage({viewport:{width:HERO_WIDTH,height:HERO_HEIGHT},deviceScaleFactor:1});await page.setContent(html,{waitUntil:'load'});return await page.screenshot({type:'png',clip:{x:0,y:0,width:HERO_WIDTH,height:HERO_HEIGHT}})}
  finally{await browser.close()}
}

/** PNG signature and size check (a 1200x630 card is never a few hundred bytes). */
export function validHeroPng(bytes:Uint8Array):boolean {
  return bytes.length>8000&&bytes[0]===0x89&&bytes[1]===0x50&&bytes[2]===0x4e&&bytes[3]===0x47;
}

/**
 * Renders and stores the card under data/operations/<date>/<category>/ and returns how the article links it, or
 * null (feature off, renderer unavailable, render failure). Never throws.
 */
/** dir (relative to root) overrides the default data/operations/<storeDate>/<category> folder, e.g. data/weekly/<weekStart>. */
export async function prepareHeroImage(input:HeroInput,options:{root?:string;enabled?:boolean;dir?:string;render?:(html:string)=>Promise<Uint8Array|null>}={}):Promise<HeroImage|null> {
  if(!(options.enabled??process.env.MOTUS_HERO_IMAGE==='on'))return null;
  try{
    const html=heroCardHtml(input),bytes=await (options.render??renderHeroPng)(html);
    if(!bytes||!validHeroPng(bytes)){console.log('::warning title=Hero image::not rendered; article goes out without an image');return null}
    const dir=options.dir??join('data','operations',input.storeDate,input.category),rel=join(dir,heroFileName(input));
    await mkdir(join(options.root??process.cwd(),dir),{recursive:true});
    await writeFile(join(options.root??process.cwd(),rel),bytes);
    return {url:HERO_BASE_URL+rel.split(/[\\/]/).join('/'),alt:`${HERO_LABEL[input.category]} ${dateKo(input.issueDate)}: ${input.title}`,width:HERO_WIDTH,height:HERO_HEIGHT};
  }catch(error){console.log(`::warning title=Hero image::${String(error instanceof Error?error.message:error).slice(0,200)}`);return null}
}


/**
 * Section chart images (owner 2026-11-11, traffic review: MOTUS posts carried 0-1 images against a median of 4 in the
 * top-ranked posts, because the charts are inline HTML that search engines and feeds do not see as images).
 * Each charted section (bars) gets a 1200x630 PNG of the same rows, so the image and the text say the same numbers.
 */
export interface ChartImageInput {category:HeroCategory;issueDate:string;storeDate:string;title:string;rows:Array<{label:string;value:number}>}
export function chartCardHtml(input:ChartImageInput):string {
  const rows=input.rows.filter(row=>Number.isFinite(row.value)).slice(0,12);
  const max=Math.max(0.01,...rows.map(row=>Math.abs(row.value))),barH=Math.min(64,Math.floor(400/Math.max(rows.length,1))-8);
  const bars=rows.map(row=>{const width=Math.round(Math.abs(row.value)/max*260),color=row.value>0?'#d64545':row.value<0?'#2f63c4':'#999';
    return `<div class="r" style="height:${barH}px"><div class="l">${esc(row.label.length>18?row.label.slice(0,17)+'…':row.label)}</div><div class="c"><div class="neg">${row.value<0?`<i style="width:${width}px;background:${color}"></i>`:''}</div><div class="pos">${row.value>0?`<i style="width:${width}px;background:${color}"></i>`:''}</div></div><div class="v" style="color:${color}">${pct(row.value)}</div></div>`}).join('');
  // 2026-12-01 owner (press design): a light newspaper graphic — rule, title, bars, source line; no dark card.
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><style>
*{box-sizing:border-box;margin:0}html,body{width:${HERO_WIDTH}px;height:${HERO_HEIGHT}px}
body{font-family:'Noto Sans CJK KR','Noto Sans KR',sans-serif;background:#fff;color:#1a1a1a;padding:36px 60px;position:relative;overflow:hidden}
.top{display:flex;justify-content:space-between;align-items:baseline;border-bottom:3px solid #1a1a1a;padding-bottom:12px;margin-bottom:20px}
h1{font-size:46px;font-weight:700;letter-spacing:-.02em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:760px}.d{font-size:28px;color:#777}
.r{display:flex;align-items:center;margin-bottom:8px}.l{width:330px;font-size:40px;color:#222;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.c{flex:none;width:540px;display:flex;height:100%;margin:0 auto}.neg,.pos{flex:none;width:270px;display:flex;align-items:center}.neg{justify-content:flex-end;border-right:2px solid #999}
.neg i,.pos i{display:block;height:72%}.v{width:200px;text-align:right;font-size:42px;font-weight:700}
.src{position:absolute;left:60px;right:60px;bottom:26px;display:flex;justify-content:space-between;font-size:24px;color:#888;border-top:1px solid #ddd;padding-top:12px}
</style></head><body><div class="top"><h1>${esc(chartTitle(input.title))}</h1><span class="d">${esc(dateKo(input.issueDate))}, %</span></div>${bars}<div class="src"><span>자료: ${esc(CHART_SOURCE[input.category])}</span><span>MOTUS</span></div></body></html>`;
}
const CHART_SOURCE:Record<HeroCategory,string>={korea:'네이버페이 증권',us:'Yahoo Finance',ai:'Yahoo Finance',weekly:'네이버페이 증권·Yahoo Finance',feature:'MOTUS'};
/** Section titles carry a 'topic: detail' form for the page; the graphic names only what is plotted. */
export function chartTitle(title:string):string {return /투자자 검색 상위/.test(title)?'검색 상위 종목 등락률':title.replace(/^[^:]{1,12}:\s*/,'')}
export function chartFileName(input:ChartImageInput):string {return `chart-${createHash('sha256').update(chartCardHtml(input)).digest('hex').slice(0,12)}.png`}

/** Adds an image to at most three charted sections (three rows or more). Off unless MOTUS_HERO_IMAGE=on; never throws. */
export async function attachChartImages(sections:Array<{title:string;bars?:Array<{label:string;value:number}>;image?:HeroImage}>|undefined,context:{category:HeroCategory;issueDate:string;storeDate:string},options:{root?:string;enabled?:boolean;render?:(html:string)=>Promise<Uint8Array|null>}={}):Promise<number> {
  if(!(options.enabled??process.env.MOTUS_HERO_IMAGE==='on')||!sections)return 0;
  let count=0;
  for(const section of sections.filter(item=>(item.bars?.length??0)>=3).slice(0,3)){
    try{
      const input:ChartImageInput={...context,title:section.title,rows:section.bars!};
      const bytes=await (options.render??renderHeroPng)(chartCardHtml(input));
      if(!bytes||!validHeroPng(bytes))continue;
      const rel=join('data','operations',context.storeDate,context.category,chartFileName(input));
      await mkdir(join(options.root??process.cwd(),'data','operations',context.storeDate,context.category),{recursive:true});
      await writeFile(join(options.root??process.cwd(),rel),bytes);
      // PR #198: the alt text names every bar (it listed the top four gainers only, leaving out the decliners in the title).
      section.image={url:HERO_BASE_URL+rel.split(/[\\/]/).join('/'),alt:`${HERO_LABEL[context.category]} ${dateKo(context.issueDate)} ${section.title}: ${section.bars!.map(row=>`${row.label} ${pct(row.value)}`).join(', ')}`,width:HERO_WIDTH,height:HERO_HEIGHT};
      count++;
    }catch(error){console.log(`::warning title=Chart image::${String(error instanceof Error?error.message:error).slice(0,200)}`)}
  }
  return count;
}
