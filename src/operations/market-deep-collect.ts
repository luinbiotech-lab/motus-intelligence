/** Collection wrapper that turns broker research and attention signals into audited deep sections. */
import type {DailyCategory} from './daily-orchestrator.js';
import {collectBrokerResearch,type BrokerAudit,type PdfTextReader} from './broker-briefs.js';
import {collectAIBellwethers,collectKoreaIndexSessions,collectKoreaLargeCaps,collectKoreaSearchTop,collectUSAttention,moveWord,US_MEGACAPS,US_KOREAN_NAMES,NAVER_SEARCH_TOP,YAHOO_TRENDING,type AttentionAudit} from './market-attention.js';
import {collectWireCloses,collectWireEvents} from './market-wire.js';
import {KR_SHARP,koreaCauseShape,koreaPctFits,printedKoreaCauseQuote,printedKoreaSentimentQuote,printedUSQuotes} from '../publishers/press-article.js';
import type {USMarketDailyViewModel} from '../intelligence/daily-masters.js';
import {composeAIDeepSections,composeKoreaDeepSections,composeUSDeepSections,composeKoreaFxFlowComment,composeKoreaMoverComment,composeRatesComment,hasBrokerCause,sessionDriver,type RatePoint,indexMove,type DeepComposition} from './market-deep-sections.js';

interface AuditSink {sourceId:string;category:DailyCategory;url:string;status:'PASS'|'FAILED'|'SUPERSEDED'|'NOT_USED';recordCount:number;collectedAt:string;error:string|null;observedDate?:string;bars?:string[]}
export interface DeepCollection {composition:DeepComposition;title:string|null;sources:Array<{label:string;url:string;publisher:string}>;driver?:{publisher:string;text:string}|null;usTitleParts?:USTitleParts|null}
/** What the US title is built from; the cause is read from the finished view (usCloseTitle). */
export interface USTitleParts {prefix:string;indexPhrase:string;focus:string;changes:number[];names:string[]}
/** The US close title with the day's cause when a quote the article prints gives one (MOT-110), else without it. */
export function usCloseTitle(view:USMarketDailyViewModel,parts:USTitleParts):string {
  return usTitle(parts.prefix,usTitleCause(printedUSQuotes(view),parts.changes,parts.names),parts.indexPhrase,parts.focus);
}

/** Reports cited from a fetched consensus list (not opened as PDFs) are verified as listed on that page; the audit keeps each report's own date. */
function recordListed(audit:AuditSink[],sources:Array<{url:string;date?:string}>,category:DailyCategory,at:string){
  const passed=new Set(audit.filter(item=>item.status==='PASS').map(item=>item.url));
  for(const source of sources)if(/^https:\/\/(?:consensus\.hankyung\.com\/analysis\/downpdf|stock\.pstatic\.net\/stock-research\/|m\.stock\.naver\.com\/research\/)/.test(source.url)&&!passed.has(source.url)){audit.push({sourceId:'deep:research:listed:'+source.url.replace(/^https:\/\//,''),category,url:source.url,status:'PASS',recordCount:1,collectedAt:at,error:null,...(source.date?{observedDate:source.date}:{})});passed.add(source.url)}
}

/** Broker entries carry their report date; market data entries carry the covered session; list pages carry none. */
function record(audit:AuditSink[],items:Array<BrokerAudit|AttentionAudit>,category:DailyCategory,at:string,sessionDate:string|null){
  for(const item of items){const date=(item as BrokerAudit).date??sessionDate;audit.push({sourceId:'deep:'+item.sourceId,category,url:item.url,status:item.status,recordCount:item.count,collectedAt:at,error:item.error,...(item.status==='PASS'&&date?{observedDate:date}:{}),...((item as AttentionAudit).bars?.length?{bars:(item as AttentionAudit).bars}:{})})}
}

/**
 * Wire close reports stand in for broker commentary only on the last retries of the morning (10:00 KST on):
 * earlier runs wait for the brokers' own morning comments, which are normally listed by 08:00 KST.
 */
// Korean brokers publish no morning comments on weekends, so the Saturday edition on Friday's U.S. session
// would otherwise wait for Monday: on Saturdays and Sundays (KST) wire close reports are used from the first run.
export function wireFallbackAllowed(at:string):boolean {const kst=new Date(Date.parse(at)+9*3600000);return kst.getUTCHours()>=10||kst.getUTCDay()===6||kst.getUTCDay()===0}

/** Never throws: missing research or rankings only drop the corresponding sections. */
export async function collectUSDeep(input:{sessionDate:string;operationDate:string;at:string;fetcher:typeof fetch;audit:AuditSink[];pdfText?:PdfTextReader;indexChanges:number[];indexNames?:string[];rates?:{points:RatePoint[]}}):Promise<DeepCollection>{
  const empty:DeepCollection={composition:{sections:[],leadAddition:[],titleFocus:null,sources:[]},title:null,sources:[]};
  try{
    const [bundle,attention,mega]=await Promise.all([collectBrokerResearch({sessionDate:input.sessionDate,operationDate:input.operationDate,fetcher:input.fetcher,...(input.pdfText?{pdfText:input.pdfText}:{})}).catch(()=>null),collectUSAttention(input.sessionDate,input.fetcher).catch(()=>null),collectAIBellwethers([input.sessionDate],input.fetcher,US_MEGACAPS).catch(()=>null)]);
    if(mega)record(input.audit,mega.audit.map(item=>({...item,sourceId:item.sourceId.replace('ai-bellwethers','megacaps')})),'US_MARKET',input.at,input.sessionDate);
    // A 3%+ move in one of the largest companies is market news even when it is not trending.
    const bigMovers=(mega?.stocks??[]).filter(stock=>Math.abs(stock.changePct)>=3);
    if(bundle)record(input.audit,bundle.audit,'US_MARKET',input.at,null);
    if(attention)record(input.audit,attention.audit,'US_MARKET',input.at,input.sessionDate);
    // MOT-044: a brief with U.S. statements but no driver used to skip the wire fallback and hold the run.
    const usBriefed=hasBrokerCause(bundle?.briefs??[],'US');
    // Direction check only when the three indexes agree; a mixed session has no single direction to contradict.
    const agreed=input.indexChanges.length&&(input.indexChanges.every(value=>value>0.005)||input.indexChanges.every(value=>value<-0.005));
    const sp=agreed?input.indexChanges.reduce((sum,value)=>sum+value,0)/input.indexChanges.length:null;
    const wire=usBriefed||!wireFallbackAllowed(input.at)?null:await collectWireCloses({region:'US',sessionDate:input.sessionDate,change:sp,fetcher:input.fetcher}).catch(()=>null);
    if(wire)record(input.audit,wire.audit,'US_MARKET',input.at,input.sessionDate);
    // Companies the brokers or wires name for this session are priced too: a 3%+ move there is the story
    // (e.g. '인텔 29% 급락') even when the company is neither trending nor among the largest.
    const commentary=[...(bundle?.briefs??[]).flatMap(brief=>brief.statements.filter(item=>item.region==='US').map(item=>item.text)),...(wire?.reports??[]).flatMap(report=>[report.title,report.sentence??''])].join('\n');
    const known=new Set([...(attention?.stocks??[]),...(mega?.stocks??[])].map(stock=>stock.symbol));
    const mentioned=new Set(Object.entries(US_KOREAN_NAMES).filter(([,name])=>name.length>=2&&!/^[A-Z&]+$/.test(name)&&new RegExp(`(?<![가-힣])${name}(?![가-힣]{2})`).test(commentary)).map(([symbol])=>symbol.replace('_','-')));
    const namedSymbols=[...new Set(Object.entries(US_KOREAN_NAMES).filter(([symbol,name])=>name.length>=2&&!known.has(symbol)&&!/^[A-Z&]+$/.test(name)&&new RegExp(`(?<![가-힣])${name}(?![가-힣]{2})`).test(commentary)).map(([symbol])=>symbol.replace('_','-')))].slice(0,8);
    const named=namedSymbols.length?await collectAIBellwethers([input.sessionDate],input.fetcher,namedSymbols).catch(()=>null):null;
    if(named)record(input.audit,named.audit.map(item=>({...item,sourceId:item.sourceId.replace('ai-bellwethers','named-stocks')})),'US_MARKET',input.at,input.sessionDate);
    const newsMovers=(named?.stocks??[]).filter(stock=>Math.abs(stock.changePct)>=3).map(stock=>({...stock,inNews:true}));
    // A trending or megacap stock the commentary names, with a 3%+ move, is flagged the same way.
    const flag=<T extends {symbol:string;changePct:number}>(stock:T)=>mentioned.has(stock.symbol)&&Math.abs(stock.changePct)>=3?{...stock,inNews:true}:stock;
    const attentionStocks=(attention?.stocks??[]).map(stock=>flag(bigMovers.some(item=>item.symbol===stock.symbol)?{...stock,bigMover:true}:stock));
    const stocks=[...newsMovers,...bigMovers.filter(item=>!attentionStocks.some(stock=>stock.symbol===item.symbol)).map(item=>flag({...item,bigMover:true})),...attentionStocks];
    const composition=composeUSDeepSections({bundle,stocks,sectors:attention?.sectors??[],wire:wire?.reports??[],checkpoint:'다음 정규장에서는 미국 10년물 금리 방향과 함께, 증권가가 경계한 요인이 지수와 업종 흐름에 반영될지가 관심사다.'});
    // 2026-11-13 owner: the rate tile gets a sourced reading (금리 해설), rendered under the tile.
    const ratesComment=input.rates?composeRatesComment({points:input.rates.points,sessionDate:input.sessionDate,indexes:input.indexChanges.map((changePct,index)=>({name:input.indexNames?.[index]??'',changePct})),bundle,wire:wire?.reports??[]}):null;
    if(ratesComment){composition.sections.push(ratesComment);for(const p of ratesComment.paragraphs)if(p.source&&!composition.sources.some(item=>item.url===p.source!.url))composition.sources.push({label:p.source.label,url:p.source.url,publisher:p.source.label.split(' ')[0]!})}
    const sources=[...composition.sources];
    if(composition.sections.some(section=>section.key==='us-sectors-stocks')){sources.push({label:'Yahoo Finance 검색 상위 종목',url:YAHOO_TRENDING,publisher:'Yahoo Finance'});for(const url of attention?.stockUrls??[])sources.push({label:'Yahoo Finance 종목 일별 종가',url,publisher:'Yahoo Finance'});if(bigMovers.length)for(const url of mega?.urls??[])sources.push({label:'Yahoo Finance 미국 시가총액 상위 종목 일별 종가',url,publisher:'Yahoo Finance'});if(newsMovers.length)for(const url of named?.urls??[])sources.push({label:'Yahoo Finance 리포트·기사 언급 종목 일별 종가',url,publisher:'Yahoo Finance'})}
    if(composition.sections.some(section=>section.key==='us-sectors-stocks'))for(const url of attention?.sectorUrls??[])sources.push({label:'Yahoo Finance SPDR 업종 ETF 일별 종가',url,publisher:'Yahoo Finance'});
    recordListed(input.audit,sources,'US_MARKET',input.at);
    const indexPhrase=usIndexPhrase(input.indexChanges.map((value,index)=>({name:input.indexNames?.[index]??'',value})));
    // Owner 2026-11-05 (traffic analysis #97): '마감' is the word the top posts and searchers use.
    // Owner 2026-11-07 (traffic analysis #97): the session date leads the title ('11월 6일 뉴욕증시 마감, …'), as 7 of
    // the top 10 posts do. This replaces 루인's 10-21 no-date rule for market-close titles only (owner decision).
    // Clark M6 (12/11): the top posts' titles lead with why the market moved ('AI 데이터센터 자금조달 우려…뉴욕증시 급락');
    // the title here had prices only. A short cause noun from a broker/wire line that explains the index move goes first.
    // MOT-110: the cause is added by usCloseTitle once the view exists, from the quotes the article prints (not from every
    // collected line, which may never reach the page).
    // MOT-113 (12/24 session): no stock moved 3%+, so there was no titleFocus and the article fell back to the search title
    // ('다우존스 0.86% 상승, 나스닥과 함께 보는 미국증시'), which drops the session date and '뉴욕증시 마감' (owner 11/05·11/07).
    // The close title is now always built; without a stock focus it names the largest index move.
    const focus=composition.titleFocus??usIndexFocus(input.indexChanges.map((value,index)=>({name:input.indexNames?.[index]??'',value})),indexPhrase);
    const usTitleParts=focus!==null?{prefix:sessionDatePrefix(input.sessionDate),indexPhrase,focus,changes:input.indexChanges,names:input.indexNames??[]}:null;
    return {composition,title:usTitleParts?usTitle(usTitleParts.prefix,null,indexPhrase,usTitleParts.focus):null,sources,driver:sessionDriver(bundle?.briefs??[],'US',wire?.reports??[]),usTitleParts};
  }catch{return empty}
}

export async function collectKoreaDeep(input:{sessionDate:string;operationDate:string;at:string;evening?:boolean;fetcher:typeof fetch;audit:AuditSink[];pdfText?:PdfTextReader;kospiClose:number;kospiChangePct:number|null;fx?:{value:number;change:number}|null;flows?:Array<{label:string;value:number}>;movers?:Array<{name:string;changePct:number}>}):Promise<DeepCollection>{
  const empty:DeepCollection={composition:{sections:[],leadAddition:[],titleFocus:null,sources:[]},title:null,sources:[]};
  try{
    // The search ranking comes first so the research intake can fetch ratings for exactly those stocks.
    const search=await collectKoreaSearchTop(input.sessionDate,input.fetcher).catch(()=>null);
    const bundle=await collectBrokerResearch({sessionDate:input.sessionDate,operationDate:input.operationDate,fetcher:input.fetcher,verifiedKospiClose:input.kospiClose,focusCodes:(search?.stocks??[]).map(stock=>stock.code),...(input.pdfText?{pdfText:input.pdfText}:{})}).catch(()=>null);
    if(bundle)record(input.audit,bundle.audit,'KOREA_MARKET',input.at,null);
    if(search)record(input.audit,search.audit,'KOREA_MARKET',input.at,input.sessionDate);
    const krBriefed=hasBrokerCause(bundle?.briefs??[],'KOREA');
    const wire=krBriefed||!wireFallbackAllowed(input.at)?null:await collectWireCloses({region:'KOREA',sessionDate:input.sessionDate,change:input.kospiChangePct,fetcher:input.fetcher}).catch(()=>null);
    if(wire)record(input.audit,wire.audit,'KOREA_MARKET',input.at,input.sessionDate);
    // MO-32: sidecar/circuit-breaker headlines are read even when a broker brief already explains the session.
    const eventScan=wire?null:await collectWireEvents({sessionDate:input.sessionDate,fetcher:input.fetcher}).catch(()=>null);
    if(eventScan)record(input.audit,eventScan.audit.filter(item=>item.status==='PASS'),'KOREA_MARKET',input.at,input.sessionDate);
    const composition=composeKoreaDeepSections({bundle,searchTop:search?.stocks??[],wire:wire?.reports??[],events:wire?.events??eventScan?.events??[],kospiChangePct:input.kospiChangePct,checkpoint:input.evening?'다음 거래일에는 외국인과 기관의 매매가 이어질지, 원·달러 환율과 이날 강했던 업종의 흐름이 관심사다.':'오늘 장에서는 외국인과 기관의 매매가 이어질지, 원·달러 환율과 전날 강했던 업종의 흐름이 관심사다.'});
    // 2026-11-13 owner: the FX tile and the investor flows are read, not only listed.
    for(const section of composeKoreaFxFlowComment({fx:input.fx??null,flows:input.flows??[],kospiChangePct:input.kospiChangePct,bundle,wire:wire?.reports??[]})){composition.sections.push(section);for(const p of section.paragraphs)if(p.source&&!composition.sources.some(item=>item.url===p.source!.url))composition.sources.push({label:p.source.label,url:p.source.url,publisher:p.source.label.split(' ')[0]!})}
    // Luin MINOR 2026-12-02: where the session turned (intraday high/low) for the lead. Used only when Naver's KOSPI close
    // equals the verified close; otherwise nothing is said about the intraday path.
    const sessions=await collectKoreaIndexSessions(input.sessionDate,input.fetcher).catch(()=>null);
    if(sessions){record(input.audit,sessions.audit,'KOREA_MARKET',input.at,input.sessionDate);const kospi=sessions.rows.find(row=>row.index==='KOSPI');
      if(kospi&&Math.abs(kospi.close-input.kospiClose)<0.005){const fmt=(v:number)=>v.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
        composition.sections.push({key:'korea-intraday',placement:'early',role:'data',title:'장중 흐름',intraday:sessions.rows,paragraphs:[{text:`코스피는 장중 ${fmt(kospi.low)}~${fmt(kospi.high)} 사이에서 움직였고 ${fmt(kospi.close)}로 마감했다.`,source:{label:kospi.source.name,url:kospi.source.url}}]})}}
    // 12/22 length review: the large caps on the KRX regular close (Yahoo daily row only), as data for the press article.
    const caps=await collectKoreaLargeCaps(input.sessionDate,input.fetcher).catch(()=>null);
    if(caps){record(input.audit,caps.audit,'KOREA_MARKET',input.at,input.sessionDate);
      if(caps.stocks.length>=3){const records=caps.stocks.map(item=>({name:item.name,code:item.code,rank:item.rank,tradeDate:item.date,exchange:'KRX' as const,basis:'KRX_REGULAR_CLOSE' as const,price:item.close,changePct:item.changePct,observedAt:item.observedAt!,source:{name:item.sourceName!,url:item.url}}));
        // No bars: a bars section gets a hero-card PNG (attachChartImages) that names Naver as its source (review 50b91e1).
        composition.sections.push({key:'korea-largecaps',placement:'early',role:'data',title:'주요 대형주',records,
          paragraphs:[{text:`주요 대형주 ${caps.stocks.length}종목의 정규장 종가는 ${caps.stocks.map(item=>`${item.name} ${item.close.toLocaleString('en-US')}원(${item.changePct>0?'+':item.changePct<0?'-':''}${Math.abs(item.changePct).toFixed(2)}%)`).join(', ')}이다.`,source:{label:'야후 파이낸스 일별 종가(한국거래소 정규장)',url:caps.stocks[0]!.url}}]});}}
    // MO-22 (#97): the movers chart gets the collected sentence that names each stock; others are left out.
    const moverComment=composeKoreaMoverComment({movers:input.movers??[],bundle,wire:wire?.reports??[]});
    if(moverComment){composition.sections.push(moverComment);for(const p of moverComment.paragraphs)if(p.source&&!composition.sources.some(item=>item.url===p.source!.url))composition.sources.push({label:p.source.label,url:p.source.url,publisher:p.source.label.split(' ')[0]!})}
    // MOT-061 (재발 12/17 '안랩 25.71%·엔키화이트햇 23.34%'): the press article (#249) shows the search-top stocks, not the movers
    // chart, so the movers comment never reached it. The same collected-sentence rule now runs for the search-top names; a
    // stock with no collected sentence is still left out (owner 2026-11-22: no guessed reason, no label).
    const searchComment=composeKoreaMoverComment({movers:(search?.stocks??[]).map(item=>({name:item.name,changePct:item.changePct})),bundle,wire:wire?.reports??[]});
    if(searchComment){composition.sections.push({...searchComment,key:'korea-stocks-comment'});for(const p of searchComment.paragraphs)if(p.source&&!composition.sources.some(item=>item.url===p.source!.url))composition.sources.push({label:p.source.label,url:p.source.url,publisher:p.source.label.split(' ')[0]!})}
    const sources=[...composition.sources];
    if(composition.sections.some(section=>section.key==='korea-stocks')){sources.push({label:'네이버페이 증권 검색 상위 종목',url:NAVER_SEARCH_TOP,publisher:'네이버페이 증권'});for(const stock of search?.stocks??[])sources.push({label:stock.basis==='KRX_REGULAR_CLOSE'?`야후 파이낸스 ${stock.name} 일별 종가(한국거래소 정규장)`:`네이버페이 증권 ${stock.name} 일별 시세`,url:stock.url,publisher:'네이버페이 증권'})}
    recordListed(input.audit,sources,'KOREA_MARKET',input.at);
    // Owner 2026-11-05 (traffic analysis #97): '코스피 마감, 3.59% 급락 5,648.79…검색 1위 삼성전자 3.1% 하락' — '마감' is what
    // searchers and the top posts use; the close is the exact value (no rounding). The session date leads (see the US title).
    // Benchmark 2026-12-16 (KB 1분 브리핑·MTN 마감시황): a headline names the day's driver, not a search rank. When foreigners
    // moved the index (1%+ day, same direction, 1천억+), their flow leads; otherwise the top stock without '검색 N위'.
    const flowFocus=koreaFlowFocus(input.kospiChangePct,input.flows??[]);
    if(flowFocus)composition.titleFocus=flowFocus;
    const head=koreaTitleHead(input.kospiChangePct,input.kospiClose,composition.titleFocus);
    const driver=sessionDriver(bundle?.briefs??[],'KOREA',wire?.reports??[]);
    // MO-2 (#97 12/23): the 12/22 title said only '외국인 1조1천억 순매도' while the quoted wire ('美반도체 수출통제법 불똥
    // 우려') gave the reason; top 'kospi close' posts #3·#4 put it in the title and #2·#5 asked why. The cause is taken only
    // from the wire quote the article prints first (and that report's own headline), and only when that quote is a
    // same-session cause line naming the topic before the index (re-review 2a5912b).
    const printed=input.sessionDate?printedKoreaCauseQuote(composition.sections,input.sessionDate,input.kospiChangePct):null;
    const key=(text:string)=>text.replace(/[\s“”"'.]/g,'');
    const day=Number((input.sessionDate??'').slice(8,10));
    const report=printed?(wire?.reports??[]).find(item=>item.sentence&&key(item.sentence.replace(new RegExp(`(^|(?<!월)\\s)${day}일 `),'$1')).includes(key(printed).slice(0,30))):undefined;
    // Order #354 (12/28): the printed lead quote may be a sentiment phrase ('…수출통제 강화 발효 유력에 투심 위축') that never
    // names the index; then the same report's own headline has to state the index move and the cause.
    const mood=!printed&&input.sessionDate?printedKoreaSentimentQuote(composition.sections,input.sessionDate,input.kospiChangePct):null;
    const moodReport=mood?(wire?.reports??[]).find(item=>item.url===mood.url):undefined;
    const cause=koreaTitleCause([printed??'',report?.title??''],input.kospiChangePct,printed)??koreaSentimentTitleCause(moodReport?.title??'',input.kospiChangePct,mood?.body??null);
    return {composition,title:head&&composition.titleFocus?koreaTitle(sessionDatePrefix(input.sessionDate),head,cause,composition.titleFocus):null,sources,driver};
  }catch{return empty}
}

export async function collectAIDeep(input:{operationDate:string;candidateUSSessions:string[];at:string;fetcher:typeof fetch;audit:AuditSink[];pdfText?:PdfTextReader}):Promise<DeepCollection>{
  const empty:DeepCollection={composition:{sections:[],leadAddition:[],titleFocus:null,sources:[]},title:null,sources:[]};
  try{
    const previous=new Date(Date.parse(input.operationDate+'T00:00:00Z')-86400000).toISOString().slice(0,10);
    const [bundle,bellwethers]=await Promise.all([collectBrokerResearch({sessionDate:previous,operationDate:input.operationDate,fetcher:input.fetcher,...(input.pdfText?{pdfText:input.pdfText}:{})}).catch(()=>null),collectAIBellwethers(input.candidateUSSessions,input.fetcher).catch(()=>null)]);
    if(bundle)record(input.audit,bundle.audit,'AI_INTELLIGENCE',input.at,null);
    if(bellwethers)record(input.audit,bellwethers.audit,'AI_INTELLIGENCE',input.at,bellwethers.sessionDate??previous);
    // MOT-121: Anthropic (ANT) is listed but not charted; its close is read only to check what brokers said about it.
    const reference=bellwethers?.sessionDate?await collectAIBellwethers([bellwethers.sessionDate],input.fetcher,['ANT']).catch(()=>null):null;
    const composition=composeAIDeepSections({bundle,stocks:bellwethers?.stocks??[],sessionDate:bellwethers?.sessionDate??null,reference:reference?.stocks??[]});
    const sources=[...composition.sources];
    if(composition.sections.some(section=>section.key==='ai-stocks'))for(const url of bellwethers?.urls??[])sources.push({label:'Yahoo Finance AI 대표 종목 일별 종가',url,publisher:'Yahoo Finance'});
    recordListed(input.audit,sources,'AI_INTELLIGENCE',input.at);
    return {composition,title:composition.titleFocus?`${composition.titleFocus}…${composition.titleTail??'증권가가 짚은 AI 투자 쟁점'}`:null,sources};
  }catch{return empty}
}
// Known Korea-session topics only (same rule as usTitleCause: a free noun phrase could be another market's or a past cause).
// Longest first, so '반도체 수출통제' wins over '수출통제'.
const KOREA_CAUSE_TOPICS:Array<[string,string]>=[
  ['반도체 ?수출 ?통제','반도체 수출통제'],['반도체 ?수출 ?규제','반도체 수출규제'],['수출 ?통제','수출통제'],['수출 ?규제','수출규제'],
  ['관세','관세'],['금리 ?인상','금리 인상'],['금리 ?인하','금리 인하'],['긴축','긴축'],['AI ?버블','AI 버블'],['실적','실적'],['유가','유가'],['지정학','지정학'],
];
// Re-review 2a5912b: a negated, conceded, eased, dismissed, past, questioned or other-country cause, another market or a
// stock moving instead of the index — any of these anywhere in the line drops it.
const KOREA_CAUSE_REJECT=/전망|예상|가능성|\?|되나|커지나|나요|오늘밤|내일|다음 ?주|이번 ?주|주간|지난|작년|이후|아닌|아니|지만|으나|했으나|는데|에도|불구|완화|해소|진정|후퇴|둔화|불식|딛고|극복|덜|줄었|줄어|줄며|제한적|과도|지나치|지나쳐|일축|기우|뉴욕|미 ?증시|미국 ?증시|나스닥|다우|S&P|닛케이|항셍|상하이|일본|日|중국|中|대만|유럽|홍콩|코스닥|국고채|채권|선물|반등|오름세|내림세|출발|반납|급등락/i;
const KOREA_CAUSE_LINK=String.raw`(?:법안?|안)?(?: ?(?:불똥|여파|충격|통과|강화|확산|재부각|부각))?`;
// Only the start, a clause break or a US subject may come right before the topic ('美반도체 수출통제법', '…관세 우려').
const KOREA_CAUSE_BEFORE=String.raw`(?:^|[…,·] ?)(?:美 ?|미국의? )?`;
/**
 * A short cause for the Korea title ('반도체 수출통제 우려'), or null. Any day with a direction (MO-111: under 1% too; a
 * flat day never). The line must have one of
 * two anchored shapes: '<cause>에 코스피(가) N% 하락(했다|마감)' or the wire headline '코스피, N%대 하락 마감…<cause>'.
 * The noun fits the day (negative on a fall, positive on a rise) and the move word is the day's direction. The topic must
 * also be in the cause clause of `printedQuote` — the wire quote the article prints first (printedKoreaCauseQuote) — so the
 * title never says what the article does not.
 */
export function koreaTitleCause(lines:string[],change:number|null,printedQuote:string|null):string|null {
  if(change===null||Math.abs(change)<0.005||!printedQuote)return null;
  // MO-111: with no 1% gate the printed quote is checked here as well (anchored, same direction, its size fits the close),
  // and below a wire headline's size must fit too, so a '2% 넘게' line can never title a 0.6% day.
  if(!koreaCauseShape(printedQuote,change))return null;
  const down=change<0,noun=down?'우려|경계감|부담|공포|불안|악재':'기대감|훈풍|호재|안도감';
  const move=down?'하락|급락|약세':'상승|급등|강세';
  const index=printedQuote.search(/코스피(?! ?200)(?!\d)/);if(index<=0)return null;
  // Re-review 059698f: the printed quote itself must not ease, concede or move the cause abroad ('관세 우려 완화에도…').
  if(KOREA_CAUSE_REJECT.test(printedQuote))return null;
  const clause=printedQuote.slice(0,index).replace(/\s+/g,'');
  // MO-111 review of f98df18: the KOSPI size and move word are captured inside the shape, so a stock's size earlier in the
  // line ('삼성전자 0.6% 하락…') is never read as the index's.
  const pct=String.raw`(?<pct>(?:[\d.,]+%(?:대)? ?(?:넘게|가량|안팎|이상|가까이)? ?)?)`;
  for(const raw of lines){
    const text=raw.replace(/^\s*\[[^\]]{1,10}\]\s*/,'').replace(/\s*\((?:종합|\d+보)[^)]*\)\s*$/,'').replace(/\s+/g,' ').trim();
    if(!text||KOREA_CAUSE_REJECT.test(text))continue;
    for(const [topic,label] of KOREA_CAUSE_TOPICS){
      if(!clause.includes(label.replace(/\s+/g,'')))continue;
      const head=String.raw`${KOREA_CAUSE_BEFORE}(?:${topic})${KOREA_CAUSE_LINK} (?<noun>${noun})`;
      const a=new RegExp(String.raw`${head}(?:에|속에?|여파에|으로|로) 코스피(?:가|는|도)? (?:\d{1,2}일 )?${pct}(?<move>${move})(?:했다| 마감했다|하며 마감했다|해 마감했다| 마감)?\.?$`,'i');
      const b=new RegExp(String.raw`^코스피,? ${pct}(?<move>${move})(?: 마감)?(?=…)${head}$`,'i');
      const g=(text.match(a)??text.match(b))?.groups;if(!g)continue;
      const size=g.pct!.trim();
      // A stated size must fit the close; under 1%, '급락·급등' needs one (MO-111).
      if(size?!koreaPctFits(size,change):Math.abs(change)<1&&KR_SHARP.test(g.move!))continue;
      return `${label} ${g.noun}`;
    }
  }
  return null;
}
/**
 * Order #354 (12/28, KOSPI -2.05%): all of Naver's top three '코스피 마감' posts gave the chip export-control cause in their
 * opening; our title had none, because the quote the article prints first was a sentiment phrase without the index. On a
 * 1%+ day the cause is taken when BOTH hold: the printed phrase names a known topic before '투심 위축', and that same
 * report's headline has the shape '[…에 ]코스피 N%↓…<topic>[·other] <noun>' with the day's direction and a size that fits.
 */
export function koreaSentimentTitleCause(headline:string,change:number|null,printedPhrase:string|null):string|null {
  if(change===null||Math.abs(change)<1||!printedPhrase||KOREA_CAUSE_REJECT.test(printedPhrase))return null;
  const down=change<0,noun=down?'우려|경계감|부담|공포|불안|악재':'기대감|훈풍|호재|안도감',move=down?'↓|하락|급락|약세':'↑|상승|급등|강세';
  const clause=printedPhrase.replace(/(?:투자\s?심리|투심|매수\s?심리).*$/,'').replace(/\s+/g,'');
  const text=headline.replace(/^\s*\[[^\]]{1,10}\]\s*/,'').replace(/\s*\((?:종합|\d+보)[^)]*\)\s*$/,'').replace(/\s+/g,' ').trim();
  // Only the known '·中보복' is dropped before the other-market check, and never printed. Review of 1f1a1453: dropping any
  // '·…' part also dropped words that turn the cause around ('금리인하·부양책 지연 우려', '美관세·수출규제 완화 기대감').
  const plain=text.replace(/·(?:中 ?|중국 ?)보복(?= (?:우려|경계감|부담|공포|불안|악재)$)/,'');
  if(/지연|유예|연기|보류|무산|철회/.test(`${plain} ${printedPhrase}`))return null;
  if(KOREA_CAUSE_REJECT.test(plain))return null;
  for(const [topic,label] of KOREA_CAUSE_TOPICS){
    if(!clause.includes(label.replace(/\s+/g,'')))continue;
    const g=plain.match(new RegExp(String.raw`^(?:[^…,]{1,20}에 )?코스피,? (?<pct>[\d.]+%(?:대)?) ?(?<move>${move})(?: 마감)?…(?:美 ?|미국의? )?(?:${topic})${KOREA_CAUSE_LINK} (?<noun>${noun})$`))?.groups;
    if(!g||!koreaPctFits(g.pct!,change))continue;
    // The printed phrase may name the same topic more fully ('반도체 수출통제' for the headline's '수출통제').
    const full=KOREA_CAUSE_TOPICS.find(([,item])=>item.endsWith(label)&&clause.includes(item.replace(/\s+/g,'')))?.[1]??label;
    return `${full} ${g.noun}`;
  }
  return null;
}
/** The Korea title with the cause after '코스피 마감, ' ('…반도체 수출통제 우려에 2.21% 급락 5,173.41…'); without it past 65 characters. */
export function koreaTitle(prefix:string,head:string,cause:string|null,focus:string):string {
  const plain=`${prefix}${head}…${focus}`;
  if(!cause||!head.startsWith('코스피 마감, '))return plain;
  const withCause=`${prefix}코스피 마감, ${cause}에 ${head.slice('코스피 마감, '.length)}…${focus}`;
  return withCause.length<=65?withCause:plain;
}
/** '코스피 마감, 3.59% 급락 5,648.79' (null without a change). When the stock focus repeats the same word
 * ('…삼성전자 4.8% 하락'), the index takes the verb form ('1.24% 내려') so the headline does not say '하락…하락'. */
/** '외국인 2조7천억 순매도' when foreign flow drove a 1%+ index move in the same direction (flows in 억원). */
export function koreaFlowFocus(change:number|null,flows:Array<{label:string;value:number}>):string|null {
  const foreign=flows.find(item=>item.label==='외국인');
  if(change===null||!foreign||Math.abs(change)<1||Math.abs(foreign.value)<1000||(foreign.value>0)!==(change>0))return null;
  // floor: matches the lead's '2조7천억원 넘게' and never overstates the measured amount.
  const k=Math.floor(Math.abs(foreign.value)/1000),jo=Math.floor(k/10),ch=k%10;
  return `외국인 ${jo?`${jo}조`:''}${ch?`${ch}천억`:''} ${foreign.value>0?'순매수':'순매도'}`;
}
export function koreaTitleHead(change:number|null,close:number,focus?:string|null):string|null {
  if(change===null)return null;
  const move=indexMove(change),level=new Intl.NumberFormat('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}).format(close);
  const verb:Record<string,string>={상승:'올라',하락:'내려',급등:'급등해',급락:'급락해'};
  const word=move!=='보합'&&focus&&focus.includes(move)?verb[move]??move:move;
  return `코스피 마감, ${move==='보합'?'보합':`${Math.abs(change).toFixed(2)}% ${word}`} ${level}`;
}

/**
 * The index part of the US title. Owner 2026-11-07 (traffic analysis #97, P2): the top posts name the biggest index
 * move ("나스닥 5.52% 폭락"); ours said only "3대 지수 하락". When all three indices move the same way and the largest
 * moved 1% or more, that index and its move are named; otherwise the plain phrase stays.
 */
/**
 * MOT-113: the title tail when no stock moved enough to lead it. The largest index move is named unless the index phrase
 * already names it; on a same-direction day the direction word is not repeated ('3대 지수 상승…다우 0.86%'). Null when the
 * index names are missing (the old search-title fallback then stays).
 */
export function usIndexFocus(changes:Array<{name:string;value:number}>,indexPhrase:string):string|null {
  if(!changes.length||changes.some(item=>!item.name))return null;
  const top=[...changes].sort((a,b)=>Math.abs(b.value)-Math.abs(a.value))[0]!,size=Math.abs(top.value);
  if(size<0.005||indexPhrase.includes(top.name))return '';
  const pct=`${top.name} ${size.toFixed(2)}%`;
  return indexPhrase==='3대 지수 혼조'?`${pct} ${moveWord(top.value)}`:pct;
}
export function usIndexPhrase(changes:Array<{name:string;value:number}>):string {
  const ups=changes.filter(item=>item.value>0.005).length,downs=changes.filter(item=>item.value<-0.005).length;
  if(!changes.length||(ups!==changes.length&&downs!==changes.length))return '3대 지수 혼조';
  const base=ups===changes.length?'3대 지수 상승':'3대 지수 하락',top=[...changes].sort((a,b)=>Math.abs(b.value)-Math.abs(a.value))[0]!,size=Math.abs(top.value);
  if(!top.name||size<1)return base;
  return `${base}·${top.name} ${size.toFixed(size>=10?0:1)}% ${moveWord(top.value)}`;
}

const TITLE_INDEX=String.raw`(?:3대 (?:대표)?지수|뉴욕 ?증시|미 증시|미국 증시|美 증시|다우(?!케미|듀폰|[A-Za-z])|나스닥(?! ?상장)|S&P ?500(?! ?선물))`;
// Checked with spaces removed, so '국내증시'·'국내 증시' are both caught (review 1d67696).
// MOT-110 adds the rest of the Korea list (KOREA_CAUSE_REJECT): any past word ('지난'), contrast and concession ('으나',
// '반면', '다만'), dismissal or easing ('일축', '과도', '덜', '딛고', '반납'), hedges and conditionals ('듯', '관측', '라면').
const TITLE_REJECT=/코스피|코스닥|KOSPI|KOSDAQ|국내증시|한국증시|국내|한국|유럽|DAX|유로스톡스|항셍|닛케이|상해|상하이|대만|가권|VIX|반도체지수|SOX|선물|운송|전망|예상|오늘밤|금일|지난|전일|전날|어제|이번주|다음주|올해|연초|이후|들어|가능성|할것|수있|여부|으나|지만|는데|반면|하지만|그러나|다만|완화|해소|진정|둔화|후퇴|에도|불식|보다|아닌|아니라|없는|약화|덜|일축|기우|과도|제한적|딛고|극복|만회|반납|축소|줄었|줄어|줄이|듯|관측|시나리오|라면|다면|되나|커지나|일까|\?/i;
// A word that ends like a verb, adjective or particle is not a noun ('커진 우려', '들어 관세 우려', '지표로 불거진 우려').
/** The cause is left out when it would push the title past 65 characters (the SEO audit's upper bound). */
export function usTitle(date:string,cause:string|null,indexPhrase:string,focus:string):string {
  const tail=focus?`…${focus}`:'',plain=`${date}뉴욕증시 마감, ${indexPhrase}${tail}`,withCause=cause?`${date}뉴욕증시 마감, ${cause}에 ${indexPhrase}${tail}`:plain;
  return withCause.length<=65?withCause:plain;
}
// Known US-session topics only (re-review 64e84d0): an adverb, a time word or 'this/other' never leads the phrase.
// MOT-110 (12/22: 'AMD 5.8% 급락' with no cause while the brokers said chip export controls and an Nvidia downgrade):
// export controls, chips, credit ratings, AI bubble, CPI/PCE. A credit rating always carries its US owner.
const US_RATED=String.raw`(?:미국|美|엔비디아|애플|마이크로소프트|테슬라|아마존|메타|알파벳|구글|오라클|브로드컴|인텔|AMD|마이크론|보잉)`;
const US_TOPIC=String.raw`(?:(?:반도체|칩) ?수출 ?(?:통제|규제)|수출 ?(?:통제|규제)|${US_RATED} 신용 ?등급(?: ?강등)?|금리 ?(?:인상|인하)|금리|긴축|관세|무역|인플레이션|인플레|물가|CPI|PCE|고용|경기 ?침체|침체|자금난|자금조달|부채한도|부채|재정|셧다운|실적|유가|국채|달러|AI ?(?:버블|거품)|버블|거품|반도체|감세|부양|지정학)`;
// An event that is itself the cause and carries its own sign ('엔비디아 신용등급 강등에', '美 반도체 수출통제 강화로'). The
// actor is part of the shape: a rating names its US owner, any other event follows a US subject ('미국', '트럼프', '연준'),
// so another country's export curbs, tariffs or rate hikes never match. Group 1 is a rating, group 2 any other event.
const US_EVENT_SUBJECT=String.raw`(?:미국의?|美|미|트럼프|연준|Fed|FOMC) ?`;
const US_EVENT_DOWN=String.raw`(?:(${US_RATED} 신용 ?등급 ?강등)|${US_EVENT_SUBJECT}((?:(?:반도체|칩) ?)?수출 ?(?:통제|규제)(?:법안?)? ?(?:강화|확대|통과|발표|시행)|관세 ?(?:부과|인상|확대|발표)|금리 ?인상))`;
const US_EVENT_UP=String.raw`(?:(${US_RATED} 신용 ?등급 ?상향)|${US_EVENT_SUBJECT}(금리 ?인하|관세 ?(?:인하|유예)))`;
// A group of US stocks that fell (rose) with the index, between the cause and the index: '…우려에 반도체주 급락, 나스닥 …'.
const US_GROUP=String.raw`(?:반도체주|반도체 ?업종|반도체 ?종목|칩주|기술주|대형 ?기술주|빅테크|성장주|AI ?관련주|AI주)`;
const US_DOWN_WORD=/하락|급락|약세|반락/;
const US_SHARP=/급락|급등/;
/** '반도체 수출 규제' → '반도체 수출규제', 'AI버블' → 'AI 버블': one spelling per topic in the title. */
function usCauseLabel(raw:string):string {
  return raw.replace(/\s+/g,' ').replace(/수출 (통제|규제)/,'수출$1').replace(/신용 등급/,'신용등급').replace(/등급(강등|상향)/,'등급 $1').replace(/^칩 ?/,'반도체 ').replace(/AI(버블|거품)/,'AI $1').replace(/금리(인상|인하)/,'금리 $1').replace(/관세(부과|인상|확대|발표|인하|유예)/,'관세 $1').replace(/(통제|규제)(법안?)? ?(강화|확대|통과|발표|시행)/,'$1$2 $3').trim();
}
/**
 * Every percentage the line gives must fit the measured close of the index it names ('3대 지수' and '뉴욕증시': all three):
 * 'N%대' the same whole percent, 'N% 넘게/이상' at least N, 'N% 내외/가량/안팎' within half a point, a bare 'N%' the same
 * figure. A named index without the names to check it against gives no cause.
 */
function usPctFits(index:string,pct:RegExpExecArray|null,changes:number[],names:string[]|undefined):boolean {
  if(!pct)return true;
  const name=/나스닥/.test(index)?'나스닥':/다우/.test(index)?'다우':/S&P/.test(index)?'S&P 500':null;
  let values:number[];
  if(name){const at=(names??[]).indexOf(name);if(at<0||at>=changes.length)return false;values=[Math.abs(changes[at]!)]}else values=changes.map(Math.abs);
  const n=Number(pct[1]!.replace(/,/g,''));if(!Number.isFinite(n))return false;
  return values.every(value=>pct[2]?Math.floor(value)===Math.floor(n):pct[3]==='넘게'||pct[3]==='이상'?value>=n:pct[3]?Math.abs(value-n)<=0.5:Math.abs(value-n)<0.06);
}
/**
 * A short cause for the US title ('자금난 우려', '엔비디아 신용등급 강등'), or null. Only on a day all three indexes moved
 * the same way (MO-111: also when none moved 1%; a stated size must still fit, usPctFits). Pass only the quotes the article prints (printedUSQuotes); usCloseTitle does.
 * Two anchored shapes, nothing else:
 *  A. '<topic> <noun>에 [<group> <move>,] <index> <move>' — the noun fits the day (우려·부담… on a fall, 기대감·호재… on a rise);
 *  B. '<US actor> <event>(까지 겹치며|에|로) [<group> <move>,] <index> <move>' — an event from a fixed list whose sign is
 *     the day's ('엔비디아 신용등급 강등', '美 반도체 수출통제 강화', '연준 금리 인하').
 * The cause must open the line or follow a comma, a US subject or a connective, so a concession or a negated cause earlier
 * in the line ('우려에도 …', '우려가 아닌 …') can never be taken; the reject lists drop any line about another market, a
 * forecast, a recap, an easing or a question. Every move word (group and index) is the measured direction, and a stated
 * percentage must fit the measured close (usPctFits).
 */
export function usTitleCause(lines:string[],changes:number[],names?:string[]):string|null {
  if(changes.length!==3)return null;
  const down=changes.every(value=>value<-0.005),up=changes.every(value=>value>0.005);
  if(!down&&!up)return null;
  const small=Math.max(...changes.map(Math.abs))<1;
  const noun=down?'우려|경계감|부담|공포|불안|악재|충격|쇼크':'기대감|기대|훈풍|호재|안도감';
  const link=String.raw`(?:에|으로|로|(?:가|이) (?:재부각|부각|확산|고조|심화|확대|커지|번지)(?:되며|되면서|하며|하면서|되자|돼|며|면서))`;
  const eventLink=String.raw`(?:(?:까지|도) (?:겹치며|겹치면서|더해지며|더해지면서)|에|으로|로)`;
  // The word right before the topic must be a US subject or a connective; anything else ('日', '유로존', '작년') may make
  // the cause another country's or a past one, so the line is dropped (re-review 888c0d9).
  const before=String.raw`(?:^|,\s?|(?<![가-힣A-Za-z])(?:미국|美|미|연준|Fed|트럼프|대한|이은|이어진|[가-힣A-Za-z]+(?:에|며|면서|으로|로))\s)`;
  const chain=String.raw`(?:(${US_GROUP})(?:가|이|는|도)? (하락|급락|약세|상승|급등|강세)(?:,|하며|하면서) )?(${TITLE_INDEX})(.*)$`;
  const shapeA=new RegExp(String.raw`${before}(${US_TOPIC}) (${noun})${link} ${chain}`);
  const shapeB=new RegExp(String.raw`${before}${down?US_EVENT_DOWN:US_EVENT_UP} ?${eventLink} ${chain}`);
  // Only the move and how it closed may follow: '3% 내외 하락', '일제히 하락 마감했다', '5거래일 만에 하락' (no '하락할 듯',
  // '하락 시 …', '하락 압력').
  const tail=/^(?:가|이|는|은|도)?\s?(?:일제히 |동반 |모두 )?(?:\d{1,2}거래일 (?:만에|연속) |이틀째 |사흘째 |나흘째 )?(?:([\d.,]+)%(대)? ?(내외|가량|안팎|넘게|이상)? ?)?(하락|급락|약세|반락|상승|급등|강세|반등)(?:했다|하며 마감했다|해 마감했다|으로 마감했다|세로 마감했다| 마감했다| 마감| 전환했다| 전환)?\.?$/;
  for(const raw of lines){
    const text=raw.replace(/\s+/g,' ').trim();
    if(!text||TITLE_REJECT.test(text.replace(/\s+/g,''))||TITLE_FOREIGN.test(text.replace(/\s+/g,'')))continue;
    const a=text.match(shapeA),b=a?null:text.match(shapeB),m=a??b;if(!m)continue;
    // Groups: A = topic, noun, group, group move, index, rest; B = rating, other event, group, group move, index, rest.
    const [group,groupMove,index,rest]=a?[a[3],a[4],a[5]!,a[6]!]:[b![3],b![4],b![5]!,b![6]!];
    // The cause clause must name something American (re-review 01a5d97: '헝다에 대한 부채 우려에', '노르웨이 중앙은행 결정에
    // 금리 인상 우려에' passed with no US subject). The 12/10 KB line names 'AI 기업들'.
    // Review a34438b (B1): only the cause clause counts — the text up to the end of the topic+noun or the event, before the
    // link word, any stock group and the index. A group word ('기술주', 'AI주') or '미 증시' never makes a cause American.
    const cause=a?`${a[1]} ${a[2]}`:(b![1]??b![2]!),clauseEnd=text.indexOf(cause,m.index!)+cause.length;
    // Follow-up to #322: the anchor is read from the start of the clause holding the cause, not the line start, so a US
    // word in an earlier clause ('엔비디아 실적 이후, 중국 부양책 실망에 …') cannot make a later foreign cause American.
    // Review fa2cd49: a '.' between digits ('3.1%') is not a boundary, and a short subject-only clause right before the comma
    // ('美, 금리 인상 우려에', '연준 매파 발언, …') still owns the cause; a circumstance clause ('엔비디아 급락 속, …') does not.
    if(clauseEnd<cause.length||!TITLE_US_ANCHOR.test(text.slice(usClauseStart(text,m.index!),clauseEnd)))continue;
    // Review a34438b (N1): a topic that carries its own sign takes only nouns of that sign.
    if(a&&(down?US_UP_TOPIC:US_DOWN_TOPIC).test(a[1]!))continue;
    const move=tail.exec(rest.trim());if(!move)continue;
    if(down!==US_DOWN_WORD.test(move[4]!)||(group&&down!==US_DOWN_WORD.test(groupMove!)))continue;
    // MO-111 review of f98df18: when no index moved 1%, '급락·급등' fits only with a stated index size (checked below); a
    // stock group's sharp move carries no size of its own, so it is refused on such a day.
    if(small&&((group&&US_SHARP.test(groupMove!))||(US_SHARP.test(move[4]!)&&!move[1])))continue;
    if(!usPctFits(index,move[1]?move:null,changes,names))continue;
    return a?`${usCauseLabel(a[1]!)} ${a[2]}`:usCauseLabel(b![1]??b![2]!);
  }
  return null;
}
const CLAUSE_MARK=/[,;:·…|]|\.(?!\d)/g;
const lastClauseMark=(text:string,before:number)=>{let last=-1;for(const match of text.slice(0,before+1).matchAll(CLAUSE_MARK))last=match.index!;return last};
/** Start of the clause holding position `at`; a preceding subject-only clause of at most four words is folded in. */
function usClauseStart(text:string,at:number):number{
  const mark=lastClauseMark(text,at);if(mark<0)return 0;
  const previous=lastClauseMark(text,mark-1),subject=text.slice(previous+1,mark).trim();
  // Review 49ceb64: fold only when the cause begins right after the mark; '…, 노르웨이 중앙은행 결정에 금리 인상 우려에' has its own
  // (foreign) subject between the comma and the cause.
  const adjacent=text.slice(mark+1,Math.max(mark+1,at)).trim()==='';
  const subjectOnly=adjacent&&subject.length>0&&subject.split(/\s+/).length<=4&&!/(?:속|이후|후|뒤|가운데|와중|중|에도|지만|며|면서|고|다)$/.test(subject)&&TITLE_US_ANCHOR.test(subject);
  return subjectOnly?previous+1:mark+1;
}
// Actors and US-only releases. '관세' is a topic, not an actor (review a34438b): a Vietnamese or EU tariff is not American.
const TITLE_US_ANCHOR=/미국|美|(?<![가-힣])미 (?!증시)|연준|Fed|FOMC|파월|트럼프|월가|AI|빅테크|기술주|반도체주|엔비디아|애플|마이크로소프트|테슬라|아마존|메타|알파벳|구글|미 국채|美 국채|CPI|PCE|ISM|고용지표|비농업|셧다운|부채한도/;
// Topics whose own sign is fixed: a down topic never takes 기대감/호재 (금리 인상, 경기 침체, 관세…), an up topic never takes
// 우려/충격 (금리 인하).
const US_DOWN_TOPIC=/강등|수출 ?(?:통제|규제)|버블|거품|금리 ?인상|침체|관세|긴축|셧다운|자금난|부채|인플레/;
const US_UP_TOPIC=/금리 ?인하/;
// A foreign country or a past date in the line makes the cause unsafe to print without it (re-review 64e84d0).
const TITLE_FOREIGN=/일본|중국|영국|독일|프랑스|인도|아시아|BOJ|ECB|BOE|PBOC|日|中|英|獨|佛|유로|홍콩|남미|중남미|캐나다|멕시코|브라질|이탈리아|스페인|호주|러시아|우크라이나|이스라엘|중동|신흥국|엔화|엔캐리|일銀|위안|대만|튀르키예|터키|아르헨|스위스|SNB|RBA|\d+월|한주|주간|금요일|월요일|화요일|수요일|목요일|지난밤|간밤|지난번|과거|\d+년|작년|지난해|당시|만약|1기|2기/i;

/** '11월 6일 ' for the session date (the only calendar date a title may carry, and only before '코스피/뉴욕증시 마감'). */
export function sessionDatePrefix(iso:string):string {
  return /^\d{4}-\d{2}-\d{2}$/.test(iso)?`${Number(iso.slice(5,7))}월 ${Number(iso.slice(8,10))}일 `:'';
}
