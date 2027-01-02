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
import type {KoreaMarketDailyViewModel,USMarketDailyViewModel,AIIntelligenceDailyViewModel,ArticleDeepSection,DailyMasterRenderResult,StockQuoteRecord} from '../intelligence/daily-masters.js';
import type {NewsletterSourceLink} from '../intelligence/newsletter.js';
import {AI_EVENT_TEMPLATES,josa} from '../operations/ai-generic-synthesis.js';
import {mergeAvailability} from '../operations/ai-announcement.js';
import {scheduleClosing} from '../operations/next-schedule.js';
import {quotative} from '../operations/market-narrative.js';
import {truncatedClause} from '../operations/broker-briefs.js';
import {RESULTS_TAG,aiRatingTitle} from '../operations/market-deep-sections.js';
import {WIRE_DATELINE} from '../operations/market-wire.js';
import {NYSE_EARLY_CLOSES,NYSE_HOLIDAYS} from '../operations/official-schedule.js';
import {ARCHIVE_PAGE_URL,relatedCategoryHubs} from './related-posts.js';
import {assertNewsletterPublicHtmlSafe} from './motus-newsletter.js';
import {assertNoAiTone} from '../quality/ai-tone.js';
import {UNKNOWN_BASIS,basisLabel,basisSources,sharedBasis} from '../reports/stock-basis.js';
import {validateMarketHistory} from './motus.js';
import {MAX_BODY_ANCHORS,countAnchors,pickLinkedSources,readerSourceUrl} from './source-links.js';
import {clipAtBoundary} from './text-clip.js';

const INK='#1a1a1a',MUTED='#777',RULE='#e3e3e3',UP='#d22',DOWN='#1a5fd1';
export const PRESS_LAYOUT='press-article-1';

const esc=(value:string)=>value.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const attr=(value:string)=>esc(value).replace(/'/g,'&#39;');
const num=(value:string)=>Number(value.replace(/[^0-9.\-−+]/g,'').replace('−','-'));

/** 29124 (억원) → '2조9천124억원'; 9876 → '9천876억원'; 500 → '500억원'; 10000 → '1조원' (never '1조억원', MO-68). */
export function eokWon(eok:number):string {
  const value=Math.round(Math.abs(eok)),jo=Math.floor(value/10000),rest=value%10000;
  if(jo&&!rest)return `${jo}조원`;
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
interface Stock {name:string;change:number;price?:number|null;basis?:'KRX_REGULAR_CLOSE'|'INTEGRATED_DAILY';observedAt?:string;source?:string}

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
  // Luin DISAGREE 2026-12-02: the structured records (trade date, exchange, basis, time, source) are the only input when
  // present; units composed before records existed fall back to the bars and are treated as at-writing-time figures.
  // 12/24 depth review: a record from another trade date is not this session's figure.
  const date=view.sessionDate??view.issueDate;
  if(section.records?.length)return {section,rows:section.records.filter(r=>Number.isFinite(r.changePct)&&(!r.tradeDate||r.tradeDate===date)).map(r=>({name:r.name,change:r.changePct,price:r.basis==='KRX_REGULAR_CLOSE'?r.price:null,basis:r.basis,observedAt:r.observedAt,source:r.source?.name}))};
  return {section,rows:section.bars!.filter(bar=>Number.isFinite(bar.value)).map(bar=>({name:bar.label,change:bar.value}))};
}
/**
 * 12/15 (KOSPI -2.36%, no cause in the lead): the wire's cause was a headline-form phrase ('AI 투자 불확실성·추가 긴축 우려에
 * 투자심리 위축') that does not end in '다', so it was dropped and a side remark (ETF 분배금 가능성) was quoted instead.
 * A sentiment phrase of that shape is accepted, and a quote that can lead (a cause line for the day's move) is preferred.
 */
const KR_SENTIMENT_DOWN=/(?:에|으로|로|여파에?|영향에?|속에?)\s+(?:투자\s?심리|투심|매수\s?심리)(?:가|이)?\s*(?:위축|악화|냉각|얼어붙어|꺾여)$/;
const KR_SENTIMENT_UP=/(?:에|으로|로|여파에?|영향에?|속에?)\s+(?:투자\s?심리|투심|매수\s?심리)(?:가|이)?\s*(?:개선|회복|호전|살아나)$/;
function sentimentPhrase(body:string):'down'|'up'|null {
  if(KR_CAUSE_REJECT.test(body))return null;
  return KR_SENTIMENT_DOWN.test(body)?'down':KR_SENTIMENT_UP.test(body)?'up':null;
}
/** A same-direction cause line for a 1%+ day: an index sentence, or a market-wide sentiment phrase. */
function leadCause(body:string,change:number):boolean {
  if(koreaCauseLine(body,change))return true;
  if(Math.abs(change)<1)return false;
  const mood=sentimentPhrase(body);
  return mood!==null&&(mood==='down')===(change<0);
}
/** Complete attributed quotes from the wire close reports (a truncated one, ending '..', is never printed). */
function quotes(view:KoreaMarketDailyViewModel):Array<{publisher:string;body:string;url?:string}> {
  const out:Array<{publisher:string;body:string;url?:string}>=[];
  for(const section of (view.deepSections??[]).filter(item=>/causes/.test(item.key)))for(const p of section.paragraphs){
    // 12/22: a dateline/byline kept in an already-collected quote is dropped here too (units rendered again).
    const body=p.text.match(/[“"]([^”"]{20,})[”"]/)?.[1]?.replace(WIRE_DATELINE,'').trim(),publisher=p.text.match(/^(\S+?)(?:은|는) /)?.[1];
    if(!body||body.length<20||!publisher||/\.\.|…$/.test(body))continue;
    if(!/다\.?$/.test(body)&&!sentimentPhrase(body))continue;
    // 12/14: a bond-market wire ('…국고채 금리가 장기물을 중심으로 하락 마감했다') was quoted as the stock article's cause.
    // A quote about rates or bonds that never names an index or a stock is skipped for the next one.
    if(/국고채|채권|국채|금리가|금리는/.test(body)&&!/코스피|코스닥|주가|지수|종목|주식/.test(body))continue;
    out.push({publisher,body:body.replace(/\.$/,''),...(p.source?.url?{url:p.source.url}:{})});
  }
  return out;
}
/**
 * The session's own date ('…코스피가 22일 2% 넘게 하락했다') is read as the same day's move ('3% 가까이' is a qualifier in
 * koreaCauseLine) for the cause check; the printed quote keeps its own words. Before 12/22 such a same-day quote was
 * rejected as a dated (other-day) line and printed after the flows instead of after the lead.
 */
function sameDayBody(body:string,day:number):string {
  // Review 8892afa: '11월 22일' is another day, so only a bare session day is dropped (not one after a month).
  return body.replace(new RegExp(`(^|(?<!월)\\s)${day}일 `),'$1');
}
/**
 * The wire quote the Korea article prints first when it is a same-session cause line, or null. The Korea title takes its
 * cause only from this quote (MO-2 re-review 2a5912b: a topic seen only in an unprinted paragraph must not reach the title).
 */
export function printedKoreaCauseQuote(deepSections:ArticleDeepSection[],sessionDate:string,change:number|null):string|null {
  if(change===null)return null;
  const view={deepSections,sessionDate,issueDate:sessionDate} as unknown as KoreaMarketDailyViewModel;
  const lead=quote(view,change);if(!lead)return null;
  const same=sameDayBody(lead.body,Number(sessionDate.slice(8,10)));
  // MO-111: the title takes the same anchored cause line on a day under 1% too (the body prints this quote either way);
  // only the 1%+ lead placement (leadCause) keeps the size gate.
  return koreaCauseShape(same,change)?same:null;
}
/** The first printed quote when it is a same-direction sentiment phrase that leads a 1%+ day ('…에 투심 위축'), or null. */
export function printedKoreaSentimentQuote(deepSections:ArticleDeepSection[],sessionDate:string,change:number|null):{body:string;url?:string}|null {
  if(change===null)return null;
  const lead=quote({deepSections,sessionDate,issueDate:sessionDate} as unknown as KoreaMarketDailyViewModel,change);
  return lead&&sentimentPhrase(lead.body)&&leadCause(lead.body,change)?{body:lead.body,...(lead.url?{url:lead.url}:{})}:null;
}
function quote(view:KoreaMarketDailyViewModel,change:number|null):{publisher:string;body:string;url?:string}|null {
  const all=quotes(view),day=Number((view.sessionDate??view.issueDate).slice(8,10));
  return (change!==null?all.find(item=>leadCause(sameDayBody(item.body,day),change)):undefined)??all.find(item=>/다$/.test(item.body))??null;
}
const RATING:Record<string,string>={buy:'매수','strong buy':'강력 매수',outperform:'시장수익률 상회',hold:'중립',neutral:'중립',marketperform:'중립',sell:'매도',underperform:'시장수익률 하회','trading buy':'단기 매수'};
// Same as INDEX_SUBJECT in operations/market-deep-sections.ts (an index sentence is not a stock's reason, MOT-061).
const INDEX_SUBJECT=/^(?:(?:이날|오늘|\d{1,2}일)\s+)?(?:(?:국내\s+)?(?:유가증권시장|코스닥시장)에서\s+)?(?:코스피|코스닥(?!시장에서)|지수|증시|국내 증시|유가증권시장(?!에서))/;
/** Target against the KRX close in percent, or null; outside −50%..+80% the target is treated as unreliable (review of 8526120). */
export const TARGET_BAND={low:-50,high:80} as const;
function reportSentence(section:ArticleDeepSection|undefined,company:string,sessionDate?:string|null,close?:number|null):string {
  const report=section?.paragraphs.find(p=>p.report&&(p.report.company??'')===company)?.report;if(!report||!report.date)return '';
  const rating=report.rating?(RATING[report.rating.trim().toLowerCase()]??report.rating.trim()):'',parsed=report.target?num(report.target):NaN;
  // Review of 8526120: with a KRX close, a target outside the band is not printed at all (DS투자증권 53만원 vs 179,000원 = +196%),
  // and one inside it carries its gap to the close in the same clause, so broker and target are not restated later.
  const gap=close&&close>0&&Number.isFinite(parsed)&&parsed>0?(parsed/close-1)*100:null;
  const target=gap!==null&&(gap<TARGET_BAND.low||gap>TARGET_BAND.high)?NaN:parsed;
  const gapNote=gap!==null&&Number.isFinite(target)&&Math.abs(gap)>=0.05&&sessionDate?`(${Number(sessionDate.slice(8,10))}일 종가 대비 ${gap>0?'+':'-'}${Math.abs(gap).toFixed(1)}%)`:'';
  const what=[rating?`투자의견 '${rating}'`:'',Number.isFinite(target)&&target>0?`목표주가 ${wonPrice(target)}${gapNote}`:''].filter(Boolean);
  if(!what.length)return '';
  // 12/24 daily M5: '지난 23일 낸' in the 12/23 article read oddly; a report from the session day itself is '이날 낸'.
  // 12/24 depth review: a report from another month is dated in full, and one dated after the session is not printed.
  const when=sessionDate?reportWhen(report.date,sessionDate):`지난 ${Number(report.date.slice(8,10))}일`;if(!when)return '';
  return ` ${josa(report.broker,'은','는')} ${when} 낸 ${company} 보고서에서 ${what.length===2?`${josa(what[0]!,'과','와')} ${what[1]}`:what[0]}${josa(what.length===2?what[1]!:what[0]!,'을','를').slice(-1)} 제시했다.`;
}
function streak(view:KoreaMarketDailyViewModel):{days:number;up:boolean}|null {const match=(view.narrative?.analysis??[]).join(' ').match(/코스피는 (\d+)거래일 연속 (상승|하락)/);return match?{days:Number(match[1]),up:match[2]==='상승'}:null}
// Review 3bb60d4: a facts line is used only when its close is the printed close (same session, same source).
function indexFactLine(view:KoreaMarketDailyViewModel,name:'코스피'|'코스닥',level:string):string {
  const line=(view.narrative?.facts??[]).find(item=>item.startsWith(name))??'',close=line.match(/^\S+ ([\d,]+(?:\.\d+)?)(?:으로|로) 마감해/)?.[1];
  return close&&Math.abs(num(close)-num(level))<0.005?line:'';
}
function fiveDay(view:KoreaMarketDailyViewModel,name:'코스피'|'코스닥',level:string):{pct:number;up:boolean}|null {
  const m=indexFactLine(view,name,level).match(/최근 5거래일 기준으로는 ([\d.]+)% (상승|하락)했다/);
  return m?{pct:Number(m[1]),up:m[2]==='상승'}:null;
}
function peakGap(view:KoreaMarketDailyViewModel,name:'코스피'|'코스닥',level:string):{level:string;month:number;day:number;gap:number}|null {
  const m=indexFactLine(view,name,level).match(/최근 10거래일 종가 고점\(([\d,.]+), \d{4}-(\d{2})-(\d{2})\)보다 ([\d.]+)% 낮다/);
  return m&&Number(m[4])>=0.05?{level:m[1]!,month:Number(m[2]),day:Number(m[3]),gap:Number(m[4])}:null;
}
function tenDay(view:KoreaMarketDailyViewModel):{days:number;mark:'높'|'낮'}|null {
  const kospiFacts=(view.narrative?.facts??[]).find(item=>item.startsWith('코스피'))??'',analysis=(view.narrative?.analysis??[]).join(' ').split(/코스닥/)[0]??'';
  const match=`${kospiFacts} ${analysis}`.match(/최근 (\d+)거래일 종가 가운데 가장 (높|낮)/);return match?{days:Number(match[1]),mark:match[2] as '높'|'낮'}:null}
function fx(view:KoreaMarketDailyViewModel):{level:string;diff:number|null;pct:string|null;down:boolean;small?:boolean}|null {
  const item=view.fxAndSupporting.find(metric=>/원·달러|USD/i.test(metric.label));if(!item)return null;
  const comment=(view.deepSections??[]).find(section=>section.key==='korea-fx-comment')?.paragraphs.map(p=>p.text).join(' ')??'';
  const match=comment.match(/([\d.]+)원\(([\d.]+)%\) (내렸|내린|올랐|오른)/);
  const level=item.displayValue.replace(/\s*\(.*\)\s*$/,'').replace(/\s*원$/,'');
  if(match)return {level,diff:Number(match[1]),pct:match[2]!,down:/^내/.test(match[3]!)};
  // 12/24 depth review: a move under 1원 is written '…비슷한 수준을 유지했다(-0.9원)' by the comment; the signed figure is
  // the same collected change, so it is printed as one ('전 거래일보다 0.9원 내렸다'). The comment must name the same level.
  const small=comment.includes(`${level}원`)?comment.match(/비슷한 수준을 유지했다\(([+\-])([\d.]+)원\)/):null;
  if(small&&Number(small[2])>0)return {level,diff:Number(small[2]),pct:null,down:small[1]==='-',small:true};
  return {level,diff:null,pct:null,down:item.direction==='DOWN'};
}

const P=(text:string)=>`<p style="font-size:17px;line-height:1.85;margin:0 0 1.25em;word-break:keep-all;letter-spacing:-.2px">${text}</p>`;
const H2=(text:string)=>`<h2 style="font-size:18px;line-height:1.45;margin:1.8em 0 .7em;font-weight:700;letter-spacing:-.3px;color:${INK}">${esc(text)}</h2>`;

/** How the stock figures were read (MOT-060; Luin 2026-12-04: each row keeps its own basis and time). */
function timeNote(row:Stock):string {return `(${basisLabel(row)})`}
function basisCaption(rows:Stock[]):string {
  const one=sharedBasis(rows),src=basisSources(rows);
  return `${one?`${one} 기준`:`종목별 기준: ${rows.map(row=>`${row.name} ${basisLabel(row)}`).join(', ')}`}${src?`, ${src}`:''}`;
}
const KR_INDEX_WORD=/(?:코스피(?! ?200)(?!\d)|국내 ?증시|한국 ?증시|국내 ?주식시장)/;
// Review a8604af: only the session's own close may follow the index word ('코스피가 5% 넘게 급락했다', '코스피를 덮쳤다');
// give-backs, the open, forecasts, other days and other markets are rejected.
const KR_TAIL_DOWN=/^(?:가|는|도|를)?\s?(?:[\d.,]+% ?(?:대|넘게|가량|안팎|이상|가까이)? ?)?(?:급락했다|하락했다|하락 마감했다|내렸다|밀렸다|약세로 마감했다|덮쳤다|끌어내렸다)$/;
const KR_TAIL_UP=/^(?:가|는|도|를)?\s?(?:[\d.,]+% ?(?:대|넘게|가량|안팎|이상|가까이)? ?)?(?:급등했다|상승했다|상승 마감했다|올랐다|강세로 마감했다|끌어올렸다|밀어올렸다)$/;
const KR_CAUSE_REJECT=/전망|예상|가능성|할 것|것으로|[ㄹ을] 수|할 수|우려가 크|듯|관측|불가피|여부|뉴욕|미 증시|미국 증시|나스닥|다우|S&P|일본|중국|대만|유럽|홍콩|아시아|닛케이|항셍|선물|지난|이번 ?주|전일|전날|어제|\d+일|반납|줄였|출발|급등락/;
/** A quote that states why KOSPI moved this session: names the index after a cause clause and ends with the same-direction close. */
export function koreaCauseLine(body:string,change:number):boolean {
  return Math.abs(change)>=1&&koreaCauseShape(body,change);
}
/**
 * MO-111: the cause-line test without the 1% gate, for the title (printedKoreaCauseQuote). Every other rule is the same:
 * an anchored '<cause>에 코스피 … <same-direction close>' with no forecast, other day or other market, and any stated size
 * must fit the measured close. A flat day (보합, under 0.005%) has no direction and never matches.
 */
export function koreaCauseShape(body:string,change:number):boolean {
  if(Math.abs(change)<0.005||KR_CAUSE_REJECT.test(body))return false;
  const m=body.match(KR_INDEX_WORD);if(!m||m.index===undefined||m.index<=0)return false;
  if(!/(?:에|며|면서|으로|로|여파|영향|속|가)\s/.test(body.slice(0,m.index)+' '))return false;
  const tail=body.slice(m.index+m[0].length).trim();
  if(!(change<0?KR_TAIL_DOWN:KR_TAIL_UP).test(tail))return false;
  // MO-111 review of f98df18: under 1%, a sharp-move word (급락·급등·덮쳤다·끌어내렸다) needs a stated size that fits.
  if(Math.abs(change)<1&&KR_SHARP.test(tail)&&!KR_SIZE.test(tail))return false;
  return koreaPctFits(tail,change);
}
/** Sharp-move wording that a sub-1% day may carry only with a stated, fitting size (MO-111). */
export const KR_SHARP=/급락|급등|덮쳤다|끌어내렸다/;
const KR_SIZE=/[\d.,]+%/;
/** The first size the text states ('2% 넘게', '1%대', '3% 가까이', '0.4%') fits the measured KOSPI change; no size: true.
 * Pass only the KOSPI part of a line (the tail after the index word, or the size captured in a title shape). */
export function koreaPctFits(text:string,change:number):boolean {
  const pct=text.match(/([\d.,]+)% ?(대|넘게|가량|안팎|이상|가까이)?/);if(!pct)return true;
  const p=Number((pct[1]??'').replace(/,/g,'')),a=Math.abs(change),q=pct[2];
  if(q==='넘게'||q==='이상')return p<=a&&a<p+2;
  if(q==='대')return Math.floor(a)===Math.floor(p);
  // 'N% 가까이' says the move was just under N (review 8892afa; within half a point, review 3bb60d4).
  if(q==='가까이')return p>=a&&p-a<0.5;
  return Math.abs(p-a)<0.5;
}
/**
 * 12/22 length review: the large caps (korea-largecaps, KRX regular closes only) that are not already in the search-top
 * paragraph, grouped against the KOSPI move like that paragraph. Fewer than three left, or no KOSPI change: nothing.
 */
/** Large-cap KRX regular closes of the printed session (12/24 depth review: a row from another trade date is dropped). */
export function capRecords(view:KoreaMarketDailyViewModel):StockQuoteRecord[] {
  const date=view.sessionDate??view.issueDate,section=(view.deepSections??[]).find(item=>item.key==='korea-largecaps');
  return (section?.records??[]).filter(r=>r.basis==='KRX_REGULAR_CLOSE'&&r.price>0&&Number.isFinite(r.changePct)&&(!r.tradeDate||r.tradeDate===date));
}
export function largeCaps(view:KoreaMarketDailyViewModel,shown:Set<string>,index:number|null):{head:string;text:string}|null {
  const rows=capRecords(view).filter(r=>!shown.has(r.name));
  if(rows.length<3||index===null)return null;
  // Compared as printed (two decimals): review 50b91e1 — a move equal to the index is neither above nor below it.
  const r2=(value:number)=>Math.round(value*100)/100,idx=r2(index),ch=(r:StockQuoteRecord)=>r2(r.changePct);
  const up=rows.filter(r=>ch(r)>0),down=rows.filter(r=>ch(r)<0),flat=rows.filter(r=>ch(r)===0),sorted=rows.slice().sort((a,b)=>ch(b)-ch(a));
  // Printed with the rounded change the groups use (review 54cf786: +0.004% was '+0.00%' in the 보합 group).
  const signed=(value:number)=>`${value>0?'+':value<0?'-':''}${pct2(value)}%`,list=(items:typeof rows)=>items.map(r=>`${r.name}(${signed(ch(r))})`).join(', ');
  const count=[up.length?`${up.length}종목이 오르고`:'',down.length?`${down.length}종목이 내렸다`:''].filter(Boolean).join(' ');
  const tally=up.length===rows.length?'모두 올랐다':down.length===rows.length?'모두 내렸다':flat.length===rows.length?'모두 보합으로 마쳤다'
    :`${count.endsWith('오르고')?count.replace(/오르고$/,'올랐다'):count}${flat.length?`(보합 ${flat.length}종목)`:''}`;
  const parts=[`${shown.size?'검색 상위 종목 밖의 ':''}주요 대형주 ${rows.length}종목은 ${tally}.`];
  if(idx===0){
    // A flat index has no direction to compare with: the stocks are listed by their own move.
    // Review 54cf786: when the tally already says 모두, the per-stock list is printed once, sorted, without repeating the verb.
    const one=up.length===rows.length||down.length===rows.length||flat.length===rows.length;
    if(one&&!flat.length)parts.push(`${list(up.length?sorted:sorted.slice().reverse())} 순으로 많이 ${up.length?'올랐다':'내렸다'}.`);
    else for(const [items,verb] of [[sorted.filter(r=>ch(r)>0),'올랐다'],[sorted.filter(r=>ch(r)<0).reverse(),'내렸다']] as Array<[StockQuoteRecord[],string]>)if(!one&&items.length){const text=list(items);parts.push(`${text}${josa(text,'은','는').slice(-1)} ${verb}.`)}
  }else if(flat.length<rows.length){
    const upDay=idx>0,top=upDay?sorted[0]!:sorted.at(-1)!;
    // The biggest mover is named only when it moved with the index ('가장 많이 오른' never names a stock that fell).
    const lead=(upDay?ch(top)>0:ch(top)<0)?top:null;
    if(lead)parts.push(`${upDay?'가장 많이 오른':'가장 많이 내린'} 종목은 ${ro(lead.name)} ${pct2(lead.changePct)}% ${upDay?'오른':'내린'} ${wonPrice(lead.price)}에 마감했다.`);
    const rest=sorted.filter(r=>r!==lead);
    const beat=rest.filter(r=>upDay?ch(r)>idx:ch(r)<idx),equal=rest.filter(r=>ch(r)===idx),same=rest.filter(r=>upDay?ch(r)>0&&ch(r)<idx:ch(r)<0&&ch(r)>idx);
    const zero=rest.filter(r=>ch(r)===0),other=rest.filter(r=>upDay?ch(r)<0:ch(r)>0);
    if(beat.length)parts.push(`${list(upDay?beat:beat.slice().reverse())}${lead?'도':josa(list(beat),'은','는').slice(-1)} 지수보다 ${upDay?'많이 올랐다':'많이 내렸다'}.`);
    const say=(items:StockQuoteRecord[],verb:string)=>{if(items.length){const text=list(items);parts.push(`${text}${josa(text,'은','는').slice(-1)} ${verb}.`)}};
    say(equal,`지수와 같은 폭으로 ${upDay?'올랐다':'내렸다'}`);
    say(same,upDay?'지수 상승률에는 못 미쳤다':'지수보다 덜 내렸다');
    say(zero,'보합으로 마쳤다');
    say(other,`지수와 반대로 ${upDay?'내렸다':'올랐다'}`);
  }
  const head=up.length===rows.length?'모두 상승':down.length===rows.length?'모두 하락':flat.length===rows.length?'모두 보합':up.length>down.length?`중 ${up.length}종목 상승`:down.length>up.length?`중 ${down.length}종목 하락`:'혼조';
  return {head:`주요 대형주 ${rows.length}종목 ${head}`,text:parts.join(' ')};
}
/*
 * 12/24 depth review (owner: '이걸 분석이라고 할 수 있어?', 1,322 Korean characters against ~3,300 in the top '코스피 마감'
 * posts). The pieces below print facts that every unit already carried but the press layout dropped: the session's open
 * against the previous close and against the close (korea-intraday), the two markets' flows side by side (investorFlows,
 * kosdaqFlows), every collected broker report on a printed stock with its target against the KRX close (korea-stocks),
 * and KOSDAQ's 10-session context (narrative facts). Each returns nothing when a figure is missing, from another session,
 * or inconsistent with the printed close.
 */
type Session=import('../intelligence/daily-masters.js').IndexSessionRecord;
const f2=(value:number)=>value.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
/**
 * 12/27 Korea template variation (traffic room start condition: a real post whose same-label overlap is max <=0.40 and
 * mean <=0.30). Fixed sentence frames are printed in one of three newsroom wordings that state the same facts.
 * The wording follows the session's weekday count, so consecutive trading days never share it and a rerender of the
 * same day prints the same text. Family 'b' also shifts every third day, so posts three days apart differ as well.
 */
let pinnedWording:0|1|2|null=null;
/** Tests of one wording's facts pin it and get the previous pin back to restore; production never calls this. */
export function pinKoreaWording(value:0|1|2|null):0|1|2|null {const previous=pinnedWording;pinnedWording=value;return previous}
export function koreaWording(date:string,key:string,family:'a'|'b'='a'):number {
  if(pinnedWording!==null)return pinnedWording;
  const day=Math.floor(Date.parse(`${date.slice(0,10)}T00:00:00Z`)/86400000);if(!Number.isFinite(day))return 0;
  const s=day+3,week=Math.floor(s/7),dow=((s%7)+7)%7,wd=week*5+Math.min(dow,5);
  let h=0;for(const c of key)h=(h*31+c.charCodeAt(0))>>>0;
  return ((wd+(family==='b'?Math.floor(wd/3):0)+h)%3+3)%3;
}
const pick=<T,>(date:string,key:string,family:'a'|'b',options:[T,T,T]):T=>options[koreaWording(date,key,family)]!;
/** The day's row only when it is the printed session and close and its prices are consistent (open inside the range). */
export function sessionRow(view:KoreaMarketDailyViewModel,index:'KOSPI'|'KOSDAQ',level:string|null|undefined):Session|null {
  const date=view.sessionDate??view.issueDate,row=((view.deepSections??[]).find(item=>item.key==='korea-intraday')?.intraday??[]).find(item=>item.index===index);
  if(!row||!level||row.tradeDate!==date||!Number.isFinite(row.changePct)||Math.abs(row.close-num(level))>=0.005)return null;
  if(!(row.low>0&&row.low<=row.open&&row.open<=row.high&&row.low<=row.close&&row.close<=row.high&&row.high>row.low))return null;
  return row;
}
/**
 * The open against the previous close. Only the 2-decimal change is collected, so the previous close is known within a
 * band; the gap is printed at the precision every close in that band agrees on (2, else 1 decimal), otherwise null.
 */
export function openGap(row:Session):{text:string;up:boolean}|null {
  // A collected previous close is used when its change rounds to the collected change (same session pair).
  const prev=typeof row.prevClose==='number'&&row.prevClose>0&&Math.abs((row.close/row.prevClose-1)*100-row.changePct)<0.006?row.prevClose:null;
  if(prev!==null){const g=(row.open/prev-1)*100,x=Math.abs(g).toFixed(2);return Number(x)>0?{text:`${x}%`,up:g>0}:null}
  const prevLo=row.close/(1+(row.changePct+0.005)/100),prevHi=row.close/(1+(row.changePct-0.005)/100);
  const a=(row.open/prevHi-1)*100,b=(row.open/prevLo-1)*100;
  if(!(Number.isFinite(a)&&Number.isFinite(b))||Math.sign(a)!==Math.sign(b)||a===0)return null;
  for(const digits of [2,1]){const x=Math.abs(a).toFixed(digits),y=Math.abs(b).toFixed(digits);if(x===y&&Number(x)>0)return {text:`${x}%`,up:a>0}}
  // The band straddles a rounding step: the gap is stated as more than the band's lower edge ('3.9% 넘게').
  const floor=Math.floor(Math.min(Math.abs(a),Math.abs(b))*10)/10;
  return floor>=0.1?{text:`${floor.toFixed(1)}% 넘게`,up:a>0}:null;
}
/** One sentence on how the index went from its open to its close; every clause is a comparison of collected prices. */
export function openToClose(name:'코스피'|'코스닥',row:Session,plain=false):string|null {
  if(row.changePct===0)return null;
  const gap=openGap(row),up=row.changePct>0,diff=Math.abs(row.close-row.open),pts=pick(row.tradeDate,`pts-${name}`,'a',[`시가보다 ${f2(diff)}포인트 ${row.close>row.open?'높은':'낮은'} ${f2(row.close)}에 마감했다`,`시가 대비 ${f2(diff)}포인트 ${row.close>row.open?'오른':'내린'} ${f2(row.close)}에 장을 마쳤다`,`시가와 비교해 ${f2(diff)}포인트 ${row.close>row.open?'높은':'낮은'} ${f2(row.close)}에 거래를 마쳤다`]);
  if(!gap)return diff===0?`${josa(name,'은','는')} ${f2(row.open)}에서 출발해 시가와 같은 수준에서 마감했다.`:`${josa(name,'은','는')} ${f2(row.open)}에서 출발해 ${pts}.`;
  const start=`${josa(name,'은','는')} ${gap.text} ${gap.up?'오른':'내린'} ${f2(row.open)}에서 출발`;
  if(gap.up!==up)return `${start}했지만 ${up?'상승':'하락'}으로 돌아서 ${pts}.`;
  if(diff===0)return `${start}해 시가와 같은 수준에서 마감했다.`;
  // Review of 8526120 (N1): when the lead already told the give-back from the high or low ('낙폭을 줄였'), the session
  // sentence states the prices only, so the two paragraphs never read '줄여' against '키워'.
  if(plain)return `${start}해 ${pts}.`;
  // Same direction: the close is beyond the open when the move grew (both measured from the same previous close).
  const grew=up?row.close>row.open:row.close<row.open;
  return `${start}${grew?'한 뒤':'했지만'} ${up?(grew?'상승 폭을 키워':'상승 폭을 줄여'):(grew?'낙폭을 키워':'낙폭을 줄여')} ${pts}.`;
}
/**
 * Where the close sat in the day's range (exact arithmetic on collected prices). Review of 8526120 (N4): a distance the
 * open sentence already gave (open at the high or low) and a width equal to a printed distance (close at the high or
 * low) are not stated twice.
 */
export function closeInRange(row:Session,subject='종가는',openShown=false):string|null {
  // Points are exact; a percentage is added only when it does not round to 0.00 (12/11: 0.24 points above the low).
  const away=(points:number,base:number)=>{const pct=points/base*100;return `${f2(points)}포인트${pct>=0.005?`(${pct2(pct)}%)`:''}`};
  const dh=Math.round((row.high-row.close)*100)/100,dl=Math.round((row.close-row.low)*100)/100;
  const skipHigh=openShown&&row.open===row.high,skipLow=openShown&&row.open===row.low;
  const clauses:Array<[string,string]>=[];
  if(!skipHigh)clauses.push(dh>0?[`장중 고점보다 ${away(dh,row.high)} 낮`,'']:['장중 고점과 같','']);
  if(!skipLow)clauses.push(dl>0?[`${skipHigh?'장중 ':''}저점보다 ${away(dl,row.low)} 높`,'']:[`${skipHigh?'장중 ':''}저점과 같`,'']);
  const w=f2(row.high-row.low),width=dh>0&&dl>0&&!skipHigh&&!skipLow?pick(row.tradeDate,'width','b',[` 고점과 저점의 차이는 ${w}포인트였다.`,` 장중 고가와 저가의 차이는 ${w}포인트였다.`,` 고가와 저가는 ${w}포인트 벌어졌다.`]):'';
  if(!clauses.length)return null;
  return `${subject} ${clauses.map(c=>c[0]).join('고, ')}다.${width}`;
}
const FLOW_ACTORS=['개인','외국인','기관'] as const;
/** The same three investors in both markets: where their direction differed, and the two markets combined. */
export function flowCompare(kospi:Flow[],kosdaq:Flow[]):string|null {
  const by=(list:Flow[],actor:string)=>list.find(item=>item.actor===actor)?.eok;
  const pairs=FLOW_ACTORS.map(actor=>({actor,kp:by(kospi,actor),kq:by(kosdaq,actor)}));
  if(pairs.some(p=>p.kp===undefined||p.kq===undefined||!Number.isFinite(p.kp)||!Number.isFinite(p.kq)))return null;
  const verb=(value:number)=>value>0?'순매수':'순매도';
  const split=pairs.filter(p=>p.kp!==0&&p.kq!==0&&Math.sign(p.kp!)!==Math.sign(p.kq!));
  const groups=new Map<string,string[]>();for(const p of split){const key=`${verb(p.kp!)}|${verb(p.kq!)}`;groups.set(key,[...(groups.get(key)??[]),p.actor])}
  const join=(list:string[])=>list.length===1?list[0]!:`${list.slice(0,-1).map(item=>josa(item,'과','와')).join(' ')} ${list.at(-1)}`;
  const clauses=[...groups.entries()].map(([key,actors])=>{const [a,b]=key.split('|');return `${josa(join(actors),'은','는')} 유가증권시장에서 ${a}, 코스닥시장에서 ${b}했`});
  const parts:string[]=[];
  if(clauses.length)parts.push(`${split.length===3?'세 투자 주체 모두 두 시장에서 매매 방향이 엇갈렸다. ':''}${clauses.join('고, ')}다.`);
  const total=pairs.map(p=>({actor:p.actor,eok:p.kp!+p.kq!})).filter(item=>Math.round(item.eok)!==0);
  const buy=total.filter(item=>item.eok>0).sort((a,b)=>b.eok-a.eok),sell=total.filter(item=>item.eok<0).sort((a,b)=>a.eok-b.eok);
  const clause=(list:Flow[],v:string,end:string)=>list.length===1?`${josa(list[0]!.actor,'이','가')} ${eokWon(list[0]!.eok)}어치를 ${v}${end}`:`${list.slice(0,-1).map(item=>josa(item.actor,'과','와')).join(' ')} ${josa(list.at(-1)!.actor,'이','가')} 각각 ${list.map(item=>eokWon(item.eok)).join(', ')}어치를 ${v}${end}`;
  const sum=[buy.length?clause(buy,'순매수',sell.length?'했고,':'했다.'):'',sell.length?clause(sell,'순매도','했다.'):''].filter(Boolean).join(' ');
  if(sum)parts.push(`두 시장을 합치면(잠정치 기준) ${sum}`);
  return parts.length?parts.join(' '):null;
}
const sameMonth=(a:string,b:string)=>a.slice(0,7)===b.slice(0,7);
/** '이날', '지난 21일' (same month) or '11월 28일'; null for a report dated after the session or more than 31 days before. */
export function reportWhen(reportDate:string,sessionDate:string):string|null {
  const r=Date.parse(`${reportDate.slice(0,10)}T00:00:00Z`),s=Date.parse(`${sessionDate.slice(0,10)}T00:00:00Z`);
  if(!Number.isFinite(r)||!Number.isFinite(s)||r>s||s-r>31*86400000)return null;
  if(r===s)return '이날';
  return sameMonth(reportDate,sessionDate)?`지난 ${Number(reportDate.slice(8,10))}일`:`${Number(reportDate.slice(5,7))}월 ${Number(reportDate.slice(8,10))}일`;
}
/**
 * The broker reports collected for the printed stocks beyond the one the stock paragraph already names, and each
 * target price against that stock's KRX regular close. A report on a stock not in the paragraph is not printed.
 */
/** The weekday before the session (a holiday in between only makes the window stricter). */
function previousWeekday(sessionDate:string):string {
  const d=new Date(`${sessionDate.slice(0,10)}T00:00:00Z`);do d.setUTCDate(d.getUTCDate()-1);while(d.getUTCDay()===0||d.getUTCDay()===6);
  return d.toISOString().slice(0,10);
}
export function reportParagraph(section:ArticleDeepSection|undefined,rows:Stock[],sessionDate:string,printed:string|null):string|null {
  const out:string[]=[],seen=new Set<string>();let printedSeen=false;
  const oldest=previousWeekday(sessionDate);
  for(const p of section?.paragraphs??[]){
    const report=p.report;if(!report?.company||!report.broker||!report.date)continue;
    const row=rows.find(item=>item.name===report.company);if(!row)continue;
    const key=`${report.broker}|${report.company}|${report.title}`;if(seen.has(key))continue;seen.add(key);
    // The stock paragraph already printed the first report on its stock, with its target gap (reportSentence).
    if(printed===report.company&&!printedSeen){printedSeen=true;continue}
    // Review of 8526120 (N4): the renderer cannot see the previous article, so an 'other report' line is limited to
    // reports from the session day or the weekday before it; an older one was already printable in the previous article.
    if(report.date.slice(0,10)<oldest||!reportWhen(report.date,sessionDate))continue;
    const price=row.basis==='KRX_REGULAR_CLOSE'&&typeof row.price==='number'&&row.price>0?row.price:null;
    const said=reportSentence({key:'x',title:'',paragraphs:[p]},report.company,sessionDate,price).trim();
    if(said){out.push(said);continue}
    if(!report.title)continue;
    out.push(`${josa(report.broker,'은','는')} ${reportWhen(report.date,sessionDate)} 「${report.title}」 제목의 ${report.company} 보고서를 냈다.`);
  }
  return out.length?out.join(' '):null;
}
/** Lead, index, flow and quote paragraphs plus the two subtitle lines, all from verified figures. */
export function koreaPressText(view:KoreaMarketDailyViewModel):{dek:string[];paragraphs:string[];tallyAfter:number;sessionHead:string|null;sessionParagraph:string|null;sessionRows:Session[];stockHead:string|null;stockParagraphs:string[];capHead:string|null;capParagraph:string|null;fxHead:string|null;fxParagraph:string|null;closing:string|null;keyPoints:string[]} {
  const {kospi,kosdaq}=indexes(view),flow=flows(view),{rows,section}=stocks(view),q=quote(view,indexes(view).kospi?.change??null),fxv=fx(view),s=streak(view),high=tenDay(view);
  const day=Number((view.sessionDate??view.issueDate).slice(8,10)),D=view.sessionDate??view.issueDate;
  const lead=flow.slice().sort((a,b)=>Math.abs(b.eok)-Math.abs(a.eok))[0];
  const paragraphs:string[]=[],dek:string[]=[];
  let leadOpen=false,leadTurn=false;
  if(kospi&&kospi.change!==null){
    const up=kospi.change>=0,abs=Math.abs(kospi.change),word=abs>=1&&abs-Math.floor(abs)>=0.1?`${Math.floor(abs)}% 넘게`:`${pct2(abs)}%`;
    const level=num(kospi.level),band=level>=1000?`${(Math.floor(level/10)*10).toLocaleString('en-US')}선`:kospi.level;
    const who=lead?`${josa(lead.actor,'이','가')} ${leadAmount(lead.eok)} ${lead.eok>=0?'사들인':'판'} 가운데 `:'';
    // Luin MINOR 2026-12-02: when the index gave back 1% or more of its intraday move, the lead says so
    // ('코스피가 나흘째 올랐지만 장중 5,393.06에서 5,284.58로 밀렸고, 코스닥은 하락 전환했다').
    const day2=(view.deepSections??[]).find(item=>item.key==='korea-intraday')?.intraday??[],ki=day2.find(row=>row.index==='KOSPI'),kqi=day2.find(row=>row.index==='KOSDAQ');
    const f2=(v:number)=>v.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}),runWord=s&&s.up===up&&s.days>=2?`${s.days<=5?({2:'이틀',3:'사흘',4:'나흘',5:'닷새'} as Record<number,string>)[s.days]:`${s.days}거래일`}째 `:'';
    // MO-62 (12/7): KOSPI opened 1.9% up (5,341.38) and closed 0.34% down; the lead only said it trimmed losses from the low.
    // An open 1% or more against the close's direction is the session's story: '…오른 5,341.38에서 출발했지만 하락 마감해'.
    const prevClose=ki&&ki.changePct>-100?ki.close/(1+ki.changePct/100):NaN,gap=ki&&Number.isFinite(prevClose)&&prevClose>0?(ki.open-prevClose)/prevClose*100:0;
    // The open is printed, so it must be a real price inside the day's range (review BLOCKER 12/9).
    const reversed=ki&&ki.open>0&&ki.low<=ki.open&&ki.open<=ki.high&&Math.abs(ki.close-num(kospi.level))<0.005&&Math.abs(gap)>=1&&(gap>0)!==up&&ki.changePct!==0?`${pct2(Math.abs(gap))}% ${gap>0?'오른':'내린'} ${f2(ki.open)}에서 출발했지만 ${up?'상승':'하락'} 마감해 ${word} ${up?'올랐':'내렸'}`:null;
    const turned=reversed??(ki&&Math.abs(ki.close-num(kospi.level))<0.005?(up&&(ki.high-ki.close)/ki.close>=0.01?`${runWord||`${word} `}올랐지만 장중 ${f2(ki.high)}에서 ${ro(f2(ki.close))} 밀렸`:!up&&(ki.close-ki.low)/ki.close>=0.01?`${runWord||`${word} `}내렸지만 장중 ${f2(ki.low)}에서 ${ro(f2(ki.close))} 낙폭을 줄였`:null):null);
    const kqTurn=kqi&&kqi.prevChangePct!==null&&kqi.prevChangePct!==0&&kqi.changePct!==0&&Math.sign(kqi.changePct)!==Math.sign(kqi.prevChangePct)?`코스닥은 ${kqi.changePct<0?'하락':'상승'} 전환했다`:kosdaq&&kosdaq.change!==null&&(kosdaq.change>=0)!==up?`코스닥은 ${pct2(kosdaq.change)}% ${kosdaq.change>=0?'올랐다':'내렸다'}`:null;
    leadOpen=!!reversed;leadTurn=!!turned&&!reversed;
    // Order #354: the top posts give the cause in their first lines. The cause the title already carries (evidence checked in
    // collectKoreaDeep) is repeated in the first sentence, only when the quote that backs it is printed right after it.
    const titled=view.title?.match(/코스피 마감, (\S[^…]*? (?:우려|경계감|부담|공포|불안|악재|기대감|훈풍|호재|안도감))에 [\d.]+% /)?.[1];
    const cause=titled&&q&&leadCause(sameDayBody(q.body,day),kospi.change)?`${titled}에 `:'';
    paragraphs.push(turned?`${who}코스피가 ${turned}${kqTurn?`고, ${kqTurn}`:'다'}.`:`${who}코스피가 ${cause}${word} ${up?'올라':'내려'} ${band}에서 장을 마쳤다.`);
    const run=s&&s.up===up&&s.days>=2?`${s.days}거래일 연속 ${s.up?'상승':'하락'}`:'',ten=high&&((high.mark==='높')===up)?`최근 ${high.days}거래일 종가 가운데 가장 ${high.mark}다`:'';
    const extra=run&&ten?` ${run}으로, ${ten}.`:run?` ${run}이다.`:ten?` ${ten}.`:'';
    const kq=kosdaq&&kosdaq.change!==null?pick(D,'kq-close','b',[` 코스닥지수는 ${pct2(kosdaq.change)}% ${kosdaq.change>=0?'오른':'내린'} ${ro(kosdaq.level)} 거래를 마쳤다.`,` 코스닥은 ${kosdaq.level}에 마감해 ${pct2(kosdaq.change)}% ${kosdaq.change>=0?'상승':'하락'}했다.`,` 코스닥지수는 ${pct2(kosdaq.change)}% ${kosdaq.change>=0?'올라':'내려'} ${kosdaq.level}에 장을 마쳤다.`]):'';
    // 12/22 length review: the press layout dropped the collected intraday range (korea-intraday). When the lead has not
    // already told the session's swing, the range is stated as a fact after the close.
    const okDay=(row:typeof ki,level:string)=>!!row&&row.low>0&&row.high>row.low&&row.low<=row.close&&row.close<=row.high&&Math.abs(row.close-num(level))<0.005;
    // 12/22 length review: whether the index ever crossed the previous close. The previous close is derived from the
    // 2-decimal change, so the claim is made only when the day's high (low) clears every close that rounds to it.
    const never=(row:NonNullable<typeof ki>)=>row.changePct<0?row.high<row.close/(1+(row.changePct+0.005)/100):row.changePct>0&&row.low>row.close/(1+(row.changePct-0.005)/100);
    const range=!turned&&okDay(ki,kospi.level)?`${pick(D,'kp-range','a',[` 장중에는 ${f2(ki!.low)}에서 ${f2(ki!.high)} 사이를 오갔`,` 하루 동안 ${f2(ki!.low)}~${f2(ki!.high)} 범위에서 움직였`,` 이날 지수는 ${josa(f2(ki!.low),'과','와')} ${f2(ki!.high)} 사이에서 등락했`])}${never(ki!)?`고, 장중 내내 전 거래일 종가를 ${up?'웃돌았다':'밑돌았다'}.`:'다.'}`:'';
    // The previous session's move (korea-intraday prevChangePct) when today reversed it: '전 거래일 2.72% 올랐던 지수는 하루 만에 하락 전환했다'.
    const flip=(row:typeof ki)=>row&&row.prevChangePct!==null&&row.prevChangePct!==0&&row.changePct!==0&&Math.sign(row.prevChangePct)!==Math.sign(row.changePct)?row:null;
    // Review 46b71a4: only the previous session is collected, so the length of the earlier run ('N일 만에') is not claimed.
    const kpFlip=okDay(ki,kospi.level)?flip(ki):null,back=kpFlip&&!reversed?` 직전 거래일 ${pct2(Math.abs(kpFlip.prevChangePct!))}% ${kpFlip.prevChangePct!>0?'오른':'내린'} 뒤 ${kpFlip.changePct>0?'상승':'하락'}으로 돌아섰다.`:'';
    // 12/22 length review: the collected 5-session change and the gap to the 10-session closing high (narrative facts,
    // printed in the old layout) are stated after the range. A 10-day high already told by 'ten' is not repeated.
    const wk=fiveDay(view,'코스피',kospi.level),pk=ten?null:peakGap(view,'코스피',kospi.level);
    const week=wk&&wk.pct>0?` 최근 5거래일로는 ${pct2(wk.pct)}% ${wk.up?'올랐':'내렸'}${pk?'고':'다.'}`:'';
    const peak=pk?`${week?', ':' 최근 '}${pick(D,'kp-peak','b',[`10거래일 종가 고점(${pk.month}월 ${pk.day}일 ${pk.level})보다 ${pct2(pk.gap)}% 낮다.`,`10거래일 종가 고점(${pk.month}월 ${pk.day}일 ${pk.level})과 비교하면 ${pct2(pk.gap)}% 낮은 수준이다.`,`10거래일 종가 고점인 ${pk.month}월 ${pk.day}일 ${josa(pk.level,'을','를')} ${pct2(pk.gap)}% 밑돈다.`])}`:'';
    const kw=kosdaq?fiveDay(view,'코스닥',kosdaq.level):null,kqWeek=kq&&kw&&kw.pct>0?` 5거래일로는 ${pct2(kw.pct)}% ${kw.up?'올랐다':'내렸다'}.`:'';
    // KOSDAQ gets the same collected facts: the reversal of the previous session (unless the lead already said it) and the day's range.
    const kqFlip=kq&&kosdaq&&!(turned&&kqTurn)&&okDay(kqi,kosdaq.level)?flip(kqi):null,kqBack=kqFlip?` 전 거래일 ${pct2(Math.abs(kqFlip.prevChangePct!))}% ${kqFlip.prevChangePct!>0?'오른':'내린'} 뒤 ${kqFlip.changePct>0?'상승':'하락'} 전환했다.`:'';
    const kqRange=kq&&kosdaq&&okDay(kqi,kosdaq.level)?pick(D,'kq-range','a',[` 장중 고점은 ${f2(kqi!.high)}, 저점은 ${josa(f2(kqi!.low),'이었다','였다')}.`,` 장중에는 ${f2(kqi!.low)}~${f2(kqi!.high)} 범위에서 움직였다.`,` 장중 최고 ${f2(kqi!.high)}, 최저 ${josa(f2(kqi!.low),'이었다','였다')}.`]):'';
    // 12/24 depth review: KOSDAQ's collected context (narrative facts, same close): a continued move from the previous
    // session, the 10-session closing high it set or the gap to it.
    const kqRow=kq&&kosdaq&&kosdaq.change!==null?sessionRow(view,'KOSDAQ',kosdaq.level):null;
    const kqSame=kqRow&&!kqBack&&kqRow.prevChangePct!==null&&kqRow.prevChangePct!==0&&kqRow.changePct!==0&&Math.sign(kqRow.prevChangePct)===Math.sign(kqRow.changePct)?` 전 거래일(${kqRow.prevChangePct>0?'+':'-'}${pct2(kqRow.prevChangePct)}%)에 이어 ${kqRow.changePct>0?'올랐다':'내렸다'}.`:'';
    const kqLine=kq&&kosdaq?indexFactLine(view,'코스닥',kosdaq.level):'',kqHigh=kqLine&&kosdaq!.change!==null&&kosdaq!.change>0&&/최근 10거래일 종가 가운데 가장 높은 수준이다/.test(kqLine)?(ten&&high?.mark==='높'?' 코스닥도 10거래일 중 가장 높은 종가를 기록했다.':' 최근 10거래일 종가 가운데 가장 높다.'):'';
    const kqPk=kq&&kosdaq&&!kqHigh?peakGap(view,'코스닥',kosdaq.level):null,kqPeak=kqPk?pick(D,'kq-peak','a',[` 10거래일 종가 고점(${kqPk.month}월 ${kqPk.day}일 ${kqPk.level})보다는 ${pct2(kqPk.gap)}% 낮다.`,` 10거래일 종가 고점(${kqPk.month}월 ${kqPk.day}일 ${kqPk.level})과 비교하면 ${pct2(kqPk.gap)}% 낮다.`,` 10거래일 종가 고점(${kqPk.month}월 ${kqPk.day}일 ${kqPk.level})에는 ${pct2(kqPk.gap)}% 못 미친다.`]):'';
    paragraphs.push(`${pick(D,'kp-close','a',[`${day}일 유가증권시장에서 코스피는 전 거래일보다 ${pct2(kospi.change)}% ${up?'오른':'내린'} ${ro(kospi.level)} 마감했다.`,`코스피는 ${day}일 유가증권시장에서 전 거래일 대비 ${pct2(kospi.change)}% ${up?'상승':'하락'}한 ${ro(kospi.level)} 마감했다.`,`${day}일 코스피는 전 거래일보다 ${pct2(kospi.change)}% ${up?'올라':'내려'} ${kospi.level}에 거래를 마쳤다.`])}${extra}${back}${range}${week}${peak}${kq}${kqBack}${kqSame}${kqRange}${kqWeek}${kqHigh}${kqPeak}`);
    if(s&&s.up===up&&s.days>=2)dek.push(`${lead?`${lead.actor} ${eokWonRounded(lead.eok)} ${lead.eok>=0?'순매수':'순매도'}…`:''}${s.days===2?'이틀':s.days===3?'사흘':s.days===4?'나흘':`${s.days}거래일`}째 ${up?'올라':'내려'}${high&&((high.mark==='높')===up)?` ${high.days}거래일 중 ${up?'최고치':'최저치'}`:''}`);
    else if(lead)dek.push(`${lead.actor} ${eokWonRounded(lead.eok)} ${lead.eok>=0?'순매수':'순매도'}${kosdaq&&kosdaq.change!==null?`…코스닥 ${pct2(kosdaq.change)}% ${kosdaq.change>=0?'상승':'하락'}`:''}`);
  }
  if(flow.length){
    const buyers=flow.filter(item=>item.eok>0).sort((a,b)=>b.eok-a.eok),sellers=flow.filter(item=>item.eok<0).sort((a,b)=>a.eok-b.eok);
    const clause=(list:Flow[],verb:string)=>list.length===1?`${josa(list[0]!.actor,'은','는')} ${eokWon(list[0]!.eok)}어치를 ${verb}`:`${list.slice(0,-1).map(item=>josa(item.actor,'과','와')).join(' ')} ${josa(list[list.length-1]!.actor,'은','는')} 각각 ${list.map(item=>eokWon(item.eok)).join(', ')}어치를 ${verb}`;
    const parts=[buyers.length?clause(buyers,'순매수했다.'):'',sellers.length?clause(sellers,'순매도했다.'):''].filter(Boolean);
    // 12/22 length review: the KOSDAQ flows (same Naver trend API, same session) follow in the same form.
    const kq=flows({...view,investorFlows:view.kosdaqFlows??[]}),kqBuy=kq.filter(item=>item.eok>0).sort((a,b)=>b.eok-a.eok),kqSell=kq.filter(item=>item.eok<0).sort((a,b)=>a.eok-b.eok);
    // Review 474ee1f: subject marker 이/가 after '코스닥시장에서는' (no double topic marker), one sentence.
    const subj=(list:Flow[],verb:string)=>list.length===1?`${josa(list[0]!.actor,'이','가')} ${eokWon(list[0]!.eok)}어치를 ${verb}`:`${list.slice(0,-1).map(item=>josa(item.actor,'과','와')).join(' ')} ${josa(list[list.length-1]!.actor,'이','가')} 각각 ${list.map(item=>eokWon(item.eok)).join(', ')}어치를 ${verb}`;
    const kqText=kq.length===3?[kqBuy.length?subj(kqBuy,kqSell.length?'순매수했고,':'순매수했다.'):'',kqSell.length?subj(kqSell,'순매도했다.'):''].filter(Boolean).join(' '):'';
    if(parts.length)paragraphs.push(`${pick(D,'flows','b',['유가증권시장에서','투자자별로는 유가증권시장에서','유가증권시장 수급을 보면'])} ${parts.join(' ')}${kqText?` 코스닥시장에서는 ${kqText}`:''}`);
    const compare=kqText&&flow.length===3?flowCompare(flow,kq):null;if(compare)paragraphs.push(compare);
  }
  // Clark M5 (12/11 국내): on 5.36% down the CPI cause sat in the fourth paragraph while the wire led with it. On a 1%+ day a
  // quote that explains the KOSPI move in the same direction follows the first sentence; otherwise it stays after the flows.
  // MO-73: the paragraph the rise/fall tally follows. It moves past the lead cause quotes so M5 keeps them next to the lead.
  let tallyAfter=0;
  if(q){const line=`${josa(q.publisher,'은','는')} "${q.body}"${quotative(q.body)} 전했다.`;
    if(kospi&&kospi.change!==null&&leadCause(sameDayBody(q.body,day),kospi.change)&&paragraphs.length){paragraphs.splice(1,0,line);tallyAfter=1;}else paragraphs.push(line);
    // 12/22 length review: a second outlet's cause quote (korea-causes) was collected but never printed. One more quote is
    // added when it comes from another outlet, explains the move in the same direction and is not the same sentence.
    const change=kospi?.change??null,second=change===null?undefined:quotes(view).find(item=>item.publisher!==q.publisher&&/다$/.test(item.body)&&leadCause(sameDayBody(item.body,day),change)&&!item.body.includes(q.body)&&!q.body.includes(item.body));
    if(second){paragraphs.splice(paragraphs.indexOf(line)+1,0,`${second.publisher}도 "${second.body}"${quotative(second.body)} 전했다.`);if(tallyAfter)tallyAfter=2;}}
  // 12/24 depth review: the session from open to close (korea-intraday), apart from what the lead already said.
  const kpRow=kospi&&kospi.change!==null?sessionRow(view,'KOSPI',kospi.level):null,kqRow=kosdaq&&kosdaq.change!==null?sessionRow(view,'KOSDAQ',kosdaq.level):null;
  const sessionRows=[kpRow,kqRow].filter((row):row is Session=>row!==null);
  const sessionLines=[kpRow&&!leadOpen?openToClose('코스피',kpRow,leadTurn):null,kpRow&&!leadTurn?closeInRange(kpRow,leadOpen?'코스피 종가는':'종가는',!leadOpen):null,kqRow?openToClose('코스닥',kqRow):null].filter((line):line is string=>!!line);
  const kpGap=kpRow?openGap(kpRow):null;
  // Review of 8526120 (N2): when the lead already gave the open and its gap, the heading names the prices only.
  const sessionHead=!sessionLines.length?null:kpRow&&kpRow.changePct!==0?(kpGap&&!leadOpen?`코스피 ${kpGap.text} ${kpGap.up?'상승':'하락'} 출발…${pct2(kpRow.changePct)}% ${kpRow.changePct>0?'상승':'하락'} 마감`:`코스피 시가 ${f2(kpRow.open)}, 종가 ${f2(kpRow.close)}`):kqRow?`코스닥 시가 ${f2(kqRow.open)}, 종가 ${f2(kqRow.close)}`:null;
  const sessionParagraph=sessionLines.length?sessionLines.join(' '):null;
  let stockHead:string|null=null;const stockParagraphs:string[]=[];
  if(rows.length>=2&&kospi&&kospi.change!==null){
    const index=kospi.change,sorted=rows.slice().sort((a,b)=>b.change-a.change),up=rows.filter(row=>row.change>0).length,down=rows.filter(row=>row.change<0).length;
    const strong=index>=0?sorted.slice(0,2):sorted.slice(-2).reverse();
    stockHead=`${strong.map(row=>row.name).join('·')} ${index>=0?'강세':'약세'}…투자자 관심 ${rows.length}종목 ${up===rows.length?'모두 올라':down===rows.length?'모두 내려':`중 ${up}종목 상승`}`;
    // MOT-060 (Luin DISAGREE 2026-12-01): Naver's daily row keeps moving with after-hours trading after 15:30, so the
    // price is not a verified regular-session close. No won price is printed; changes are stated at writing time.
    // Luin 2026-12-02: when some stocks have a proven KRX close and others do not, the proven ones are written as closes
    // with prices and the others are named apart with the time their figure was read.
    const provenRows=rows.filter(row=>row.basis==='KRX_REGULAR_CLOSE'&&typeof row.price==='number'),otherRows=rows.filter(row=>!provenRows.includes(row));
    const body=provenRows.length>=2&&otherRows.length?provenRows:rows,bodySorted=body.slice().sort((a,b)=>b.change-a.change);
    const beat=bodySorted.filter(row=>row.change>index),lag=bodySorted.filter(row=>row.change<=index);
    const first=index>=0?beat.slice(0,2):lag.slice(-2).reverse();
    // Signed changes (Luin 2026-12-02: '현대차(1.06%)' lost its minus sign on a mixed day). Each group gets a verb that
    // matches its own direction, not only its position against the index.
    const signed=(value:number)=>`${value>0?'+':value<0?'-':''}${pct2(value)}%`;
    // A row whose basis differs from the paragraph's names its own (Luin 2026-12-04: no borrowed time).
    const shared=sharedBasis(body),own=(row:Stock)=>body.includes(row)&&shared?'':`, ${basisLabel(row)}`;
    const list=(items:Stock[])=>items.map(row=>`${row.name}(${signed(row.change)}${own(row)})`).join(', ');
    const restBeat=(index>=0?beat.slice(2):beat),restLag=(index>=0?lag:lag.slice(0,-2));
    const groups:Array<[Stock[],string]>=index>=0
      ?[[restBeat,'도 지수보다 많이 올랐다'],[restLag.filter(row=>row.change>0),'@ 지수 상승률에는 못 미쳤다'],[restLag.filter(row=>row.change===0),'@ 보합으로 마쳤다'],[restLag.filter(row=>row.change<0),'@ 내렸다']]
      :[[restLag,'도 지수보다 많이 내렸다'],[restBeat.filter(row=>row.change<0),'@ 지수보다 덜 내렸다'],[restBeat.filter(row=>row.change===0),'@ 보합으로 마쳤다'],[restBeat.filter(row=>row.change>0),'@ 올랐다']];
    // 12/11 article (rerendered 12/13): on a down day '삼성전자(-5.89%)도 지수보다 많이 내렸다' came after '현대차와 두산에너빌리티는
    // 지수보다 덜 내렸다', so its '도' pointed at the wrong sentence. The '도' group now follows the lead decliners it joins,
    // as it already did on up days.
    const tail:string[]=[];
    const regular=body.every(row=>row.basis==='KRX_REGULAR_CLOSE'&&typeof row.price==='number');
    if(first.length){
      const verb=index>=0?'오른':'내린';
      tail.push(regular
        ?pick(D,'stock-close','a',[`15시 30분 정규장 마감 기준으로 ${first.map(row=>`${josa(row.name,'이','가')} ${pct2(row.change)}% ${verb} ${wonPrice(row.price!)}`).join(', ')}에 거래를 마쳤다.`,`15시 30분 정규장 종가로는 ${first.map(row=>`${josa(row.name,'이','가')} ${pct2(row.change)}% ${verb} ${wonPrice(row.price!)}`).join(', ')}에 장을 마쳤다.`,`${first.map(row=>`${josa(row.name,'이','가')} ${pct2(row.change)}% ${verb} ${wonPrice(row.price!)}`).join(', ')}에 거래를 마쳤다(15시 30분 정규장 종가).`])
        :shared
          ?`${shared===UNKNOWN_BASIS?'관측 시각을 확인하지 못한 넥스트레이드 포함 시세':shared} 기준으로 ${first.map(row=>`${josa(row.name,'이','가')} ${pct2(row.change)}%`).join(', ')} ${index>=0?'올랐다':'내렸다'}.`
          :`${first.map(row=>`${row.name}${josa(row.name,'이','가').slice(row.name.length)} ${pct2(row.change)}%(${basisLabel(row)})`).join(', ')} ${index>=0?'올랐다':'내렸다'}.`);
    }
    for(const [items,verb] of groups)if(items.length){const text=list(items);tail.push(`${text}${verb.startsWith('@')?josa(text,'은','는').slice(-1)+verb.slice(1):verb}.`)}
    if(body!==rows){const text=list(otherRows);tail.push(`${josa(text,'은','는')} 정규장 종가가 아니다.`)}
    const companies=new Set(rows.map(row=>row.name));let report='',reported:string|null=null;for(const name of companies){const row=rows.find(item=>item.name===name),close=row?.basis==='KRX_REGULAR_CLOSE'&&typeof row.price==='number'?row.price:null;report=reportSentence(section,name,view.sessionDate??view.issueDate,close);if(report){reported=name;break}}
    if(tail.length||report)stockParagraphs.push((tail.join(' ')+report).trim());
    // 12/24 depth review: the other collected reports on these stocks, and each target against the KRX close.
    const more=reportParagraph(section,rows,view.sessionDate??view.issueDate,reported);if(more)stockParagraphs.push(more);
    // MOT-061: the collected sentence naming a listed stock (korea-stocks-comment), only for stocks in this paragraph.
    // Review dbe9553: a sentence already quoted in this article (the cause line, an earlier stock) is not quoted again
    // (RB-MOTUS-INTEG-152 rule), and an index sentence ('코스피는 … 안랩의 강세에 힘입어 올랐다') is not a stock's reason.
    const norm=(body:string)=>body.replace(/[.\s]+$/,'').trim(),quotedBody=(text:string)=>{const m=text.match(/["“]([^"”]+)["”]/);return m?norm(m[1]!):null},seen=new Set([...paragraphs,...stockParagraphs].flatMap(text=>[...text.matchAll(/["“]([^"”]+)["”]/g)].map(m=>norm(m[1]!))));
    const reasons:string[]=[];
    for(const text of ((view.deepSections??[]).find(item=>item.key==='korea-stocks-comment')?.paragraphs??[]).map(p=>p.text)){
      const body=quotedBody(text);
      // Review 1604aeb: a sentence inside a longer quote already printed (a broker statement used as the cause line) counts too.
      if(!rows.some(row=>text.startsWith(`${row.name}(`))||!body||[...seen].some(item=>item.includes(body)||body.includes(item))||INDEX_SUBJECT.test(body))continue;
      seen.add(body);reasons.push(text);
    }
    if(reasons.length)stockParagraphs.push(reasons.join(' '));
  }
  const caps=largeCaps(view,new Set(rows.map(row=>row.name)),kospi?.change??null);
  let fxHead:string|null=null,fxParagraph:string|null=null;
  if(fxv){
    const D=view.sessionDate??view.issueDate;
    fxHead=fxv.diff!==null&&!fxv.small?pick(D,'fx-head','a',[`원·달러 환율 ${fxv.diff}원 ${fxv.down?'내려':'올라'}`,`원·달러 환율, 전 거래일보다 ${fxv.diff}원 ${fxv.down?'하락':'상승'}`,`원·달러 환율 ${fxv.diff}원 ${fxv.down?'하락':'상승'}`]):null;
    const foreign=flow.find(item=>/외국인/.test(item.actor));
    // 12/22 length review: the collected percentage and the foreign-flow pairing (korea-fx-comment) are stated as facts;
    // the comment's 'seems driven by factors outside equity flows' reading is not printed.
    const pair=foreign&&fxv.diff!==null&&fxv.diff>=1&&foreign.eok!==0?` 외국인${foreign.eok<0?' 순매도':' 순매수'}${(foreign.eok<0)===!fxv.down?' 속에 원화도':'에도 원화는'} ${fxv.down?'강세':'약세'}를 보였다.`:'';
    const move=fxv.diff!==null?`${fxv.diff}원${fxv.pct?`(${fxv.pct}%)`:''}`:'';
    fxParagraph=`${fxv.diff===null?`원·달러 환율은 ${fxv.level}원으로 집계됐다.`:pick(D,'fx-line','b',[`원·달러 환율은 ${fxv.level}원으로 전 거래일보다 ${move} ${fxv.down?'내렸다':'올랐다'}.`,`원·달러 환율은 전 거래일 대비 ${move} ${fxv.down?'내린':'오른'} ${fxv.level}원을 기록했다.`,`원·달러 환율은 전 거래일보다 ${move} ${fxv.down?'내려':'올라'} ${fxv.level}원이 됐다.`])}${pair}`;
  }
  const foreign=flow.find(item=>/외국인/.test(item.actor));
  // Benchmark 2026-12-16: '다음 거래일에는 …이 관심이다' fits any day (AI-like filler). The closing is only the dated
  // schedule collected by the weekly article (12/19); without one the article ends on the facts.
  // MO-55: a KRX holiday before the next session is said first, then the dated releases.
  const closing:string|null=[view.nextSessionNotice??null,scheduleClosing(view.nextSchedule)].filter(Boolean).join(' ')||null;
  if(rows.length>=2&&kospi?.change!=null){const idx=kospi.change,beat=rows.filter(row=>idx>=0?row.change>idx:row.change<idx).sort((a,b)=>idx>=0?b.change-a.change:a.change-b.change).slice(0,2);if(beat.length){const floors=beat.map(row=>Math.floor(Math.abs(row.change))),same=floors.every(value=>value===floors[0]);dek.push(`${beat.map(row=>row.name).join('·')} ${same?`${floors[0]}%대`:`${Math.min(...floors)}% 넘게`} ${idx>=0?'올라 지수 웃돌아':'내려 지수보다 약세'}`)}}
  const keyPoints=[kospi||kosdaq?`지수: ${[kospi?`KOSPI ${kospi.level}`:'',kosdaq?`KOSDAQ ${kosdaq.level}`:''].filter(Boolean).join(', ')}.`:'',flow.length?`수급: ${flow.map(item=>`${item.actor} ${item.eok>0?'+':'-'}${Math.abs(item.eok).toLocaleString('en-US')}억원`).join(', ')}.`:'',rows[0]?`검색 1위 ${rows[0].name} ${rows[0].change>0?'+':rows[0].change<0?'-':''}${pct2(rows[0].change)}%${timeNote(rows[0])}.`:''].filter(Boolean);
  return {dek:dek.slice(0,2),paragraphs,tallyAfter,sessionHead,sessionParagraph,sessionRows,stockHead,stockParagraphs,capHead:caps?.head??null,capParagraph:caps?.text??null,fxHead,fxParagraph,closing,keyPoints};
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
  parts.push(head(text.dek,view.issueDate));
  // Owner 2026-12-22 ('이미지는 당연히 하나씩은'): the flows chart is inline SVG, which search engines and feeds do not
  // count as an image, so since the 12/7 press layout every Korea post had 0 images while the top posts had 4-11.
  // The day's hero card (MOTUS ops-data URL only) goes above the body like a news photo, as in the AI press layout.
  const hero=opsImage(view.heroImage);if(hero)parts.push(`<figure data-section="hero" style="margin:0 0 22px">${hero}</figure>`);
  // The first body paragraph keeps the 'editorial-lead' marker: the daily-PDF and weekly tools insert after it.
  // MO-73 (Codex P2 #373): the rise/fall tally goes directly after the lead (and its cause quotes), before the index detail.
  text.paragraphs.forEach((paragraph,index)=>{parts.push(index===0?P(esc(paragraph)).replace('<p ','<p data-section="editorial-lead" '):P(esc(paragraph)));if(index===text.tallyAfter&&view.marketBreadthNotice)parts.push(P(esc(view.marketBreadthNotice)).replace('<p ','<p data-section="korea-breadth" '))});
  // Luin MINOR 2026-12-02: one chart that explains the session. Investor flows come first; the search-top chart is used
  // only when no flows were collected.
  const flowRows=flows(view);
  if(flowRows.length>=2){
    const graphic=divergingSvg(flowRows.map(item=>({label:item.actor,value:item.eok})),pick(date,'flows-title','b',['유가증권시장 투자자별 순매수','투자자별 순매수(유가증권시장)','코스피 시장 투자 주체별 순매수']),`${dateLabel}, 억원`,value=>Math.abs(Math.round(value)).toLocaleString('en-US'));
    parts.push(`<figure data-section="korea-flows-figure" style="margin:6px 0 26px">${graphic}<figcaption style="font-size:13px;color:${MUTED};line-height:1.5;margin-top:8px">${esc(pick(date,'flows-caption','a',[`${dateLabel} 유가증권시장 투자자별 순매수 금액(장 마감 직후 잠정치). 자료: 네이버페이 증권`,`장 마감 직후 잠정 집계한 ${dateLabel} 유가증권시장 투자자별 순매수. 자료: 네이버페이 증권`,`자료: 네이버페이 증권(${dateLabel} 유가증권시장, 장 마감 직후 잠정치)`]))}</figcaption></figure>`);
  }else if(rows.length>=2){
    const image=section?.image,index=kospi?.change??null;
    const caption=`네이버페이 증권 검색 상위 ${rows.length}개 종목(ETF 제외)의 ${dateLabel} 등락률(${basisCaption(rows)}).${index!==null?` 같은 날 코스피는 ${pct2(index)}% ${index>=0?'올랐다':'내렸다'}.`:''} 자료: 네이버페이 증권`;
    const graphic=image&&/^https:\/\/raw\.githubusercontent\.com\/luinbiotech-lab\/motus-intelligence\/ops-data\//.test(image.url)?`<img src="${attr(image.url)}" alt="${attr(image.alt)}" width="${image.width}" height="${image.height}" style="display:block;width:100%;height:auto;border:0">`:chartSvg(rows,index,dateLabel);
    if(graphic)parts.push(`<figure data-section="korea-stocks-figure" style="margin:6px 0 26px">${graphic}<figcaption style="font-size:13px;color:${MUTED};line-height:1.5;margin-top:8px">${esc(caption)}</figcaption></figure>`);
  }
  // 12/24 depth review: the session from open to close, with the collected open/high/low/close as a table.
  if(text.sessionHead&&text.sessionParagraph){
    const cell='padding:9px 6px;border-bottom:1px solid #e6e6e6;text-align:right',headCell=`padding:9px 6px;border-top:2px solid ${INK};border-bottom:1px solid #e6e6e6;text-align:right;font-weight:500;color:#666;font-size:13px`;
    const body=text.sessionRows.map(row=>`<tr><td style="${cell};text-align:left">${row.index==='KOSPI'?'코스피':'코스닥'}</td>${[row.open,row.high,row.low,row.close].map(value=>`<td style="${cell}">${f2(value)}</td>`).join('')}</tr>`).join('');
    const tableHtml=body?`<table style="width:100%;max-width:100%;border-collapse:collapse;font-size:14.5px;margin:4px 0 6px;font-variant-numeric:tabular-nums"><thead><tr>${pick(date,'session-header','b',[['지수','시가','고가','저가','종가'],['구분','시초가','장중 고가','장중 저가','종가'],['지수','출발','최고','최저','마감']]).map((name,i)=>`<th style="${headCell}${i===0?';text-align:left':''}">${name}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table><p style="font-size:12.5px;color:#888;margin:0 0 24px">${esc((names=>pick(date,'session-caption','b',[`${dateLabel} 정규장 기준. 자료: 네이버페이 증권 ${names} 일별 시세`,`자료: 네이버페이 증권 ${names} 일별 시세(${dateLabel} 정규장)`,`${dateLabel} 정규장 시세. 출처는 네이버페이 증권 ${names} 일별 시세`]))(text.sessionRows.map(row=>row.index==='KOSPI'?'코스피':'코스닥').join('·')))}</p>`:'';
    parts.push(`<section data-section="korea-session">${H2(text.sessionHead)}${P(esc(text.sessionParagraph))}${tableHtml}</section>`);
  }
  if(text.stockHead&&text.stockParagraphs.length)parts.push(`<section data-section="korea-stocks">${H2(text.stockHead)}${text.stockParagraphs.map(p=>P(esc(p))).join('')}</section>`);
  // 12/24 depth review: the large caps' closes as a table under their paragraph (the same KRX regular-close records).
  // Review of 8526120 (B1): the table lists exactly the stocks its paragraph counts (search-top names excluded), in the
  // paragraph's order (rounded change, highest first).
  const shownNames=new Set(rows.map(row=>row.name)),r2=(value:number)=>Math.round(value*100)/100;
  const caps=text.capParagraph?capRecords(view).filter(r=>!shownNames.has(r.name)).sort((a,b)=>r2(b.changePct)-r2(a.changePct)):[];
  const capCell='padding:8px 6px;border-bottom:1px solid #e6e6e6;text-align:right',capHeadCell=`padding:8px 6px;border-top:2px solid ${INK};border-bottom:1px solid #e6e6e6;text-align:right;font-weight:500;color:#666;font-size:13px`;
  const capTable=caps.length>=3?`<table style="width:100%;max-width:100%;border-collapse:collapse;font-size:14.5px;margin:4px 0 6px;font-variant-numeric:tabular-nums"><thead><tr><th style="${capHeadCell};text-align:left">종목</th><th style="${capHeadCell}">종가(원)</th><th style="${capHeadCell}">등락률</th></tr></thead><tbody>${caps.map(r=>{const c=Math.round(r.changePct*100)/100;return `<tr><td style="${capCell};text-align:left">${esc(r.name)}</td><td style="${capCell}">${r.price.toLocaleString('en-US')}</td><td style="${capCell};color:${c>0?UP:c<0?DOWN:MUTED}">${c>0?'+':c<0?'-':''}${pct2(c)}%</td></tr>`}).join('')}</tbody></table><p style="font-size:12.5px;color:#888;margin:0 0 24px">${esc(`${dateLabel} 15시 30분 정규장 종가. 자료: 야후 파이낸스 일별 종가(한국거래소 정규장)`)}</p>`:'';
  if(text.capHead&&text.capParagraph)parts.push(`<section data-section="korea-largecaps">${H2(text.capHead)}${P(esc(text.capParagraph))}${capTable}</section>`);
  // MO-55: the day's BOK 금통위 decision (ECOS), beside the FX paragraph it bears on.
  if(view.policyRateNotice)parts.push(P(esc(view.policyRateNotice)).replace('<p ','<p data-section="korea-policy-rate" '));
  // 12/27 Korea overlap trial (traffic room, single variable from 12/28): the session table above already prints both
  // closes, so the index rows are not repeated; the FX row stays only when no FX paragraph states the rate.
  const sessionCovers=!!(text.sessionHead&&text.sessionParagraph)&&['KOSPI','KOSDAQ'].every(key=>text.sessionRows.some(row=>row.index===key));
  // Review a00587b: the rate's timing ('기사 작성 시점') and the flows' provisional basis stay printed when the table goes.
  const flowNote=flowRows.length===1?' 투자자별 매매 금액은 장 마감 직후 잠정치.':'';
  const fxNote=sessionCovers?`<p style="font-size:12.5px;color:#888;margin:0 0 24px">${pick(date,'fx-note','b',[`환율은 기사 작성 시점.${flowNote} 자료: 네이버페이 증권`,`환율은 기사를 쓴 시점의 값.${flowNote} 자료: 네이버페이 증권`,`자료: 네이버페이 증권. 환율은 기사 작성 시점 기준.${flowNote}`])}</p>`:'';
  if(text.fxParagraph)parts.push(`<section data-section="korea-fx">${text.fxHead?H2(text.fxHead):''}${P(esc(text.fxParagraph))}${fxNote}</section>`);
  const rowsHtml=[kospi?['코스피',kospi.level,kospi.change]:null,kosdaq?['코스닥',kosdaq.level,kosdaq.change]:null].filter((row):row is [string,string,number|null]=>Boolean(row)).map(([name,level,change])=>`<tr><td style="padding:9px 6px;border-bottom:1px solid #e6e6e6;text-align:left">${name}</td><td style="padding:9px 6px;border-bottom:1px solid #e6e6e6;text-align:right">${esc(level)}</td><td style="padding:9px 6px;border-bottom:1px solid #e6e6e6;text-align:right;color:${change===null?MUTED:change>=0?UP:DOWN}">${change===null?'-':`${change>=0?'▲':'▼'}${pct2(change)}%`}</td></tr>`);
  if(fxv)rowsHtml.push(`<tr><td style="padding:9px 6px;border-bottom:1px solid #e6e6e6;text-align:left">원·달러 환율</td><td style="padding:9px 6px;border-bottom:1px solid #e6e6e6;text-align:right">${esc(fxv.level)}원</td><td style="padding:9px 6px;border-bottom:1px solid #e6e6e6;text-align:right;color:${fxv.diff===null?MUTED:fxv.down?DOWN:UP}">${fxv.diff===null?'-':`${fxv.down?'▼':'▲'}${fxv.diff}원`}</td></tr>`);
  if(sessionCovers)rowsHtml.splice(0,rowsHtml.length-(fxv?1:0));
  if(sessionCovers&&text.fxParagraph)rowsHtml.length=0;
  if(rowsHtml.length)parts.push(`<div data-section="korea-indexes"><table style="width:100%;max-width:100%;border-collapse:collapse;font-size:14.5px;margin:4px 0 6px;font-variant-numeric:tabular-nums"><thead><tr><th style="padding:9px 6px;border-top:2px solid ${INK};border-bottom:1px solid #e6e6e6;text-align:left;font-weight:500;color:#666;font-size:13px">지표</th><th style="padding:9px 6px;border-top:2px solid ${INK};border-bottom:1px solid #e6e6e6;text-align:right;font-weight:500;color:#666;font-size:13px">종가</th><th style="padding:9px 6px;border-top:2px solid ${INK};border-bottom:1px solid #e6e6e6;text-align:right;font-weight:500;color:#666;font-size:13px">등락</th></tr></thead><tbody>${rowsHtml.join('')}</tbody></table><p style="font-size:12.5px;color:#888;margin:0 0 24px">자료: 네이버페이 증권${fxv?'. 환율은 기사 작성 시점':''}.${flowRows.length===1?' 투자자별 매매 금액은 장 마감 직후 잠정치.':''}</p></div>`);
  if(text.closing)parts.push(P(esc(text.closing)));
  parts.push(related(view.relatedPosts,'국내증시'));
  // Review 50b91e1: the large-cap source is listed only when its paragraph is printed.
  const capRecord=text.capParagraph?(view.deepSections??[]).find(item=>item.key==='korea-largecaps')?.records?.[0]:undefined;
  const sourceList=capRecord&&!view.sources.some(item=>item.url===capRecord.source.url)?[...view.sources,{label:'야후 파이낸스 주요 대형주 일별 종가(한국거래소 정규장)',url:capRecord.source.url,publisher:'야후 파이낸스'}]:view.sources;
  parts.push(note(sourceList,'한국거래소·네이버페이 증권 시세와 증권사 보고서, 언론 보도',sourceBudget(parts),koreaSubscribe(date),{date}));
  const indexesShown=parts.some(part=>part.startsWith('<div data-section="korea-indexes">'));
  return {html:wrap('korea-market',view.title,parts),renderedSections:[...(hero?['hero']:[]),'press-head','lead',...(text.sessionHead&&text.sessionParagraph?['session']:[]),'stocks',...(text.capParagraph?['largecaps']:[]),'fx',...(indexesShown?['indexes']:[]),'related','sources'],label:'국내증시'};
}

// #196 link budget (12/26): three related posts and the crawlable archive page. The four label hubs live under
// /search/, which robots.txt disallows, so they carried four anchors and no crawl value; the archive links every post.
export const PRESS_RELATED_POSTS=3;
function related(posts:KoreaMarketDailyViewModel['relatedPosts'],label:string):string {
  const items=(posts??[]).filter(post=>/^https:\/\/motusnova\.blogspot\.com\/\d{4}\/\d{2}\/[\w.-]+\.html$/.test(post.url)&&post.title).slice(0,PRESS_RELATED_POSTS);
  const hubs=relatedCategoryHubs(label).filter(hub=>hub.url===ARCHIVE_PAGE_URL).map(hub=>`<a href="${attr(hub.url)}" style="color:#555;text-decoration:underline;text-underline-offset:2px">${esc(hub.label)}</a>`).join(' · ');
  if(!items.length&&!hubs)return '';
  return `<div data-section="related" style="border-top:2px solid ${INK};margin-top:34px;padding-top:12px"><h3 style="font-size:15px;margin:0 0 6px;color:${INK}">관련 기사</h3>${items.map(post=>`<a href="${attr(post.url)}" style="display:block;color:${INK};text-decoration:none;font-size:15.5px;line-height:1.5;padding:10px 0;border-bottom:1px solid #eee">${esc(post.title)}</a>`).join('')}${hubs?`<p data-section="category-hubs" style="margin:10px 0 0;font-size:13.5px;color:#555">${hubs}</p>`:''}</div>`;
}
// Owner request 2026-12-08 (blog promotion): every article ends with the public Telegram channel where new articles are posted.
// It sits after the sources section, so source-link checks never count it as a source.
export const TELEGRAM_CHANNEL_URL='https://t.me/motus_briefing';
// Backlog M8 (subscribe, 2026-12-22): a second, quieter way to follow new articles: the blog's public Atom feed.
export const RSS_FEED_URL='https://motusnova.blogspot.com/feeds/posts/default';
// 2026-12-11: subscribers were 0 after 3 days with a small grey line; make it a visible box with a button-styled link.
const TELEGRAM_LINE=`<div data-section="telegram" style="margin:22px 0 0;padding:14px 16px;border:1px solid #cfe3f3;background:#f3f9fe;border-radius:10px;font-size:14.5px;line-height:1.55;color:#1f2d3d;word-break:keep-all"><p style="margin:0 0 10px">새 기사가 올라오면 텔레그램으로 제목과 링크를 보내 드린다. 무료이며 언제든 끊을 수 있다.</p><a href="${TELEGRAM_CHANNEL_URL}" target="_blank" rel="noopener" style="display:inline-block;background:#229ed9;color:#fff;text-decoration:none;font-weight:600;padding:9px 16px;border-radius:8px">텔레그램 채널 MOTUS 브리핑 구독하기</a><p style="margin:10px 0 0;font-size:13px;color:#56657a">RSS 리더를 쓴다면 MOTUS RSS 주소(${RSS_FEED_URL.replace(/^https:\/\//,'')})를 추가해 새 기사를 받아 볼 수 있다.</p></div>`;
// 12/27 Korea overlap trial: the same subscribe box without its two fixed sentences (button and RSS address kept).
const koreaSubscribe=(date:string)=>KOREA_SUBSCRIBE_LINE.replace('텔레그램 채널 MOTUS 브리핑 구독하기',pick(date,'subscribe','b',['텔레그램 채널 MOTUS 브리핑 구독하기','텔레그램으로 새 기사 알림 받기','MOTUS 브리핑 텔레그램 채널 구독']));
const KOREA_SUBSCRIBE_LINE=`<div data-section="telegram" style="margin:22px 0 0;padding:12px 16px;border:1px solid #cfe3f3;background:#f3f9fe;border-radius:10px;font-size:14px;line-height:1.55;color:#1f2d3d;word-break:keep-all"><a href="${TELEGRAM_CHANNEL_URL}" target="_blank" rel="noopener" style="display:inline-block;background:#229ed9;color:#fff;text-decoration:none;font-weight:600;padding:9px 16px;border-radius:8px">텔레그램 채널 MOTUS 브리핑 구독하기</a><p style="margin:8px 0 0;font-size:13px;color:#56657a">RSS ${RSS_FEED_URL.replace(/^https:\/\//,'')}</p></div>`;
// 2026-12-11 (M6/AI tone): internal source labels such as 'YAHOO_FINANCE KOSPI' or '네이버금융 KOSPI 전일 마감' (on a same-day close)
// leaked to readers. Rewrite them to the names a newsroom would print; only the visible text changes, URLs stay.
const KR_FIELD:Record<string,string>={KOSPI:'코스피',KOSDAQ:'코스닥',USD_KRW:'원·달러 환율'};
const SOURCE_PROVIDER:Record<string,string>={YAHOO_FINANCE:'야후 파이낸스',KRX:'한국거래소',BOK_ECOS:'한국은행 경제통계'};
export function readerSourceLabel(label:string):string {
  const official=label.match(/^(YAHOO_FINANCE|KRX|BOK_ECOS) (KOSPI|KOSDAQ|USD_KRW)$/);
  if(official)return `${SOURCE_PROVIDER[official[1]!]} ${KR_FIELD[official[2]!]} 일별 ${official[2]==='USD_KRW'?'기준값':'종가'}`;
  const naver=label.match(/^네이버금융 (KOSPI|KOSDAQ) 전일 마감$/);if(naver)return `네이버페이 증권 ${KR_FIELD[naver[1]!]} 일별 시세`;
  if(label==='네이버금융 USD/KRW 현재가')return '네이버페이 증권 원·달러 환율';
  return label.replace(/^네이버금융 /,'네이버페이 증권 ').replace(/ 공개 시장기사 \(/,' 시황 기사 (').replace(/^Yahoo Finance (?=\S)/,'야후 파이낸스 ').replace(/^FRED /,'미국 세인트루이스 연은(FRED) ').replace(/^U\.S\. Treasury U\.S\. 10Y Treasury Yield.*$/,'미국 재무부 10년물 국채금리');
}
// #196 (indexing, 12/24): raw data endpoints (JSON/CSV/XML) are linked as their human page or printed as plain text.
// #196 link budget (12/26): an entry outside the budget, or a second entry of an already linked domain, is plain text.
function sourceItem(item:NewsletterSourceLink,linked:boolean):string {
  const href=linked?readerSourceUrl(item.url):null;
  return href?`<li style="margin:4px 0"><a href="${attr(href)}" target="_blank" rel="nofollow noopener noreferrer" style="color:#777">${esc(item.label)}</a></li>`:`<li data-source-plain="1" style="margin:4px 0">${esc(item.label)}</li>`;
}
/**
 * 12/27 Korea template variation: unlinked entries of one provider are listed on one line ('네이버페이 증권: 코스피 일별
 * 시세, 투자자 수급'). Each group's line expands back to the exact labels (expandSourceGroup), which production
 * verification uses, so every source is still named on the page.
 */
const SOURCE_GROUPS:Array<{name:string;match:RegExp;label:(part:string)=>string}>=[
  {name:'네이버페이 증권',match:/^네이버페이 증권 (.+)$/,label:part=>`네이버페이 증권 ${part}`},
  {name:'야후 파이낸스 일별 종가(한국거래소 정규장)',match:/^야후 파이낸스 (.+) 일별 종가\(한국거래소 정규장\)$/,label:part=>`야후 파이낸스 ${part} 일별 종가(한국거래소 정규장)`},
  {name:'야후 파이낸스 일별 종가',match:/^야후 파이낸스 (.+) 일별 종가$/,label:part=>`야후 파이낸스 ${part} 일별 종가`},
  {name:'시황 기사',match:/^(.+ \(\d{4}-\d{2}-\d{2}\))$/,label:part=>part.replace(/ \((\d{4}-\d{2}-\d{2})\)$/,' 시황 기사 ($1)')},
];
const groupOf=(label:string)=>{const news=label.match(/^(.+) 시황 기사 (\(\d{4}-\d{2}-\d{2}\))$/),key=news?`${news[1]} ${news[2]}`:label;for(const group of SOURCE_GROUPS){if((group.name==='시황 기사')!==!!news)continue;const m=key.match(group.match);if(m&&!/, |: /.test(m[1]!)&&group.label(m[1]!)===label)return {group,part:m[1]!}}return null};
/** The labels a grouped source line stands for; null when the text is not a grouped line. */
export function expandSourceGroup(text:string):string[]|null {
  for(const group of SOURCE_GROUPS)if(text.startsWith(`${group.name}: `)){const parts=text.slice(group.name.length+2).split(', ');return parts.every(Boolean)?parts.map(group.label):null}
  return null;
}
function plainItems(items:NewsletterSourceLink[],linked:Set<number>):{html:string;count:number} {
  const out:Array<{group:typeof SOURCE_GROUPS[number]|null;parts:string[];index:number}>=[];
  items.forEach((item,index)=>{
    const g=linked.has(index)?null:groupOf(item.label);
    const open=g?out.find(entry=>entry.group===g.group):undefined;
    if(open&&g)open.parts.push(g.part);else out.push({group:g?.group??null,parts:[g?g.part:''],index});
  });
  // The count printed above the list is the number of names on it; two sources with the same name are both listed (review ef356c9).
  return {html:out.map(entry=>entry.group&&entry.parts.length>=2?`<li data-source-plain="1" data-source-group="1" style="margin:4px 0">${esc(`${entry.group.name}: ${entry.parts.join(', ')}`)}</li>`:sourceItem(items[entry.index]!,linked.has(entry.index))).join(''),count:out.reduce((sum,entry)=>sum+(entry.group&&entry.parts.length>=2?entry.parts.length:1),0)};
}
function note(values:NewsletterSourceLink[],basis:string,budget:number,subscribe:string=TELEGRAM_LINE,korea?:{date:string}):string {
  const byUrl=[...new Map(values.map(item=>[item.url,{...item,label:readerSourceLabel(item.label)}])).values()];
  // Two raw endpoints for the same series (e.g. two chart periods) become one reader page: the entry is listed once.
  const unique=[...new Map(byUrl.map(item=>[`${readerSourceUrl(item.url)??''}|${item.label}`,item])).values()];
  const linked=pickLinkedSources(unique,item=>readerSourceUrl(item.url),Math.max(0,budget-countAnchors(subscribe)));
  const intro=korea?pick(korea.date,'sources-intro','a',[`이 기사는 ${basis}를 바탕으로 작성했다.`,`${basis}를 근거로 썼다.`,`기사에 쓴 자료는 ${basis}다.`]):`이 기사는 ${basis}를 바탕으로 작성했다.`;
  const grouped=korea?plainItems(unique,linked):null,list=grouped?grouped.html:unique.map((item,index)=>sourceItem(item,linked.has(index))).join(''),total=grouped?grouped.count:unique.length;
  return `<section data-section="sources" style="font-size:12.5px;color:#888;line-height:1.65;margin-top:22px;max-width:100%"><p style="margin:0 0 6px">${esc(intro)} ${korea?pick(korea.date,'disclaimer','b',['투자 권유가 아니며 투자 판단과 책임은 투자자 본인에게 있다.','투자 권유 목적이 아니며, 투자 결정과 그 책임은 투자자에게 있다.','투자를 권하는 글이 아니다. 투자 판단과 책임은 투자자 본인 몫이다.']):'투자 권유가 아니며 투자 판단과 책임은 투자자 본인에게 있다.'}</p>${unique.length?`<details><summary style="cursor:pointer;color:#777">${korea?pick(korea.date,'source-count','a',[`출처 ${total}건 보기`,`참고한 자료 ${total}건`,`자료 출처 ${total}건 펼치기`]):`출처 ${unique.length}건 보기`}</summary><ul style="margin:8px 0 0;padding-left:18px">${list}</ul></details>`:''}</section>${subscribe}`;
}

/** Anchors left for the source list once the parts above it (body, related posts) and the subscribe box are placed. */
const sourceBudget=(parts:string[])=>MAX_BODY_ANCHORS-countAnchors(parts.filter(Boolean).join(''));
function head(dek:string[],issueDate:string,desk='MOTUS 마켓데스크',dateNote=''):string {
  return `<header data-section="press-head" style="margin:0 0 20px">${dek.length?`<div data-section="dek" style="border-left:3px solid #c9ced6;padding:2px 0 2px 12px;margin:0 0 14px;font-size:16px;line-height:1.6;color:#444;word-break:keep-all">${dek.map(line=>`<p style="margin:0">${esc(line)}</p>`).join('')}</div>`:''}<div data-section="byline" style="display:flex;justify-content:space-between;gap:8px;font-size:12.5px;color:${MUTED};border-top:1px solid ${RULE};border-bottom:1px solid ${RULE};padding:9px 0"><b style="color:#333;font-weight:500">${esc(desk)}</b><span>${esc(issueDate.replace(/-/g,'.'))}${dateNote?` ${esc(dateNote)}`:''}</span></div></header>`;
}
function wrap(product:string,title:string,parts:string[],status?:'verified'|'fallback'):string {
  const html=`<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title></head><body><article data-product="motus-${product}" data-layout="${PRESS_LAYOUT}"${status?` data-history-status="${status}"`:''} style="font-family:&quot;Noto Sans KR&quot;,&quot;Apple SD Gothic Neo&quot;,sans-serif;color:${INK};width:100%;max-width:680px;box-sizing:border-box;margin:0 auto;overflow-x:hidden;overflow-wrap:anywhere">${parts.filter(Boolean).join('\n')}</article></body></html>`;
  assertNewsletterPublicHtmlSafe(html);assertNoAiTone(html);return html;
}
function table(rows:Array<{name:string;level:string;change:string;up:boolean|null}>,source:string,key='press-table',first='지표'):string {
  const td='padding:9px 6px;border-bottom:1px solid #e6e6e6',th=`padding:9px 6px;border-top:2px solid ${INK};border-bottom:1px solid #e6e6e6;font-weight:500;color:#666;font-size:13px`;
  return `<div data-section="${key}"><table style="width:100%;max-width:100%;border-collapse:collapse;font-size:14.5px;margin:4px 0 6px;font-variant-numeric:tabular-nums"><thead><tr><th style="${th};text-align:left">${esc(first)}</th><th style="${th};text-align:right">종가</th><th style="${th};text-align:right">등락</th></tr></thead><tbody>${rows.map(row=>`<tr><td style="${td};text-align:left">${esc(row.name)}</td><td style="${td};text-align:right">${esc(row.level)}</td><td style="${td};text-align:right;color:${row.up===null?MUTED:row.up?UP:DOWN}">${esc(row.change)}</td></tr>`).join('')}</tbody></table><p style="font-size:12.5px;color:#888;margin:0 0 24px">${esc(source)}</p></div>`;
}
const figure=(key:string,graphic:string,caption:string)=>`<figure data-section="${key}" style="margin:6px 0 26px">${graphic}<figcaption style="font-size:13px;color:${MUTED};line-height:1.5;margin-top:8px">${esc(caption)}</figcaption></figure>`;
const opsImage=(image:ArticleDeepSection['image'])=>image&&/^https:\/\/raw\.githubusercontent\.com\/luinbiotech-lab\/motus-intelligence\/ops-data\//.test(image.url)?`<img src="${attr(image.url)}" alt="${attr(image.alt)}" width="${image.width}" height="${image.height}" style="display:block;width:100%;height:auto;border:0">`:'';

/* ---------------- US close (same card, 2026-12-01: 미국·AI도 같은 형식) ---------------- */
const US_NAMES:Record<string,{short:string;full:string}>={'dow-jones':{short:'다우',full:'다우존스 산업평균지수'},sp500:{short:'S&P 500',full:'S&P 500지수'},nasdaq:{short:'나스닥',full:'기술주 중심의 나스닥 종합지수'},'russell-2000':{short:'러셀 2000',full:'중소형주 중심의 러셀 2000지수'}};
interface UsIndex {key:string;short:string;full:string;close:number;change:number}
interface UsMover {name:string;ticker:string;price:string;change:number;tags:string;note:string}
const fmt2=(value:number)=>value.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
/** The index history passes the same checks as the old trend charts (sessions, dates, provenance); otherwise no index figure is printed. */
function historyVerified(view:USMarketDailyViewModel):boolean {try{validateMarketHistory(view.marketHistory);return true}catch{return false}}
function usIndexes(view:USMarketDailyViewModel):UsIndex[] {
  if(!historyVerified(view))return [];
  return ['dow-jones','sp500','nasdaq','russell-2000'].map(key=>view.marketHistory.series.find(item=>item.key===key)).filter((item):item is NonNullable<typeof item>=>Boolean(item)&&Number.isFinite(item!.latestClose)&&Number.isFinite(item!.latestChangePct)).map(item=>({key:item.key,...US_NAMES[item.key]!,close:item.latestClose,change:Math.round(item.latestChangePct*100)/100}));
}
function usSessionDate(view:USMarketDailyViewModel):string {return view.marketHistory.series.find(item=>item.key==='sp500')?.dates.at(-1)??view.marketHistory.asOf.slice(0,10)}
// 12/30 session ('크라우드스트라이크 3.4% 상승' in the title only): a searched name is printed from 5%, so the one the
// headline names is printed whatever its move.
function usTitleStock(view:USMarketDailyViewModel):string|null {return view.title.match(/…([^…]+?) [\d.]+% (?:급등|상승|하락|급락)$/)?.[1]??null}
function usMovers(view:USMarketDailyViewModel):UsMover[] {
  const section=(view.deepSections??[]).find(item=>item.key==='us-sectors-stocks');
  return (section?.paragraphs??[]).map(p=>p.text.match(/^(.+?)\(([A-Z.\-]+)\)(?:은|는) ([\d,.]+)달러로 ([\d.]+)% (급등|상승|하락|급락)했다(?:\((.+?)\))?\.?(?:\s+(.+))?$/)).filter((m):m is RegExpMatchArray=>Boolean(m)).map(m=>({name:m[1]!,ticker:m[2]!,price:m[3]!,change:(/하락|급락/.test(m[5]!)?-1:1)*Number(m[4]),tags:m[6]??'',note:m[7]??''}))
    // Clark M5 (12/8): an untranslated listing name ('Ace Green Holdings, Inc. Common Stock') with a 500% move is a thin
    // search-trend ticker, not market news; leading wire stories do not name it.
    .filter(item=>!/Common Stock|Ordinary Shares|, Inc\.|Class [A-C]\b/.test(item.name));
}
function usSectors(view:USMarketDailyViewModel):Array<{label:string;value:number}> {return ((view.deepSections??[]).find(item=>item.key==='us-sectors-stocks')?.bars??[]).filter(bar=>Number.isFinite(bar.value))}
const mdOf=(iso:string)=>`${Number(iso.slice(5,7))}월 ${Number(iso.slice(8,10))}일`;
function usRate(view:USMarketDailyViewModel):{level:string;prev:string|null;bp:number;down:boolean;run:number|null;range:{lo:string;hi:string;where:string}|null;asOf:string|null}|null {
  const text=(view.deepSections??[]).find(item=>item.key==='us-rates-comment')?.paragraphs[0]?.text??'';
  // Review MINOR (#175): an unchanged close is written '…로 전 거래일(12월 4일)과 같았다.' and is read as 0bp.
  const same=text.match(/미국 10년물 국채금리는 ([^ ]+ [^ ]+) ([\d.]+)%로 전 거래일\([^)]*\)과 같았다/);
  const m=same?[same[0],same[1],same[2],same[2],'0','올랐'] as unknown as RegExpMatchArray:text.match(/미국 10년물 국채금리는 ([^ ]+ [^ ]+) ([\d.]+)%로 전 거래일\((?:[^)]*?)([\d.]+)%\)보다 (\d+)bp (내렸|올랐)/);
  if(!m){const metric=view.supportingMetrics.find(item=>/10년물|10Y/.test(item.label));const bp=metric?.change?.match(/([+\-−]?)(\d+)bp/);const iso=metric?.label.match(/(\d{4})-(\d{2})-(\d{2}) 기준/);return metric&&bp?{level:metric.value.replace('%',''),prev:null,bp:Number(bp[2]),down:bp[1]==='-'||bp[1]==='−',run:null,range:null,asOf:iso?`${Number(iso[2])}월 ${Number(iso[3])}일`:null}:null}
  const run=text.match(/(\d+)거래일 연속 (상승|하락)/),range=text.match(/최근 (\d+)거래일 범위 ([\d.]+)%~([\d.]+)%에서 (하단|상단|중간)/);
  return {asOf:m[1]!,level:m[2]!,prev:m[3]!,bp:Number(m[4]),down:m[5]==='내렸',run:run&&((run[2]==='하락')===(m[5]==='내렸'))?Number(run[1]):null,range:range?{lo:range[2]!,hi:range[3]!,where:`최근 ${range[1]}거래일 범위(${range[2]}~${range[3]}%)의 ${range[4]}`}:null};
}
/** Attributed broker/press quotes, complete sentences only, in wire form ('A는 …에서 "…"라고 진단했다'). */
function usQuotes(view:USMarketDailyViewModel):string[] {
  const out:string[]=[];
  for(const section of (view.deepSections??[]).filter(item=>/causes|broker/.test(item.key)))for(const p of section.paragraphs){
    // A broker 'summary' (요약: …) has no verbatim provenance, so it is never turned into a direct quote (Luin DISAGREE 2026-12-01).
    if(/요약:/.test(p.text))continue;
    const direct=p.text.match(/^(\S+(?: \S+)?)(?:은|는) (\d+)월 (\d+)일 (아침 )?(?:리포트|보고서) 「(.+?)」에서 “([^”]{8,})”(?:이라고|라고|고) (진단|분석|전망|평가|설명|짚)했다\.$/);
    if(direct){const body=direct[6]!.replace(/\.$/,'');if(/\.\.|…/.test(body)||truncatedClause(body))continue;out.push(`${josa(direct[1]!,'은','는')} ${Number(direct[3])}일 ${direct[4]??''}보고서에서 "${body}"${quotative(body)} ${direct[7]}했다.`.replace(/  +/g,' '));continue}
    // Clark M6 (12/8): the reasons the top posts led with (Tesla-SpaceX deal off, Nvidia internal control) came only in this
    // undated form ('KB증권은 「…」에서 “…”라고 진단했다', 'SK증권은 “…”라고 경계했다') and were all dropped.
    const titled=p.text.match(/^(\S+(?: \S+)?)(?:은|는) (?:「(.+?)」(?: 보고서)?에서 )?“([^”]{8,})”(?:이라고|라고|고) (진단|분석|전망|평가|설명|짚|경계)했다\.$/);
    if(titled&&/증권|투자|리서치|자산/.test(titled[1]!)){const body=titled[3]!.replace(/\.$/,'');if(/\.\.|…/.test(body)||truncatedClause(body)||out.some(line=>line.includes(body)))continue;
      out.push(`${josa(titled[1]!,'은','는')} ${titled[2]?'보고서에서 ':''}"${body}"${quotative(body)} ${titled[4]}했다.`);}
  }
  // Clark M5/M6 12/11: a line that names the index move ('…우려가 재부각되며 3대 지수 3% 내외 하락') explains the session;
  // a list of what fell ('엔비디아·AMD 급락') does not. Index-explaining quotes go first so they survive the cut.
  // MOT-102 (12/24 length review): the dollar-index line that usFxParagraph prints beside the measured DXY close is not
  // printed here a second time.
  const fx=usFxQuote(view)?.match(/"([^"]+)"/)?.[1];
  const unique=[...new Set(out)].filter(line=>!fx||line.match(/"([^"]+)"/)?.[1]!==fx),cause=(line:string)=>usCauseLine(view,line);
  if(!unique.length){const wire=usWireQuote(view);return wire?[wire]:[]}
  return [...unique.filter(cause),...unique.filter(line=>!cause(line))].slice(0,2);
}
// MO-79 (12/13 유입 분석): the 12/11 session (Saturday KST) had no broker close note, so the article printed no reason at all
// while us-causes held three wire close lines ('뉴시스는 “미국 증시는 11일(현지시각) 유가하락과 함께 … 반등했다”고 전했다').
// Only when no broker quote is left, one complete wire line about the US market of this session is carried, verbatim and
// attributed ('…고 전했다'). It is never the lead cause (that stays a broker line, #200), never another market or a forecast.
const US_WIRE_REJECT=/코스피|코스닥|국내 ?증시|한국 ?증시|유럽|DAX|유로스톡스|항셍|닛케이|상해|상하이|대만|가권|전망|예상|오늘 ?밤|금일|가능성|할 것/;
export function usWireQuote(view:USMarketDailyViewModel):string|null {
  const day=Number(usSessionDate(view).slice(8,10));
  let fallback:string|null=null;
  for(const section of (view.deepSections??[]).filter(item=>/causes/.test(item.key)))for(const p of section.paragraphs){
    const m=p.text.match(/^(\S+?)(?:은|는) “([^”]{20,})”(?:이라고|라고|고) 전했다\.?$/);if(!m||/증권|투자|리서치|자산/.test(m[1]!))continue;
    // A wire lead starts with its dateline and byline ('(뉴욕=연합뉴스) 김연숙 특파원 = '); the quote is the sentence after it.
    const body=m[2]!.replace(/^\([^)]*=[^)]*\)\s*(?:\S+\s+){0,2}(?:특파원|기자)\s*=\s*/,'').replace(/\.$/,'').trim();
    if(body.length<20||body.length>200||/\.\.|…/.test(body)||truncatedClause(body)||!/다$/.test(body))continue;
    const namesMarket=/^(?:\S+\s+)?(?:\d{1,2}일\s*\(현지\s*시[각간]\)\s*)?(?:미국\s*)?(?:뉴욕\s*증시|미국\s*증시|미\s*증시|美\s*증시|3대\s*지수)/.test(body);
    if(US_WIRE_REJECT.test(body)||!(namesMarket||wireCloseCause(view,body,p.source?.label)))continue;
    const dated=body.match(/(\d{1,2})일\s*\(현지\s*시[각간]\)/);if(dated&&Number(dated[1])!==day)continue;
    // Review fe7d36e: a recap of an earlier session ('전날 미국 증시는…', '지난주…') or an opening ('하락 출발') is not this close.
    if(/^(?:전날|전일|지난주|지난\s|어제)|출발했다$|출발하/.test(body))continue;
    if(namesMarket&&!usWireDirectionAgrees(view,body))continue;
    const line=`${josa(m[1]!,'은','는')} "${body}"${quotative(body)} 전했다.`;
    if(namesMarket)return line;
    fallback??=line;
  }
  return fallback;
}
// MOT-180 (1/1): the close reports gave the reasons without naming the index ('이란 긴장과 구리 관세가 물가 우려를 키웠고 …
// 악재까지 겹쳤다'), so the article printed none. Such a sentence is carried only from a New York close report, only when all
// three indexes fell, and only when it ends in one of the listed cause forms. Review 2c5d4b2: a loose cause-word+verb test
// also took good news, oil, Asian markets, single companies and intraday moves, so each of those is refused. Down days only.
const CLOSE_CAUSE_END=/(?:(?:물가|경기|침체|인플레이션) ?(?:우려|부담)(?:을|를) (?:키웠다|키웠고 .*악재까지 겹쳤다)|(?:투자 ?심리|증시|(?<!반도체 ?|변동성 ?)지수)(?:을|를) ?(?:끌어내렸다|위축시켰다|짓눌렀다|눌렀다|덮쳤다))$/;
const CLOSE_CAUSE_REJECT=/^\S+(?:은|는)\s|주가|종목|실적|유가|원유|금리|국채|비트코인|가상|금값|금 ?가격|달러|환율|아시아|도쿄|일본|중국|홍콩|장 ?초반|장중|개장|한때|지난|전날|전 ?거래일|으나\s|지만|기대|유예|완화/;
function wireCloseCause(view:USMarketDailyViewModel,body:string,label:string|undefined):boolean {
  if(!label||!/\[뉴욕\s*증시|뉴욕\s*증시…/.test(label)||CLOSE_CAUSE_REJECT.test(body)||!CLOSE_CAUSE_END.test(body))return false;
  const main=usIndexes(view).filter(item=>item.key!=='russell-2000');
  return main.length===3&&main.every(item=>item.change<0);
}
// Review fe7d36e: the wire line's final move must match the measured indexes. '혼조' needs a mixed day, '일제히'/'3대 지수' needs
// all three the same way, and an up (down) close needs at least one index up (down). No measured indexes means no line.
const WIRE_UP=/상승|급등|강세|반등|오름|올라|올랐|오른|뛰었|치솟/,WIRE_DOWN=/하락|급락|약세|반락|내림|밀려|밀렸|떨어|내렸|내린|미끄러/;
function usWireDirectionAgrees(view:USMarketDailyViewModel,body:string):boolean {
  const main=usIndexes(view).filter(item=>item.key!=='russell-2000');if(main.length!==3)return false;
  const up=main.filter(item=>item.change>0).length,down=main.filter(item=>item.change<0).length;
  if(/혼조/.test(body))return up>0&&down>0;
  // Review 66a697c: the closing verb decides ('…금리 상승 부담에 3대 지수가 일제히 내렸다' is down), so the verb stems are
  // included; phrases whose direction the last word does not give ('반등에 실패', '상승분을 반납', '낙폭 만회') are refused.
  // '상승세가 꺾였다'·'하락세를 꺾었다'·'하락세에서 벗어난'·'하락을 끊었다'·'약세에서 탈출' turn on what was turned (review 515f46d): stems refused.
  if(/실패|반납|만회|줄였|줄이며|축소|꺾|벗어|끊|탈출|멈췄|멈추/.test(body))return false;
  const words=[...body.matchAll(new RegExp(`${WIRE_UP.source}|${WIRE_DOWN.source}`,'g'))].map(match=>match[0]),last=words.at(-1);
  if(!last)return false;
  const isUp=WIRE_UP.test(last);
  if(/일제히|3대 (?:대표)?지수|모두/.test(body))return isUp?up===3:down===3;
  return isUp?up>0:down>0;
}
// A quote that states why the US indexes moved this session (review 71b0af78): it names a US index, gives a cause before it,
// moves the same way as every one of the three indexes, is not about another market, and is not a forecast or a recap.
// A dated quote counts only when it is dated the KST morning after the session.
// '다우케미칼'·'나스닥 상장 …' name a company, not the index (review 2550fc6).
const US_INDEX_WORD=/3대 (?:대표)?지수|뉴욕 ?증시|미 증시|미국 증시|美 증시|다우(?!케미|듀폰)|나스닥(?! ?상장)|S&P/;
const US_CAUSE_REJECT=/코스피|코스닥|국내 증시|한국 증시|유럽|DAX|유로스톡스|항셍|닛케이|상해|상하이|대만|가권|VIX|반도체지수|SOX|전망|예상|오늘 ?밤|금일|지난주|지난달|전일|전날|어제|이번 ?주|다음 ?주|가능성|할 것|여부|했으나|였으나|지만/;
const US_DOWN=/하락|급락|약세|반락|내림|밀려|밀렸|떨어/,US_UP=/상승|급등|강세|반등|오름|올라/;
function usCauseLine(view:USMarketDailyViewModel,line:string):boolean {
  // '이에 …' points back to a sentence the lead does not carry (review 2550fc6).
  const body=line.match(/"([^"]+)"/)?.[1];if(!body||/전했다\.$/.test(line)||US_CAUSE_REJECT.test(body)||/기대$/.test(body)||/^(?:이에|이로 인해|이 때문에|이에 따라)\s/.test(body))return false;
  const at=body.search(US_INDEX_WORD);if(at<=0)return false;
  // A cause clause ends before the index name: '…우려가 재부각되며 3대 지수', '…시사에 3대 지수'.
  if(!/(?:에|며|면서|으로|로|여파|영향|속)\s/.test(body.slice(0,at)+' '))return false;
  const move=body.slice(at);
  const main=usIndexes(view).filter(item=>item.key!=='russell-2000');if(main.length!==3)return false;
  const down=main.every(item=>item.change<0),up=main.every(item=>item.change>0);if(!down&&!up)return false;
  if(down?!US_DOWN.test(move)||US_UP.test(move):!US_UP.test(move)||US_DOWN.test(move))return false;
  const dated=line.match(/^\S+(?: \S+)? (\d{1,2})일 /);
  if(dated){const morning=new Date(Date.parse(`${usSessionDate(view)}T12:00:00Z`)+86_400_000).getUTCDate();if(Number(dated[1])!==morning)return false}
  return true;
}
// Clark M6 (12/11): the top US-close stories end with what it means for Seoul ('韓, 하락 출발 전망'); MOTUS printed nothing.
// Only a broker's own morning line that names the Korean market and looks ahead is carried, dated the KST morning after the
// session, verbatim and attributed. A line about US chips or another market is not a Korea link.
// Review 4785d28: the Korean market must be the subject and the line must end in a forecast; the full note date must match.
const KOREA_SUBJECT=/^(?:[^,]*?\s)?(?:코스피|코스닥|KOSPI|KOSDAQ|국내 ?증시|한국 ?증시|국내 ?주식시장)(?:는|은|가|이|도)\s/;
const KOREA_FORECAST_END=/(?:출발이 예상된다|출발할 것으로 예상된다|출발할 것으로 보인다|출발할 전망이다|출발 예상|출발 전망|예상된다|전망된다|전망이다|것으로 예상|것으로 전망|것으로 보인다)$/;
const KOREA_LINK_REJECT=/마감했|마감하였|(?:상승|하락|보합|혼조|강세|약세|급등|급락)\s*마감|했다$|였다$|보였다$|일본|중국|대만|유럽|홍콩|닛케이|항셍|뉴욕 ?증시는|미국 ?증시는|美 ?증시는|지난주|지난달|전일|전날|어제/;
function usKoreaLink(view:USMarketDailyViewModel):string|null {
  const next=new Date(Date.parse(`${usSessionDate(view)}T12:00:00Z`)+86_400_000),month=next.getUTCMonth()+1,day=next.getUTCDate();
  for(const p of (view.deepSections??[]).filter(item=>item.key==='us-risks').flatMap(item=>item.paragraphs)){
    const m=p.text.match(/^국내 시장 연결\([^)]*\): (\S+(?: \S+){0,2})(?:은|는) (\d+)월 (\d+)일 「(.+?)」에서 “([^”]{8,})”(?:이라고|라고|고) 짚었다\.$/);
    if(!m||Number(m[2])!==month||Number(m[3])!==day||!/증권|투자|리서치|자산/.test(m[1]!))continue;
    const body=m[5]!.replace(/\.$/,'').trim();
    // Review 239eaee: nothing after the Korean subject may introduce another subject or a contrast clause ('…나스닥은 하락 출발이
    // 예상된다', '…반면 인도 증시는 …'), so the forecast at the end is about the Korean market.
    const subject=body.match(KOREA_SUBJECT),rest=subject?body.slice(subject[0].length).replace(KOREA_FORECAST_END,''):'';
    if(/\S(?:은|는|이|가)\s|반면|가운데|이나\s|지만|나스닥|S&P|다우|증시/.test(rest))continue;
    if(!KOREA_SUBJECT.test(body)||!KOREA_FORECAST_END.test(body)||KOREA_LINK_REJECT.test(body)||/\.\.|…/.test(body)||truncatedClause(body))continue;
    return `국내 증시와 관련해 ${josa(m[1]!,'은','는')} 보고서에서 "${body}"${quotative(body)} 짚었다.`;
  }
  return null;
}
/**
 * Clark M5/M6/M9 (12/10): on an FOMC day the wire and the top posts lead with the rate decision, while the lead here was
 * built from prices only and the decision sat in a broker quote further down. The decision goes in the lead only when
 * (a) the session is a Wednesday and the note is dated the KST morning after it (no preview can state the decision) (scheduled FOMC decisions are announced on a Wednesday), (b) at least two different
 * brokers' verbatim quotes name the US Fed as the subject of 기준금리 and state the decision as made (not expected, not
 * a recap, no other central bank in the quote), and (c) no quote in the run disagrees on direction or level.
 * The size and '상단' are printed only when two brokers state them the same way. Anything else: no lead claim.
 */
type PolicyQuote={broker:string;direction:'인상'|'인하'|'동결';level:string|null;bp:number|null;upper:boolean};
// The decision verb must close its clause as a stated fact: end of quote, a full stop/comma/semicolon, '했다.' or ' 및 …'
// (a list of what the meeting did). '결정 여부', '했다면', '하며 …할 것' and the like do not qualify (review 4c74728).
const POLICY_SUBJECT=String.raw`(?:FOMC|연준|Fed|美|미국)(?:,|은|는|이|가|의)? ?(?:연준 ?)?기준금리(?:를)?(?: (상단))? ?`;
const POLICY_END=String.raw`(?:했다)?(?=$|[.,;]| 및 )`;
const POLICY_MOVED=new RegExp(POLICY_SUBJECT+String.raw`(\d\.\d{1,2})%로 ?(?:(\d{2})bp ?)?(인상|인하)`+POLICY_END);
const POLICY_HELD=new RegExp(POLICY_SUBJECT+String.raw`(?:(\d\.\d{1,2})%(?:로|에서|를)? ?)?(?:만장일치로 )?동결`+POLICY_END);
// Anywhere before the decision: a date or recap marker, a preview or a hedge, or another central bank.
const POLICY_REJECT_BEFORE=/확률|선물|FedWatch|컨센|오늘밤|\d+월|\d+일|어제|전날|전일|작년|지난|올해|이번|당시|앞서|프리뷰|preview|예상|전망|가능성|만약|시나리오|한은|한국은행|ECB|유럽중앙은행|BOJ|일본은행|BOE|영란은행|중앙은행/i;
// After the decision, up to the end of that sentence: a hedge turns the whole list into a forecast.
const POLICY_REJECT_AFTER=/예상|전망|가능성|할 것|여부|관건|주목|임박|추정|시나리오|이라면|라면|다면|우려|기대|확률|반영|컨센|유력|저울질|베이스|오늘밤/;
const policyBroker=(speaker:string)=>speaker.split(' ')[0]!.replace(/(투자증권|증권|리서치센터|리서치|자산운용)$/,'');
function policyQuote(text:string):PolicyQuote|null {
  // A broker 'summary' (요약: …) is not verbatim (Luin DISAGREE 2026-12-01), so it never backs a lead claim.
  if(/요약:/.test(text))return null;
  const m=text.match(/^(\S+(?: \S+)?)(?:은|는) [^“]*“([^”]{8,})”/);
  if(!m||!/증권|투자|리서치|자산/.test(m[1]!))return null;
  const body=m[2]!;
  const hit=body.match(POLICY_MOVED)??body.match(POLICY_HELD);
  if(!hit)return null;
  const before=body.slice(0,hit.index!),after=body.slice(hit.index!+hit[0].length).split(/\.\s|\.$/)[0]!;
  if(POLICY_REJECT_BEFORE.test(before+hit[0])||POLICY_REJECT_AFTER.test(after))return null;
  const broker=policyBroker(m[1]!);
  return /동결/.test(hit[0])?{broker,direction:'동결',level:hit[2]??null,bp:null,upper:Boolean(hit[1])}
    :{broker,direction:hit[4] as '인상'|'인하',level:hit[2]!,bp:hit[3]?Number(hit[3]):null,upper:Boolean(hit[1])};
}
export function usPolicyEvent(view:USMarketDailyViewModel):{direction:'인상'|'인하'|'동결';level:string|null;bp:number|null;upper:boolean}|null {
  if(new Date(`${usSessionDate(view)}T12:00:00Z`).getUTCDay()!==3)return null;
  const quotes:PolicyQuote[]=[];
  // Only notes dated the KST morning after the session count: a note written before the decision cannot state it (review f0e819a).
  const morning=new Date(Date.parse(`${usSessionDate(view)}T12:00:00Z`)+86_400_000).toISOString().slice(0,10);
  const noteDate=(p:{source?:{label?:string}|null;report?:{date?:string|null}|null})=>{
    if(p.report?.date)return p.report.date;
    const m=p.source?.label?.match(/\((\d{1,2})월 (\d{1,2})일\)$/);
    return m?`${morning.slice(0,4)}-${m[1]!.padStart(2,'0')}-${m[2]!.padStart(2,'0')}`:null;
  };
  for(const section of view.deepSections??[])for(const p of section.paragraphs){
    if(noteDate(p as never)!==morning)continue;
    const q=policyQuote(p.text);if(q)quotes.push(q);
  }
  if(!quotes.length)return null;
  const directions=new Set(quotes.map(q=>q.direction)),levels=new Set(quotes.map(q=>q.level).filter(Boolean)),sizes=new Set(quotes.map(q=>q.bp).filter(v=>v!==null));
  if(directions.size!==1||levels.size>1||sizes.size>1)return null;
  const brokers=(pick:(q:PolicyQuote)=>boolean)=>new Set(quotes.filter(pick).map(q=>q.broker)).size;
  if(brokers(()=>true)<2)return null;
  const level=[...levels][0]??null;
  return {direction:quotes[0]!.direction,level:level&&brokers(q=>q.level===level)>=2?level:null,bp:brokers(q=>q.bp!==null)>=2?[...sizes][0]!:null,upper:brokers(q=>q.upper)>=2};
}
function usPolicyClause(event:NonNullable<ReturnType<typeof usPolicyEvent>>):string {
  const level=event.level?`${event.upper?'상단 기준 ':''}${event.level}%`:'';
  if(event.direction==='동결')return `미국 연방준비제도(Fed)가 기준금리를${level?` ${level}로`:''} 동결한 가운데`;
  const size=event.bp?`${(event.bp/100).toFixed(2)}%포인트 `:'';
  return `미국 연방준비제도(Fed)가 기준금리를 ${level?`${level}로 `:''}${size}${event.direction}한 가운데`;
}
const usPct=(value:number)=>pct2(value);
// M5 (1/1): one template sentence per searched ticker read as machine writing ('…급등했다. …급등했다. …'). Three or more
// searched stocks with a 5%+ move in one direction become a single ranked sentence. No count is stated: this list leaves
// out searched large caps. A stock without a search rank is never labelled as searched.
export function usSearchMoverSentences(items:Array<{name:string;ticker:string;change:number;tags:string}>):string {
  const label=(item:{name:string;ticker:string})=>`${item.name}(${item.ticker})`,searched=(item:{tags:string})=>/검색 \d+위/.test(item.tags);
  const single=(item:{name:string;ticker:string;change:number})=>`${josa(label(item),'은','는')} ${usPct(item.change)}% ${Math.abs(item.change)>=5?(item.change>=0?'급등했다':'급락했다'):item.change>=0?'올랐다':'내렸다'}`;
  const lines:string[]=[],grouped=new Set<object>();
  for(const up of [true,false]){
    const list=items.filter(item=>searched(item)&&Math.abs(item.change)>=5&&(item.change>=0)===up).sort((a,b)=>Math.abs(b.change)-Math.abs(a.change));
    if(list.length<3)continue;
    for(const item of list)grouped.add(item);
    lines.push(`${lines.length?'반대로 ':'야후 파이낸스 검색 상위 종목 가운데서는 '}${list.map(item=>`${label(item)} ${usPct(item.change)}%`).join(', ')} 순으로 크게 ${up?'올랐다':'내렸다'}.`);
  }
  const rest=items.filter(item=>!grouped.has(item)),named=rest.filter(searched),other=rest.filter(item=>!searched(item));
  if(named.length)lines.push(`${lines.length?'검색 상위 종목 중 ':'야후 파이낸스 검색 상위 종목인 '}${named.map(single).join('. ')}.`);
  if(other.length)lines.push(`${other.map(single).join('. ')}.`);
  return lines.join(' ');
}
const usUpDown=(value:number,form:'오른'|'올라'|'상승'|'올랐다')=>value>=0?form:({오른:'내린',올라:'내려',상승:'하락',올랐다:'내렸다'} as const)[form];
const sinceStreak=(view:USMarketDailyViewModel)=>{const m=(view.narrative?.analysis??[]).join(' ').match(/S&P 500은 (\d+)거래일 연속 (상승|하락)/);return m?{days:Number(m[1]),up:m[2]==='상승'}:null};
const fromPeak=(view:USMarketDailyViewModel)=>{const m=((view.narrative?.facts??[]).find(item=>item.startsWith('S&P 500'))??'').match(/최근 (\d+)거래일 종가 고점\(([\d,.]+), \d{4}-(\d{2})-(\d{2})\)보다 ([\d.]+)% 낮다/);return m?{days:Number(m[1]),level:m[2]!,month:Number(m[3]),day:Number(m[4]),gap:Number(m[5])}:null};
/**
 * Clark M6 12/9: the top posts led with '3거래일 만에 반등' and '나스닥 24,000선 회복'; MOTUS had neither. From the
 * session closes only: a turn after two or more sessions the other way, and a crossed round level (Dow·Nasdaq
 * 1,000, S&P 500 500). Nothing is printed when the history does not end on the article's session.
 */
export function usTurnSentence(view:USMarketDailyViewModel):string|null {
  const h=(view as unknown as {marketHistory?:{asOf?:string;series?:Array<{key:string;closes:number[];dates:string[]}>}}).marketHistory;if(!h?.series)return null;
  const NAME:Record<string,[string,number]>={'dow-jones':['다우',1000],sp500:['S&P 500',500],nasdaq:['나스닥',1000]};
  const turns=new Map<string,string[]>(),levels:string[]=[];
  for(const key of ['dow-jones','sp500','nasdaq']){
    const series=h.series.find(item=>item.key===key);if(!series||series.closes.length<4||series.dates.at(-1)!==h.asOf)continue;
    const c=series.closes,today=Math.sign(c.at(-1)!-c.at(-2)!);if(!today)continue;
    let run=0;for(let i=c.length-2;i>0;i--){if(Math.sign(c[i]!-c[i-1]!)===-today)run++;else break}
    const [name,step]=NAME[key]!;
    // A run that reaches the start of the series is only a lower bound; an exact count is never printed from it (review 12/9).
    if(run>=2&&run<c.length-2){const label=`${run+1}거래일 만에 ${today>0?'반등':'반락'}`;turns.set(label,[...(turns.get(label)??[]),name])}
    const before=Math.floor(c.at(-2)!/step),after=Math.floor(c.at(-1)!/step);
    if(before!==after){const level=(today>0?after:before)*step;// '회복' only when an earlier close was at or above the level; a first crossing is '넘어섰다' (review 12/9).
const regained=c.slice(0,-2).some(close=>close>=level);levels.push(`${josa(name,'은','는')} ${level.toLocaleString('en-US')}선${today>0?(regained?'을 회복했다':'을 넘어섰다'):' 아래로 내려갔다'}`)}
  }
  const out:string[]=[];
  const groups=[...turns].map(([label,names])=>({days:label.split('거래일')[0]!,verb:label.endsWith('반등')?'반등':'반락',who:names.length>1?`${names.slice(0,-1).join('·')}${josa(names.slice(0,-1).join('·'),'과','와').slice(-1)} ${names.at(-1)}`:names[0]!}));
  if(groups.length&&groups.every(g=>g.verb===groups[0]!.verb))out.push(`${groups.map(g=>`${josa(g.who,'은','는')} ${g.days}거래일 만에`).join(', ')} ${groups[0]!.verb}했다.`);
  // Mixed directions keep each turn as its own clause instead of dropping both (review 12/9).
  else if(groups.length)out.push(groups.map((g,i)=>`${josa(g.who,'은','는')} ${g.days}거래일 만에 ${g.verb}${i<groups.length-1?'했고':'했다.'}`).join(' '));
  if(levels.length)out.push(levels.map((text,i)=>i<levels.length-1?text.replace(/다$/,'고'):text).join(', ')+'.');
  return out.length?out.join(' '):null;
}
const dayWord=(days:number)=>({2:'이틀',3:'사흘',4:'나흘',5:'닷새'} as Record<number,string>)[days]??`${days}거래일`;

/** Composer fact line in wire wording: '…과 비교하면 +26bp이다' → '…보다는 26bp 높다', '범위 a%~b%에서 하단이다' → '범위(a~b%)의 하단이다'. */
export function pressRateFact(text:string):string {
  return text.replace(/(\d+거래일 전\([^)]*\))과 비교하면 ([+\-−])(\d+)bp이다/,(_,when,sign,bp)=>`${when}보다는 ${bp}bp ${sign==='+'?'높다':'낮다'}`).replace(/(\d+거래일 전\([^)]*\))과 비교하면 0bp이다/,'$1과 같은 수준이다')
    .replace(/최근 (\d+)거래일 범위 ([\d.]+)%~([\d.]+)%에서 /,'최근 $1거래일 범위($2~$3%)의 ').replace(/(\d+)거래일 연속 (상승|하락)이다/,(_,days,dir)=>`${dayWord(Number(days))} 연속 ${dir}이다`);
}
/* MOT-102 (12/24 length review): after the press layout (12/7) the US close fell from 1,700~2,300 to 1,050~1,330 Korean
 * characters. The helpers below put back facts the collector already holds and the old layout printed: the five-session
 * moves, the dollar index and VIX closes with their provider, and the broker's US calendar for the coming session.
 * Each one prints nothing when its data does not belong to the article's session. */
const US_WEEK_NAME:Record<string,[RegExp,string]>={'dow-jones':[/^다우존스 산업평균지수/,'다우지수'],sp500:[/^S&P 500(?!지수)/,'S&P 500지수'],nasdaq:[/^나스닥 종합지수/,'나스닥지수']};
/** '최근 5거래일 기준으로는 S&P 500지수가 7.04%, 나스닥지수가 8.32% 올랐고 다우지수는 0.36% 내렸다.' from the composer's fact lines, whose close must equal the index close printed above. */
export function usWeekSentence(view:USMarketDailyViewModel,order:Array<{key:string;close:number}>):string|null {
  const rows:Array<{name:string;week:number}>=[];
  for(const item of order){
    const [pattern,name]=US_WEEK_NAME[item.key]??[];if(!pattern||!name)continue;
    const fact=(view.narrative?.facts??[]).find(line=>pattern.test(line));
    const m=fact?.match(/^\S+(?: \S+)*?(?:은|는) ([\d,]+\.\d{2})(?:으로|로) 마감해 전 거래일보다 [\d.]+% (?:상승|하락)했다\. 최근 5거래일 기준으로는 ([\d.]+)% (상승|하락)/);
    if(!m||m[1]!==fmt2(item.close))continue;
    const week=Number(m[2])*(m[3]==='하락'?-1:1);if(!Number.isFinite(week)||week===0)continue;
    rows.push({name,week});
  }
  if(rows.length<2)return null;
  const up=rows.filter(row=>row.week>0),down=rows.filter(row=>row.week<0);
  const list=(items:typeof rows,marker:'가'|'는')=>items.map(row=>`${marker==='가'?josa(row.name,'이','가'):josa(row.name,'은','는')} ${usPct(row.week)}%`).join(', ');
  if(!down.length)return `최근 5거래일 기준으로는 ${list(up,'가')} 올랐다.`;
  if(!up.length)return `최근 5거래일 기준으로는 ${list(down,'가')} 내렸다.`;
  return `최근 5거래일 기준으로는 ${list(up,'가')} 올랐고 ${list(down,'는')} 내렸다.`;
}
/** '나스닥지수는 같은 기간 종가 고점(10월 6일 27,599.79)보다 9.31% 낮다.' Only when the fact's close is the printed close and the gap is 3% or more. */
export function usNasdaqPeak(view:USMarketDailyViewModel,nas:{close:number}|undefined):string|null {
  const fact=(view.narrative?.facts??[]).find(line=>line.startsWith('나스닥 종합지수'));
  const m=fact?.match(/^나스닥 종합지수는 ([\d,]+\.\d{2})(?:으로|로) 마감해 .*최근 (\d+)거래일 종가 고점\(([\d,.]+), \d{4}-(\d{2})-(\d{2})\)보다 ([\d.]+)% 낮다/);
  const sp=fromPeak(view);
  if(!nas||!m||m[1]!==fmt2(nas.close)||!sp||Number(m[2])!==sp.days||Number(m[6])<3)return null;
  return `나스닥지수는 같은 기간 종가 고점(${Number(m[4])}월 ${Number(m[5])}일 ${m[3]})보다 ${Number(m[6])}% 낮다.`;
}
/** A deep paragraph's note date: the report date, or the '(12월 18일)' at the end of its source label (year of the session). */
function usNoteDate(view:USMarketDailyViewModel,p:{source?:{label?:string}|null;report?:{date?:string|null}|null}):string|null {
  if(p.report?.date)return p.report.date;
  const m=p.source?.label?.match(/\((\d{1,2})월 (\d{1,2})일\)$/);
  return m?`${usSessionDate(view).slice(0,4)}-${m[1]!.padStart(2,'0')}-${m[2]!.padStart(2,'0')}`:null;
}
const usMorning=(view:USMarketDailyViewModel)=>new Date(Date.parse(`${usSessionDate(view)}T12:00:00Z`)+86_400_000).toISOString().slice(0,10);
/**
 * '야후 파이낸스에 따르면 달러인덱스(DXY)는 106.03으로 전 거래일보다 0.55% 내렸고, 변동성지수(VIX)는 20.38로 14.26% 내렸다.'
 * The collector adds DXY and VIX only when their date is the session's (internal-live-daily). A broker's dollar-index line
 * ('달러인덱스, … 하락') follows only when it is dated the morning after the session and moves the way DXY closed.
 */
export function usFxParagraph(view:USMarketDailyViewModel):string|null {
  const read=(pattern:RegExp,source:RegExp)=>{
    const metric=view.supportingMetrics.find(item=>pattern.test(item.label));const m=String(metric?.change??'').trim().match(/^([+\-−])?(\d+(?:\.\d+)?)%$/);
    if(!metric||!m||!/^\d[\d,]*(?:\.\d+)?$/.test(metric.value.trim()))return null;
    const change=Number(m[2])*(m[1]==='-'||m[1]==='−'?-1:1),publisher=view.sources.find(item=>source.test(item.label))?.publisher??'';
    return {value:fmt2(Number(metric.value.trim().replace(/,/g,''))),change,provider:PROVIDER[publisher]??null};
  };
  const dxy=read(/^DXY\b/,/\bDXY\b/),vix=read(/^VIX\b/,/\bVIX\b/);
  const clause=(name:string,item:NonNullable<typeof dxy>,first:boolean)=>`${josa(name,'은','는')} ${ro(item.value)} ${item.change===0?'전 거래일과 같았':`${first?'전 거래일보다 ':''}${usPct(item.change)}% ${item.change>0?'올랐':'내렸'}`}`;
  const parts:Array<{provider:string|null;text:string}>=[];
  if(dxy)parts.push({provider:dxy.provider,text:clause('달러인덱스(DXY)',dxy,true)});
  if(vix)parts.push({provider:vix.provider,text:clause('변동성지수(VIX)',vix,!parts.length)});
  if(!parts.length)return null;
  // One provider for both reads as one sentence; different (or unknown) providers each keep their own.
  const same=parts.length===2&&parts[0]!.provider&&parts[0]!.provider===parts[1]!.provider;
  const sentences=same?[`${parts[0]!.provider}에 따르면 ${parts[0]!.text}고, ${parts[1]!.text}다.`]:parts.map(part=>`${part.provider?`${part.provider}에 따르면 `:''}${part.text}다.`);
  const quote=usFxQuote(view);
  return [sentences.join(' '),...(quote?[quote]:[])].join(' ');
}
/** The broker's dollar-index line, dated the morning after the session, whose closing word matches the DXY close. */
function usFxQuote(view:USMarketDailyViewModel):string|null {
  const metric=view.supportingMetrics.find(item=>/^DXY\b/.test(item.label)),m=String(metric?.change??'').trim().match(/^([+\-−])?(\d+(?:\.\d+)?)%$/);
  const change=m?Number(m[2])*(m[1]==='-'||m[1]==='−'?-1:1):0;if(!change)return null;
  const morning=usMorning(view);
  for(const section of (view.deepSections??[]).filter(item=>/causes|broker/.test(item.key)))for(const p of section.paragraphs){
    if(/요약:/.test(p.text)||usNoteDate(view,p as never)!==morning)continue;
    const q=p.text.match(/^(\S+(?: \S+)?)(?:은|는) (?:[^“]*?에서 )?“([^”]{8,})”(?:이라고|라고|고) (진단|분석|설명|짚|평가)했다\.$/);
    if(!q||!/증권|투자|리서치|자산/.test(q[1]!))continue;
    const body=q[2]!.replace(/\.$/,'').trim();
    if(!/^(?:달러인덱스|달러 ?인덱스|DXY)/.test(body)||/\.\.|…|전망|예상|가능성|할 것|전일|전날|어제|지난주/.test(body)||truncatedClause(body))continue;
    const words=[...body.matchAll(new RegExp(`${WIRE_UP.source}|${WIRE_DOWN.source}`,'g'))].map(w=>w[0]);
    // The closing word decides, as for the wire lines ('…증시 반등에 따른 위험자산 선호 심리 회복으로 하락' is down).
    if(/실패|반납|만회|꺾|벗어|끊|탈출|멈/.test(body)||!words.length||WIRE_UP.test(words.at(-1)!)!==(change>0)||!/(?:상승|하락|강세|약세|반등|반락)$/.test(body))continue;
    return `${josa(q[1]!,'은','는')} 보고서에서 "${body}"${quotative(body)} ${q[3]}했다.`;
  }
  return null;
}
/**
 * '예정 일정(SK증권 집계): 미국: 신규 실업수당청구건수' → 'SK증권은 24일 보고서에서 미국 주요 일정으로 신규 실업수당청구건수를 제시했다.'
 * Only a note dated the KST morning after the session, only its US items, and only items that read as an event name: a
 * bullet the collector cut mid-sentence ('방산 업종은 미국의 무기 부족 사태와 더불어 최근', 12/22) or another country's row
 * ('중 - 중국 신규 대출', 12/11) ends the list.
 */
// Review cdc86de (6): the '미국:' row also carries other bodies' releases ('국제 에너지 기구(IEA) 월간 보고서'); they end the list.
const US_SCHEDULE_FOREIGN=/IEA|OPEC|국제|기구|ECB|BOJ|BOE|PBOC|유럽|유로|영국|독일|프랑스|일본|중국|캐나다|호주|한국|국내|한은/;
export function usScheduleLine(view:USMarketDailyViewModel):string|null {
  const morning=usMorning(view);
  for(const p of (view.deepSections??[]).filter(item=>item.key==='us-risks').flatMap(item=>item.paragraphs)){
    const m=p.text.match(/^예정 일정\((\S+?) 집계\): 미국: (.+)$/);
    if(!m||!/증권|투자|리서치|자산/.test(m[1]!)||usNoteDate(view,p as never)!==morning)continue;
    const items:string[]=[];
    for(const raw of m[2]!.split(/,\s*/)){
      const item=raw.trim();
      if(item.length<2||item.length>40||!/^[가-힣A-Za-z0-9()·&.%\s]+$/.test(item)||/^(?:중|일|유|영|독|한|국내)\s/.test(item)||US_SCHEDULE_FOREIGN.test(item)||truncatedClause(item)||/(?:최근|미국|등|및|와|과)$/.test(item))break;
      items.push(item);if(items.length>=4)break;
    }
    if(!items.length)continue;
    const list=items.join(', ');
    return `${josa(m[1]!,'은','는')} ${Number(morning.slice(8,10))}일 보고서에서 미국 주요 일정으로 ${josa(list,'을','를')} 제시했다.`;
  }
  return null;
}
// Clark M5 12/25: the 12/24 article did not say the session was the Christmas Eve early close or that the market was shut
// the next day; the wire states both. Only the NYSE Group calendar in official-schedule is used, never a guess.
export function usCalendarNote(sessionDate:string):string {
  const date=sessionDate.slice(0,10),out:string[]=[];
  const early=NYSE_EARLY_CLOSES.find(([d])=>d===date);
  if(early)out.push(` 이날은 ${early[1]}이어서 정규장이 평소보다 3시간 이른 오후 1시(현지시간)에 끝났다.`);
  const next=new Date(`${date}T00:00:00Z`);do next.setUTCDate(next.getUTCDate()+1);while(next.getUTCDay()===0||next.getUTCDay()===6);
  const nextDate=next.toISOString().slice(0,10),holiday=NYSE_HOLIDAYS.find(([d])=>d===nextDate);
  if(holiday)out.push(` ${Number(nextDate.slice(8,10))}일(현지시간)은 ${holiday[1]}로 휴장한다.`);
  return out.join('');
}
export function usPressText(view:USMarketDailyViewModel):{dek:string[];paragraphs:string[];sectorHead:string|null;sectorParagraphs:string[];rateHead:string|null;rateParagraph:string|null;fxParagraph:string|null;scheduleParagraph:string|null;keyPoints:string[]} {
  const idx=usIndexes(view),movers=usMovers(view),sectors=usSectors(view).slice().sort((a,b)=>b.value-a.value),rate=usRate(view),staleRate=Boolean(rate?.asOf&&rate.asOf!==mdOf(view.issueDate)),quotes=usQuotes(view),streakS=sinceStreak(view),peak=fromPeak(view);
  const day=Number(usSessionDate(view).slice(8,10)),main=idx.filter(item=>item.key!=='russell-2000');
  const ups=main.filter(item=>item.change>0).length,downs=main.filter(item=>item.change<0).length,trio=main.length===3?'3대 지수':'주요 지수';
  const mood=ups===main.length?'일제히 올랐다':downs===main.length?'일제히 내렸다':'혼조세로 마감했다';
  const big=movers.filter(item=>/시가총액 상위/.test(item.tags)).sort((a,b)=>Math.abs(b.change)-Math.abs(a.change))[0];
  const weakest=sectors.at(-1),strongest=sectors[0];
  const dek:string[]=[],paragraphs:string[]=[];
  const nas=idx.find(item=>item.key==='nasdaq'),dow=idx.find(item=>item.key==='dow-jones');
  if(!main.length&&view.marketSummary)paragraphs.push(view.marketSummary);
  if(main.length){
    dek.push(`${main.length===3?'3대 지수':'주요 지수'} ${ups===main.length?'동반 상승':downs===main.length?'동반 하락':'혼조'}…${(nas??main[0])!.short} ${usPct((nas??main[0])!.change)}% ${usUpDown((nas??main[0])!.change,'상승')}`);
    const second=[big?`${big.name} ${Math.floor(Math.abs(big.change))>=1?`${Math.floor(Math.abs(big.change))}% 넘게`:`${usPct(big.change)}%`} ${big.change>=0?(Math.abs(big.change)>=5?'급등':'상승'):(Math.abs(big.change)>=5?'급락':'하락')}`:'',rate&&!staleRate?`10년물 금리 ${rate.level}%${rate.bp===0?' 보합':`로 ${rate.down?'하락':'상승'}`}`:''].filter(Boolean);
    const soxDek=usSox(view);if(soxDek&&Math.abs(soxDek.change)>=2)second.push(`필라델피아 반도체지수 ${usPct(soxDek.change)}% ${soxDek.change>=0?(Math.abs(soxDek.change)>=5?'급등':'상승'):(Math.abs(soxDek.change)>=5?'급락':'하락')}`);
    if(second.length)dek.push(second.join(', '));
    // Clark M5 (12/12): on a mixed day the lead said only '혼조세로 마감했다' and went to sector ETFs; the wire names which
    // index rose and which fell, and the group that stood out. Only measured moves are paired ('…강세를 보인 가운데'),
    // never a cause, and the chip clause appears only when SOX moved 2%+ in the Nasdaq's direction.
    const mixedSplit=main.length===3&&ups&&downs?usMixedSplit(main,usSox(view),big):'';
    const leadTail=mixedSplit?mixedSplit+(weakest&&strongest?` 업종별로는 ${josa(strongest.label,'이','가')} ${usPct(strongest.value)}% ${usUpDown(strongest.value,'올라')} ${strongest.value>=0?'가장 강했고':'하락 폭이 가장 작았고'} ${josa(weakest.label,'은','는')} ${usPct(weakest.value)}% ${usUpDown(weakest.value,'올라')} ${weakest.value<0?'가장 약했다':'상승 폭이 가장 작았다'}.`:''):weakest&&strongest&&ups!==main.length&&downs!==main.length?` S&P 500 업종 ETF ${sectors.length}종 가운데 ${josa(strongest.label,'이','가')} ${usPct(strongest.value)}% ${usUpDown(strongest.value,'올라')} ${strongest.value>=0?'가장 강했고':'하락 폭이 가장 작았고'} ${josa(weakest.label,'은','는')} ${usPct(weakest.value)}% ${usUpDown(weakest.value,'올라')} ${weakest.value<0?'가장 약했다':'상승 폭이 가장 작았다'}.`:big?` 시가총액 상위 종목 가운데 ${josa(big.name,'은','는')} ${usPct(big.change)}% ${usUpDown(big.change,'올랐다')}.`:'';
    const policy=usPolicyEvent(view);
    // Clark M5/M6 12/11: on a day an index moved 1% or more the wire and the top posts lead with the reason; the broker line
    // that gives it sat three paragraphs down, so the lead read as prices only. That line now follows the first sentence.
    const causeLead=main.some(item=>Math.abs(item.change)>=1)?quotes.find(line=>usCauseLine(view,line)):undefined;
    if(causeLead)quotes.splice(quotes.indexOf(causeLead),1);
    paragraphs.push(`${day}일(현지시간) ${policy?`${usPolicyClause(policy)} `:''}뉴욕증시 ${josa(trio,'이','가')} ${mood}.${causeLead?` ${causeLead}`:''}${leadTail}`);
    const order=['dow-jones','sp500','nasdaq'].map(key=>main.find(item=>item.key===key)).filter((item):item is UsIndex=>Boolean(item));
    const clauses=order.map((item,i)=>`${i===0?`${josa(item.full,'은','는')} 전 거래일보다 `:`${josa(item.full,'은','는')} `}${usPct(item.change)}% ${usUpDown(item.change,'오른')} ${fmt2(item.close)}${i<order.length-1?'에,':'에'}`);
    paragraphs.push(`뉴욕증권거래소(NYSE)에서 ${clauses.join(' ')} 장을 마쳤다.${usCalendarNote(usSessionDate(view))}`);
    const sp=idx.find(item=>item.key==='sp500'),extra:string[]=[];
    if(sp&&streakS&&streakS.days>=2&&streakS.up===(sp.change>=0))extra.push(`S&P 500지수는 ${dayWord(streakS.days)} 연속 ${streakS.up?'올랐':'내렸'}고`);
    if(peak&&peak.gap>=3)extra.push(`${extra.length?'':'S&P 500지수는 '}최근 ${peak.days}거래일 종가 고점(${peak.month}월 ${peak.day}일 ${peak.level})보다 ${peak.gap}% 낮은 수준이다.`);
    else if(extra.length)extra[extra.length-1]=extra[extra.length-1]!.replace(/고$/,'다.');
    // MOT-102: the Nasdaq's distance from its own high was in the composer's facts and printed before 12/7.
    const nasPeak=peak&&peak.gap>=3?usNasdaqPeak(view,nas):null;if(nasPeak)extra.push(nasPeak);
    const week=usWeekSentence(view,order);if(week)extra.push(week);
    const russell=idx.find(item=>item.key==='russell-2000');
    if(russell)extra.push(`${josa(russell.full,'은','는')} ${usPct(russell.change)}% ${usUpDown(russell.change,'올랐다')}.`);
    const sox=usSox(view);
    if(sox)extra.push(`반도체 종목으로 구성된 필라델피아 반도체지수(SOX)는 ${usPct(sox.change)}% ${usUpDown(sox.change,'오른')} ${sox.level}에 마감했다.`);
    const turn=usTurnSentence(view);if(turn)extra.unshift(turn);
    if(extra.length)paragraphs.push(extra.join(' '));
    void dow;
  }
  paragraphs.push(...quotes);
  const koreaLink=usKoreaLink(view);if(koreaLink)paragraphs.push(koreaLink);
  let sectorHead:string|null=null;const sectorParagraphs:string[]=[];
  if(sectors.length>=3&&strongest&&weakest){
    const upCount=sectors.filter(item=>item.value>0).length,downCount=sectors.filter(item=>item.value<0).length;
    const move=(value:number)=>value===0?'보합':usUpDown(value,'상승');
    // MO-76: when every sector moved the same way, 'X 하락·Y 하락…11개 중 0개 상승' read the smallest fall as the lead.
    sectorHead=downCount===sectors.length?`업종 ${sectors.length}개 모두 하락…${weakest.label} ${usPct(weakest.value)}% 하락 가장 커`
      :upCount===sectors.length?`업종 ${sectors.length}개 모두 상승…${strongest.label} ${usPct(strongest.value)}% 상승 가장 커`
      :`${strongest.label} ${move(strongest.value)}·${weakest.label} ${move(weakest.value)}…업종 ${sectors.length}개 중 ${upCount}개 상승`;
    sectorParagraphs.push(usSectorSentence(sectors,upCount));
    if(movers.length){
      const said=(item:UsMover)=>`${josa(`${item.name}(${item.ticker})`,'은','는')} ${usPct(item.change)}% ${usUpDown(item.change,'오른')} ${item.price}달러`;
      const large=movers.filter(item=>/시가총액 상위/.test(item.tags)),others=movers.filter(item=>!/시가총액 상위/.test(item.tags)&&(Math.abs(item.change)>=5||item.name===usTitleStock(view)&&!/리포트·기사 언급/.test(item.tags)));
      const losers=large.filter(item=>item.change<0).sort((a,b)=>a.change-b.change),gainers=large.filter(item=>item.change>0).sort((a,b)=>b.change-a.change);
      const lines:string[]=[];
      const first=losers.length&&(!gainers.length||Math.abs(losers[0]!.change)>=gainers[0]!.change)?losers:gainers,second=first===losers?gainers:losers;
      if(first.length)lines.push(`시가총액 상위 종목 가운데 ${first.map((item,i)=>i===0?`${said(item)}에 마감했다.`:'').join('')}${first.length>1?` ${first.slice(1).map(item=>`${item.name}(${usPct(item.change)}%)`).map((v,i,l)=>i<l.length-1?josa(v,'과','와'):v).join(' ')}도 ${first[0]!.change<0?'내렸다':'올랐다'}.`:''}`);
      if(second.length)lines.push(`반면 ${second.map(item=>`${said(item)}`).join(', ')}${second.length>1?'로 거래를 마쳤다.':'에 거래를 마쳤다.'}`.replace(/, ([^,]+)로 거래를/,', $1로 거래를'));
      // MOT-102: a stock the brokers' notes or the wire named ('리포트·기사 언급 종목', 12/4 세일즈포스 -4.93%) was printed
      // before 12/7 and then dropped when it was neither a large cap nor a 5% mover. Its close is carried, at most two.
      const mentioned=movers.filter(item=>/리포트·기사 언급/.test(item.tags)&&!/시가총액 상위/.test(item.tags)&&Math.abs(item.change)<5).slice(0,2);
      if(mentioned.length)lines.push(`보고서·기사에 언급된 종목 가운데 ${mentioned.map((item,i)=>`${said(item)}${i<mentioned.length-1?'에,':'에 마감했다.'}`).join(' ')}`);
      if(others.length)lines.push(usSearchMoverSentences(others));
      // Clark M6 (12/8): a mover's attributed reason is printed with it (a complete quote only, max 2).
      const shown=[...first,...second,...mentioned,...others].filter(item=>item.note&&/“[^”]{8,}”(?:이라고|라고|고) \S+했다\.$/.test(item.note)&&!(item.note.match(/“([^”]+)”/g)??[]).some(q=>truncatedClause(q.slice(1,-1))));
      for(const item of shown.slice(0,2))lines.push(item.note.replace(/“([^”]+)”/g,'"$1"'));
      if(lines.length)sectorParagraphs.push(lines.join(' '));
    }
  }
  let rateHead:string|null=null,rateParagraph:string|null=null;
    // MOT-063: FRED DGS10 is published a day late, so the 'latest' 10Y value can be the previous session's; say which day.
  if(rate){
    rateHead=`${staleRate?`${rate.asOf} `:''}10년물 국채금리 ${rate.bp===0?'보합':`${rate.bp}bp ${rate.down?'하락':'상승'}`}`;
    const comment=(view.deepSections??[]).find(item=>item.key==='us-rates-comment')?.paragraphs.map(p=>p.text)??[];
    // The composer's own sentences are kept; labelled or forecast-styled lines from older runs are dropped (2026-11-22 owner).
    const fact=comment[0]?pressRateFact(comment[0]):`미국 10년물 국채금리는 ${rate.level}%로 ${rate.bp}bp ${rate.down?'내렸다':'올랐다'}.`;
    // MOT-102: a broker line already quoted above (12/23 KB '중동지역 무력 충돌로 …') is not quoted a second time here.
    const printed=[...paragraphs,...sectorParagraphs].flatMap(text=>[...text.matchAll(/["“]([^"”]+)["”]/g)].map(m=>m[1]!.trim()));
    const rest=comment.slice(1).map(text=>text.replace(/^금리 관련 증권가 시각:\s*/,'')).filter(text=>!/MOTUS|해석|전망 아님|관전 포인트|확인 지점|확인 대상|확인점|원인 미확인/.test(text))
      .filter(text=>!(text.match(/“([^”]+)”/g)??[]).some(q=>printed.includes(q.slice(1,-1).trim())))
      // Luin DISAGREE 2026-12-02: a quote cut off mid-sentence ('…11.1bp 상승한') is dropped, not printed.
      .filter(text=>!(text.match(/“([^”]+)”/g)??[]).some(q=>truncatedClause(q.slice(1,-1))));
    rateParagraph=[fact,...rest].join(' ');
  }
  const keyPoints=[idx.length?`지수: ${idx.map(item=>`${item.short} ${item.change>0?'+':item.change<0?'-':''}${usPct(item.change)}%`).join(', ')}.`:'',rate?`미국 10년물 국채금리 ${rate.level}%(${rate.bp===0?'보합':`${rate.down?'-':'+'}${rate.bp}bp`}${staleRate?`, ${rate.asOf} 고시분`:''}).`:'',strongest&&weakest?`업종: ${strongest.label} 강세, ${weakest.label} 약세.`:''].filter(Boolean);
  return {dek:dek.slice(0,2),paragraphs,sectorHead,sectorParagraphs,rateHead,rateParagraph,fxParagraph:usFxParagraph(view),scheduleParagraph:usScheduleLine(view),keyPoints};
}

/**
 * MOT-110: the quote bodies the US article actually prints (lead and broker quotes, sector-stock notes, rates and dollar
 * paragraphs), in print order. The dollar paragraph is printed only under the rates heading (renderUSPressArticle). The US title takes its cause only from these (same rule as printedKoreaCauseQuote), so the
 * title never says what the article does not.
 */
export function printedUSQuotes(view:USMarketDailyViewModel):string[] {
  const text=usPressText(view);
  // Same condition as renderUSPressArticle's rate block: the rate and dollar paragraphs are printed only under the rates heading.
  const rates=text.rateParagraph&&text.rateHead?[text.rateParagraph,text.fxParagraph??'']:[];
  return [...text.paragraphs,...text.sectorParagraphs,...rates].flatMap(paragraph=>[...paragraph.matchAll(/["“]([^"”]+)["”]/g)].map(m=>m[1]!.trim()));
}

function divergingSvg(rows:Array<{label:string;value:number}>,title:string,note:string,format:(value:number)=>string=pct2):string {
  const sorted=rows.slice().sort((a,b)=>b.value-a.value),W=360,mid=200,max=Math.max(0.01,...sorted.map(row=>Math.abs(row.value))),scale=120/max;
  const g=sorted.map((row,i)=>{const y=38+i*26,w=Math.max(1,Math.abs(row.value)*scale),x=row.value>=0?mid:mid-w;return `<text x="0" y="${y+12}">${esc(row.label)}</text><rect x="${x.toFixed(0)}" y="${y}" width="${w.toFixed(0)}" height="15" fill="${row.value>=0?'#d64545':'#3f6fd1'}"/><text x="${(row.value>=0?mid+w+4:mid-w-4).toFixed(0)}" y="${y+12}" text-anchor="${row.value>=0?'start':'end'}" fill="${row.value>=0?'#c62828':'#1a4fb5'}">${row.value>=0?'+':'-'}${format(row.value)}</text>`}).join('');
  const h=38+sorted.length*26+6;
  return `<svg viewBox="0 0 ${W} ${h}" width="100%" role="img" aria-label="${attr(title)}" style="display:block;max-width:460px;font-family:'Noto Sans KR',sans-serif"><text x="0" y="14" font-size="14" font-weight="700" fill="${INK}">${esc(title)}</text><text x="${W}" y="14" font-size="11" fill="#888" text-anchor="end">${esc(note)}</text><line x1="0" y1="24" x2="${W}" y2="24" stroke="${INK}" stroke-width="1.2"/><line x1="${mid}" y1="32" x2="${mid}" y2="${h}" stroke="#bbb"/><g font-size="12" fill="#333">${g}</g></svg>`;
}

const US_METRIC:Record<string,string>={VIX:'VIX (변동성지수)',DXY:'DXY (달러인덱스)'};
/**
 * Sector paragraph (sectors sorted strongest first). On a day every sector fell the old text said '0종이 올랐다', called the
 * least-down sector '가장 강했고' and listed falling runners-up without a sign; each case now reads as a wire would.
 */
export function usSectorSentence(sectors:Array<{label:string;value:number}>,upCount:number):string {
  const n=sectors.length,s=sectors[0]!,w=sectors.at(-1)!;
  if(sectors.every(item=>item.value===0))return `S&P 500 업종 ETF ${n}종이 모두 보합으로 마감했다.`;
  if(upCount===0)return `S&P 500 업종 ETF ${n}종이 모두 내렸다. ${josa(s.label,'이','가')} ${s.value<0?`${usPct(s.value)}% 내려 하락 폭이 가장 작았고`:'보합에 머물렀고'} ${josa(w.label,'은','는')} ${usPct(w.value)}% 내려 가장 약했다.`.replace('모두 내렸다',sectors.every(item=>item.value<0)?'모두 내렸다':'하나도 오르지 못했다');
  const runners=sectors.slice(1,3).filter(item=>item.value>0&&item!==w);
  const tail=runners.length?` ${runners.map(item=>`${item.label}(${usPct(item.value)}%)`).join('·')}도 올랐다.`:'';
  const lead=`${josa(s.label,'이','가')} ${usPct(s.value)}% 올라 가장 강했${runners.length?'고':'다.'}`;
  const first=runners.length?`${lead}${tail.replace(/^ /,' ')}`:lead;
  // MOT-102: on a mixed day only the weakest sector was named; the other falling sectors (12/21: 부동산 -0.81%, 유틸리티 -0.30%,
  // 소재 -0.22%) were collected and printed before 12/7. Up to three more are listed, largest fall first.
  const fallers=sectors.filter(item=>item.value<0&&item!==w).reverse().slice(0,3);
  const fell=fallers.length?`고 ${fallers.map(item=>`${item.label}(${usPct(item.value)}%)`).join('·')}도 내렸다`:'다';
  const last=upCount===n?` ${josa(w.label,'은','는')} ${usPct(w.value)}% 올라 상승 폭이 가장 작았다.`:` 반면 ${josa(w.label,'은','는')} ${w.value<0?`${usPct(w.value)}% 내렸${fell}`:'보합에 머물렀다'}.`;
  return `S&P 500 업종 ETF ${upCount===n?`${n}종이 모두 올랐다`:`${n}종 가운데 ${upCount}종이 올랐다`}. ${first}${last}`;
}
/** Mixed session lead: ' 반도체주가 강세를 보인 가운데 나스닥지수는 1.09% 올랐고, 다우지수는 0.31% 내렸다.' Facts only, no cause. */
export function usMixedSplit(main:Array<{key:string;short:string;change:number}>,sox:{change:number}|null,big:{name:string;change:number}|undefined):string {
  const name=(key:string,short:string)=>key==='dow-jones'?'다우지수':key==='sp500'?'S&P 500지수':key==='nasdaq'?'나스닥지수':short;
  const up=main.filter(item=>item.change>0),down=main.filter(item=>item.change<0);if(!up.length||!down.length)return '';
  const join=(items:typeof main,verb:string)=>{const names=items.map(item=>name(item.key,item.short));return items.length===1?`${josa(names[0]!,'은','는')} ${usPct(items[0]!.change)}% ${verb}`:`${names.slice(0,-1).map(n=>josa(n,'과','와')).join(' ')} ${josa(names.at(-1)!,'은','는')} 각각 ${items.map(item=>`${usPct(item.change)}%`).join(', ')} ${verb}`};
  const nas=main.find(item=>item.key==='nasdaq');
  let driver='';
  if(nas&&sox&&Math.abs(sox.change)>=2&&(sox.change>0)===(nas.change>0)){
    const chip=big&&Math.abs(big.change)>=3&&(big.change>0)===(sox.change>0)&&/^(?:브로드컴|엔비디아|AMD|마이크론|TSMC|인텔|퀄컴|ASML)(?:\([A-Z]+\))?$/.test(big.name)?`${josa(big.name,'이','가')} ${Math.abs(big.change)>Math.floor(Math.abs(big.change))?`${Math.floor(Math.abs(big.change))}% 넘게`:`${Math.abs(big.change)}%`} ${big.change>0?(Math.abs(big.change)>=5?'급등':'상승'):(Math.abs(big.change)>=5?'급락':'하락')}하는 등 `:'';
    driver=` ${chip}반도체주가 ${sox.change>0?'강세':'약세'}를 보인 가운데`;
  }
  const flat=main.filter(item=>item.change===0).map(item=>`, ${josa(name(item.key,item.short),'은','는')} 보합으로 마감했다`).join('');
  return `${driver} ${join(up,'올랐고')}, ${join(down,flat?'내렸고':'내렸다')}${flat}.`.replace(/^ {2,}/,' ');
}
/** SOX metric from the session (collector only adds it when its date equals the session date). */
function usSox(view:USMarketDailyViewModel):{change:number;level:string}|null {const metric=view.supportingMetrics.find(item=>/^SOX\b/.test(item.label.trim()));const change=Number(String(metric?.change??'').replace(/[%+\s]/g,'').replace('−','-'));return metric&&Number.isFinite(change)&&/\d/.test(String(metric.change))?{change,level:metric.value}:null}
const PROVIDER:Record<string,string>={'Cboe Global Markets':'시카고옵션거래소(Cboe)','Yahoo Finance':'야후 파이낸스','Federal Reserve Bank of St. Louis':'세인트루이스 연방준비은행(FRED)','FRED':'세인트루이스 연방준비은행(FRED)','U.S. Department of the Treasury':'미국 재무부','U.S. Treasury':'미국 재무부','Daum Finance':'다음 금융','Twelve Data':'Twelve Data'};
/** Price providers actually used by the index series and the 10-year yield (never a fixed list). */
function usProviders(view:USMarketDailyViewModel):string[] {
  const names=[...view.marketHistory.series.map(item=>item.sourceLabel),...view.sources.filter(item=>/10Y|10년물/.test(item.label)).map(item=>item.publisher??'')].map(name=>PROVIDER[name]??'').filter(Boolean);
  return names.length?[...new Set(names)]:['미국 거래소'];
}
/**
 * Rows for the US 'stocks' table (ledger MO-10, owner 12/22: "다른 사이트를 참고해 필요한 문장은 넣고"): the top '뉴욕증시
 * 마감' posts print a per-stock table beside the index table; ours named the movers only in prose. Only the movers the body
 * names are used — every market-cap leader the collector tagged, then search-trend names that moved 5% or more — with the
 * collected Yahoo close the stock paragraph already holds (the prose prints the price for the lead stock only). No new
 * source. Fewer than two rows: no table.
 */
export function usStockRows(view:USMarketDailyViewModel):Array<{name:string;level:string;change:string;up:boolean|null}> {
  const movers=usMovers(view);
  const large=movers.filter(item=>/시가총액 상위/.test(item.tags)).sort((a,b)=>Math.abs(b.change)-Math.abs(a.change));
  const others=movers.filter(item=>!/시가총액 상위/.test(item.tags)&&(Math.abs(item.change)>=5||item.name===usTitleStock(view))).sort((a,b)=>Math.abs(b.change)-Math.abs(a.change));
  const rows=[...large,...others].slice(0,8).map(item=>({name:item.name===item.ticker?item.name:`${item.name} (${item.ticker})`,level:`${item.price}달러`,change:`${item.change>=0?'▲':'▼'}${usPct(item.change)}%`,up:item.change>=0 as boolean|null}));
  return rows.length>=2?rows:[];
}
export function renderUSPressArticle(view:USMarketDailyViewModel):DailyMasterRenderResult {
  const text=usPressText(view),idx=usIndexes(view),rate=usRate(view),sectors=usSectors(view),session=usSessionDate(view);
  const dateLabel=`${Number(session.slice(5,7))}월 ${Number(session.slice(8,10))}일`;
  // Clark M9 (12/8): posted the next Korean morning, so the session date alone read as a wrong date beside Blogger's post date.
  const parts:string[]=[head(text.dek,session,'MOTUS 마켓데스크','(현지시간) 마감 기준')];
  text.paragraphs.forEach((paragraph,index)=>parts.push(index===0?P(esc(paragraph)).replace('<p ','<p data-section="editorial-lead" '):P(esc(paragraph))));
  if(sectors.length>=3){
    const section=(view.deepSections??[]).find(item=>item.key==='us-sectors-stocks');
    const graphic=opsImage(section?.image)||divergingSvg(sectors,'S&P 500 업종별 등락률',`${dateLabel}, %`);
    parts.push(figure('us-sectors-figure',graphic,`S&P 500 업종을 추종하는 SPDR 업종 ETF ${sectors.length}종의 ${dateLabel}(현지시간) 등락률. 자료: 야후 파이낸스`));
  }
  if(text.sectorHead&&text.sectorParagraphs.length)parts.push(`<section data-section="us-sectors">${H2(text.sectorHead)}${text.sectorParagraphs.map(p=>P(esc(p))).join('')}</section>`);
  const stockRows=text.sectorHead&&text.sectorParagraphs.length?usStockRows(view):[];
  if(stockRows.length)parts.push(table(stockRows,`자료: 야후 파이낸스. ${dateLabel}(현지시간) 종가. 시가총액 상위 종목과 검색 상위 종목(5% 이상 등락과 제목 종목).`,'us-stocks-table','종목'));
  // MOT-102: the dollar index/VIX closes and the broker's US calendar follow the 10-year yield in the same section.
  // Review cdc86de (6): they are printed only under the rates heading, never in a headless section.
  const rateBlock=text.rateParagraph&&text.rateHead?[text.rateParagraph,text.fxParagraph,text.scheduleParagraph].filter((item):item is string=>Boolean(item)):[];
  if(rateBlock.length)parts.push(`<section data-section="us-rates">${H2(text.rateHead!)}${rateBlock.map(p=>P(esc(p))).join('')}</section>`);
  const rows=idx.map(item=>({name:item.short==='나스닥'?'나스닥 종합':item.short==='다우'?'다우존스':item.short,level:fmt2(item.close),change:`${item.change>=0?'▲':'▼'}${usPct(item.change)}%`,up:item.change>=0 as boolean|null}));
  if(rate)rows.push({name:'미국 10년물 국채금리',level:`${rate.level}%`,change:rate.bp===0?'보합':`${rate.down?'▼':'▲'}${rate.bp}bp`,up:rate.bp===0?null:!rate.down});
  for(const metric of view.supportingMetrics.filter(item=>!/10년물|10Y/.test(item.label)))rows.push({name:US_METRIC[metric.label.trim()]??metric.label,level:metric.value,change:metric.change??'-',up:metric.direction==='UP'?true:metric.direction==='DOWN'?false:null});
  const providers=usProviders(view);
  if(rows.length)parts.push(table(rows,`자료: ${providers.join('·')}. ${dateLabel}(현지시간) 종가.`));
  parts.push(related(view.relatedPosts,'미국증시'));
  parts.push(note(view.sources,`${providers.join('·')} 시세와 증권사 보고서, 언론 보도`,sourceBudget(parts)));
  return {html:wrap('us-market',view.title,parts,historyVerified(view)?'verified':'fallback'),renderedSections:['press-head','lead','sectors',...(stockRows.length?['stocks']:[]),'rates','indexes','related','sources'],label:'미국증시'};
}

/* ---------------- AI (same card, 2026-12-01: 미국·AI도 같은 형식) ---------------- */
interface AiStock {name:string;ticker:string;change:number}
function aiStocks(view:AIIntelligenceDailyViewModel):{rows:AiStock[];session:string|null;section?:ArticleDeepSection} {
  const section=(view.deepSections??[]).find(item=>item.key==='ai-stocks'&&item.bars?.length);if(!section)return {rows:[],session:null};
  const session=section.intro?.match(/(\d{4}-\d{2}-\d{2})/)?.[1]??null;
  return {section,session,rows:section.bars!.filter(bar=>Number.isFinite(bar.value)).map(bar=>{const m=bar.label.match(/^(.*?)\s+([A-Z.\-]+)$/);return {name:(m?.[1]??bar.label).trim(),ticker:m?.[2]??'',change:Math.round(bar.value*100)/100}})};
}
/**
 * A broker or wire sentence already in quoted wire form ('A는 …에서 “…”라고 진단했다'), shortened to the date and the quote.
 * 2026-12-08 AI (PR #198 review): the composer also writes 'A는 「T」에서 “…”', 'A는 「T」 보고서에서 “…”' and '…라고 경계했다';
 * none of them matched, so the brokers' explanation of the 5.7% drop in the title was dropped from the body.
 */
const QUOTE_VERB='진단했다|분석했다|전망했다|평가했다|설명했다|짚었다|경계했다|밝혔다';
/**
 * #196 (traffic review 12/24: quoted broker text was up to 51% of the AI body): a broker is quoted for at most two whole
 * sentences per market-issue quote, and in the research section to what is left of two sentences per broker. A quote is
 * only ever shortened at a sentence end, never inside a sentence.
 * Review of 8ff749d: a sentence ends only where a Hangul syllable, '%', ')' or ']' is followed by . ! or ? and a space, so
 * 'U.S. ', 'Inc. ', 'vs. ' ('AI vs. 비AI', KB 11/26) and decimals ('5.08%') never split a quote.
 */
export const BROKER_QUOTE_SENTENCES=2;
const CONTRAST_START=/^(?:다만|하지만|그러나|그렇지만|반면|한편|반대로)/;
// A cut that leaves only a heading-like fragment ('엔비디아 -3%', KB 12/3) has lost the point: the quote is dropped instead.
const MIN_CUT_CHARS=20;
export function quoteSentences(text:string):string[] {return text.split(/(?<=[가-힣%)\]][.!?])\s+(?=\S)/).map(part=>part.trim()).filter(Boolean)}
/** The first max whole sentences; null when nothing fits or the first sentence left out starts with a contrast ('다만 …'): a
 * one-sided cut is not printed, and neither is a cut shorter than MIN_CUT_CHARS. */
export function capQuote(text:string,max=BROKER_QUOTE_SENTENCES):string|null {
  if(max<=0)return null;
  const parts=quoteSentences(text);
  if(parts.length<=max)return text;
  if(CONTRAST_START.test(parts[max]!))return null;
  const kept=parts.slice(0,max).join(' ').replace(/\.$/,'');
  return kept.length<MIN_CUT_CHARS?null:kept;
}
/** A market-issue quote, each capped at BROKER_QUOTE_SENTENCES on its own (no cross-quote budget: session facts stay). */
export function wireQuote(text:string):string|null {
  const ok=(raw:string)=>{const body=raw.replace(/\.$/,'');return /\.\.|…/.test(body)||body.length>160?null:capQuote(body)};
  const m=text.match(new RegExp(`^(\\S+?)(?:은|는) (\\d+)월 (\\d+)일 (아침 )?(?:리포트|보고서) 「.+?」에서 “([^”]{8,})”(?:이라고|라고|고) (${QUOTE_VERB})\\.$`));
  if(m){const body=ok(m[5]!);return body?`${josa(m[1]!,'은','는')} ${Number(m[3])}일 ${m[4]??''}보고서에서 "${body}"${quotative(body)} ${m[6]}.`.replace(/  +/g,' '):null}
  const t=text.match(new RegExp(`^(\\S+?)(?:은|는) (?:\\d+월 \\d+일 )?「.+?」(?: (?:아침 )?(?:리포트|보고서))?에서 “([^”]{8,})”(?:이라고|라고|고) (${QUOTE_VERB})\\.$`));
  if(t){const body=ok(t[2]!);return body?`${josa(t[1]!,'은','는')} 보고서에서 "${body}"${quotative(body)} ${t[3]}.`:null}
  const n=text.match(new RegExp(`^(?:경계 요인도 제시됐다\\. )?(\\S+?)(?:은|는) “([^”]{8,})”(?:이라고|라고|고) (${QUOTE_VERB})\\.$`));
  if(n){const body=ok(n[2]!);return body?`${josa(n[1]!,'은','는')} "${body}"${quotative(body)} ${n[3]}.`:null}
  return null;
}
const COMPANY_PARTICLE=(name:string)=>josa(name,'은','는');
const TEMPLATE_LINE=/원문 본문은|발표 제목과 본문은|발표의 중심 제품·플랫폼은|MOTUS|해석\(|확인 지점|확인할 필요|관전 포인트|확인 대상|전망 아님/;
/** Wire wording for the synthesis's page-description lines (2026-12-01): no 'X이다' catalogue sentences. */
function factLine(text:string):string {
  return text.replace(/^원문에서 언급된 제품·플랫폼은 (.+?)이다\.$/,'원문에는 $1 관련 내용이 담겼다.').replace(/^원문에서 함께 언급된 국가·기업은 (.+?)이다\.$/,'원문에는 $1도 언급됐다.')
    .replace(/^원문은 (.+?) 등의 수치를 명시했다\.$/,'원문에는 $1 등의 수치가 제시됐다.');
}
/** One official announcement as wire paragraphs: what was posted, the stated facts, then the reading (label and forward-check lines removed). */
/**
 * Interpretation is told apart from fact in the sentence itself (owner rule 2026-11-22: '~로 풀이된다/~것으로 보인다',
 * no 'MOTUS 분석' label; Luin 2026-12-01: fact and interpretation explicitly separated). A sentence that is already modal
 * stays; a plain assertion gets an interpretive ending; anything else is dropped rather than printed as fact.
 */
export function hedge(sentence:string):string|null {
  const text=sentence.trim();
  if(/(?:수 있다|어렵다|봐야 한다|여지가 있다|보인다|풀이된다)\.$/.test(text))return text;
  const rules:Array<[RegExp,string]>=[[/달려 있다\.$/,'달린 것으로 풀이된다.'],[/([가-힣])진다\.$/,'$1지는 것으로 풀이된다.'],[/된다\.$/,'되는 것으로 풀이된다.'],[/생긴다\.$/,'생기는 것으로 풀이된다.'],[/가깝다\.$/,'가까운 것으로 풀이된다.'],[/신호다\.$/,'신호로 풀이된다.'],[/기준이다\.$/,'기준으로 풀이된다.']];
  for(const [pattern,ending] of rules)if(pattern.test(text))return text.replace(pattern,ending);
  return null;
}
/**
 * im-not-ai rules G-1 and D-11 (2026-12-26 tone check of the 12/25 AI post): four announcements each ending '~로 풀이된다'
 * and every watch line opening '앞으로는' read as machine text. Across the whole article the interpretive ending rotates
 * (풀이된다 → 해석된다 → 보인다 → 읽힌다); every form stays interpretive, so no reading becomes a stated fact. '앞으로는'
 * is kept on the first watch line only.
 */
export function varyReadings(groups:string[][]):string[][] {
  const forms=['풀이된다','해석된다','보인다','읽힌다'];let n=0,ahead=0;
  return groups.map(list=>list.map(text=>text.replace(/로 (?:풀이된다|보인다)\./g,()=>`로 ${forms[n++%forms.length]}.`)
    .replace(/(^|\. )앞으로는 /g,(all,lead:string)=>ahead++===0?all:lead)));
}
/** A synthesis watch line ('A, B를 확인할 필요가 있다.') as a press closing ('앞으로는 A, B가 관심이다.'). */
export function watchLine(watchFor:string):string|null {
  const m=watchFor.trim().match(/^(.+?)(?:을|를)? 확인할 필요가 있다\.$/);if(!m)return null;
  const what=m[1]!.replace(/(?:을|를)$/,'').trim();
  return `앞으로는 ${josa(what,'이','가')} 관심이다.`;
}
function announcement(issue:AIIntelligenceDailyViewModel['issues'][number],withReading=true,watch:string|null=null):string[] {
  const first=issue.whatHappened[0]??'';
  const m=first.match(/^(.+?)(?:은|는) (\d{4})년 (\d+)월 (\d+)일(?:\(한국 시간\))? (.+?)에 「(.+?)」 제목의 (?:발표|글|공지)를 게시했다\.?$/);
  const factSource=m?[...issue.whatHappened.slice(1),issue.coreContent??'']:[...issue.whatHappened,issue.coreContent??''];
  // #196 follow-up: stored facts from before the merge ('Claude Fable 5.2는 이제 이용할 수 있다. Claude Mythos 5.2는 …', 12/24)
  // print as one sentence on every render, live or rerender; an already merged sentence is left as it is.
  // A stored 'OpenAI는 이제 이용할 수 있다.' under 「GPT-6.2 Cyber from OpenAI is now available …」 (12/23) read the maker after
  // 'from|by' as the product; the live reader was fixed that day, and the stored sentence is not printed (nor merged into
  // 'OpenAI와 GPT-6.2 Cyber는 …').
  const englishTitle=m?.[6]??'';
  const makerOnly=(text:string)=>{const subject=text.match(/^(.+?)[은는] (?:[^ ]+(?: [^ ]+){0,3}에서 )?이제 (?:정식으로 )?이용할 수 있다\.$/)?.[1];return Boolean(subject&&new RegExp(`\\b(?:from|by) ${subject.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}\\b`).test(englishTitle))};
  const raw=mergeAvailability([...new Set(factSource.flatMap(splitSentences).filter(text=>text.length>=15&&!TEMPLATE_LINE.test(text)&&!makerOnly(text)))]);
  // The synthesis's catalogue lines (product, named party, figures) become one sentence instead of three '원문에는' lines.
  const figures=raw.map(text=>text.match(/^원문은 (.+?) 등의 수치를 명시했다\.$/)?.[1]).find(Boolean);
  // PR #198 review (2026-12-08 AI): '원문에는 Cosmos가 언급됐다' tells the reader nothing and reads machine-made. Only stated
  // figures are kept, as one sentence; bare product or party names are not printed.
  const catalogue=figures?`발표에는 ${figures} 등의 수치가 담겼다.`:'';
  const facts=[...raw.filter(text=>!/^원문에서 언급된 제품·플랫폼은|^원문에서 함께 언급된 국가·기업은|^원문은 .+ 등의 수치를 명시했다/.test(text)).map(factLine),...(catalogue?[catalogue]:[])];
  const reading=!withReading?[]:splitSentences((issue.whyItMatters??'').replace(/^MOTUS 분석:\s*/,'')).filter(text=>text.length>=15&&!TEMPLATE_LINE.test(text)&&!/다음 확인|확인해야|지켜봐야/.test(text)).map(hedge).filter((text):text is string=>Boolean(text)).map((text,i,all)=>i>0&&/풀이된다\.$/.test(all[i-1]!)&&/풀이된다\.$/.test(text)?text.replace(/풀이된다\.$/,'보인다.'):text);
  // Two interpretive endings in a row read machine-made (Luin L2, 2026-12-02): the second one becomes '보인다'.
  const out:string[]=[];
  if(m){
    // The synthesis's topic ('AI 투자 확대를 다룬 내용이다') is a type label from keyword rules, not the post's content
    // (PR #198: a supplier/manufacturing post was printed as 'AI 투자 확대'); it is not printed.
    out.push(`${COMPANY_PARTICLE(m[1]!)} ${Number(m[4])}일(한국 시간) ${m[5]}에 「${m[6]}」 제목의 글을 올렸다.`);
  }
  if(facts.length)out.push(facts.join(' '));
  // Fact paragraphs first, then the interpretation paragraph, then the verifiable indicators to follow.
  const close=watch?watchLine(watch):null;
  if(reading.length||close)out.push([...reading,...(close?[close]:[])].join(' '));
  return out;
}
const TYPE_LABEL=new RegExp(`, (?:${Object.values(AI_EVENT_TEMPLATES).map(item=>item.topic).join('|')})(?: 공개)?$`);
const splitSentences=(text:string)=>text.split(/(?<=다\.)\s+/).map(item=>item.trim()).filter(Boolean);
// MO-63 (12/7): '매드업(0039P0) 돈 잘 버는 AI(SK증권, …)' printed the report title as the company. An entry must start
// right after ': ' or ', ', and a title stand-in (「…」 리포트) is never a company.
// #196: a company name has no Korean word break ('돈 잘 버는 AI' is the tail of a report title, 12/7 AI article); 'CJ ENM' stays.
function aiReports(view:AIIntelligenceDailyViewModel):string|null {
  const text=(view.deepSections??[]).find(item=>item.key==='ai-broker-research')?.paragraphs.map(p=>p.text).find(item=>/투자의견만 공개된/.test(item));if(!text)return null;
  // PR #198: a report is printed only when its broker is among the article's sources (한화투자증권 on 한온시스템 was printed
  // with no source, because the composer kept only the first listed report's link).
  const cited=view.sources.map(source=>`${source.publisher??''} ${source.label}`).join('\n');
  // #196: a list stored before the title check (한온시스템 「한온시스템(018880) ESS/데이터센터 사업 다변화 기대감 반영」, 12/7) is
  // checked again against the cited report title that names the company; a title that is not about AI drops the line.
  // The AI title must name the company (review of 8ff749d): a broker's other AI report does not vouch for it. A Naver title
  // without the company ('ESS/데이터센터 사업 다변화 기대감 반영', 12/3) therefore prints nothing.
  // #196 follow-up: the company must stand as its own name in the title ('LG' is not 'LG전자(066570)', 'SK' is not 'SK하이닉스'):
  // after it comes the end, '(', a character that is neither a letter nor Hangul, or a particle closed by a space or mark
  // ('SK로 집중되는 AI 현금흐름', 'NHN이 돋보이는 이유'); 'LG에너지솔루션' does not count as 'LG' + '에'.
  const namesCompany=(title:string,company:string)=>new RegExp(`(?<![A-Za-z0-9가-힣])${company.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}(?:$|\\(|(?![A-Za-z0-9가-힣])|(?:으로|로|이|가|은|는|을|를|의|와|과|도|에)(?=$|[\\s,.·!?)\\]」]))`).test(title);
  const BRIEF=/daily|데일리|모닝|아침|시황|digest|snapshot|market time|weekly|위클리|주간/i;
  const brokerSources=(broker:string)=>view.sources.filter(source=>(source.publisher??source.label).startsWith(broker)).map(source=>({title:source.label.match(/「(.+)」/)?.[1]??'',date:source.label.match(/\((\d{4})-(\d{2})-(\d{2})\)\s*$/)}));
  // Every listed rating (with or without a target), so a broker with two same-day ratings is known.
  const listed=[...text.matchAll(/(?<=[:,]\s)([^:,()]+?)\(([^,()]+), (\d+)월 (\d+)일/g)].map(m=>({broker:m[2]!.trim(),day:`${Number(m[3])}-${Number(m[4])}`}));
  const aiReportTitles=(broker:string,company:string,day:string)=>{
    const sources=brokerSources(broker),named=sources.filter(source=>namesCompany(source.title,company));
    if(named.length)return named.every(source=>aiRatingTitle(source.title));
    // A title without the company vouches only when it is the broker's one non-brief report cited for the rating's day, the
    // broker has no other rating that day, and the title is a results note that opens with its tag, so no other company can be
    // its subject ('3Q26 Review : 나도 AI, 자회사도 AI', 한화투자증권 on LG, 11/13). 'LG에너지솔루션 AI …' does not vouch for LG.
    const sameDay=sources.filter(source=>source.title&&!BRIEF.test(source.title)&&source.date&&`${Number(source.date[2])}-${Number(source.date[3])}`===day);
    const only=sameDay.length===1?sameDay[0]!.title:null;
    return Boolean(only&&listed.filter(item=>item.broker===broker&&item.day===day).length===1&&RESULTS_TAG.test(only)&&!new RegExp(`${company.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}[A-Za-z0-9가-힣]`).test(only)&&aiRatingTitle(only));
  };
  const found=[...text.matchAll(/(?<=[:,]\s)([^:,()]+?)\(([^,()]+), (\d+)월 (\d+)일, ([^,()]+), 목표주가 ([\d,]+)원\)/g)].map(m=>({company:m[1]!.trim(),broker:m[2]!.trim(),day:`${Number(m[3])}-${Number(m[4])}`,target:wonPrice(num(m[6]!))})).filter(item=>!/[「」]|리포트$/.test(item.company)&&!/[가-힣]\s|\s[가-힣]/.test(item.company)&&cited.includes(item.broker)&&aiReportTitles(item.broker,item.company,item.day)).slice(0,4);
  const byBroker=new Map<string,typeof found>();for(const item of found)byBroker.set(item.broker,[...(byBroker.get(item.broker)??[]),item]);
  // One sentence per broker: 'iM증권은 LG유플러스와 SK텔레콤 목표주가를 각각 1만9천500원, 11만2천원으로 제시했다.'
  const items=[...byBroker].map(([broker,list])=>list.length===1?`${josa(broker,'은','는')} ${list[0]!.company} 목표주가로 ${list[0]!.target}을 제시했다.`:`${josa(broker,'은','는')} ${list.slice(0,-1).map(item=>josa(item.company,'과','와')).join(' ')} ${list.at(-1)!.company} 목표주가를 각각 ${list.map(item=>item.target).join(', ')}으로 제시했다.`);
  return items.length?`AI 관련 종목 보고서도 나왔다. ${items.join(' ')}`:null;
}
// 12/22 length review: the press layout printed none of the collected broker research (ai-broker-research), so AI articles
// fell from about 1,900 to 550~880 Korean characters. Each report's AI-related quoted sentences are printed verbatim; market
// recaps without an AI subject, truncated quotes and sentences already quoted in the article are left out.
// The subject is read from a segment's first sentence (its heading), so a Korean-market recap that only mentions '반도체
// 소부장' or '의료AI' further on is not printed as AI research. 'AI' must stand as its own word.
// Review 10d56b9: a bare '반도체'/'메모리' heading is usually a Korean-session recap ('반도체 투톱 반등…', whose day-old facts
// contradicted the article's own quotes), so only AI-specific words count, and index/market recaps are rejected outright.
const AI_SUBJECT=/(?:^|[^가-힣A-Za-z])AI|인공지능|HBM|GPU|데이터센터|엔비디아|AI칩|클라우드|에이전트/;
const MARKET_RECAP=/^(?:국내 양대 증시|국내 증시|뉴욕증시|뉴욕 증시|미국 시장|미국 증시|미 증시|3대 지수|코스피|코스닥|S&P500|나스닥|다우|여타 아시아)/;
// A quote must end as a sentence ('…향후 AI 전력' was printed cut off, 12/4 KB증권), and a report's own introduction
// ('…살펴보고자 한다', '…참관의 목적이다') is not analysis.
const RESEARCH_END=/(?:다|함|음|임|됨|마감|전망|예상|지속|필요|유지|상승|하락|강세|약세|확대|축소|전환|기록|주목|부각|반등|급등|급락|우려|기대|체결|발표|제시|공개|통과|선임|지목|\)|%)$/;
const RESEARCH_INTRO=/살펴보고자|알아보고자|목적이다|정리했다|점검해 보|다뤄 보/;
const firstSentence=(text:string)=>text.split(/(?<=[다음함됨임]\.|\.)\s/)[0]??text;
export function aiResearchParagraphs(view:AIIntelligenceDailyViewModel,printed:string[]):string[] {
  const norm=(text:string)=>text.replace(/[.\s]+$/,'').replace(/\s+/g,' ').trim();
  const seen=printed.flatMap(text=>[...text.matchAll(/["“]([^"”]+)["”]/g)].map(m=>norm(m[1]!))).filter(Boolean);
  // Sentences each broker already has in the article (the market-issue quotes): the research section uses only what is left.
  const budget=new Map<string,number>();
  for(const text of printed){const broker=text.match(/^(\S+?)(?:은|는) /)?.[1];if(!broker)continue;const n=[...text.matchAll(/["“]([^"”]+)["”]/g)].reduce((sum,m)=>sum+quoteSentences(m[1]!).length,0);if(n)budget.set(broker,(budget.get(broker)??0)+n)}
  const out:string[]=[];
  for(const p of (view.deepSections??[]).find(item=>item.key==='ai-broker-research')?.paragraphs??[]){
    const m=p.text.match(new RegExp(`^(\\S+?)(?:은|는) (?:\\d+월 \\d+일 )?「(.+?)」(?: [가-힣]+ 리포트)?에서 ((?:“[^”]+”(?:, )?)+)(?:이라고|라고|고) (${QUOTE_VERB})\\.$`));if(!m)continue;
    const segs=[...m[3]!.matchAll(/“([^”]+)”/g)].map(q=>q[1]!.replace(/^\d\)\s*/,'').replace(/[.\s]+$/,'')).filter(seg=>seg.length>=15&&seg.length<=260&&!/\.\.|…/.test(seg)&&RESEARCH_END.test(seg)&&!truncatedClause(seg)&&!RESEARCH_INTRO.test(seg)&&!MARKET_RECAP.test(seg)&&AI_SUBJECT.test(firstSentence(seg))&&!seen.some(item=>item.includes(norm(seg))||norm(seg).includes(item))).slice(0,2);
    // Whole sentences only, at most BROKER_QUOTE_SENTENCES per broker in the article (#196).
    let left=BROKER_QUOTE_SENTENCES-(budget.get(m[1]!)??0);
    const kept:string[]=[];
    for(const seg of segs){if(left<=0)break;const capped=capQuote(seg,left);if(!capped)continue;kept.push(capped===seg?seg:capped.replace(/[.\s]+$/,''));left-=quoteSentences(capped).length}
    segs.splice(0,segs.length,...kept);
    if(!segs.length)continue;
    budget.set(m[1]!,BROKER_QUOTE_SENTENCES-left);
    seen.push(...segs.map(norm));
    const last=segs.at(-1)!;
    out.push(`${josa(m[1]!,'은','는')} 「${m[2]}」 보고서에서 ${segs.map(seg=>`"${seg}"`).join(', ')}${quotative(last)} ${m[4]}.`);
    if(out.length>=3)break;
  }
  return out;
}
export function aiPressText(view:AIIntelligenceDailyViewModel):{dek:string[];paragraphs:string[];newsHead:string|null;newsParagraphs:string[];keyPoints:string[];researchParagraphs:string[]} {
  const {rows,session}=aiStocks(view),sorted=rows.slice().sort((a,b)=>b.change-a.change);
  const quotes=(view.deepSections??[]).filter(item=>item.key==='ai-issue').flatMap(item=>item.paragraphs.map(p=>wireQuote(p.text))).filter((text):text is string=>Boolean(text));
  // With the day's market issue explained by brokers, announcements are reported as facts only (2026-10-30 rule).
  const issueLed=(view.deepSections??[]).some(item=>item.key==='ai-issue');
  const watchFor=(issue:AIIntelligenceDailyViewModel['issues'][number])=>{const company=issue.headline.split(/,|…/)[0]!.trim();return view.whatToWatch.find(item=>company&&item.headline.includes(company))?.watchFor??null};
  // Two announcements of the same type share one type-level watch line; print it once (2026-12-08 AI HOLD: boilerplate prose repetition).
  const usedWatch=new Set<string>();
  // PR #198: on a broker-led day announcements are facts only, so no forward line is printed for any of them (consistent
  // across announcements); otherwise the type-level line is printed once (2026-12-08 boilerplate repetition HOLD).
  const news=varyReadings(view.issues.map(issue=>{const watch=issueLed?null:watchFor(issue),line=watch?watchLine(watch):null;const keep=line&&!usedWatch.has(line)?watch:null;const list=announcement(issue,!issueLed,keep);if(keep&&line&&list.some(text=>text.includes(line)))usedWatch.add(line);return list}).filter(list=>list.length));
  const dek:string[]=[],paragraphs:string[]=[];
  if(sorted.length>=3){
    const up=sorted.filter(row=>row.change>0).length,down=sorted.filter(row=>row.change<0).length,weak=sorted.slice(-2).reverse(),strong=sorted[0]!;
    const day=session?`${Number(session.slice(8,10))}일(현지시간) `:'';
    const mostlyDown=down>up;
    const leaders=mostlyDown?weak:sorted.slice(0,2);
    dek.push(`AI 대표 종목 ${sorted.length}개 중 ${mostlyDown?`${down}개 하락`:`${up}개 상승`}…${leaders.map(row=>`${row.name} ${pct2(row.change)}%`).join('·')} ${mostlyDown?'약세':'강세'}`);
    paragraphs.push(`${day}미국 증시에서 AI 대표 종목 ${sorted.length}개 가운데 ${mostlyDown?`${down}개가 내렸다`:up===sorted.length?'모두 올랐다':`${up}개가 올랐다`}. ${leaders.map((row,i)=>`${josa(row.name,i===0?'이':'이','가')} ${pct2(row.change)}%`).join(', ')} ${mostlyDown?'내렸고':'올랐고'}${mostlyDown&&strong.change>0?` ${josa(strong.name,'은','는')} ${pct2(strong.change)}% 올랐다.`:!mostlyDown&&sorted.at(-1)!.change<0?` ${josa(sorted.at(-1)!.name,'은','는')} ${pct2(sorted.at(-1)!.change)}% 내렸다.`:' 나머지 종목도 같은 방향으로 움직였다.'}`.replace(/올랐고 나머지/,'올랐고, 나머지').replace(/내렸고 나머지/,'내렸고, 나머지'));
  }
  // Quotes that name the title's stock come first, so the cause the title promises is never cut by the limit (review of PR #198).
  const titleStock=view.title.match(/^(?:\d+월 \d+일 )?([가-힣A-Za-z]+) \d/)?.[1]??null;
  paragraphs.push(...(titleStock?[...quotes.filter(text=>text.includes(titleStock)),...quotes.filter(text=>!text.includes(titleStock))]:quotes).slice(0,4));
  const reports=aiReports(view);if(reports)paragraphs.push(reports);
  // One name per company: two announcements from the same company printed '엔비디아·엔비디아 발표' (12/9, MO-70).
  const companies=[...new Set(view.issues.map(issue=>issue.headline.split(/,|…/)[0]!.trim()).filter(Boolean))];
  // The second dek line carries the brokers' reason for the title's mover when one is quoted (PR #198: the title promised a
  // cause the article never gave). A keyword-rule type label ('엔비디아, AI 투자 확대') is never shown as a dek line.
  const focus=view.title.match(/^(?:\d+월 \d+일 )?([가-힣A-Za-z]+) \d/)?.[1]??null;
  const reason=focus?quotes.map(text=>text.match(/^(\S+?)(?:은|는) (?:\d+일 (?:아침 )?)?(?:보고서에서 )?"([^"]+)"/)).filter((m):m is RegExpMatchArray=>Boolean(m&&m[2]!.includes(focus)&&m[2]!.length<=40)).sort((a,b)=>a[2]!.length-b[2]!.length)[0]:undefined;
  if(reason)dek.push(`${reason[1]} "${reason[2]}"`);
  // MO-112: shortened only at an item or word boundary; a headline with no usable boundary is left out, never cut mid-word.
  else if(view.issues[0]&&!TYPE_LABEL.test(view.issues[0].headline)){const line=clipAtBoundary(view.issues[0].headline,40);if(line)dek.push(line)}
  const newsHead=news.length?`${companies.slice(0,3).join('·')} 발표`:null;
  // Without market data the first announcement leads the article.
  if(!paragraphs.length&&news.length)paragraphs.push(...news.shift()!);
  const keyPoints=[sorted.length?`AI 대표 종목: ${sorted.slice(0,1).concat(sorted.slice(-1)).map(row=>`${row.name} ${row.change>0?'+':row.change<0?'-':''}${pct2(row.change)}%`).join(', ')}.`:'',...view.issues.slice(0,2).map(issue=>`${issue.headline}.`)].filter(Boolean);
  return {dek:dek.slice(0,2),paragraphs,newsHead:news.length?newsHead:null,newsParagraphs:news.flat(),keyPoints,researchParagraphs:aiResearchParagraphs(view,paragraphs)};
}
export function renderAIPressArticle(view:AIIntelligenceDailyViewModel):DailyMasterRenderResult {
  const text=aiPressText(view),{rows,session,section}=aiStocks(view);
  const parts:string[]=[head(text.dek,view.issueDate)];
  // Without a stock chart the day's hero card (MOTUS ops-data URL only) is the article's one picture, above the body like a news photo.
  if(rows.length<3){const hero=opsImage(view.heroImage);if(hero)parts.push(`<figure data-section="hero" style="margin:0 0 22px">${hero}</figure>`)}
  text.paragraphs.forEach((paragraph,index)=>parts.push(index===0?P(esc(paragraph)).replace('<p ','<p data-section="editorial-lead" '):P(esc(paragraph))));
  if(rows.length>=3){
    const label=session?`${Number(session.slice(5,7))}월 ${Number(session.slice(8,10))}일`:'직전 정규장';
    // PR #198: a stored chart's alt text may list only the top gainers; it is rebuilt from every bar.
    const image=section?.image?{...section.image,alt:`${section.image.alt.split(':')[0]}: ${rows.map(row=>`${row.name} ${row.ticker} ${row.change>0?'+':''}${row.change.toFixed(2)}%`.replace(/  +/g,' ')).join(', ')}`}:undefined;
    parts.push(figure('ai-stocks-figure',opsImage(image)||divergingSvg(rows.map(row=>({label:row.name,value:row.change})),'AI 대표 종목 등락률',`${label}, %`),`미국 상장 AI 대표 종목 ${rows.length}개의 ${label}${session?'(현지시간)':''} 등락률. 자료: 야후 파이낸스`));
  }
  if(text.newsHead&&text.newsParagraphs.length)parts.push(`<section data-section="ai-news">${H2(text.newsHead)}${text.newsParagraphs.map(p=>P(esc(p))).join('')}</section>`);
  if(text.researchParagraphs.length)parts.push(`<section data-section="ai-research">${H2('증권가가 본 AI 산업')}${text.researchParagraphs.map(p=>P(esc(p))).join('')}</section>`);
  parts.push(related(view.relatedPosts,'AI 인텔리전스'));
  parts.push(note(view.sources,'기업 공식 발표 원문과 증권사 보고서, 야후 파이낸스 시세',sourceBudget(parts)));
  return {html:wrap('ai-intelligence',view.title,parts),renderedSections:['press-head','lead','stocks','news','related','sources'],label:'AI 인텔리전스'};
}
