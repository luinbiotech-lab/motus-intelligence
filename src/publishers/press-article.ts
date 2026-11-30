/**
 * Press-style Korea close article (owner decision card 2026-12-01 01:00 KST, "시안대로 적용").
 *
 * 2026-12-01 00:36 KST owner: "발행되고 있는 기사가 인공지능이 작성했다고 보여질 수밖에 없는 편집디자인이야. 다른 사이트
 * 벤치마킹해서 작성하라니까." The layout follows the common form of Korean wire/newspaper close reports (연합뉴스,
 * 머니투데이, 아시아경제, MTN, 뉴시스 mobile pages captured 2026-11-30): subtitle lines, byline and date, plain paragraphs,
 * one captioned graphic, one small table, related articles. No labels ('MOTUS 분석', '해석(추정)'), numbered boxes,
 * role cards, method notes or per-figure colours. Every sentence is built from the view model's verified figures and
 * attributed quotes; nothing is inferred that the data does not state. The Blogger post title stays the page title.
 */
import type {KoreaMarketDailyViewModel,ArticleDeepSection,DailyMasterRenderResult} from '../intelligence/daily-masters.js';
import type {NewsletterSourceLink} from '../intelligence/newsletter.js';
import {josa} from '../operations/ai-generic-synthesis.js';
import {quotative} from '../operations/market-narrative.js';
import {relatedCategoryHubs} from './related-posts.js';

const INK='#1a1a1a',MUTED='#777',RULE='#e3e3e3',UP='#d22',DOWN='#1a5fd1';
export const PRESS_LAYOUT='press-article-1';

const esc=(value:string)=>value.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const attr=(value:string)=>esc(value).replace(/'/g,'&#39;');
const num=(value:string)=>Number(value.replace(/[^0-9.\-−+]/g,'').replace('−','-'));

/** 29124 (억원) → '2조9천124억원'; 9876 → '9천876억원'; 500 → '500억원'. */
export function eokWon(eok:number):string {
  const value=Math.round(Math.abs(eok)),jo=Math.floor(value/10000),rest=value%10000;
  return `${jo?`${jo}조`:''}${rest?thousands(rest):''}${jo||rest?'':'0'}억원`;
}
/** Rounded down for a lead or headline: 29124 → '2조9천억원', 15516 → '1조5천억원', 9876 → '9천800억원', 480 → '480억원'. */
export function eokWonRounded(eok:number):string {
  const value=Math.abs(eok);if(value>=10000)return eokWon(Math.floor(value/1000)*1000);if(value>=1000)return eokWon(Math.floor(value/100)*100);return eokWon(value);
}
/** '2조9천억원어치를' when rounding lost nothing, otherwise '2조9천억원 넘게' (the lead never overstates an amount). */
function leadAmount(eok:number):string {const rounded=eokWonRounded(eok);return rounded===eokWon(eok)?`${rounded}어치를`:`${rounded} 넘게`}
function thousands(value:number):string {const th=Math.floor(value/1000),rest=value%1000;return `${th?`${th}천`:''}${rest?String(rest):''}`}
/** 190500 → '19만500원', 1238000 → '123만8천원', 47050 → '4만7천50원', 8500 → '8천500원'. */
export function wonPrice(won:number):string {
  const value=Math.round(won),man=Math.floor(value/10000),rest=value%10000;
  return `${man?`${man}만`:''}${rest?thousands(rest):''}${man||rest?'':'0'}원`;
}
const pct2=(value:number)=>Math.abs(value).toFixed(2);
/** '으로/로' after a number or word: 으로 after a closed syllable other than ㄹ (0·3·6 read 영·삼·육). */
export function ro(word:string):string {const last=word.trim().slice(-1);if(/[0-9]/.test(last))return word+('036'.includes(last)?'으로':'로');if(/[가-힣]/.test(last)){const code=(last.charCodeAt(0)-0xac00)%28;return word+(code!==0&&code!==8?'으로':'로')}return word+'로'}

interface Index {name:string;level:string;change:number|null}
interface Flow {actor:string;eok:number}
interface Stock {name:string;change:number;price:number|null}

function indexChange(view:KoreaMarketDailyViewModel,name:'코스피'|'코스닥',display:string):number|null {
  const inline=display.match(/\(([+\-−]?\d+(?:\.\d+)?)%\)/);if(inline)return num(inline[1]!);
  const match=(view.narrative?.facts??[]).join(' ').match(new RegExp(`${name}(?:은|는) [\\d,.]+(?:으로|로) 마감해 전 거래일보다 ([\\d.]+)% (상승|하락)`));
  return match?(match[2]==='상승'?1:-1)*Number(match[1]):null;
}
function indexes(view:KoreaMarketDailyViewModel):{kospi:Index|null;kosdaq:Index|null} {
  const find=(re:RegExp,name:'코스피'|'코스닥')=>{const item=view.indexMetrics.find(metric=>re.test(metric.label));if(!item)return null;return {name,level:item.displayValue.replace(/\s*\(.*\)\s*$/,''),change:indexChange(view,name,item.displayValue)}};
  return {kospi:find(/KOSPI|코스피/i,'코스피'),kosdaq:find(/KOSDAQ|코스닥/i,'코스닥')};
}
function flows(view:KoreaMarketDailyViewModel):Flow[] {
  return view.investorFlows.map(item=>({actor:item.label.replace(/^(?:KOSPI|KOSDAQ|코스피|코스닥)\s*/i,'').trim(),eok:num(item.displayValue)})).filter(item=>Number.isFinite(item.eok)&&item.actor);
}
function stocks(view:KoreaMarketDailyViewModel):{rows:Stock[];section?:ArticleDeepSection} {
  const section=(view.deepSections??[]).find(item=>item.key==='korea-stocks'&&item.bars?.length);if(!section)return {rows:[]};
  const text=section.paragraphs.map(p=>p.text).join(' ');
  const priceOf=(name:string)=>{const escName=name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
    const listed=text.match(new RegExp(`${escName}\\(\\d+위, ([\\d,]+)원`)),stated=text.match(new RegExp(`${escName}(?:은|는|이|가) ([\\d,]+)원(?:으로|에)`));
    const raw=listed?.[1]??stated?.[1];return raw?num(raw):null};
  return {section,rows:section.bars!.filter(bar=>Number.isFinite(bar.value)).map(bar=>({name:bar.label,change:bar.value,price:priceOf(bar.label)}))};
}
/** A complete attributed quote from the wire close reports (a truncated one, ending '..', is never printed). */
function quote(view:KoreaMarketDailyViewModel):{publisher:string;body:string;url?:string}|null {
  for(const section of (view.deepSections??[]).filter(item=>/causes/.test(item.key)))for(const p of section.paragraphs){
    const body=p.text.match(/[“"]([^”"]{20,})[”"]/)?.[1]?.trim(),publisher=p.text.match(/^(\S+?)(?:은|는) /)?.[1];
    if(!body||!publisher||/\.\.|…$/.test(body)||!/다\.?$/.test(body))continue;
    return {publisher,body:body.replace(/\.$/,''),...(p.source?.url?{url:p.source.url}:{})};
  }
  return null;
}
const RATING:Record<string,string>={buy:'매수','strong buy':'강력 매수',outperform:'시장수익률 상회',hold:'중립',neutral:'중립',marketperform:'중립',sell:'매도',underperform:'시장수익률 하회','trading buy':'단기 매수'};
function reportSentence(section:ArticleDeepSection|undefined,company:string):string {
  const report=section?.paragraphs.find(p=>p.report&&(p.report.company??'')===company)?.report;if(!report||!report.date)return '';
  const rating=report.rating?(RATING[report.rating.trim().toLowerCase()]??report.rating.trim()):'',target=report.target?num(report.target):NaN;
  const what=[rating?`투자의견 '${rating}'`:'',Number.isFinite(target)&&target>0?`목표주가 ${wonPrice(target)}`:''].filter(Boolean);
  if(!what.length)return '';
  return ` ${josa(report.broker,'은','는')} 지난 ${Number(report.date.slice(8,10))}일 낸 ${company} 보고서에서 ${what.length===2?`${josa(what[0]!,'과','와')} ${what[1]}`:what[0]}${josa(what.length===2?what[1]!:what[0]!,'을','를').slice(-1)} 제시했다.`;
}
function streak(view:KoreaMarketDailyViewModel):{days:number;up:boolean}|null {const match=(view.narrative?.analysis??[]).join(' ').match(/코스피는 (\d+)거래일 연속 (상승|하락)/);return match?{days:Number(match[1]),up:match[2]==='상승'}:null}
function tenDay(view:KoreaMarketDailyViewModel):{days:number;mark:'높'|'낮'}|null {
  const kospiFacts=(view.narrative?.facts??[]).find(item=>item.startsWith('코스피'))??'',analysis=(view.narrative?.analysis??[]).join(' ').split(/코스닥/)[0]??'';
  const match=`${kospiFacts} ${analysis}`.match(/최근 (\d+)거래일 종가 가운데 가장 (높|낮)/);return match?{days:Number(match[1]),mark:match[2] as '높'|'낮'}:null}
function fx(view:KoreaMarketDailyViewModel):{level:string;diff:number|null;down:boolean}|null {
  const item=view.fxAndSupporting.find(metric=>/원·달러|USD/i.test(metric.label));if(!item)return null;
  const comment=(view.deepSections??[]).find(section=>section.key==='korea-fx-comment')?.paragraphs.map(p=>p.text).join(' ')??'';
  const match=comment.match(/([\d.]+)원\([\d.]+%\) (내렸|내린|올랐|오른)/);
  return {level:item.displayValue.replace(/\s*\(.*\)\s*$/,'').replace(/\s*원$/,''),diff:match?Number(match[1]):null,down:match?/^내/.test(match[2]!):item.direction==='DOWN'};
}

const P=(text:string)=>`<p style="font-size:17px;line-height:1.85;margin:0 0 1.25em;word-break:keep-all;letter-spacing:-.2px">${text}</p>`;
const H2=(text:string)=>`<h2 style="font-size:18px;line-height:1.45;margin:1.8em 0 .7em;font-weight:700;letter-spacing:-.3px;color:${INK}">${esc(text)}</h2>`;

/** Lead, index, flow and quote paragraphs plus the two subtitle lines, all from verified figures. */
export function koreaPressText(view:KoreaMarketDailyViewModel):{dek:string[];paragraphs:string[];stockHead:string|null;stockParagraphs:string[];fxHead:string|null;fxParagraph:string|null;closing:string|null;keyPoints:string[]} {
  const {kospi,kosdaq}=indexes(view),flow=flows(view),{rows,section}=stocks(view),q=quote(view),fxv=fx(view),s=streak(view),high=tenDay(view);
  const day=Number((view.sessionDate??view.issueDate).slice(8,10));
  const lead=flow.slice().sort((a,b)=>Math.abs(b.eok)-Math.abs(a.eok))[0];
  const paragraphs:string[]=[],dek:string[]=[];
  if(kospi&&kospi.change!==null){
    const up=kospi.change>=0,abs=Math.abs(kospi.change),word=abs>=1&&abs-Math.floor(abs)>=0.1?`${Math.floor(abs)}% 넘게`:`${pct2(abs)}%`;
    const level=num(kospi.level),band=level>=1000?`${(Math.floor(level/10)*10).toLocaleString('en-US')}선`:kospi.level;
    const who=lead?`${josa(lead.actor,'이','가')} ${leadAmount(lead.eok)} ${lead.eok>=0?'사들인':'판'} 가운데 `:'';
    paragraphs.push(`${who}코스피가 ${word} ${up?'올라':'내려'} ${band}에서 장을 마쳤다.`);
    const run=s&&s.up===up&&s.days>=2?`${s.days}거래일 연속 ${s.up?'상승':'하락'}`:'',ten=high&&((high.mark==='높')===up)?`최근 ${high.days}거래일 종가 가운데 가장 ${high.mark}다`:'';
    const extra=run&&ten?` ${run}으로, ${ten}.`:run?` ${run}이다.`:ten?` ${ten}.`:'';
    const kq=kosdaq&&kosdaq.change!==null?` 코스닥지수는 ${pct2(kosdaq.change)}% ${kosdaq.change>=0?'오른':'내린'} ${ro(kosdaq.level)} 거래를 마쳤다.`:'';
    paragraphs.push(`${day}일 유가증권시장에서 코스피는 전 거래일보다 ${pct2(kospi.change)}% ${up?'오른':'내린'} ${ro(kospi.level)} 마감했다.${extra}${kq}`);
    if(s&&s.up===up&&s.days>=2)dek.push(`${lead?`${lead.actor} ${eokWonRounded(lead.eok)} ${lead.eok>=0?'순매수':'순매도'}…`:''}${s.days===2?'이틀':s.days===3?'사흘':s.days===4?'나흘':`${s.days}거래일`}째 ${up?'올라':'내려'}${high&&((high.mark==='높')===up)?` ${high.days}거래일 중 ${up?'최고치':'최저치'}`:''}`);
    else if(lead)dek.push(`${lead.actor} ${eokWonRounded(lead.eok)} ${lead.eok>=0?'순매수':'순매도'}${kosdaq&&kosdaq.change!==null?`…코스닥 ${pct2(kosdaq.change)}% ${kosdaq.change>=0?'상승':'하락'}`:''}`);
  }
  if(flow.length){
    const buyers=flow.filter(item=>item.eok>0).sort((a,b)=>b.eok-a.eok),sellers=flow.filter(item=>item.eok<0).sort((a,b)=>a.eok-b.eok);
    const clause=(list:Flow[],verb:string)=>list.length===1?`${josa(list[0]!.actor,'은','는')} ${eokWon(list[0]!.eok)}어치를 ${verb}`:`${list.slice(0,-1).map(item=>josa(item.actor,'과','와')).join(' ')} ${josa(list[list.length-1]!.actor,'은','는')} 각각 ${list.map(item=>eokWon(item.eok)).join(', ')}어치를 ${verb}`;
    const parts=[buyers.length?clause(buyers,'순매수했다.'):'',sellers.length?clause(sellers,'순매도했다.'):''].filter(Boolean);
    if(parts.length)paragraphs.push(`유가증권시장에서 ${parts.join(' ')}`);
  }
  if(q)paragraphs.push(`${josa(q.publisher,'은','는')} "${q.body}"${quotative(q.body)} 전했다.`);
  let stockHead:string|null=null;const stockParagraphs:string[]=[];
  if(rows.length>=2&&kospi&&kospi.change!==null){
    const index=kospi.change,sorted=rows.slice().sort((a,b)=>b.change-a.change),up=rows.filter(row=>row.change>0).length,down=rows.filter(row=>row.change<0).length;
    const strong=index>=0?sorted.slice(0,2):sorted.slice(-2).reverse();
    stockHead=`${strong.map(row=>row.name).join('·')} ${index>=0?'강세':'약세'}…검색 상위 ${rows.length}종목 ${up===rows.length?'모두 올라':down===rows.length?'모두 내려':`중 ${up}종목 상승`}`;
    const said=(row:Stock,subject:'가'|'는')=>`${josa(row.name,subject==='가'?'이':'은',subject==='가'?'가':'는')} ${pct2(row.change)}% ${row.change>=0?'오른':'내린'} ${row.price?wonPrice(row.price):''}`.trim();
    const [a,b]=sorted;const beat=sorted.filter(row=>row.change>index),lag=sorted.filter(row=>row.change<=index);
    const first=index>=0?beat.slice(0,2):lag.slice(-2).reverse();
    if(first.length){stockParagraphs.push(`투자자 검색 상위 종목은 ${up===rows.length?'모두 올랐다':down===rows.length?'모두 내렸다':`${rows.length}종목 가운데 ${up}종목이 올랐다`}. ${first.map((row,i)=>said(row,'가')+(i<first.length-1?',':'')).join(' ')}${first.every(row=>row.price)?'에':'로'} 마감했다.`)}
    const restBeat=(index>=0?beat.slice(2):beat),restLag=(index>=0?lag:lag.slice(0,-2));
    const tail:string[]=[];
    if(restBeat.length)tail.push(`${restBeat.map(row=>`${row.name}(${pct2(row.change)}%)`).map((v,i,l)=>i<l.length-1?josa(v,'과','와'):v).join(' ')}${index>=0?'도 지수보다 많이 올랐다':'는 지수보다 덜 내렸다'}.`);
    if(restLag.length)tail.push(`${restLag.map((row,i)=>`${said(row,'는')}${row.price&&i<restLag.length-1?',':''}`).join(' ')}${restLag[restLag.length-1]?.price?'으로':''} 지수 ${index>=0?'상승률에는 못 미쳤다':'하락률보다 많이 내렸다'}.`);
    const companies=new Set(rows.map(row=>row.name));let report='';for(const name of companies){report=reportSentence(section,name);if(report)break}
    if(tail.length||report)stockParagraphs.push((tail.join(' ')+report).trim());
    void a;void b;
  }
  let fxHead:string|null=null,fxParagraph:string|null=null;
  if(fxv){
    fxHead=fxv.diff!==null?`원·달러 환율 ${fxv.diff}원 ${fxv.down?'내려':'올라'}`:null;
    const foreign=flow.find(item=>/외국인/.test(item.actor));
    fxParagraph=`원·달러 환율은 ${fxv.level}원으로 ${fxv.diff!==null?`전 거래일보다 ${fxv.diff}원 ${fxv.down?'내렸다':'올랐다'}`:'집계됐다'}.${foreign&&fxv.diff!==null&&((foreign.eok>0)===fxv.down)?` 외국인 ${foreign.eok>0?'순매수와 원화 강세':'순매도와 원화 약세'}가 같은 날 나타났다.`:''}`;
  }
  const foreign=flow.find(item=>/외국인/.test(item.actor));
  const closing=foreign&&lead&&lead.actor===foreign.actor?`다음 거래일에는 외국인 ${foreign.eok>0?'매수세':'매도세'}가 이어질지가 관심이다.`:null;
  if(rows.length>=2&&kospi?.change!=null){const idx=kospi.change,beat=rows.filter(row=>idx>=0?row.change>idx:row.change<idx).sort((a,b)=>idx>=0?b.change-a.change:a.change-b.change).slice(0,2);if(beat.length){const floors=beat.map(row=>Math.floor(Math.abs(row.change))),same=floors.every(value=>value===floors[0]);dek.push(`${beat.map(row=>row.name).join('·')} ${same?`${floors[0]}%대`:`${Math.min(...floors)}% 넘게`} ${idx>=0?'올라 지수 웃돌아':'내려 지수보다 약세'}`)}}
  const keyPoints=[kospi||kosdaq?`지수: ${[kospi?`KOSPI ${kospi.level}`:'',kosdaq?`KOSDAQ ${kosdaq.level}`:''].filter(Boolean).join(', ')}.`:'',flow.length?`수급: ${flow.map(item=>`${item.actor} ${item.eok>0?'+':'-'}${Math.abs(item.eok).toLocaleString('en-US')}억원`).join(', ')}.`:'',rows[0]?`검색 1위 ${rows[0].name} ${rows[0].change>0?'+':rows[0].change<0?'-':''}${pct2(rows[0].change)}%.`:''].filter(Boolean);
  return {dek:dek.slice(0,2),paragraphs,stockHead,stockParagraphs,fxHead,fxParagraph,closing,keyPoints};
}

function chartSvg(rows:Stock[],index:number|null,dateLabel:string):string {
  const sorted=rows.slice().sort((a,b)=>b.change-a.change).slice(0,8),W=360,x0=104,max=Math.max(0.01,...sorted.map(row=>Math.abs(row.change)),Math.abs(index??0)),scale=200/max,anyNeg=sorted.some(row=>row.change<0);
  if(anyNeg)return '';// mixed-sign rows use the section image or are left as text
  const g=sorted.map((row,i)=>{const y=40+i*32,w=Math.max(1,row.change*scale),strong=index!==null&&row.change>index;return `<text x="0" y="${y+13}">${esc(row.name.length>9?row.name.slice(0,8)+'…':row.name)}</text><rect x="${x0}" y="${y}" width="${w.toFixed(0)}" height="17" fill="${strong?'#d64545':'#e9a3a3'}"/><text x="${(x0+w+6).toFixed(0)}" y="${y+13}" fill="#c62828" font-weight="500">${pct2(row.change)}</text>`}).join('');
  const h=40+sorted.length*32+22,ref=index!==null&&index>0?`<line x1="${(x0+index*scale).toFixed(0)}" y1="32" x2="${(x0+index*scale).toFixed(0)}" y2="${h-14}" stroke="#444" stroke-dasharray="3 3"/><text x="${(x0+index*scale+4).toFixed(0)}" y="${h-2}" font-size="11" fill="#444">코스피 ${pct2(index)}</text>`:'';
  return `<svg viewBox="0 0 ${W} ${h}" width="100%" role="img" aria-label="검색 상위 종목 등락률" style="display:block;max-width:460px;font-family:'Noto Sans KR',sans-serif"><text x="0" y="14" font-size="14" font-weight="700" fill="${INK}">검색 상위 종목 등락률</text><text x="${W}" y="14" font-size="11" fill="#888" text-anchor="end">${esc(dateLabel)}, %</text><line x1="0" y1="24" x2="${W}" y2="24" stroke="${INK}" stroke-width="1.2"/><g font-size="12.5" fill="#333">${g}</g>${ref}</svg>`;
}

export function renderKoreaPressArticle(view:KoreaMarketDailyViewModel):DailyMasterRenderResult {
  const text=koreaPressText(view),{kospi,kosdaq}=indexes(view),{rows,section}=stocks(view),fxv=fx(view);
  const date=view.sessionDate??view.issueDate,dateLabel=`${Number(date.slice(5,7))}월 ${Number(date.slice(8,10))}일`;
  const parts:string[]=[];
  parts.push(`<header data-section="press-head" style="margin:0 0 20px">${text.dek.length?`<div data-section="dek" style="border-left:3px solid #c9ced6;padding:2px 0 2px 12px;margin:0 0 14px;font-size:16px;line-height:1.6;color:#444;word-break:keep-all">${text.dek.map(line=>`<p style="margin:0">${esc(line)}</p>`).join('')}</div>`:''}<div data-section="byline" style="display:flex;justify-content:space-between;gap:8px;font-size:12.5px;color:${MUTED};border-top:1px solid ${RULE};border-bottom:1px solid ${RULE};padding:9px 0"><b style="color:#333;font-weight:500">MOTUS 마켓데스크</b><span>${esc(view.issueDate.replace(/-/g,'.'))}</span></div></header>`);
  // The first body paragraph keeps the 'editorial-lead' marker: the daily-PDF and weekly tools insert after it.
  text.paragraphs.forEach((paragraph,index)=>parts.push(index===0?P(esc(paragraph)).replace('<p ','<p data-section="editorial-lead" '):P(esc(paragraph))));
  if(rows.length>=2){
    const image=section?.image,index=kospi?.change??null;
    const caption=`네이버페이 증권 검색 상위 ${rows.length}개 종목(ETF 제외)의 ${dateLabel} 등락률.${index!==null?` 같은 날 코스피는 ${pct2(index)}% ${index>=0?'올랐다':'내렸다'}.`:''} 자료: 네이버페이 증권`;
    const graphic=image&&/^https:\/\/raw\.githubusercontent\.com\/luinbiotech-lab\/motus-intelligence\/ops-data\//.test(image.url)?`<img src="${attr(image.url)}" alt="${attr(image.alt)}" width="${image.width}" height="${image.height}" style="display:block;width:100%;height:auto;border:0">`:chartSvg(rows,index,dateLabel);
    if(graphic)parts.push(`<figure data-section="korea-stocks-figure" style="margin:6px 0 26px">${graphic}<figcaption style="font-size:13px;color:${MUTED};line-height:1.5;margin-top:8px">${esc(caption)}</figcaption></figure>`);
  }
  if(text.stockHead&&text.stockParagraphs.length)parts.push(`<section data-section="korea-stocks">${H2(text.stockHead)}${text.stockParagraphs.map(p=>P(esc(p))).join('')}</section>`);
  if(text.fxParagraph)parts.push(`<section data-section="korea-fx">${text.fxHead?H2(text.fxHead):''}${P(esc(text.fxParagraph))}</section>`);
  const rowsHtml=[kospi?['코스피',kospi.level,kospi.change]:null,kosdaq?['코스닥',kosdaq.level,kosdaq.change]:null].filter((row):row is [string,string,number|null]=>Boolean(row)).map(([name,level,change])=>`<tr><td style="padding:9px 6px;border-bottom:1px solid #e6e6e6;text-align:left">${name}</td><td style="padding:9px 6px;border-bottom:1px solid #e6e6e6;text-align:right">${esc(level)}</td><td style="padding:9px 6px;border-bottom:1px solid #e6e6e6;text-align:right;color:${change===null?MUTED:change>=0?UP:DOWN}">${change===null?'-':`${change>=0?'▲':'▼'}${pct2(change)}%`}</td></tr>`);
  if(fxv)rowsHtml.push(`<tr><td style="padding:9px 6px;border-bottom:1px solid #e6e6e6;text-align:left">원·달러 환율</td><td style="padding:9px 6px;border-bottom:1px solid #e6e6e6;text-align:right">${esc(fxv.level)}원</td><td style="padding:9px 6px;border-bottom:1px solid #e6e6e6;text-align:right;color:${fxv.diff===null?MUTED:fxv.down?DOWN:UP}">${fxv.diff===null?'-':`${fxv.down?'▼':'▲'}${fxv.diff}원`}</td></tr>`);
  if(rowsHtml.length)parts.push(`<div data-section="korea-indexes"><table style="width:100%;max-width:100%;border-collapse:collapse;font-size:14.5px;margin:4px 0 6px;font-variant-numeric:tabular-nums"><thead><tr><th style="padding:9px 6px;border-top:2px solid ${INK};border-bottom:1px solid #e6e6e6;text-align:left;font-weight:500;color:#666;font-size:13px">지표</th><th style="padding:9px 6px;border-top:2px solid ${INK};border-bottom:1px solid #e6e6e6;text-align:right;font-weight:500;color:#666;font-size:13px">종가</th><th style="padding:9px 6px;border-top:2px solid ${INK};border-bottom:1px solid #e6e6e6;text-align:right;font-weight:500;color:#666;font-size:13px">등락</th></tr></thead><tbody>${rowsHtml.join('')}</tbody></table><p style="font-size:12.5px;color:#888;margin:0 0 24px">자료: 네이버페이 증권${fxv?'. 환율은 기사 작성 시점':''}.</p></div>`);
  if(text.closing)parts.push(P(esc(text.closing)));
  parts.push(related(view.relatedPosts));
  parts.push(note(view.sources));
  const html=`<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(view.title)}</title></head><body><article data-product="motus-korea-market" data-layout="${PRESS_LAYOUT}" style="font-family:&quot;Noto Sans KR&quot;,&quot;Apple SD Gothic Neo&quot;,sans-serif;color:${INK};width:100%;max-width:680px;box-sizing:border-box;margin:0 auto;overflow-x:hidden;overflow-wrap:anywhere">${parts.filter(Boolean).join('\n')}</article></body></html>`;
  return {html,renderedSections:['press-head','lead','stocks','fx','indexes','related','sources'],label:'국내증시'};
}

function related(posts:KoreaMarketDailyViewModel['relatedPosts']):string {
  const items=(posts??[]).filter(post=>/^https:\/\/motusnova\.blogspot\.com\/\d{4}\/\d{2}\/[\w.-]+\.html$/.test(post.url)&&post.title).slice(0,4);
  const hubs=relatedCategoryHubs('국내증시').map(hub=>`<a href="${attr(hub.url)}" style="color:#555;text-decoration:underline;text-underline-offset:2px">${esc(hub.label)}</a>`).join(' · ');
  if(!items.length&&!hubs)return '';
  return `<div data-section="related" style="border-top:2px solid ${INK};margin-top:34px;padding-top:12px"><h3 style="font-size:15px;margin:0 0 6px;color:${INK}">관련 기사</h3>${items.map(post=>`<a href="${attr(post.url)}" style="display:block;color:${INK};text-decoration:none;font-size:15.5px;line-height:1.5;padding:10px 0;border-bottom:1px solid #eee">${esc(post.title)}</a>`).join('')}${hubs?`<p data-section="category-hubs" style="margin:10px 0 0;font-size:13.5px;color:#555">${hubs}</p>`:''}</div>`;
}
function note(values:NewsletterSourceLink[]):string {
  const unique=[...new Map(values.map(item=>[item.url,item])).values()];
  return `<section data-section="sources" style="font-size:12.5px;color:#888;line-height:1.65;margin-top:22px;max-width:100%"><p style="margin:0 0 6px">이 기사는 한국거래소·네이버페이 증권 시세와 증권사 보고서, 언론 보도를 바탕으로 작성했다. 투자 권유가 아니며 투자 판단과 책임은 투자자 본인에게 있다.</p>${unique.length?`<details><summary style="cursor:pointer;color:#777">출처 ${unique.length}건 보기</summary><ul style="margin:8px 0 0;padding-left:18px">${unique.map(item=>`<li style="margin:4px 0"><a href="${attr(item.url)}" target="_blank" rel="nofollow noopener noreferrer" style="color:#777">${esc(item.label)}</a></li>`).join('')}</ul></details>`:''}</section>`;
}
