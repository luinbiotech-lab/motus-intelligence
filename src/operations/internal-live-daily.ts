import {createHash} from 'node:crypto';
import {providerDomain} from '../production/verification-artifact.js';
import type {AIIntelligenceDailyViewModel,DailyMasterRenderResult,KoreaMarketDailyViewModel,USMarketDailyViewModel} from '../intelligence/daily-masters.js';
import {attachChartImages,heroMoves,prepareHeroImage} from '../publishers/hero-card.js';
import {parseRelatedFeed,pickRelatedPosts,RELATED_FEED_URL,type RelatedPost} from '../publishers/related-posts.js';
const heroChart=(section?:{title:string;bars?:Array<{label:string;value:number}>})=>({moves:heroMoves(section?.bars),...(section?.title?{movesTitle:section.title}:{})});
import {isStructuredLeveragedProduct,renderAIEditorialArticle,renderKoreaEditorialArticle,renderUSEditorialArticle} from '../publishers/editorial-article.js';
import type {KoreaMarketNewsletterMetric} from '../intelligence/korea-market.js';
import type {NewsletterMarketMetric,NewsletterSourceLink} from '../intelligence/newsletter.js';
import type {SplitPublicationUnit} from '../intelligence/split-daily-production.js';
import type {DailyCategory} from './daily-orchestrator.js';
import type {LiveDailyAdapter,LiveDailyPayload} from './live-daily.js';
import {KrxBokOfficialSourceAdapter,YahooKoreaSecondarySourceAdapter,parseDaumDays,crossVerifyKoreaMarket,type KoreaCrossVerificationArtifact,type KoreaOfficialSourceAdapter} from './korea-official.js';
import {TwelveDataTimeSeriesProvider,type MarketSeriesPoint,type MarketTimeSeriesProvider} from './market-source-providers.js';
import {collectPreRenderSearch,type PreRenderSearchContext} from '../search/editorial-demand.js';
import {collectMarketResearch,collectKbBrokerResearch,collectGoldmanBrokerResearch} from './market-research-feeds.js';
import {collectAIDeep,collectKoreaDeep,collectUSDeep,usCloseTitle} from './market-deep-collect.js';
import type {PdfTextReader} from './broker-briefs.js';
import type {VerifiedSearchTopic} from '../search/intelligence.js';
import {fetchWithTransientRetry} from './http-retry.js';
import {buildKoreaMarketNarrative,buildUSMarketNarrative,formatLevel,moveText,numberWithEul,type KoreaIndexHistory} from './market-narrative.js';
import {isCompletedSession,latestCompletedSession,marketSession,nextSessionDate} from './market-calendar.js';
import {loadNextSchedule} from './next-schedule.js';
import {KRX_HOLIDAY_SOURCE,koreaHolidayNotice} from './official-schedule.js';
import {KOREA_BREADTH_SOURCES,breadthTitle,fetchMarketBreadth,marketBreadthSentence,type BreadthMarket} from './market-breadth.js';
import {BOK_BASE_RATE_SOURCE,bokRateDecisionSentence,fetchBokBaseRateDecision} from './bok-base-rate.js';
import {BLS_EMPSIT_SOURCE,blsEmploymentSentence,fetchBlsEmployment} from './bls-employment.js';
import {FF_CALENDAR_PAGE} from './weekly-review.js';
import {buildAIEditorialDecision,synthesizeKoreanAIEvent} from './ai-editorial-synthesis.js';
import {OFFICIAL_AI_SOURCES,datesAgree,isAIHeadline,isAIRelevant,isAnnouncementHeadline,isNewsLike,isOfficialLink,pageBodyText,pageDateDiagnostics,pagePublishedDateDetail,type PageDateDiagnostics,pageTitle,parseAnthropicIndex,parseFeed,type AIEvidenceBasis,type FeedItem,type OfficialAISource} from './ai-sources.js';
import {classifyAIEvent,josa,synthesizeEvidenceBoundAIEvent,isRecap,evidenceBoundMinimumChars,evidenceBoundNullReason,type AIEventType} from './ai-generic-synthesis.js';
import {mkdir,readFile,readdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {findPublishedTitle} from '../production/publication-operation.js';

export function koreaPublicationSession(operationDate:string,at:string,controlledRecovery:boolean){return latestCompletedSession('KOREA',controlledRecovery?at:operationDate+'T06:17:00+09:00')}
/**
 * Owner 2026-11-07 (traffic analysis #97): the Korea close is also published the same evening (17:10 KST), when
 * searches for that day's close peak. From 16:40 KST on a regular session day the run covers today's session with
 * the same verification as the morning edition (historical close, official cross-check, broker commentary); the
 * next morning's run then finds that session already published and skips.
 */
export const KOREA_EVENING_FROM='16:40';
export function koreaEveningWindow(at:string,operationDate:string):boolean {
  const time=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(at));
  return kstDate(at)===operationDate&&marketSession('KOREA',operationDate).state!=='HOLIDAY'&&time>=KOREA_EVENING_FROM;
}
/**
 * MOT-040 (2026-11-09): the publish ledger identity is `<operation date>|KOREA_MARKET`. The morning edition already uses
 * today's identity for the previous session, so the evening edition takes the NEXT trading day's slot (folder, ledger
 * identity, publicationId). That next morning's run then finds its identity published and skips; a Friday evening
 * edition fills Monday's slot. The article itself still shows today's issue and operation date.
 */
export function koreaPublicationSlot(at:string,runDate:string):{evening:boolean;slotDate:string} {
  const evening=koreaEveningWindow(at,runDate);
  return {evening,slotDate:evening?nextSessionDate('KOREA',runDate):runDate};
}

// SUPERSEDED: this attempt failed but a later attempt, host or designed fallback for the same value passed in the same run.
// NOT_USED: fetched fine, but the series is published late by design and the article does not show it (Clark M10 12/11).
// Yahoo prints the next day's bar for a contract that trades round the clock (DXY) before the morning run; it is not a close.
const US_24H_SYMBOLS=new Set(['DX-Y.NYB']);
export type SourceAuditStatus='PASS'|'FAILED'|'SUPERSEDED'|'NOT_USED';
/** Marks this run's earlier FAILED attempts for the same value as SUPERSEDED once one of them passed. */
export function supersede(audit:InternalSourceAuditEntry[],from:number,matches:(id:string)=>boolean,by:string){for(let i=from;i<audit.length;i++){const item=audit[i]!;if(item.status==='FAILED'&&matches(item.sourceId)){item.status='SUPERSEDED';item.detail=[item.detail,'supersededBy='+by].filter(Boolean).join(';')}}}
export interface InternalSourceAuditEntry {sourceId:string;category:DailyCategory;url:string;status:SourceAuditStatus;recordCount:number;collectedAt:string;error:string|null;observedDate?:string;referenceDate?:string;sourceTimestamp?:string;dateField?:string;attempt?:number;detail?:string}
export interface InternalBuildResult {payload:LiveDailyPayload|null;audit:InternalSourceAuditEntry[];crossVerification?:KoreaCrossVerificationArtifact|null;searchContext?:PreRenderSearchContext|null;reason:string|null;state:'LIVE_READY'|'HOLD'|'SKIP'}
export interface InternalBuildOptions {mode?:'SCHEDULED'|'ADMIN_CONTROLLED_RECOVERY'}
export interface InternalDailyBuilder {build(category:DailyCategory,requestedAt:string,options?:InternalBuildOptions):Promise<InternalBuildResult>}
export class InternalLiveDailyAdapter implements LiveDailyAdapter {
  readonly adapterId='repository-internal-live-v1';private audit:InternalSourceAuditEntry[]=[];private result:InternalBuildResult|null=null;
  constructor(private readonly builder:InternalDailyBuilder=new RepositoryInternalDailyBuilder(),private readonly options:InternalBuildOptions={}){}
  async fetch(category:DailyCategory,requestedAt:string):Promise<LiveDailyPayload|null>{this.result=await this.builder.build(category,requestedAt,this.options);this.audit=structuredClone(this.result.audit);return this.result.payload}
  lastAudit(){return structuredClone(this.audit)} lastResult(){return this.result?structuredClone(this.result):null}
}

const FRED='https://fred.stlouisfed.org/graph/fredgraph.csv';
const CBOE_VIX_HISTORY='https://cdn.cboe.com/api/global/us_indices/daily_prices/VIX_History.csv';
const AI_CORROBORATION={veraRubinGoogleCloud:'https://cloud.google.com/blog/topics/ai-infrastructure/google-cloud-infrastructure-at-nvidia-gtc-berlin-2026'} as const;
const NAVER={kospi:'https://m.stock.naver.com/api/index/KOSPI/basic',kosdaq:'https://m.stock.naver.com/api/index/KOSDAQ/basic',kospiHistory:'https://m.stock.naver.com/api/index/KOSPI/price?pageSize=10&page=1',kosdaqHistory:'https://m.stock.naver.com/api/index/KOSDAQ/price?pageSize=10&page=1',fx:'https://api.stock.naver.com/marketindex/exchange/FX_USDKRW',flow:'https://m.stock.naver.com/api/index/KOSPI/trend',kosdaqFlow:'https://m.stock.naver.com/api/index/KOSDAQ/trend',sector:'https://m.stock.naver.com/api/stocks/industry?page=1&pageSize=100',sectorClock:'https://m.stock.naver.com/api/index/KOSPI/basic',movers:'https://m.stock.naver.com/api/stocks/up/KOSPI?page=1&pageSize=20'} as const;

type Point=MarketSeriesPoint;
/**
 * Diagnostics (Clark M10 12/24, #196): a truncated copy of the first rejected OpenAI page, written only when the run sets
 * MOTUS_AI_PAGE_SNAPSHOT_DIR (the production workflow points it at data/diagnostics/, uploaded with the gate artifact and
 * never persisted to ops-data). Public page HTML only: the head of the page plus a window around the chosen date. Best effort.
 */
async function snapshotRejectedPage(dir:string|undefined,pageId:string,url:string,html:string,offset:number,storeDate:string):Promise<void>{
  if(!dir)return;
  try{
    const head=html.slice(0,14000),window=offset>=14000?`\n<!-- MOTUS snapshot: window around chosen date offset ${offset} -->\n`+html.slice(Math.max(14000,offset-3000),offset+3000):'';
    const target=join(dir,storeDate);await mkdir(target,{recursive:true});
    await writeFile(join(target,`ai-page-date-mismatch-${pageId.replace(/[^a-z0-9-]+/gi,'-')}.html`),`<!-- MOTUS snapshot of ${url} (${html.length} chars, truncated) -->\n${head}${window}`,'utf8');
  }catch(error){console.error('AI_PAGE_SNAPSHOT_FAILED '+message(error))}
}

/** Diagnostics must never change a run: a throw inside pageDateDiagnostics is logged and treated as no diagnostics. */
function safePageDateDiagnostics(html:string):PageDateDiagnostics{try{return pageDateDiagnostics(html)}catch(error){console.error('AI_PAGE_DATES_DIAGNOSTICS_FAILED '+message(error));return {chosen:null,candidates:[]}}}

export class RepositoryInternalDailyBuilder implements InternalDailyBuilder {
 constructor(private readonly fetcher:typeof fetch=fetch,private readonly environment:NodeJS.ProcessEnv=process.env,private readonly koreaOfficial:KoreaOfficialSourceAdapter=new KrxBokOfficialSourceAdapter(fetcher,environment),private readonly twelveProvider:MarketTimeSeriesProvider=new TwelveDataTimeSeriesProvider(environment,fetcher),private readonly koreaSecondary:KoreaOfficialSourceAdapter=new YahooKoreaSecondarySourceAdapter(fetcher),private readonly operationsRoot:string=join(process.cwd(),'data','operations')){}
 pdfText?:PdfTextReader;
 async build(category:DailyCategory,requestedAt:string,options:InternalBuildOptions={}):Promise<InternalBuildResult>{if(category==='US_MARKET')return this.us(requestedAt);if(category==='AI_INTELLIGENCE')return this.ai(requestedAt);return this.korea(requestedAt,options)}
 private async us(at:string):Promise<InternalBuildResult>{const audit:InternalSourceAuditEntry[]=[];try{
   const expectedSession=latestCompletedSession('US',at),specs=[['sp500','S&P 500','SP500','^GSPC'],['nasdaq','Nasdaq','NASDAQCOM','^IXIC'],['dow-jones','Dow Jones','DJIA','^DJI']] as const;
   // Russell 2000 and DXY remain optional when the provider does not license the exact index. Proxies are never substituted.
   // MOT-067: the Twelve Data free plan answers 404 for RUT and DXY every day, so the same exact indices are read from Yahoo
   // (^RUT, DX-Y.NYB = ICE U.S. Dollar Index) with the same session-date check. Still no proxy substitution.
   const twelveResults=await Promise.allSettled([// Clark M10 (12/11): Twelve Data answered 404 for both every day (12/9~12/11 and before), so it is no longer asked.
     this.yahooUsIndex('^RUT','Russell 2000','russell-2000',at,audit,expectedSession.date),this.yahooUsIndex('DX-Y.NYB','DXY (달러인덱스)','dxy',at,audit,expectedSession.date),
     // Clark M6 (12/5): Yonhap and the top Naver posts lead with the Philadelphia Semiconductor index; MOTUS had none. Exact index ^SOX only.
     this.yahooUsIndex('^SOX','SOX (필라델피아 반도체지수)','sox',at,audit,expectedSession.date)]);
   const rut=twelveResults[0]?.status==='fulfilled'?twelveResults[0].value:null,dxy=twelveResults[1]?.status==='fulfilled'?twelveResults[1].value:null,sox=twelveResults[2]?.status==='fulfilled'?twelveResults[2].value:null;
   const histories=[] as Array<{label:string;url:string;points:Point[]}>;
   for(const [key,label,id,yahooSymbol] of specs)histories.push(await this.usIndexSeries({id,yahooSymbol,key,label,at,audit,expectedDate:expectedSession.date}));if(rut&&rut.points.length>=63)histories.push(rut);
   let tenYear=await this.usTenYearSeries(at,audit);
   const optionalMetricResults=await Promise.allSettled([this.fred('VIXCLS','US_MARKET',at,audit,'VIXCLS','VIX (변동성지수)',10),this.fred('DCOILBRENTEU','US_MARKET',at,audit,'DCOILBRENTEU','Brent (브렌트유)',10)]);
   let vix=optionalMetricResults[0]?.status==='fulfilled'?optionalMetricResults[0].value:null;
   // MOT-067: FRED posts VIXCLS a day late, so the session's own close comes from Yahoo ^VIX (Cboe VIX, same index). Brent stays
   // FRED-only: the spot series (DCOILBRENTEU) has no exact Yahoo equivalent and BZ=F futures would be a proxy.
   if(vix?.points.at(-1)?.date!==expectedSession.date){try{vix=await this.yahooUsIndex('^VIX','VIX (변동성지수)','vix',at,audit,expectedSession.date)}catch{/* try the exchange's own file next */}}
   // MOT-184: on 12/29~1/1 Yahoo ^VIX failed (date mismatch, then HTTP 500) and FRED was still a day behind. Cboe publishes the
   // index and its daily history file; it is used only when its last row is the session's own date.
   if(vix?.points.at(-1)?.date!==expectedSession.date){try{vix=await this.cboeVix(at,audit,expectedSession.date)}catch{/* keep what we have; the stale guard below still applies */}}
   const brent=optionalMetricResults[1]?.status==='fulfilled'?optionalMetricResults[1].value:null;
   if(histories.some(item=>item.points.length<63))throw new Error('US_63_SESSION_HISTORY_INCOMPLETE');
   const latestDates=histories.slice(0,3).map(item=>item.points.at(-1)!.date);if(new Set(latestDates).size!==1)throw new Error('US_INDEX_SESSION_DATE_MISMATCH');const observedDate=latestDates[0]!;if(observedDate!==expectedSession.date)throw new Error(`US_COMPLETED_SESSION_MISMATCH:${observedDate}:${expectedSession.date}`);audit.push({sourceId:'calendar:nyse',category:'US_MARKET',url:expectedSession.sourceUrl,status:'PASS',recordCount:1,collectedAt:at,error:null,observedDate:expectedSession.date,referenceDate:observedDate});if(histories[3]?.points.at(-1)?.date!==observedDate)histories.splice(3,1);
   // FRED posts the 10-year yield a day late; the Treasury curve usually has the session's own value by the morning run.
   if(tenYear.points.at(-1)?.date!==observedDate){try{const treasury=await this.treasuryTenYear(at,audit);if(treasury.points.at(-1)?.date===observedDate)tenYear=treasury}catch{/* keep the FRED series, labelled with its own date */}}
   const metrics:NewsletterMarketMetric[]=[],displayedMetricSeries=[] as Array<{label:string;url:string;points:Point[]}>;const tenYearLatest=tenYear.points.at(-1),tenYearPrevious=tenYear.points.at(-2);if(!tenYearLatest||!tenYearPrevious||!recentObservation(tenYearLatest.date,observedDate))throw new Error(`US_REQUIRED_METRIC_STALE:${tenYear.label}:${tenYearLatest?.date??'missing'}:${observedDate}`);metrics.push({label:tenYear.label+(tenYearLatest.date===observedDate?'':` (${tenYearLatest.date} 기준)`),value:tenYearLatest.value.toFixed(2)+'%',change:basisPoints(tenYearLatest.value,tenYearPrevious.value),direction:direction(tenYearLatest.value-tenYearPrevious.value)});displayedMetricSeries.push(tenYear);
   for(const [key,series] of [['vix',vix],['brent',brent]] as const){if(series?.points.at(-1)?.date===observedDate){const latest=series.points.at(-1)!,previous=series.points.at(-2)!;metrics.push({label:series.label,value:format(latest.value),change:percent(latest.value,previous.value),direction:direction(latest.value-previous.value)});displayedMetricSeries.push(series)}else{const last=series?.points.at(-1)?.date,lag=last?(Date.parse(observedDate+'T00:00:00Z')-Date.parse(last+'T00:00:00Z'))/86400000:null;
     // Clark M10 (12/11): FRED posts Brent spot 2~7 days late by design, so a lag inside a week is not a source fault; it is
     // still not shown. Older than that, or nothing at all, stays FAILED.
     audit.push({sourceId:`freshness:${key}`,category:'US_MARKET',url:series?.url??FRED,status:key==='brent'&&lag!==null&&lag>=0&&lag<=7?'NOT_USED':'FAILED',recordCount:0,collectedAt:at,error:key==='brent'&&lag!==null&&lag>=0&&lag<=7?'OPTIONAL_METRIC_PUBLICATION_LAG':'OPTIONAL_METRIC_STALE',...(series?.points.at(-1)?.date?{observedDate:series.points.at(-1)!.date}:{}),referenceDate:observedDate})}}if(dxy?.points.at(-1)?.date===observedDate){const latest=dxy.points.at(-1)!,previous=dxy.points.at(-2)!;metrics.push({label:'DXY (달러인덱스)',value:format(latest.value),change:percent(latest.value,previous.value),direction:direction(latest.value-previous.value)})}if(sox?.points.at(-1)?.date===observedDate){const latest=sox.points.at(-1)!,previous=sox.points.at(-2)!;metrics.push({label:'SOX (필라델피아 반도체지수)',value:format(latest.value),change:percent(latest.value,previous.value),direction:direction(latest.value-previous.value)});displayedMetricSeries.push(sox)}else audit.push({sourceId:'freshness:sox',category:'US_MARKET',url:sox?.url??'https://query1.finance.yahoo.com/v8/finance/chart/%5ESOX',status:'FAILED',recordCount:0,collectedAt:at,error:'OPTIONAL_METRIC_STALE',referenceDate:observedDate})
   const historySpecs=[...specs.map(([key,label])=>({key,label})),...(histories.length===4?[{key:'russell-2000' as const,label:'Russell 2000'}]:[])],history={asOf:observedDate,sessionCount:63,series:histories.map((item,index)=>{const points=item.points.slice(-63),previous=points.at(-2)!,latest=points.at(-1)!,twelve=item.url.includes('twelvedata');return {key:historySpecs[index]!.key,label:historySpecs[index]!.label,dates:points.map(point=>point.date),closes:points.map(point=>point.value),latestClose:latest.value,latestChangePct:(latest.value-previous.value)/previous.value*100,sourceLabel:usProvider(item.url).label,sourceUrl:item.url,provenance:points.map(point=>({date:point.date,inputDate:point.date,field:'close' as const,sourceId:point.sourceId,sourceUrl:point.sourceUrl,collectionMode:'API'}))}})};
   const sources=dedupe(histories.map(item=>{const provider=usProvider(item.url);return source(provider.label+' '+item.label,item.url,provider.publisher)}).concat(displayedMetricSeries.map(item=>{const provider=usProvider(item.url);return source(provider.label+' '+item.label,item.url,provider.publisher)}),[source('NYSE 공식 거래일 캘린더',expectedSession.sourceUrl,'New York Stock Exchange')],...(dxy?.points.at(-1)?.date===observedDate?[usProviderSource('DXY',dxy.url)]:[])));
   const narrativeFor=(driver:{publisher:string;text:string}|null)=>buildUSMarketNarrative(history.series.map(item=>({key:item.key,label:item.label,dates:item.dates,closes:item.closes})),{label:tenYear.label,latest:tenYearLatest.value,previous:tenYearPrevious.value,date:tenYearLatest.date,sessionDate:observedDate},{driver});
   const usSummary=`${Number(observedDate.slice(8,10))}일(현지시간) 뉴욕증시에서 ${history.series.slice(0,3).map(item=>`${item.key==='sp500'?'S&P 500':item.key==='nasdaq'?'나스닥':'다우존스'} ${formatLevel(item.latestClose)}(${moveText(item.latestChangePct)})`).join(', ')}로 장을 마쳤다.`;
   const marketMedia=await collectMarketResearch('US_MARKET',at,this.fetcher);
   const brokerage=await collectGoldmanBrokerResearch(at,this.fetcher);
   const researchResult={entries:[...brokerage.entries,...marketMedia.entries],audit:[...brokerage.audit,...marketMedia.audit]};
   for(const item of researchResult.audit)audit.push({sourceId:'market-research:'+item.publisher,category:'US_MARKET',url:item.url,status:item.status,recordCount:item.count,collectedAt:at,error:item.error});
   for(const item of researchResult.entries)audit.push({sourceId:'market-research:article:'+item.url,category:'US_MARKET',url:item.url,status:'PASS',recordCount:1,collectedAt:at,error:null,observedDate:item.publishedAt.slice(0,10)});
   const deep=await collectUSDeep({sessionDate:observedDate,operationDate:kstDate(at),at,fetcher:this.fetcher,audit,...(this.pdfText?{pdfText:this.pdfText}:{}),indexChanges:history.series.slice(0,3).map(item=>item.latestChangePct),indexNames:history.series.slice(0,3).map(item=>item.key==='sp500'?'S&P 500':item.key==='nasdaq'?'나스닥':'다우'),rates:{points:tenYear.points}});
   // Owner standard: an article without broker analysis of the session's causes is not published (HOLD, retried later).
   if(!deep.composition.hasCoreCommentary)throw new Error('BROKER_MARKET_COMMENTARY_UNAVAILABLE');
   const coreSeries=history.series.filter(item=>['sp500','nasdaq','dow-jones'].includes(item.key)),majorSeries=[...coreSeries].sort((a,b)=>Math.abs(b.latestChangePct)-Math.abs(a.latestChangePct))[0]!,orderedSeries=[majorSeries,...coreSeries.filter(item=>item!==majorSeries)],topicLabel=(key:string)=>key==='sp500'?'S&P 500':key==='nasdaq'?'나스닥':'다우존스',topics:VerifiedSearchTopic[]=[...orderedSeries.map(item=>({topicId:'us:index:'+item.key,label:topicLabel(item.key),aliases:[item.label,item.key==='sp500'?'S&P500':item.key==='nasdaq'?'NASDAQ':'Dow Jones','미국증시'],category:'US_MARKET' as const,claimRefs:[item.sourceUrl],sourceRefs:[item.sourceUrl],verificationStatus:'VERIFIED' as const})),{topicId:'us:10y',label:'미국 10년물',aliases:['미국 국채금리','10년물 국채금리','미국증시'],category:'US_MARKET' as const,claimRefs:[tenYear.url],sourceRefs:[tenYear.url],verificationStatus:'VERIFIED' as const}],searchContext=await collectPreRenderSearch(topics,at,this.environment),searchFocus=topics.find(item=>item.topicId===searchContext.selectedSecondaryTopicId)?.label,titleCandidates=buildUSEditorialTitleCandidates(history,metrics),searchedTitle=searchFocus?`${topicLabel(majorSeries.key)} ${movePhrase(majorSeries.latestChangePct)}, ${josa(searchFocus,'과','와')} 함께 보는 미국증시`:titleCandidates[0]!,view:USMarketDailyViewModel={publicationId:`motus-live-${observedDate}:us`,issueDate:observedDate,issueNumber:Number(observedDate.replaceAll('-','')),title:deep.title??searchedTitle,subtitle:deep.composition.sections.length?'증권가 분석과 투자자 관심 종목으로 읽는 미국 정규장 마감':'실제 시장 데이터로 읽는 미국 정규장 마감',category:'US_MARKET',canonicalLabel:'U.S. Market',displayLabel:'미국증시 (U.S. Market)',marketSummary:[usSummary.replace(' 아래에서 지수별 단기·3개월 흐름과 장기금리를 검증된 종가 기준으로 정리했다.',''),...deep.composition.leadAddition].join(' '),marketHistory:history,deepSections:deep.composition.sections,supportingMetrics:metrics,marketCommentary:deep.composition.sections.length?[]:['지수 방향만으로 결론을 내리지 않고 같은 기준일로 검증된 시장 변수만 함께 살펴볼 필요가 있다.','최근 3개월 경로는 하루 등락이 추세 변화인지 일시적 변동인지 판단하는 기준을 제공한다.'],sectorsCompanies:[],wallStreetResearch:brokerage.entries.map(item=>({headline:item.headline,institutionView:'Goldman Sachs의 공개 시장 리서치가 '+item.publishedAt.slice(0,10)+'에 게시됐다. 보고서 원문 링크를 출처에 연결했으며 구체적인 투자 의견·목표주가는 원문 검증 전까지 인용하지 않는다.',motusInterpretation:null,facts:['공식 사이트 공개일: '+item.publishedAt.slice(0,10)]})),marketResearch:researchResult.entries,checkpoints:[{headline:'다음 정규장 확인사항',watchFor:'미국 10년물 금리가 주요 지수 방향을 확인하는지 점검',validityHorizon:'NEXT_SESSION'}],sources:dedupe([...sources,...deep.sources.map(item=>({...source(item.label,item.url,item.publisher),role:'SUPPLEMENTARY' as const})),...researchResult.entries.map(item=>source(item.publisher+' 공개 시장기사 ('+item.publishedAt.slice(0,10)+')',item.url,item.publisher))]),narrative:narrativeFor(deep.driver??null)};
   // MOT-110: the cause in the title comes only from a quote this view prints.
   if(deep.usTitleParts)view.title=usCloseTitle(view,deep.usTitleParts);
   await attachEmploymentNotice(view,observedDate,audit,at,this.fetcher,this.environment);
   view.relatedPosts=await this.recentPosts('미국증시',view.issueDate);
   await attachChartImages(view.deepSections,{category:'us',issueDate:view.issueDate,storeDate:kstDate(at)});
   const hero=await prepareHeroImage({category:'us',issueDate:view.issueDate,storeDate:kstDate(at),title:view.title,...heroChart((view.deepSections??[]).find(item=>item.bars?.length))});if(hero)view.heroImage=hero;
   return {...ready(view,renderUSEditorialArticle(view),observedDate,audit,at),searchContext};
  }catch(error){return hold(audit,error)} }
 private async ai(at:string):Promise<InternalBuildResult>{
  const audit:InternalSourceAuditEntry[]=[];
  try{
   const requested=Date.parse(at),withinWindow=(iso:string)=>{const value=Date.parse(iso);return Number.isFinite(value)&&requested-value>=-3600000&&requested-value<=AI_WINDOW_MS};
   const alreadyCovered=await previouslyPublishedAILinks(this.operationsRoot);
   const pool:Array<{source:OfficialAISource;item:FeedItem}>=[];
   for(const source of OFFICIAL_AI_SOURCES){try{
    if(source.kind==='rss'){const xml=await this.text(source.url,'AI_INTELLIGENCE',source.id,at,audit);for(const item of parseFeed(xml).slice(0,40))pool.push({source,item})}
    else{const html=await this.text(source.url,'AI_INTELLIGENCE',source.id,at,audit);for(const link of parseAnthropicIndex(html).slice(0,4))pool.push({source,item:{title:'',link,publishedAt:'',summary:'',fullText:''}})}
   }catch{}}
   // Diagnostics (MOT-057): per-publisher counts of why feed items were screened out before any page fetch; logged, never gated on.
   const screenLog:Record<string,Record<string,number>>={},note=(publisher:string,reason:string)=>{const row=screenLog[publisher]??={};row[reason]=(row[reason]??0)+1};
   for(const source of OFFICIAL_AI_SOURCES)screenLog[source.publisher]??={};
   // 12/28-29 one-publisher HOLDs: the counts cannot show whether a headline rule dropped a real announcement, so the
   // in-window headlines those rules rejected are listed by name. Logged, never gated on.
   const headlineRejected:Array<{publisher:string;reason:string;title:string}>=[],reject=(publisher:string,reason:string,item:FeedItem)=>{note(publisher,reason);if(item.publishedAt&&withinWindow(item.publishedAt))headlineRejected.push({publisher,reason,title:item.title.slice(0,160)})};
   const seenTitles=new Set<string>(),seenLinks=new Set<string>(),screened=pool.filter(({source,item})=>{
    const link=canonical(item.link),publisher=source.publisher;
    if(!isOfficialLink(item.link,source.domains)){note(publisher,'OFF_DOMAIN');return false}
    if(alreadyCovered.has(link)){note(publisher,'ALREADY_PUBLISHED');return false}
    if(seenLinks.has(link)){note(publisher,'DUPLICATE_LINK');return false}
    seenLinks.add(link);
    if(isRecap(item.title,item.link)){reject(publisher,'RECAP',item);return false}
    if(item.title){const key=item.title.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();if(seenTitles.has(key)){note(publisher,'DUPLICATE_TITLE');return false}if(!isNewsLike(item.title)){reject(publisher,'NOT_NEWS_LIKE',item);return false}if(source.announcementsOnly&&!isAnnouncementHeadline(item.title)){reject(publisher,'NOT_ANNOUNCEMENT',item);return false}if(source.aiFilter&&!isAIHeadline(item.title)){reject(publisher,'NOT_AI_HEADLINE',item);return false}seenTitles.add(key)}
    if(item.publishedAt&&!withinWindow(item.publishedAt)){note(publisher,'OUTSIDE_WINDOW');return false}
    note(publisher,'KEPT');return true;
   }).sort((a,b)=>(Date.parse(b.item.publishedAt)||0)-(Date.parse(a.item.publishedAt)||0));
   // Round-robin across publishers so one prolific channel cannot crowd out the others.
   const byPublisher=new Map<string,typeof screened>();for(const entry of screened){const list=byPublisher.get(entry.source.publisher)??[];list.push(entry);byPublisher.set(entry.source.publisher,list)}
   const order:typeof screened=[];for(let round=0;order.length<AI_MAX_PAGE_FETCHES_CAP&&[...byPublisher.values()].some(list=>list.length>round);round++)for(const list of byPublisher.values())if(list[round]&&order.length<AI_MAX_PAGE_FETCHES_CAP)order.push(list[round]!);
   const events:Array<NonNullable<ReturnType<typeof synthesizeKoreanAIEvent>>&{basis:AIEvidenceBasis;eventType:AIEventType;evidenceBound:boolean;richness:number}>=[];
   // Diagnostics (MOT-033): why each fetched candidate did or did not become an event; logged, never gated on.
   const candidateLog:Array<Record<string,unknown>>=[];
   // Diagnostics (Clark M10 12/24, #196): the page-date choice and the first date candidates of every fetched page; logged, never gated on.
   const pageDateLog:Array<Record<string,unknown>>=[];let snapshotTaken=false;
   for(const [index,{source,item}] of order.entries()){
    if(index>=AI_MAX_PAGE_FETCHES&&new Set(events.map(event=>providerDomain(event.link))).size>=2)break;
    const pageId='ai:page:'+(index+1);let title=item.title,publishedAt=item.publishedAt,evidence='',basis:AIEvidenceBasis|null=null,fallbackReason:'PAGE_BLOCKED'|'PAGE_TEXT_INSUFFICIENT'='PAGE_BLOCKED';
    try{const html=await this.text(item.link,'AI_INTELLIGENCE',pageId,at,audit,source.domains),pageDateDetail=pagePublishedDateDetail(html),pageDate=pageDateDetail?.iso??null,entry=[...audit].reverse().find(value=>value.sourceId===pageId);
     if(!title)title=pageTitle(html);
     if(!publishedAt&&pageDate)publishedAt=pageDate;
     const mismatch=Boolean(pageDate&&publishedAt&&!datesAgree(pageDate,publishedAt)),dateDiagnostics=safePageDateDiagnostics(html),feedDate=publishedAt&&Number.isFinite(Date.parse(publishedAt))?new Date(Date.parse(publishedAt)).toISOString():null;
     const dateRecord={page:pageId,publisher:source.publisher,url:item.link,result:mismatch?'DATE_MISMATCH':pageDate?'PAGE_DATE_AGREES':'NO_PAGE_DATE',feedDate,pageDate,pageDateSource:dateDiagnostics.chosen?.source??null,pageDateOffset:dateDiagnostics.chosen?.offset??null,pageDateOffsetBasis:dateDiagnostics.chosen?.offsetBasis??null,htmlChars:html.length,dateCandidates:dateDiagnostics.candidates};
     pageDateLog.push(dateRecord);
     if(mismatch){if(entry){entry.status='FAILED';entry.error='AI_PUBLICATION_DATE_MISMATCH'}candidateLog.push(dateRecord);
      if(!snapshotTaken&&source.id==='openai'){snapshotTaken=true;await snapshotRejectedPage(this.environment.MOTUS_AI_PAGE_SNAPSHOT_DIR,pageId,item.link,html,dateDiagnostics.chosen?.offset??-1,kstDate(at))}
      continue}
     // A timestamped page field is the publisher's own statement of when the article went out; feed dates can
     // reflect a later edit, so they only stand in when the page has no structured timestamp.
     const fromPage=Boolean(pageDateDetail&&(pageDateDetail.structured||!item.publishedAt));if(fromPage)publishedAt=pageDate!;
     if(entry&&publishedAt){entry.observedDate=publishedAt.slice(0,10);entry.sourceTimestamp=publishedAt;entry.dateField=fromPage?'page.datePublished':'rss.pubDate'}
     // Lead-grade evidence needs real article paragraphs; a meta description alone (e.g. a JS-rendered shell) is summary-grade.
     const meta=extractPageEvidence(html).replace(/([^.!?…])$/,'$1.'),paragraphs=pageBodyText(html);if(paragraphs.length>=200){evidence=[meta,paragraphs].filter(Boolean).join(' ');basis='OFFICIAL_PAGE'}else if(meta.length>=80){evidence=[meta,paragraphs].filter(Boolean).join(' ');basis='OFFICIAL_PAGE_SUMMARY'}else fallbackReason='PAGE_TEXT_INSUFFICIENT'
    }catch(error){if(message(error).startsWith('AI_REDIRECT_OFF_OFFICIAL_DOMAIN')){candidateLog.push({page:pageId,publisher:source.publisher,url:item.link,result:'REDIRECT_OFF_DOMAIN'});continue}}
    if(!basis){
     // Feed bodies (content:encoded, Atom content) may be excerpts; without the page they are never treated as
     // full first-party text, so RSS-based items can support an issue but never lead it.
     const rssText=[item.fullText,item.summary].sort((a,b)=>b.length-a.length)[0]??'',fallback=rssText.length>=100?{text:rssText,basis:'OFFICIAL_RSS_SUMMARY' as const}:null;
     if(!fallback||!publishedAt){candidateLog.push({page:pageId,publisher:source.publisher,url:item.link,result:fallback?'NO_DATE':'NO_TEXT'});continue}
     evidence=fallback.text;basis=fallback.basis;
     audit.push({sourceId:'ai:rss-evidence:'+(index+1),category:'AI_INTELLIGENCE',url:item.link,status:'PASS',recordCount:1,collectedAt:at,error:null,observedDate:publishedAt.slice(0,10),sourceTimestamp:publishedAt,dateField:'rss.pubDate'});
    }
    const drop=!title?'NO_TITLE':!publishedAt?'NO_DATE':!withinWindow(publishedAt)?'OUTSIDE_WINDOW':isRecap(title,item.link)?'RECAP':!isAIRelevant(title,evidence,{publisher:source.publisher,link:item.link})?'NOT_AI_RELEVANT':!isNewsLike(title)?'NOT_NEWS_LIKE':source.announcementsOnly&&!isAnnouncementHeadline(title)?'NOT_ANNOUNCEMENT':null;
    if(drop){candidateLog.push({page:pageId,publisher:source.publisher,url:item.link,publishedAt,basis,result:drop,...(title?{title}:{}),evidenceChars:evidence.length});continue}
    const topicId=`ai:${index}`,legacy=synthesizeKoreanAIEvent({topicId,publisher:source.publisher,title,pageEvidence:evidence,link:item.link,publishedAt});
    const event=legacy?{...legacy,basis,eventType:'launch' as const,evidenceBound:false,richness:2}:evidence.length>=evidenceBoundMinimumChars(basis)?synthesizeEvidenceBoundAIEvent({topicId,publisher:source.publisher,sourceId:source.id,title,link:item.link,publishedAt,evidence,basis,...(basis==='OFFICIAL_PAGE'||basis==='OFFICIAL_PAGE_SUMMARY'?{}:{fallbackReason})}):null;
    if(event)events.push(event);
    candidateLog.push({page:pageId,publisher:source.publisher,url:item.link,publishedAt,basis,result:event?`EVENT:${event.eventType}`:'SYNTHESIS_NULL',title,evidenceChars:evidence.length,classified:classifyAIEvent(title,evidence,item.link)?.type??null,...(event?{}:{nullReason:evidenceBoundNullReason({topicId,publisher:source.publisher,sourceId:source.id,title,link:item.link,publishedAt,evidence,basis})})});
   }
   console.error('AI_SCREEN '+JSON.stringify(screenLog));
   console.error('AI_HEADLINE_REJECTED '+JSON.stringify(headlineRejected.slice(0,60)));
   console.error('AI_CANDIDATES '+JSON.stringify(candidateLog));
   console.error('AI_PAGE_DATES '+JSON.stringify(pageDateLog));
   const synthesized=selectAIEvents(events,Date.parse(at));if(!synthesized.length)throw new Error('AI_VERIFIED_EVENTS_INSUFFICIENT');
   const corroboratingSources:NewsletterSourceLink[]=[];if(synthesized.some(item=>/베라 루빈/.test(item.topic))){try{const html=await this.text(AI_CORROBORATION.veraRubinGoogleCloud,'AI_INTELLIGENCE','ai:corroboration:google-cloud-vera-rubin',at,audit),plain=clean(html),lower=plain.toLowerCase();if(/vera\s+rubin/.test(lower)&&/a5x/.test(lower)){corroboratingSources.push(source('구글 클라우드 A5X·Vera Rubin 공식 발표',AI_CORROBORATION.veraRubinGoogleCloud,'Google Cloud'))}else throw new Error('AI_CORROBORATION_CONTENT_MISMATCH')}catch{}}
   const topics:VerifiedSearchTopic[]=synthesized.map(item=>({topicId:item.topicId,label:item.company,aliases:[item.publisher,item.topic],category:'AI_INTELLIGENCE',claimRefs:[item.link],sourceRefs:[item.link,...corroboratingSources.map(source=>source.url)],verificationStatus:'VERIFIED'})),searchContext=await collectPreRenderSearch(topics,at,this.environment),decision=buildAIEditorialDecision(synthesized,searchContext),observedDate=new Date(at).toISOString().slice(0,10),sources=dedupe([...decision.ordered.map(item=>source(item.company+' 공식 발표',item.link,item.publisher)),...corroboratingSources]);
   // The optional price section must never stop the AI article (e.g. an unverified calendar year only drops it).
   let usSessions:string[]=[];try{usSessions=[latestCompletedSession('US',at).date]}catch{usSessions=[]}
   const aiDeep=await collectAIDeep({operationDate:kstDate(at),candidateUSSessions:usSessions,at,fetcher:this.fetcher,audit,...(this.pdfText?{pdfText:this.pdfText}:{})});
   // 12/16 AI HOLD (TITLE_REPEATS_PRIOR_PUBLICATION): the bellwether headline has no date, and when Yahoo still serves the
   // same last US session the deep title repeats yesterday's ('오라클 9.9% 급등…'). A deep title already published falls
   // back to the event title instead of withholding the day's article.
   const aiDeepTitle=aiDeep.title&&!(await findPublishedTitle(join(process.cwd(),'data','operations'),'ai',observedDate,aiDeep.title).catch(()=>null))?aiDeep.title:null;
   const view:AIIntelligenceDailyViewModel={publicationId:`motus-live-${observedDate}:ai`,issueDate:observedDate,issueNumber:Number(observedDate.replaceAll('-','')),title:aiDeepTitle??decision.title,subtitle:aiDeep.composition.hasCoreCommentary?'증권가 분석과 공식 발표로 읽는 AI 산업':'공식 원문에서 확인한 사실과 MOTUS 해석을 구분해 읽는 AI 산업',category:'AI_INTELLIGENCE',canonicalLabel:'AI Intelligence',displayLabel:'AI 인텔리전스 (AI Intelligence)',todayCore:{headline:decision.ordered[0]!.headline,summary:`${aiDeep.composition.leadAddition.length?`${aiDeep.composition.leadAddition.join(' ')} 공식 채널에서는 ${decision.ordered.map(item=>`${item.company}의 ${item.topic}`).join(', ')} 발표가 나왔다.`:decision.lead} 공식 AI 채널 ${OFFICIAL_AI_SOURCES.length}곳에서 최근 4일간 게시된 AI 발표 ${screened.length}건을 확인했고, 원문 출처와 발표일이 검증된 ${synthesized.length}건을 골라 정리했다.`,bullets:decision.ordered.map(item=>item.headline)},issues:decision.ordered.map((item,index)=>({headline:item.headline,whatHappened:item.facts.slice(0,Math.max(decision.depthByTopic[item.topicId]??1,4)),coreContent:item.evidenceBound?'':`공식 원문에서 확인된 사실은 ${item.topic}에 관한 발표다.`,whyItMatters:repeatedAnalysis(decision.ordered,index)?'':item.interpretation,relatedCompaniesIndustries:[item.company,'AI 산업'],marketConnection:'시장 평가는 발표 이후 고객 채택, 매출 기여와 인프라 투자 자료가 확인된 뒤 판단해야 한다.',institutionView:null,evidenceRefs:[item.link]})),deepSections:aiDeep.composition.sections,industryFlow:['AI 제품 적용','AI 인프라','기업 도입'],industryConnections:decision.ordered.map(item=>({title:item.company+' 발표의 산업 연결',explanation:item.interpretation,connectedCompanies:[item.company],connectedIndustries:['AI 산업'],evidenceRefs:[item.link],optionalWatchPoint:item.evidenceBound?'':item.watch})),whatToWatch:decision.ordered.some(item=>item.evidenceBound)?decision.ordered.map(item=>({headline:`${item.company} ${item.topic}`,watchFor:item.watch,validityHorizon:'NEXT_30_DAYS' as const})):[{headline:'공식 후속 지표',watchFor:decision.ordered[0]!.watch,validityHorizon:'NEXT_30_DAYS'}],sources:dedupe([...sources,...aiDeep.sources.map(item=>({...source(item.label,item.url,item.publisher),role:'SUPPLEMENTARY' as const}))])};
   view.relatedPosts=await this.recentPosts('AI 인텔리전스',view.issueDate);
   await attachChartImages(view.deepSections,{category:'ai',issueDate:view.issueDate,storeDate:kstDate(at)});
   const hero=await prepareHeroImage({category:'ai',issueDate:view.issueDate,storeDate:kstDate(at),title:view.title,...heroChart((view.deepSections??[]).find(item=>item.bars?.length))});if(hero)view.heroImage=hero;
   return {...ready(view,renderAIEditorialArticle(view),observedDate,audit,at),searchContext};
  }catch(error){return ['AI_VERIFIED_EVENTS_INSUFFICIENT','AI_KOREAN_SYNTHESIS_UNAVAILABLE'].includes(message(error))?skip(audit,error):hold(audit,error)}
 }
 private async korea(at:string,options:InternalBuildOptions):Promise<InternalBuildResult>{
  const audit:InternalSourceAuditEntry[]=[];let crossVerification:KoreaCrossVerificationArtifact|null=null;
  try{
   const operationDate=kstDate(at),todaySession=marketSession('KOREA',operationDate),controlledRecovery=options.mode==='ADMIN_CONTROLLED_RECOVERY';
   if(todaySession.state==='HOLIDAY'&&!controlledRecovery)return skip(audit,new Error('KOREA_OPERATION_DATE_HOLIDAY'));
   // Keep the morning edition anchored to the previous completed session when
   // GitHub schedule execution is delayed past market close; manually controlled
   // closing recovery intentionally uses the current execution timestamp.
   const evening=!controlledRecovery&&koreaEveningWindow(at,operationDate);
   // Owner 2026-11-16: the Korea close is published the same evening only. A next-morning edition of the previous
   // session is stale for readers, so with MOTUS_KOREA_EVENING_ONLY=true a run outside the evening window skips.
   if(!evening&&!controlledRecovery&&this.environment.MOTUS_KOREA_EVENING_ONLY==='true')return skip(audit,new Error('KOREA_MORNING_EDITION_RETIRED'));
   const expectedSession=evening?latestCompletedSession('KOREA',at):koreaPublicationSession(operationDate,at,controlledRecovery);
   if(!isCompletedSession(expectedSession,at))throw new Error('KOREA_SESSION_NOT_COMPLETED');
   if(expectedSession.date>operationDate)throw new Error('KOREA_FUTURE_SESSION_REJECTED');
   if(expectedSession.date===operationDate&&!controlledRecovery&&!evening)throw new Error('KOREA_MORNING_WINDOW_NOT_ELIGIBLE');
   if(evening&&expectedSession.date!==operationDate)throw new Error('KOREA_EVENING_SESSION_NOT_TODAY');
   const kospi=controlledRecovery?await this.koreaIndex('KOSPI',NAVER.kospi,at,audit):await this.koreaHistoricalIndex('KOSPI',NAVER.kospiHistory,expectedSession.date,at,audit),kosdaq=controlledRecovery?await this.koreaIndex('KOSDAQ',NAVER.kosdaq,at,audit):await this.koreaHistoricalIndex('KOSDAQ',NAVER.kosdaqHistory,expectedSession.date,at,audit),fx=await this.koreaFx(NAVER.fx,at,audit);
   // 12/22 length review: the KOSDAQ investor flows from the same Naver trend API (optional; dropped unless same session).
   const [flowResult,sectorResult,moverResult,kosdaqFlowResult]=await Promise.allSettled([this.koreaFlows(NAVER.flow,at,audit),this.koreaRows(NAVER.sector,'SECTOR',at,audit),this.koreaRows(NAVER.movers,'MOVER',at,audit),this.koreaFlows(NAVER.kosdaqFlow,at,audit,'naver:flows:kosdaq')]);
   const observedDate=kospi.date;if(kosdaq.date!==observedDate)throw new Error('KOREA_REFERENCE_DATE_MISMATCH');
   if(observedDate!==expectedSession.date)throw new Error('KOREA_COMPLETED_SESSION_MISMATCH:'+observedDate+':'+expectedSession.date);
   // Seoul FX trades until 02:00 KST, so after a Friday session the latest quote is stamped Saturday.
   // Accept the latest quote dated from the completed session through the operation date; older (stale)
   // or later (future) quotes still HOLD.
   if(!(/^\d{4}-\d{2}-\d{2}$/.test(fx.date)&&fx.date>=observedDate&&fx.date<=operationDate))throw new Error('KOREA_FX_REFERENCE_DATE_MISMATCH:'+fx.date+':'+observedDate+':'+operationDate);
   const sameSession=<T extends {date:string;metrics:KoreaMarketNewsletterMetric[]}>(result:PromiseSettledResult<T>,sourceIds:string[])=>{if(result.status!=='fulfilled')return [] as KoreaMarketNewsletterMetric[];if(result.value.date===observedDate)return result.value.metrics;for(const sourceId of sourceIds){const entry=[...audit].reverse().find(item=>item.sourceId===sourceId);if(entry){entry.status='FAILED';entry.error='CURRENT_SESSION_DATA_EXCLUDED';entry.referenceDate=observedDate}}return [] as KoreaMarketNewsletterMetric[]},flows=sameSession(flowResult,['naver:flows']),sectorMetrics=sameSession(sectorResult,['naver:sector']),moverMetrics=sameSession(moverResult,['naver:mover']),kosdaqRaw=sameSession(kosdaqFlowResult,['naver:flows:kosdaq']),
    // Review 474ee1f: if Naver answered the KOSDAQ path with the KOSPI figures, nothing is printed as KOSDAQ.
    kosdaqFlows=kosdaqRaw.length===3&&flows.length===3&&kosdaqRaw.every((item,index)=>item.displayValue===flows[index]!.displayValue)?((()=>{const entry=[...audit].reverse().find(item=>item.sourceId==='naver:flows:kosdaq');if(entry){entry.status='FAILED';entry.error='KOSDAQ_FLOWS_EQUAL_KOSPI'}})(),[] as KoreaMarketNewsletterMetric[]):kosdaqRaw;
   for(const entry of audit)if(entry.observedDate!==undefined)entry.referenceDate=entry.sourceId==='naver:usd-krw'?fx.date:observedDate;
   const preferredOfficial=await this.koreaOfficial.fetch(observedDate,at),official=!preferredOfficial.requiredProviderAvailable?await this.koreaSecondary.fetch(observedDate,at):preferredOfficial;
   if(official!==preferredOfficial)audit.push(...fallbackOfficialAudit(preferredOfficial.audit,at,observedDate));
   for(const item of official.audit)if(item.status!=='SKIPPED')audit.push({sourceId:item.sourceId,category:'KOREA_MARKET',url:item.url,status:item.status,recordCount:item.recordCount,collectedAt:at,error:item.error,referenceDate:observedDate,...(item.attempt!==undefined?{attempt:item.attempt}:{}),...(item.detail?{detail:item.detail}:{})});
   crossVerification=crossVerifyKoreaMarket({observedDate,values:{KOSPI:kospi.value,KOSDAQ:kosdaq.value},sourceUrls:[controlledRecovery?NAVER.kospi:NAVER.kospiHistory,controlledRecovery?NAVER.kosdaq:NAVER.kosdaqHistory],metricBasis:{KOSPI:'SESSION_CLOSE',KOSDAQ:'SESSION_CLOSE'}},official,at);
   if(crossVerification.verification!=='VERIFIED')throw new Error(crossVerification.reasonCodes[0]??'KOREA_OFFICIAL_CROSS_VERIFICATION_FAILED');
   const marketMedia=await collectMarketResearch('KOREA_MARKET',at,this.fetcher);
   const brokerage=await collectKbBrokerResearch(at,this.fetcher);
   const researchResult={entries:[...brokerage.entries,...marketMedia.entries],audit:[...brokerage.audit,...marketMedia.audit]};
   for(const item of researchResult.audit)audit.push({sourceId:'market-research:'+item.publisher,category:'KOREA_MARKET',url:item.url,status:item.status,recordCount:item.count,collectedAt:at,error:item.error});
   for(const item of researchResult.entries)audit.push({sourceId:'market-research:article:'+item.url,category:'KOREA_MARKET',url:item.url,status:'PASS',recordCount:1,collectedAt:at,error:null,observedDate:item.publishedAt.slice(0,10)});
   const candidates=[...sectorMetrics,...moverMetrics].sort((a,b)=>metricMagnitude(b)-metricMagnitude(a)),baseTopics:VerifiedSearchTopic[]=[{topicId:'index:KOSPI',label:'코스피',aliases:['KOSPI'],category:'KOREA_MARKET',claimRefs:[NAVER.kospiHistory],sourceRefs:[NAVER.kospiHistory],verificationStatus:'VERIFIED'},{topicId:'index:KOSDAQ',label:'코스닥',aliases:['KOSDAQ'],category:'KOREA_MARKET',claimRefs:[NAVER.kosdaqHistory],sourceRefs:[NAVER.kosdaqHistory],verificationStatus:'VERIFIED'}],topics:VerifiedSearchTopic[]=[...baseTopics,...candidates.map(item=>({topicId:item.factId,label:item.label,aliases:[],category:'KOREA_MARKET' as const,claimRefs:[item.source.url],sourceRefs:[item.source.url],verificationStatus:'VERIFIED' as const}))],searchContext=await collectPreRenderSearch(topics,at,this.environment),rank=new Map(searchContext.orderedTopicIds.map((id,index)=>[id,index])),order=(items:KoreaMarketNewsletterMetric[])=>[...items].sort((a,b)=>(rank.get(a.factId)??999)-(rank.get(b.factId)??999));
   const orderedSectors=order(sectorMetrics),orderedMovers=order(moverMetrics),major=candidates[0],selected=searchContext.selectedSecondaryTopicId,searchFocus=topics.find(item=>item.topicId===selected)?.label;
   const verifiedKospi=official.observations.find(item=>item.field==='KOSPI')!,verifiedKosdaq=official.observations.find(item=>item.field==='KOSDAQ')!,marketSourceLabel=verifiedKospi.provider==='KRX'?'한국거래소':'Yahoo Finance 독립 비교값',officialKospi={...kospi.metric,displayValue:format(verifiedKospi.value),source:{label:marketSourceLabel,url:verifiedKospi.sourceUrl}},officialKosdaq={...kosdaq.metric,displayValue:format(verifiedKosdaq.value),source:{label:marketSourceLabel,url:verifiedKosdaq.sourceUrl}},bokFx=official.observations.find(item=>item.field==='USD_KRW'&&item.provider==='BOK_ECOS'),fxMetric=bokFx?{...fx.metric,label:'USD/KRW 한국은행 기준값',displayValue:format(bokFx.value),direction:'FLAT' as const,source:{label:'한국은행 ECOS',url:bokFx.sourceUrl}}:{...fx.metric,label:'원·달러 환율(기사 작성 시점)'};
   const kospiHistory=(kospi as {history?:KoreaIndexHistory}).history,kospiChangePct=kospiHistory&&kospiHistory.closes.length>=2?(kospiHistory.closes.at(-1)!-kospiHistory.closes.at(-2)!)/kospiHistory.closes.at(-2)!*100:null;
   const deep=await collectKoreaDeep({sessionDate:observedDate,operationDate,at,evening,fetcher:this.fetcher,audit,...(this.pdfText?{pdfText:this.pdfText}:{}),kospiClose:verifiedKospi.value,kospiChangePct,fx:{value:fx.value,change:fx.change},flows:flows.map(item=>({label:item.label,value:Number(item.displayValue.replace(/[^0-9.\-]/g,''))})).filter(item=>Number.isFinite(item.value)),movers:orderedMovers.filter(item=>!isStructuredLeveragedProduct(item.label)).map(item=>({name:item.label,changePct:Number(item.displayValue.replace(/^.*\(([^)]*)\).*$/,'$1').replace(/[^0-9.+\-−]/g,'').replace('−','-'))})).filter(item=>Number.isFinite(item.changePct))});
   if(!deep.composition.hasCoreCommentary&&!controlledRecovery)throw new Error('BROKER_MARKET_COMMENTARY_UNAVAILABLE');
   const officialSources=official.observations.map(item=>source(`${item.provider} ${item.field}`,item.sourceUrl,item.provider==='KRX'?'한국거래소':item.provider==='BOK_ECOS'?'한국은행 ECOS':'Yahoo Finance')),sources=dedupe([source('네이버금융 KOSPI 전일 마감',controlledRecovery?NAVER.kospi:NAVER.kospiHistory,'네이버금융'),source('네이버금융 KOSDAQ 전일 마감',controlledRecovery?NAVER.kosdaq:NAVER.kosdaqHistory,'네이버금융'),source('네이버금융 USD/KRW 현재가',NAVER.fx,'네이버금융'),...(flows.length?[source('네이버금융 투자자 수급',NAVER.flow,'네이버금융')]:[]),...(kosdaqFlows.length?[source('네이버금융 코스닥 투자자 수급',NAVER.kosdaqFlow,'네이버금융')]:[]),...(orderedSectors.length?[source('네이버금융 업종',NAVER.sector,'네이버금융')]:[]),...(orderedMovers.length?[source('네이버금융 상승종목',NAVER.movers,'네이버금융')]:[]),...officialSources,...deep.sources.map(item=>({...source(item.label,item.url,item.publisher),role:'SUPPLEMENTARY' as const})),...researchResult.entries.map(item=>source(item.publisher+' 공개 시장기사 ('+item.publishedAt.slice(0,10)+')',item.url,item.publisher))]);
   const supportAvailable=flows.length>0||orderedSectors.length>0||orderedMovers.length>0,marketSummary=controlledRecovery?`${observedDate} 국내증시 마감은 KOSPI ${officialKospi.displayValue}, KOSDAQ ${officialKosdaq.displayValue}였다. 실제 완료된 최신 거래일의 검증된 시장 데이터를 바탕으로 다음 거래일 체크포인트를 정리한다.`:evening?`${Number(observedDate.slice(8,10))}일 코스피는 ${officialKospi.displayValue}, 코스닥은 ${officialKosdaq.displayValue}에 장을 마쳤다.`:`${observedDate} 마감한 전일 국내증시는 KOSPI ${officialKospi.displayValue}, KOSDAQ ${numberWithEul(officialKosdaq.displayValue)} 기록했다. 오늘 아침에는 전일 지수 흐름과 환율, 확인 가능한 보조 신호를 함께 놓고 장의 성격을 다시 짚는다.`,verificationBasis=verifiedKospi.provider==='KRX'?'한국거래소 공식 자료를 기준으로 삼고 네이버금융 비교값과':'네이버금융 마감값을 Yahoo Finance의 독립 비교값과',commentary=[`${controlledRecovery?'최신 완료 거래일':evening?'오늘':'전일'} 국내증시의 지수 종가는 ${verificationBasis} 대조해 확인했다. 원·달러 환율은 ${bokFx?'한국은행 기준값':'기사 작성 시점 값'}이다.`,supportAvailable?`${flows.length?'투자자 수급':''}${flows.length&&(orderedSectors.length||orderedMovers.length)?'과 ':''}${orderedSectors.length||orderedMovers.length?'업종·종목 흐름':''}은 같은 거래일 자료다.`:'이 기사는 장 시작 뒤 작성돼, 섞일 수 있는 당일 수급·업종 자료는 싣지 않았다.'];
   const slotDate=evening?nextSessionDate('KOREA',operationDate):operationDate;const view:KoreaMarketDailyViewModel={publicationId:`motus-live-${slotDate}:korea`,issueDate:operationDate,issueNumber:Number(operationDate.replaceAll('-','')),operationDate,sessionDate:observedDate,edition:controlledRecovery?'MANUAL_RECOVERY_CLOSE':evening?'SAME_DAY_CLOSE':'PREVIOUS_SESSION_MORNING',fxBasis:bokFx?'BOK_REFERENCE_RATE':'CURRENT_AT_COLLECTION',title:deep.title??buildKoreaEditorialTitle(kospi.change,kosdaq.change,controlledRecovery),subtitle:deep.composition.sections.length?`증권사 리포트와 투자자 검색 순위로 읽는 ${evening?'오늘':'전일'} 국내증시`:controlledRecovery?'최신 완료 거래일 데이터로 읽는 국내증시 마감':'전일 마감 데이터와 오늘 아침 변수를 함께 읽는 국내증시',category:'KOREA_MARKET',canonicalLabel:'Korea Market',displayLabel:'국내증시 (Korea Market)',marketSummary:[deep.composition.sections.length&&kospiChangePct!==null?marketSummary.replace(' 오늘 아침에는 전일 지수 흐름과 환율, 확인 가능한 보조 신호를 함께 놓고 장의 성격을 다시 짚는다.',` 코스피는 전 거래일보다 ${Math.abs(kospiChangePct).toFixed(2)}% ${kospiChangePct>=0?'올랐다':'내렸다'}.`):marketSummary,...deep.composition.leadAddition].join(' '),deepSections:deep.composition.sections,indexMetrics:[officialKospi,officialKosdaq],fxAndSupporting:[fxMetric],investorFlows:flows,...(kosdaqFlows.length?{kosdaqFlows}:{}),sectors:orderedSectors.slice(0,5),movers:orderedMovers.slice(0,5),research:brokerage.entries.map((item,index)=>({researchId:'kb-broker:'+item.publishedAt.slice(0,10)+':'+index,publisher:item.publisher,analyst:null,headline:item.headline,summary:'KB증권 공식 사이트에 공개된 리포트 제목과 발행일이 확인됐다. 본문 분석이나 투자 의견은 수집되지 않았다.',institutionView:item.evidence?.length?'공식 공개 요약: '+item.evidence.join(' / '):'공개 리포트 제목: '+item.headline,evidence:item.evidence?.length?item.evidence:[item.headline],interests:[],investmentStrategy:[],riskFactors:[],targetPriceLabel:null,ratingLabel:null,aiInterpretation:null,sources:[source(item.publisher,item.url,item.publisher)]})),marketResearch:researchResult.entries,marketCommentary:commentary,checkpoints:[{headline:controlledRecovery||evening?'다음 거래일 체크포인트':'오늘 체크포인트',watchFor:'외국인 수급과 원·달러 환율, 직전 주도 업종의 연속성을 확인',validityHorizon:controlledRecovery||evening?'NEXT_SESSION':'TODAY'}],sources,narrative:buildKoreaMarketNarrative([kospi,kosdaq].flatMap(item=>{const history=(item as {history?:KoreaIndexHistory}).history;return history&&history.closes.length>=2?[history]:[]}),flows.map(item=>({label:item.label,direction:item.direction})),{flows:flows.map(item=>({label:item.label,value:Number(item.displayValue.replace(/[^0-9.\-]/g,''))})).filter(item=>Number.isFinite(item.value)),driver:deep.driver??null})};
   view.relatedPosts=await this.recentPosts('국내증시',view.issueDate);
   // Benchmark batch 2 (12/19): the evening close ends with the dated releases before the next Korean close (next-schedule.ts).
   if(evening)attachNextSchedule(view,audit,process.cwd(),at,slotDate+'T15:30:00+09:00');
   if(evening)attachHolidayNotice(view,audit,at);
   if(evening)await attachMarketBreadthNotice(view,audit,at,this.fetcher);
   if(evening)await attachPolicyRateNotice(view,audit,at,this.fetcher,this.environment);
   await attachChartImages(view.deepSections,{category:'korea',issueDate:view.issueDate,storeDate:slotDate});
   const hero=await prepareHeroImage({category:'korea',issueDate:view.issueDate,storeDate:slotDate,title:view.title,...heroChart((view.deepSections??[]).find(item=>item.bars?.length))});if(hero)view.heroImage=hero;
   return {...ready(view,renderKoreaEditorialArticle(view),observedDate,audit,at,crossVerification),searchContext};
  }catch(error){return hold(audit,error,crossVerification)} }
 private async usIndexSeries(input:{id:string;yahooSymbol:string;key:string;label:string;at:string;audit:InternalSourceAuditEntry[];expectedDate:string}){const from=input.audit.length;const fallback=await this.usIndexSeriesInner(input);supersede(input.audit,from,id=>id==='fred:'+input.key,fallback.url);return fallback}
 private async usIndexSeriesInner(input:{id:string;yahooSymbol:string;key:string;label:string;at:string;audit:InternalSourceAuditEntry[];expectedDate:string}){try{const primary=await this.fred(input.id,'US_MARKET',input.at,input.audit,input.key,input.label,90),latest=primary.points.at(-1)?.date;if(primary.points.length>=63&&latest===input.expectedDate)return primary;const entry=[...input.audit].reverse().find(item=>item.sourceId==='fred:'+input.key);if(entry){entry.status='FAILED';entry.error='FRED_STALE_OR_INCOMPLETE';entry.referenceDate=input.expectedDate}}catch(error){const entry=[...input.audit].reverse().find(item=>item.sourceId==='fred:'+input.key);if(entry){entry.status='FAILED';entry.error=entry.error??message(error);entry.referenceDate=input.expectedDate}}return this.yahooUsIndex(input.yahooSymbol,input.label,input.key,input.at,input.audit,input.expectedDate)}
 private async cboeVix(at:string,audit:InternalSourceAuditEntry[],expectedDate:string){
  const auditId='cboe:vix',csv=await this.text(CBOE_VIX_HISTORY,'US_MARKET',auditId,at,audit),points=parseCboeVixCsv(csv,CBOE_VIX_HISTORY).filter(point=>point.date<=expectedDate),latest=points.at(-1)?.date,entry=[...audit].reverse().find(item=>item.sourceId===auditId);
  if(entry){entry.recordCount=points.length;if(latest)entry.observedDate=latest;entry.referenceDate=expectedDate}
  if(points.length<2||latest!==expectedDate){if(entry){entry.status='FAILED';entry.error='CBOE_VIX_SESSION_MISMATCH'}throw new Error('CBOE_VIX_SESSION_MISMATCH')}
  return {label:'VIX (변동성지수)',url:CBOE_VIX_HISTORY,points};
 }
 private async yahooUsIndex(symbol:string,label:string,sourceId:string,at:string,audit:InternalSourceAuditEntry[],expectedDate:string){
  // Same provider on its second public host: a query1 rate limit or outage must not HOLD the day. Validation is identical on both hosts.
  const end=Math.floor((Date.parse(at)+86400000)/1000),start=end-300*86400,from=audit.length;let lastError:unknown=null;
  for(const host of ['query1.finance.yahoo.com','query2.finance.yahoo.com']){
   const url=`https://${host}/v8/finance/chart/${encodeURIComponent(symbol)}?period1=${start}&period2=${end}&interval=1d`;
   try{const response=await fetchWithTransientRetry(this.fetcher,url,()=>({headers:{accept:'application/json','user-agent':'MOTUS-Internal-Collector/1.0'},signal:AbortSignal.timeout(20000)}));if(!response.ok)throw new Error('YAHOO_US_HTTP_'+response.status);const body=await response.json() as unknown,points=parseYahooUsChart(body,symbol,url).filter(point=>!US_24H_SYMBOLS.has(symbol)||point.date<=expectedDate),latest=points.at(-1)?.date;if(points.length<63)throw new Error('YAHOO_US_'+sourceId.toUpperCase()+'_HISTORY_INSUFFICIENT');if(latest!==expectedDate){const live=US_24H_SYMBOLS.has(symbol)?yahooLastBarStamp(body):null;if(live&&live.utcDate>expectedDate&&live.etDate===expectedDate)throw new Error('YAHOO_US_'+sourceId.toUpperCase()+'_LIVE_BAR_AFTER_REOPEN:'+live.iso);throw new Error('YAHOO_US_'+sourceId.toUpperCase()+'_SESSION_MISMATCH:'+String(latest)+':'+expectedDate+(live?':last='+live.iso:''))}audit.push({sourceId:'yahoo-us:'+sourceId,category:'US_MARKET',url,status:'PASS',recordCount:points.length,collectedAt:at,error:null,observedDate:latest,referenceDate:expectedDate});supersede(audit,from,id=>id.startsWith('yahoo-us:'+sourceId),url);return {label,url,points}}
   catch(error){lastError=error;audit.push({sourceId:'yahoo-us:'+sourceId+(host.startsWith('query2')?':query2':''),category:'US_MARKET',url,status:message(error).includes('_LIVE_BAR_AFTER_REOPEN:')?'NOT_USED':'FAILED',recordCount:0,collectedAt:at,error:message(error),referenceDate:expectedDate})}
  }
  // Both Yahoo hosts answered 429 on 11/19 08:46 KST and held the U.S. edition for three hours. Daum Finance serves the same
  // index closes on its own domain; the history length and session-date checks are the same as for Yahoo.
  const daumSymbol=DAUM_US_SYMBOL[symbol];
  if(daumSymbol){const url=`https://finance.daum.net/api/quote/${daumSymbol}/days?page=1&perPage=100`;
   try{const response=await fetchWithTransientRetry(this.fetcher,url,()=>({headers:{accept:'application/json',referer:'https://finance.daum.net/global/quotes/'+daumSymbol,'user-agent':'Mozilla/5.0 (compatible; MOTUS-Internal-Collector/1.0)'},signal:AbortSignal.timeout(20000)}));if(!response.ok)throw new Error('DAUM_US_HTTP_'+response.status);const points=parseDaumDays(await response.json()).map(item=>({date:item.date,value:item.value,sourceId:'DAUM:'+daumSymbol,sourceUrl:url})).sort((a,b)=>a.date.localeCompare(b.date)),latest=points.at(-1)?.date;if(points.length<63)throw new Error('DAUM_US_'+sourceId.toUpperCase()+'_HISTORY_INSUFFICIENT');if(latest!==expectedDate)throw new Error('DAUM_US_'+sourceId.toUpperCase()+'_SESSION_MISMATCH:'+String(latest)+':'+expectedDate);audit.push({sourceId:'daum-us:'+sourceId,category:'US_MARKET',url,status:'PASS',recordCount:points.length,collectedAt:at,error:null,observedDate:latest,referenceDate:expectedDate});supersede(audit,from,id=>id.startsWith('yahoo-us:'+sourceId),url);return {label,url,points}}
   catch(error){audit.push({sourceId:'daum-us:'+sourceId,category:'US_MARKET',url,status:'FAILED',recordCount:0,collectedAt:at,error:message(error),referenceDate:expectedDate})}}
  throw lastError instanceof Error?lastError:new Error(message(lastError));
 }
 private async usTenYearSeries(at:string,audit:InternalSourceAuditEntry[]){try{return await this.fred('DGS10','US_MARKET',at,audit,'DGS10','U.S. 10Y Treasury Yield (미국 10년물 국채금리)',10)}catch(error){const entry=[...audit].reverse().find(item=>item.sourceId==='fred:DGS10');if(entry){entry.status='FAILED';entry.error=entry.error??message(error)}return this.treasuryTenYear(at,audit)}}
 /* Cite the page that served the latest observation: on 1/1 the new year's page is 404, and citing it failed the provenance audit (MOT-179). */
 private async treasuryTenYear(at:string,audit:InternalSourceAuditEntry[]){const year=new Date(at).getUTCFullYear(),years=[year,year-1],all:Point[]=[];for(const value of years){const url=`https://home.treasury.gov/resource-center/data-chart-center/interest-rates/pages/xml?data=daily_treasury_yield_curve&field_tdr_date_value=${value}`;try{const response=await this.fetcher(url,{headers:{accept:'application/xml,text/xml','user-agent':'MOTUS-Internal-Collector/1.0'},signal:AbortSignal.timeout(20000)});if(!response.ok)throw new Error('TREASURY_HTTP_'+response.status);const xml=await response.text(),points=parseTreasuryTenYearXml(xml,url);audit.push({sourceId:'treasury:10y:'+value,category:'US_MARKET',url,status:'PASS',recordCount:points.length,collectedAt:at,error:null,...(points.at(-1)?.date?{observedDate:points.at(-1)!.date}:{})});all.push(...points);if(all.length>=3)break}catch(error){audit.push({sourceId:'treasury:10y:'+value,category:'US_MARKET',url,status:'FAILED',recordCount:0,collectedAt:at,error:message(error)})}}const points=[...new Map(all.map(point=>[point.date,point])).values()].sort((a,b)=>a.date.localeCompare(b.date));if(points.length<2)throw new Error('TREASURY_10Y_OBSERVATIONS_INSUFFICIENT');return {label:'U.S. 10Y Treasury Yield (미국 10년물 국채금리)',url:points.at(-1)!.sourceUrl!,points}}
 private async twelve(symbol:string,category:DailyCategory,at:string,audit:InternalSourceAuditEntry[],sourceId:string,label:string,count:number){const safe=`https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(symbol)}&interval=1day`;try{const result=await this.twelveProvider.fetchSeries({symbol,count,requestedAt:at});audit.push({sourceId:'twelve:'+sourceId,category,url:result.url,status:'PASS',recordCount:result.points.length,collectedAt:at,error:null});return {label,...result}}catch(error){audit.push({sourceId:'twelve:'+sourceId,category,url:safe,status:'FAILED',recordCount:0,collectedAt:at,error:message(error)});throw error}} private async fred(id:string,category:DailyCategory,at:string,audit:InternalSourceAuditEntry[],sourceId:string,label:string,months:number){const url=fredUrl(id,months),auditId='fred:'+sourceId,csv=await this.text(url,category,auditId,at,audit),points=parseFredCsv(csv,id,url),entry=[...audit].reverse().find(item=>item.sourceId===auditId);if(entry){entry.recordCount=points.length;if(points.at(-1)?.date)entry.observedDate=points.at(-1)!.date}if(points.length<2)throw new Error(id+'_OBSERVATIONS_INSUFFICIENT');return {label,url,points}}
 /** Recent MOTUS posts for the internal-link block (owner 2026-11-05, Google indexing). Optional: never blocks. */
 private async recentPosts(excludeLabel:string,operationDate:string):Promise<RelatedPost[]>{
  try{
   const response=await this.fetcher(RELATED_FEED_URL,{headers:{accept:'application/json'},signal:AbortSignal.timeout(15000)});
   if(!response.ok)return [];
   return pickRelatedPosts(parseRelatedFeed(await response.json()),excludeLabel,operationDate);
  }catch{return []}
 }
 private async text(url:string,category:DailyCategory,sourceId:string,at:string,audit:InternalSourceAuditEntry[],officialDomains?:string[]){try{const response=await this.fetcher(url,{headers:{accept:'application/json,text/csv,application/rss+xml,application/xml,text/html','user-agent':'MOTUS-Internal-Collector/1.0'},signal:AbortSignal.timeout(20000)});if(!response.ok)throw new Error('HTTP_'+response.status);if(officialDomains&&response.url&&!isOfficialLink(response.url,officialDomains)){let host='unknown';try{host=new URL(response.url).host}catch{}throw new Error('AI_REDIRECT_OFF_OFFICIAL_DOMAIN:'+host)}const buffer=await response.arrayBuffer(),charset=(response.headers.get('content-type')??'').toLowerCase().includes('euc-kr')?'euc-kr':'utf-8',text=new TextDecoder(charset).decode(buffer);audit.push({sourceId,category,url,status:'PASS',recordCount:1,collectedAt:at,error:null});return text}catch(error){audit.push({sourceId,category,url,status:'FAILED',recordCount:0,collectedAt:at,error:message(error)});throw error}}
 private async koreaHistoricalIndex(label:'KOSPI'|'KOSDAQ',url:string,expectedDate:string,at:string,audit:InternalSourceAuditEntry[]){const sourceId='naver:'+label.toLowerCase()+':history',raw=await this.text(url,'KOREA_MARKET',sourceId,at,audit),rows=JSON.parse(raw) as Array<{closePrice?:string;fluctuationsRatio?:string;localTradedAt?:string}>,row=rows.find(item=>item.localTradedAt===expectedDate),value=Number(row?.closePrice?.replaceAll(',','')),change=Number(row?.fluctuationsRatio);if(!row||!Number.isFinite(value)||!Number.isFinite(change))throw new Error(label+'_HISTORICAL_SESSION_MISSING:'+expectedDate);const entry=[...audit].reverse().find(item=>item.sourceId===sourceId);if(entry){entry.observedDate=expectedDate;entry.referenceDate=expectedDate;entry.dateField='localTradedAt';entry.sourceTimestamp=expectedDate;entry.recordCount=1}const ordered=rows.filter(item=>typeof item.localTradedAt==='string'&&item.localTradedAt<=expectedDate&&Number.isFinite(Number(item.closePrice?.replaceAll(',','')))).sort((a,b)=>a.localTradedAt!.localeCompare(b.localTradedAt!)),history:KoreaIndexHistory={label,dates:ordered.map(item=>item.localTradedAt!),closes:ordered.map(item=>Number(item.closePrice!.replaceAll(',','')))};return {date:expectedDate,value,change,metric:kMetric('index:'+label,'INDEX',label,value,change,url),history}}
 private async koreaIndex(label:string,url:string,at:string,audit:InternalSourceAuditEntry[]){const raw=await this.text(url,'KOREA_MARKET','naver:'+label.toLowerCase(),at,audit),data=JSON.parse(raw) as {closePrice?:string;fluctuationsRatio?:string;localTradedAt?:string;marketStatus?:string},date=recordKoreaDate(audit,'naver:'+label.toLowerCase(),'localTradedAt',data.localTradedAt),value=Number(data.closePrice?.replaceAll(',','')),change=Number(data.fluctuationsRatio);if(data.marketStatus!=='CLOSE')throw new Error(label+'_MARKET_NOT_CLOSED');if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(value)||!Number.isFinite(change))throw new Error(label+'_REQUIRED_FIELDS_MISSING');return {date,value,change,metric:kMetric('index:'+label,'INDEX',label,value,change,url)}}
 private async koreaFx(url:string,at:string,audit:InternalSourceAuditEntry[]){const raw=await this.text(url,'KOREA_MARKET','naver:usd-krw',at,audit),data=JSON.parse(raw) as {exchangeInfo?:{localTradedAt?:string;closePrice?:string;fluctuations?:string}},info=data.exchangeInfo,date=recordKoreaDate(audit,'naver:usd-krw','exchangeInfo.localTradedAt',info?.localTradedAt),value=Number(info?.closePrice?.replaceAll(',','')),change=Number(info?.fluctuations?.replaceAll(',',''));if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(value)||!Number.isFinite(change))throw new Error('USD_KRW_REQUIRED_FIELDS_MISSING');return {date,value,change,metric:kMetric('fx:usd-krw','FX','USD/KRW',value,change,url)}}
 private async koreaFlows(url:string,at:string,audit:InternalSourceAuditEntry[],sourceId='naver:flows'){const raw=await this.text(url,'KOREA_MARKET',sourceId,at,audit),data=JSON.parse(raw) as {bizdate?:string;personalValue?:string;foreignValue?:string;institutionalValue?:string},date=recordKoreaDate(audit,sourceId,'bizdate',data.bizdate),specs=[['개인',data.personalValue],['외국인',data.foreignValue],['기관',data.institutionalValue]] as const,metrics=specs.map(([label,rawValue],index)=>{const value=Number(rawValue?.replaceAll(',',''));if(!Number.isFinite(value))throw new Error('KOREA_INVESTOR_FLOWS_INCOMPLETE');return kMetric('flow:'+index,'FLOW',label,value,value,url)});return {date,metrics}}
 private async koreaRows(url:string,group:'SECTOR'|'MOVER',at:string,audit:InternalSourceAuditEntry[]){if(group==='SECTOR')return this.koreaSectors(url,at,audit);const raw=await this.text(url,'KOREA_MARKET','naver:'+group.toLowerCase(),at,audit),data=JSON.parse(raw) as unknown,rows:Array<Record<string,unknown>>=(data as {stocks?:Array<Record<string,unknown>>}).stocks??[],metrics:KoreaMarketNewsletterMetric[]=[],dates:string[]=[];for(const row of rows){const label=String(row.stockName??''),value=Number(row.fluctuationsRatio),date=koreaReferenceDate(String(row.localTradedAt??''));if(label&&Number.isFinite(value)&&/^\d{4}-\d{2}-\d{2}$/.test(date)){metrics.push(kMetric(group.toLowerCase()+':'+metrics.length,group,label,value,value,url));dates.push(date)}if(metrics.length===8)break}if(!metrics.length||new Set(dates).size!==1)throw new Error('KOREA_'+group+'_INCOMPLETE');recordKoreaDate(audit,'naver:'+group.toLowerCase(),'localTradedAt',String(rows[0]?.localTradedAt??''));return {date:dates[0]!,metrics}}
 /**
  * MOT-066: the old upjong endpoint has answered 404 since 2026-11-06, so articles lost the sector section. The
  * replacement (m.stock.naver.com industry list, VERIFIED 12/5) carries no per-row date, so the rows are dated by the
  * KOSPI basic quote fetched alongside, and only when that quote says the market is CLOSE. Otherwise the sector rows
  * are not attributed to any session and the article keeps going without them (same as a failed source).
  */
 /**
  * Luin BLOCKING on bf1b9a5 (12/9): the KOSPI quote alone does not date the industry list. The list carries its own
  * marketStatus, and each group's member rows carry localTradedAt (diag 86b5bfc, 12/9 15:31 KST: list OPEN, rows
  * stamped 15:31). The list counts only when it says CLOSE and the leading group's rows were last traded in the KRX
  * closing minute of the KOSPI session; otherwise the sector rows are dropped and the source is marked FAILED.
  */
 private async koreaSectorSession(list:{marketStatus?:string},rows:Array<Record<string,unknown>>,date:string,at:string,audit:InternalSourceAuditEntry[]){
  if(list.marketStatus!=='CLOSE')throw new Error('KOREA_SECTOR_LIST_NOT_CLOSED');
  const no=Number(rows[0]?.no);if(!Number.isInteger(no)||no<=0)throw new Error('KOREA_SECTOR_INCOMPLETE');
  const detail=JSON.parse(await this.text(`https://m.stock.naver.com/api/stocks/industry/${no}?page=1&pageSize=5`,'KOREA_MARKET','naver:sector:rows',at,audit)) as {stocks?:Array<{localTradedAt?:string}>},stamps=(detail.stocks??[]).map(item=>String(item.localTradedAt??''));
  // Review BLOCKER 12/9: a stamp after 15:30 is an NXT after-market print (diag 45994c6: 17:03 stamps, rate moved after the
  // close), so only rows last traded in the KRX closing minute (15:30:00-15:30:59 KST) are KRX-only. Any later print rejects.
  const krxCloseMinute=(value:string)=>{const instant=Date.parse(value);if(!Number.isFinite(instant))return false;const kst=new Date(instant+9*3600000);return kst.getUTCHours()===15&&kst.getUTCMinutes()===30};
  const latest=[...stamps].sort().at(-1);recordKoreaDate(audit,'naver:sector:rows','stocks[].localTradedAt',latest);
  const afterClose=(value:string)=>{const instant=Date.parse(value);if(!Number.isFinite(instant))return false;const kst=new Date(instant+9*3600000);return kst.getUTCHours()*60+kst.getUTCMinutes()>15*60+30};
  if(!stamps.length||stamps.some(value=>koreaReferenceDate(value)!==date||!krxCloseMinute(value)&&!afterClose(value)))throw new Error('KOREA_SECTOR_ROWS_SESSION_MISMATCH');
  // Same session, but last traded after the KRX close (NXT after-market): the designed exclusion, not a source fault.
  if(stamps.some(value=>!krxCloseMinute(value)))throw new Error('KOREA_SECTOR_ROWS_AFTER_CLOSE');
 }
 private async koreaSectors(url:string,at:string,audit:InternalSourceAuditEntry[]){const raw=await this.text(url,'KOREA_MARKET','naver:sector',at,audit),data=JSON.parse(raw) as unknown,rows:Array<Record<string,unknown>>=Array.isArray(data)?data as Array<Record<string,unknown>>:((data as {groups?:Array<Record<string,unknown>>}).groups??[]),metrics:KoreaMarketNewsletterMetric[]=[];let stamp='';if(Array.isArray(data)){stamp=String(rows[0]?.thistime??'')}else{const clock=JSON.parse(await this.text(NAVER.sectorClock,'KOREA_MARKET','naver:sector:clock',at,audit)) as {marketStatus?:string;localTradedAt?:string};if(clock.marketStatus!=='CLOSE')throw new Error('KOREA_SECTOR_MARKET_NOT_CLOSED');stamp=String(clock.localTradedAt??'');recordKoreaDate(audit,'naver:sector:clock','localTradedAt',stamp)}const date=koreaReferenceDate(stamp);for(const row of rows){const label=String(row.name??''),value=Number(row.changeRate);if(label&&Number.isFinite(value))metrics.push(kMetric('sector:'+metrics.length,'SECTOR',label,value,value,url));if(metrics.length===8)break}if(!metrics.length||!/^\d{4}-\d{2}-\d{2}$/.test(date))throw new Error('KOREA_SECTOR_INCOMPLETE');recordKoreaDate(audit,'naver:sector',Array.isArray(data)?'thistime':'kospi.localTradedAt',stamp);if(!Array.isArray(data))try{await this.koreaSectorSession(data as {marketStatus?:string},rows,date,at,audit)}catch(error){const entry=[...audit].reverse().find(item=>item.sourceId==='naver:sector');if(entry){entry.status='FAILED';entry.error=message(error);entry.recordCount=0}throw error};return {date,metrics}}

}
/**
 * Evening close only: the dated events before the next Korean close, from the weekly run's calendar (next-schedule.ts).
 * The calendar page becomes a listed source, so it needs its own PASS audit row or the provenance gate holds the article
 * (review of #266). The row carries the weekly run's week and collection time; the source is supplementary context.
 */
export function attachNextSchedule(view:KoreaMarketDailyViewModel,audit:InternalSourceAuditEntry[],root:string,at:string,toIso:string):void {
 const schedule=loadNextSchedule(root,at,toIso);if(!schedule)return;
 view.nextSchedule=schedule.items;
 if(!view.sources.some(item=>item.url===FF_CALENDAR_PAGE))view.sources.push({...source('Forex Factory 경제 일정',FF_CALENDAR_PAGE,'Forex Factory'),role:'SUPPLEMENTARY'});
 audit.push({sourceId:'calendar:forexfactory:weekly',category:'KOREA_MARKET',url:FF_CALENDAR_PAGE,status:'PASS',recordCount:schedule.items.length,collectedAt:schedule.collectedAt??at,error:null,referenceDate:schedule.week,dateField:'weekly.evidence.collectedAt',detail:`data/weekly/${schedule.week}/evidence.json`});
}
/**
 * MO-55: the evening close says when the next weekday is a KRX holiday ('12월 25일(금)은 성탄절로 국내 증시가 휴장하며, 다음
 * 거래일은 12월 28일(월)이다.'). The KRX holiday page is listed with its own PASS audit row, as the calendar source above.
 */
export function attachHolidayNotice(view:KoreaMarketDailyViewModel,audit:InternalSourceAuditEntry[],at:string):void {
 const date=view.sessionDate??view.issueDate,notice=koreaHolidayNotice(date);if(!notice)return;
 view.nextSessionNotice=notice;
 if(!view.sources.some(item=>item.url===KRX_HOLIDAY_SOURCE.url))view.sources.push({...source(KRX_HOLIDAY_SOURCE.label,KRX_HOLIDAY_SOURCE.url,'한국거래소'),role:'SUPPLEMENTARY'});
 audit.push({sourceId:'calendar:krx:holidays',category:'KOREA_MARKET',url:KRX_HOLIDAY_SOURCE.url,status:'PASS',recordCount:1,collectedAt:at,error:null,referenceDate:nextSessionDate('KOREA',date),dateField:'market-calendar.KOREA_HOLIDAYS',detail:'src/operations/market-calendar.ts'});
}
/**
 * MO-73: the evening close states the KOSPI·KOSDAQ rise/fall tally right after the lead (market-breadth.ts), and on a
 * clear KOSPI disagreement with the index the title ends with it (benchmark 12/27). Only tallies dated to the session are
 * used; a failure is a NOT_USED row and the article and title are unchanged. Without a KOSPI tally nothing is printed.
 */
export async function attachMarketBreadthNotice(view:KoreaMarketDailyViewModel,audit:InternalSourceAuditEntry[],at:string,fetcher:typeof fetch):Promise<void> {
 const date=view.sessionDate??view.issueDate,markets:BreadthMarket[]=['KOSPI','KOSDAQ'];
 const results=await Promise.all(markets.map(market=>fetchMarketBreadth(date,fetcher,market)));
 markets.forEach((market,index)=>{const result=results[index]!;audit.push({sourceId:`naver:${market.toLowerCase()}:breadth`,category:'KOREA_MARKET',url:KOREA_BREADTH_SOURCES[market].url,status:result.status,recordCount:result.recordCount,collectedAt:at,error:result.error,referenceDate:date,dateField:'dealTrendInfo.bizdate',detail:'upDownStockInfo riseCount/fallCount/steadyCount'})});
 const kospi=results[0]!.breadth,kosdaq=results[1]!.breadth;
 if(!kospi)return;
 const direction=(re:RegExp)=>view.indexMetrics.find(metric=>re.test(metric.label))?.direction??null;
 const kospiDirection=direction(/KOSPI|코스피/i);
 view.marketBreadthNotice=marketBreadthSentence(kospi,kospiDirection,kosdaq,direction(/KOSDAQ|코스닥/i));
 view.title=breadthTitle(view.title,kospi,kospiDirection);
 for(const breadth of [kospi,kosdaq]){if(!breadth)continue;const src=KOREA_BREADTH_SOURCES[breadth.market];if(!view.sources.some(item=>item.url===src.url))view.sources.push({...source(src.label,src.url,'네이버페이 증권'),role:'SUPPLEMENTARY'})}
 }
 /**
 * MO-55: on a BOK 금통위 day the evening close states the decision read from ECOS (bok-base-rate.ts). The BOK base-rate
 * page is listed with its own PASS row; without the day's row (not yet published, no key, error) nothing is printed and
 * the row is NOT_USED, so an optional line can never hold the article.
 */
export async function attachPolicyRateNotice(view:KoreaMarketDailyViewModel,audit:InternalSourceAuditEntry[],at:string,fetcher:typeof fetch,environment:NodeJS.ProcessEnv,retry:{retries?:number}={}):Promise<void> {
 const date=view.sessionDate??view.issueDate,result=await fetchBokBaseRateDecision(date,fetcher,environment,retry);if(!result)return;
 audit.push({sourceId:'official:bok:base-rate',category:'KOREA_MARKET',url:BOK_BASE_RATE_SOURCE.url,status:result.status,recordCount:result.recordCount,collectedAt:at,error:result.error,referenceDate:date,dateField:'ecos.722Y001.D.0101000.TIME',detail:'ECOS StatisticSearch 722Y001/D/0101000'});
 if(!result.decision)return;
 view.policyRateNotice=bokRateDecisionSentence(result.decision);
 if(!view.sources.some(item=>item.url===BOK_BASE_RATE_SOURCE.url))view.sources.push({...source(BOK_BASE_RATE_SOURCE.label,BOK_BASE_RATE_SOURCE.url,'한국은행'),role:'SUPPLEMENTARY'});
}
/**
 * MO-55: on a BLS jobs-report day (ET session date) the U.S. close states the payroll change and the unemployment rate
 * read from the BLS API (bls-employment.ts). Without the release month (not published, limit, error) nothing is printed
 * and the row is NOT_USED, so an optional line can never hold the article.
 */
export async function attachEmploymentNotice(view:USMarketDailyViewModel,sessionDate:string,audit:InternalSourceAuditEntry[],at:string,fetcher:typeof fetch,environment:NodeJS.ProcessEnv,retry:{retries?:number}={}):Promise<void> {
 const result=await fetchBlsEmployment(sessionDate,fetcher,environment,retry);if(!result)return;
 audit.push({sourceId:'official:bls:empsit',category:'US_MARKET',url:BLS_EMPSIT_SOURCE.url,status:result.status,recordCount:result.recordCount,collectedAt:at,error:result.error,referenceDate:sessionDate.slice(0,10),dateField:'bls.CES0000000001/LNS14000000.year+period',detail:'BLS Public Data API CES0000000001·LNS14000000'});
 if(!result.report)return;
 view.employmentNotice=blsEmploymentSentence(result.report);
 if(!view.sources.some(item=>item.url===BLS_EMPSIT_SOURCE.url))view.sources.push({...source(BLS_EMPSIT_SOURCE.label,BLS_EMPSIT_SOURCE.url,'미국 노동통계국'),role:'SUPPLEMENTARY'});
}
function ready(view:AIIntelligenceDailyViewModel|USMarketDailyViewModel|KoreaMarketDailyViewModel,render:DailyMasterRenderResult,observedDate:string,audit:InternalSourceAuditEntry[],at:string,crossVerification:KoreaCrossVerificationArtifact|null=null):InternalBuildResult{const contentFingerprint=createHash('sha256').update(render.html).digest('hex'),unit:SplitPublicationUnit={publicationId:view.publicationId,category:view.category,observedDate,title:view.title,label:render.label,sourceCount:view.sources.length,itemCount:view.category==='AI_INTELLIGENCE'?view.issues.length:view.category==='US_MARKET'?view.marketHistory.series.length:view.indexMetrics.length+view.investorFlows.length+view.sectors.length+view.movers.length,readiness:'READY',readinessReasons:[],review:{state:'PENDING',reviewer:null,reviewedAt:null,history:[]},publicationState:'PREVIEW_READY',draftPostId:null,publicPostUrl:null,duplicateCount:0,contentFingerprint,render,viewModel:view};return {payload:{schemaVersion:'1.0',session:{state:'COMPLETED',observedDate,completedAt:at},unit},audit,crossVerification,state:'LIVE_READY',reason:null}}
function hold(audit:InternalSourceAuditEntry[],error:unknown,crossVerification:KoreaCrossVerificationArtifact|null=null):InternalBuildResult{return {payload:null,audit,crossVerification,state:'HOLD',reason:message(error)}}
function skip(audit:InternalSourceAuditEntry[],error:unknown):InternalBuildResult{return {payload:null,audit,crossVerification:null,state:'SKIP',reason:message(error)}}
function source(label:string,url:string,publisher:string):NewsletterSourceLink{return {label,url,publisher}}
function dedupe<T extends {url:string}>(items:T[]):T[]{return [...new Map(items.map(item=>[canonical(item.url),item])).values()]}
function fredUrl(id:string,months:number){const start=new Date(Date.now()-months*31*86400000).toISOString().slice(0,10);return `${FRED}?id=${encodeURIComponent(id)}&cosd=${start}`}
/** Cboe's daily history file: DATE,OPEN,HIGH,LOW,CLOSE with MM/DD/YYYY dates. Anything else yields no points. */
export function parseCboeVixCsv(csv:string,url:string):Point[]{
  const lines=csv.replace(/^\uFEFF/,'').trim().split(/\r?\n/);
  if(lines[0]?.replace(/\s/g,'').toUpperCase()!=='DATE,OPEN,HIGH,LOW,CLOSE')return [];
  return lines.slice(1).flatMap(line=>{const fields=line.split(','),date=fields[0]?.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/),value=Number(fields[4]);
    return date&&Number.isFinite(value)&&value>0?[{date:`${date[3]}-${date[1]}-${date[2]}`,value,sourceId:'CBOE:VIX',sourceUrl:url}]:[]}).sort((a,b)=>a.date.localeCompare(b.date));
}
export function parseFredCsv(csv:string,id:string,url:string):Point[]{const lines=csv.replace(/^\uFEFF/,'').trim().split(/\r?\n/).filter(Boolean);if(lines.length<2)return [];const header=parseCsvRow(lines[0]!),dateIndex=header.findIndex(value=>/^(?:observation_date|date)$/i.test(value.trim())),valueIndex=header.findIndex(value=>value.trim().toUpperCase()===id.toUpperCase());if(dateIndex<0||valueIndex<0)return [];const points:Point[]=[];for(const line of lines.slice(1)){const fields=parseCsvRow(line),date=fields[dateIndex]?.trim()??'',raw=fields[valueIndex]?.trim().replaceAll(',','')??'';if(!raw||raw==='.')continue;const value=Number(raw);if(/^\d{4}-\d{2}-\d{2}$/.test(date)&&Number.isFinite(value))points.push({date,value,sourceId:'FRED:'+id,sourceUrl:url})}return points}
function parseCsvRow(row:string):string[]{const fields:string[]=[];let current='',quoted=false;const push=()=>{fields.push(current);current=''};for(let index=0;index<row.length;index++){const char=row[index]!;if(char==='"'){if(quoted&&row[index+1]==='"'){current+='"';index++}else quoted=!quoted;continue}if(char===','&&!quoted){push();continue}current+=char}push();return fields}
// Clark M10 12/19: a 24-hour symbol (DX-Y.NYB) reopens at 20:00 ET; from then Yahoo's last daily bar is the expected
// session's bar stamped "now" (next UTC day) and carrying a live price, so a late re-run correctly refuses it. That is not
// a source fault: when the last bar's New York date is the expected session, the audit says NOT_USED instead of FAILED.
export function yahooLastBarStamp(body:unknown):{iso:string;utcDate:string;etDate:string}|null{const result=(body as {chart?:{result?:Array<{timestamp?:number[];indicators?:{quote?:Array<{close?:Array<number|null>}>}}>}}).chart?.result?.[0],timestamps=result?.timestamp??[],closes=result?.indicators?.quote?.[0]?.close??[];for(let index=timestamps.length-1;index>=0;index--){const timestamp=timestamps[index],value=closes[index];if(typeof timestamp!=='number'||typeof value!=='number'||!Number.isFinite(value))continue;const at=new Date(timestamp*1000);return {iso:at.toISOString(),utcDate:at.toISOString().slice(0,10),etDate:new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(at)}}return null}
export function parseYahooUsChart(body:unknown,symbol:string,url:string):Point[]{const chart=(body as {chart?:{result?:Array<{timestamp?:number[];indicators?:{quote?:Array<{close?:Array<number|null>}>}}>}}).chart,result=chart?.result?.[0],timestamps=result?.timestamp??[],closes=result?.indicators?.quote?.[0]?.close??[],points:Point[]=[];for(let index=0;index<timestamps.length;index++){const timestamp=timestamps[index],value=closes[index];if(typeof timestamp!=='number'||typeof value!=='number'||!Number.isFinite(value))continue;const date=new Date(timestamp*1000).toISOString().slice(0,10);if(/^\d{4}-\d{2}-\d{2}$/.test(date))points.push({date,value,sourceId:'YAHOO:'+symbol,sourceUrl:url})}return points.sort((a,b)=>a.date.localeCompare(b.date))}
export function parseTreasuryTenYearXml(xml:string,url:string):Point[]{const entries=[...xml.matchAll(/<entry\b[\s\S]*?<\/entry>/gi)],points:Point[]=[];for(const match of entries){const block=match[0],dateRaw=block.match(/<d:NEW_DATE[^>]*>([^<]+)<\/d:NEW_DATE>/i)?.[1]?.trim()??'',valueRaw=block.match(/<d:BC_10YEAR[^>]*>([^<]+)<\/d:BC_10YEAR>/i)?.[1]?.trim()??'',date=dateRaw.slice(0,10),value=Number(valueRaw);if(/^\d{4}-\d{2}-\d{2}$/.test(date)&&Number.isFinite(value))points.push({date,value,sourceId:'TREASURY:10Y',sourceUrl:url})}return points.sort((a,b)=>a.date.localeCompare(b.date))}
const DAUM_US_SYMBOL:Record<string,string>={'^GSPC':'US.SP500','^IXIC':'US.COMP','^DJI':'US.DJI'};
/** Source line for an optional U.S. series, credited to the provider that actually served it (Yahoo fallback ≠ Twelve Data). */
export function usProviderSource(name:string,url:string){const provider=usProvider(url);return source(provider.label+' '+name,url,provider.publisher)}
export function usProvider(url:string){if(url.includes('cdn.cboe.com'))return {label:'Cboe',publisher:'Cboe Global Markets'};if(url.includes('finance.daum.net'))return {label:'Daum Finance',publisher:'Daum Finance'};if(url.includes('query1.finance.yahoo.com')||url.includes('query2.finance.yahoo.com'))return {label:'Yahoo Finance',publisher:'Yahoo Finance'};if(url.includes('home.treasury.gov'))return {label:'U.S. Treasury',publisher:'U.S. Department of the Treasury'};if(url.includes('twelvedata.com'))return {label:'Twelve Data',publisher:'Twelve Data'};return {label:'FRED',publisher:'Federal Reserve Bank of St. Louis'}}
function recentObservation(observed:string,sessionDate:string){const days=(Date.parse(sessionDate+'T00:00:00Z')-Date.parse(observed+'T00:00:00Z'))/86400000;return days>=0&&days<=4}
export function buildUSEditorialTitleCandidates(history:USMarketDailyViewModel['marketHistory'],metrics:NewsletterMarketMetric[]):string[]{
 const core=history.series.filter(item=>['sp500','nasdaq','dow-jones'].includes(item.key)&&Number.isFinite(item.latestChangePct));
 if(core.length<3)throw new Error('US_EDITORIAL_TITLE_INPUT_INSUFFICIENT');
 const largest=[...core].sort((a,b)=>Math.abs(b.latestChangePct)-Math.abs(a.latestChangePct))[0]!,name=koreanUsIndexName(largest.key),move=movePhrase(largest.latestChangePct),up=core.filter(item=>item.latestChangePct>0).length,down=core.filter(item=>item.latestChangePct<0).length,breadth=up===core.length?'동반 상승':down===core.length?'동반 하락':'혼조',tenYear=metrics.find(item=>item.label.includes('미국 10년물')&&!item.label.includes('기준'));
 if(!tenYear)return [`${name} ${move}, 미국 3대 지수 ${breadth}`,`미국 3대 지수 ${breadth}, ${josa(name,'이','가')} ${move}`];
 const rateMove=tenYear.direction==='UP'?'상승':tenYear.direction==='DOWN'?'하락':'보합';
 return [`${name} ${move}, 미국 10년물 금리 ${rateMove} 속 3대 지수 ${breadth}`,`미국 3대 지수 ${breadth}, ${josa(name,'이','가')} ${move}`,`${josa(name,'이','가')} ${move}, 10년물 금리는 ${rateMove}`];
}
export function koreanUsIndexName(key:string):string{return key==='sp500'?'S&P 500':key==='nasdaq'?'나스닥':key==='dow-jones'?'다우존스':key==='russell-2000'?'러셀 2000':key}
export function movePhrase(changePct:number):string{if(!Number.isFinite(changePct)||Math.abs(changePct)<0.005)return '보합';return `${Math.abs(changePct).toFixed(2)}% ${changePct>0?'상승':'하락'}`}
export function buildKoreaEditorialTitle(kospiChange:number,kosdaqChange:number,closeEdition:boolean):string{
 const kospi=movePhrase(kospiChange),kosdaq=movePhrase(kosdaqChange),diverged=Math.sign(Math.round(kospiChange*100))!==Math.sign(Math.round(kosdaqChange*100));
 const pair=diverged?`코스피 ${kospi}, 코스닥은 ${kosdaq}`:`코스피 ${kospi}·코스닥 ${kosdaq}`;
 return closeEdition?`${josa(pair,'으로','로')} 마감한 국내증시`:`${pair}, 전일 국내증시와 오늘의 확인사항`;
}
function rss(xml:string){const entries=[...xml.matchAll(/<(?:item|entry)\b[\s\S]*?<\/(?:item|entry)>/gi)],read=(block:string,names:string[])=>{for(const name of names){const match=block.match(new RegExp(`<${name}[^>]*>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?<\\/${name}>`,'i'));if(match)return clean(match[1]!)}return ''};return entries.map(match=>{const block=match[0],href=block.match(/<link[^>]*href=["']([^"']+)/i)?.[1]??read(block,['link']);return {title:read(block,['title']),link:href,publishedAt:read(block,['pubDate','published','updated']),summary:read(block,['description','summary','content'])}}).filter(item=>item.title&&/^https?:\/\//.test(item.link))}
function kMetric(factId:string,group:KoreaMarketNewsletterMetric['group'],label:string,value:number,change:number,url:string):KoreaMarketNewsletterMetric{return {factId,group,label,displayValue:group==='INDEX'||group==='FX'?format(value):(change>=0?'+':'')+format(value)+(group==='FLOW'?'억원':''),direction:direction(change),source:{label:'네이버금융',url}}}
function kstDate(value:string){const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(value)),get=(type:string)=>parts.find(part=>part.type===type)?.value??'';return `${get('year')}-${get('month')}-${get('day')}`}
function metricMagnitude(metric:KoreaMarketNewsletterMetric){const parsed=Number(metric.displayValue.replace(/[^0-9.-]/g,''));return Number.isFinite(parsed)?Math.abs(parsed):0}
function percent(value:number,previous:number){const change=(value-previous)/previous*100;return `${change>=0?'+':''}${change.toFixed(2)}%`}
function direction(value:number):'UP'|'DOWN'|'FLAT'{return value>0?'UP':value<0?'DOWN':'FLAT'}
/** Yield moves are reported in absolute basis points, never as a relative percent of the yield. */
function basisPoints(latest:number,previous:number){const bp=Math.round((latest-previous)*100);return `${bp>0?'+':''}${bp}bp`}
/** The same event type yields the same rule-based analysis; print it once per article instead of repeating it. */
function repeatedAnalysis(items:ReadonlyArray<{eventType?:string;interpretation:string}>,index:number){const current=items[index]!;if(!current.eventType)return false;const head=(value:string)=>value.split('. ')[0];return items.slice(0,index).some(item=>item.eventType===current.eventType&&head(item.interpretation)===head(current.interpretation))}
function format(value:number){return new Intl.NumberFormat('en-US',{maximumFractionDigits:2}).format(value)}
function clean(value:string){return value.replace(/<!\[CDATA\[|\]\]>/g,'').replace(/&lt;/gi,'<').replace(/&gt;/gi,'>').replace(/&#(x[0-9a-f]+|[0-9]+);/gi,(entity,digits:string)=>{const code=digits[0]!.toLowerCase()==='x'?parseInt(digits.slice(1),16):Number(digits);return code>0&&code<=0x10ffff?String.fromCodePoint(code):entity}).replace(/<[^>]+>/g,' ').replace(/&nbsp;|&#160;/gi,' ').replace(/&amp;/gi,'&').replace(/&quot;/gi,'"').replace(/\s+/g,' ').trim()}
/**
 * Meta descriptions in either attribute order, quoted or not. DeepMind writes
 * '<meta content="Learn how …" name=description>', which the name-first pattern missed (Luin DISAGREE 2026-12-02).
 */
export function metaDescriptions(html:string):string[] {
  const out:string[]=[];
  for(const tag of html.match(/<meta\b[^>]*>/gi)??[]){
    if(!/\b(?:name|property)\s*=\s*["']?(?:description|og:description)["']?(?=[\s>\/])/i.test(tag))continue;
    const content=tag.match(/\bcontent\s*=\s*"([^"]*)"/i)?.[1]??tag.match(/\bcontent\s*=\s*'([^']*)'/i)?.[1];
    if(content)out.push(clean(content));
  }
  return [...new Set(out)];
}
export function extractPageEvidence(html:string):string {const descriptions=metaDescriptions(html),paragraphs=[...html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map(match=>clean(match[1]!)).filter(value=>value.length>=60);return [...descriptions,...paragraphs].find(value=>value.length>=80)?.slice(0,700)??''}
function koreanCompany(value:string):string {return ({OpenAI:'오픈AI','Google AI':'구글',NVIDIA:'엔비디아',Microsoft:'마이크로소프트','Mistral AI':'미스트랄',Cloudflare:'클라우드플레어',Salesforce:'세일즈포스'} as Record<string,string>)[value]??value}
function canonical(value:string){try{const url=new URL(value);url.hash='';for(const key of [...url.searchParams.keys()])if(/^utm_/i.test(key))url.searchParams.delete(key);return url.toString()}catch{return value.trim().toLowerCase()}}
function message(error:unknown){return error instanceof Error?error.message:String(error)}

// Offset timestamps represent instants; compact provider dates already use the Korean session calendar.
export function koreaReferenceDate(value:string|undefined):string {
 const raw=value??'';
 if(/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:?\d{2})$/.test(raw)){
  const instant=Date.parse(raw);return Number.isFinite(instant)?new Date(instant+9*3600000).toISOString().slice(0,10):'';
 }
 if(/^\d{8}(?:\d{6})?$/.test(raw))return raw.slice(0,8).replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3');
 return /^\d{4}-\d{2}-\d{2}(?:T|$)/.test(raw)?raw.slice(0,10):'';
}
function recordKoreaDate(audit:InternalSourceAuditEntry[],sourceId:string,dateField:string,sourceTimestamp:string|undefined):string {
 const observedDate=koreaReferenceDate(sourceTimestamp),entry=[...audit].reverse().find(item=>item.sourceId===sourceId);
 if(entry){entry.dateField=dateField;entry.sourceTimestamp=sourceTimestamp??'';entry.observedDate=observedDate;}
 return observedDate;
}

// AI_MAX_PAGE_FETCHES is the normal budget. 12/14 (Monday HOLD, 3 of the last 5 Mondays): 16 candidates passed the
// screen but only 10 pages were fetched, 7 of them rejected (date mismatch, off-domain, outside window), so 6 kept
// candidates were never read. When fewer than two publishers have produced an event, fetching continues up to the cap.
const AI_WINDOW_MS=96*3600000,AI_MAX_PAGE_FETCHES=12,AI_MAX_PAGE_FETCHES_CAP=20,AI_MAX_ISSUES=3;
const AI_TYPE_WEIGHT:Record<AIEventType,number>={infrastructure:3,launch:3,partnership:3,manufacturing:2,investment:3,adoption:2,policy:2,security:2,education:1,research:1};
type SelectableAIEvent={topicId:string;publisher:string;publishedAt:string;basis:AIEvidenceBasis;eventType:AIEventType;richness?:number};
/** Lead must rest on full first-party text; RSS-summary items may only support. One item per publisher first, then fill. */
// MOT (12/10 AI HOLD): a 3-day-old AWS regional-availability post outranked a same-day Google post on type weight alone
// (launch 3 vs adoption 2, freshness worth at most 1), so the daily AI article led with news two editions old.
const AI_FRESH_LEAD_MS=36*3600000;
export function selectAIEvents<T extends SelectableAIEvent>(events:T[],now:number=Date.now()):T[] {
 const score=(event:T)=>(event.basis==='OFFICIAL_PAGE'?4:0)+AI_TYPE_WEIGHT[event.eventType]+(event.richness??0)+Math.max(0,1-(now-Date.parse(event.publishedAt))/AI_WINDOW_MS);
 const ranked=[...events].sort((a,b)=>score(b)-score(a)),fresh=(event:T)=>now-Date.parse(event.publishedAt)<=AI_FRESH_LEAD_MS;
 // The lead is the best first-party page from the last 36 hours when there is one; older pages lead only when none is fresh.
 const lead=ranked.find(event=>event.basis==='OFFICIAL_PAGE'&&fresh(event))??ranked.find(event=>event.basis==='OFFICIAL_PAGE');
 if(!lead)return [];
 const chosen=[lead];
 for(const event of ranked)if(chosen.length<AI_MAX_ISSUES&&!chosen.includes(event)&&!chosen.some(item=>item.publisher===event.publisher))chosen.push(event);
 for(const event of ranked)if(chosen.length<AI_MAX_ISSUES&&!chosen.includes(event))chosen.push(event);
 return chosen;
}
/**
 * Source links already covered by a PUBLISHED AI operation. Read from the immutable publish ledger
 * (sourceUrls recorded at publication); a legacy entry without them falls back to the persisted live unit
 * only when that unit is provably the published one (content fingerprint equals the ledger fingerprint).
 */
async function previouslyPublishedAILinks(operationsRoot:string):Promise<Set<string>> {
 const links=new Set<string>();let dates:string[]=[];
 try{dates=(await readdir(operationsRoot)).filter(name=>/^\d{4}-\d{2}-\d{2}$/.test(name))}catch{return links}
 for(const date of dates){
  const root=join(operationsRoot,date,'ai');let ledger='';try{ledger=await readFile(join(root,'publish-ledger.jsonl'),'utf8')}catch{continue}
  const published=ledger.split(/\r?\n/).filter(Boolean).map(line=>{try{return JSON.parse(line) as {event?:string;fingerprint?:string;sourceUrls?:unknown}}catch{return null}}).filter((entry):entry is {event?:string;fingerprint?:string;sourceUrls?:unknown}=>Boolean(entry&&entry.event==='PUBLISHED'));
  for(const entry of published){
   if(Array.isArray(entry.sourceUrls)){for(const url of entry.sourceUrls)if(typeof url==='string')links.add(canonical(url));continue}
   try{const unit=JSON.parse(await readFile(join(root,'live-unit.json'),'utf8')) as {contentFingerprint?:unknown;viewModel?:{sources?:Array<{url?:unknown}>}};if(typeof unit.contentFingerprint==='string'&&'sha256:'+unit.contentFingerprint===entry.fingerprint)for(const source of unit.viewModel?.sources??[])if(typeof source.url==='string')links.add(canonical(source.url))}catch{}
  }
 }
 return links;
}
/**
 * Audit rows for a preferred official adapter that was replaced by the secondary one. A SKIPPED row is a failure of the
 * preferred source, except KRX's same-day 'not yet published' answer: KRX posts daily index data T+1, so a 17:10 KST
 * request for today's rows says nothing about KRX health and is left out rather than counted as a failed source
 * (Clark M10 12/9; review BLOCKER on 63f7857: the adapter's SKIPPED was turned back into FAILED here).
 */
// M10 (12/10): after #189 the evening run never has a KRX-only sector list (Naver keeps the list OPEN and stamps rows
// with NXT prints until 20:00). These designed exclusions keep their own codes so a source-health check can tell them
// from a real source fault (HTTP, parse, stale or intraday rows -> KOREA_SECTOR_ROWS_SESSION_MISMATCH and others).
export const KOREA_SECTOR_BY_DESIGN:ReadonlySet<string>=new Set(['KOREA_SECTOR_LIST_NOT_CLOSED','KOREA_SECTOR_ROWS_AFTER_CLOSE']);
export function fallbackOfficialAudit(items:Array<{sourceId:string;url:string;status:string;recordCount:number;error:string|null}>,at:string,observedDate:string):InternalSourceAuditEntry[]{
 return items.filter(item=>!(item.status==='SKIPPED'&&item.error==='KRX_T_PLUS_ONE_NOT_YET_PUBLISHED')).map(item=>({sourceId:item.sourceId,category:'KOREA_MARKET' as const,url:item.url,status:item.status==='PASS'?'PASS' as const:'FAILED' as const,recordCount:item.recordCount,collectedAt:at,error:item.error,referenceDate:observedDate}));
}
