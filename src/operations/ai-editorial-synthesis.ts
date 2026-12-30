import type {PreRenderSearchContext} from '../search/editorial-demand.js';
import {josa} from './ai-generic-synthesis.js';

export interface VerifiedAIEventInput {topicId:string;publisher:string;title:string;pageEvidence:string;link:string;publishedAt:string}
/** `announced`: the headline names what the official text announced (ai-announcement.ts), so it is used as the title. */
export interface KoreanAIEvent {topicId:string;publisher:string;company:string;topic:string;headline:string;facts:string[];interpretation:string;watch:string;link:string;publishedAt:string;evidenceBound?:boolean;announced?:{sources:string[]}}
export interface AIEditorialDecision {ordered:KoreanAIEvent[];title:string;lead:string;depthByTopic:Record<string,number>;searchEffects:Array<'TITLE'|'LEAD'|'ORDERING'|'DEPTH'>}

// The fixed sentences below were written for these publishers' posts. Other channels (resellers, gateways, vendors) use
// the same words about someone else's model or region, so their items go to the evidence-bound path only.
const TEMPLATE_PUBLISHERS=new Set(['OpenAI','Google AI','Google DeepMind','NVIDIA','Microsoft','Anthropic','Amazon AWS','Meta']);
export function synthesizeKoreanAIEvent(input:VerifiedAIEventInput):KoreanAIEvent|null {
  if(!TEMPLATE_PUBLISHERS.has(input.publisher))return null;
  const company=koreanCompany(input.publisher),source=`${input.title} ${input.pageEvidence}`,lower=source.toLowerCase(),facts:string[]=[];
  let topic:string|null=null;
  if(/cities?/.test(lower)&&/public services/.test(lower)&&/partners?/.test(lower)){topic='도시 운영에 적용되는 AI 에이전트';facts.push(`${josa(company,'은','는')} 공식 발표에서 유럽 지역의 소프트웨어·인프라·통합 파트너들이 도시 운영과 공공서비스 개선을 위한 AI 에이전트 응용 프로그램을 구축하고 있다고 밝혔다.`)}
  else if(/uk/.test(lower)&&/healthcare/.test(lower)&&/finance/.test(lower)&&/local government/.test(lower)&&/climate science/.test(lower)){topic='영국 산업·공공 영역의 AI 도입';facts.push(`${josa(company,'은','는')} 공식 발표에서 영국의 의료·금융·지방정부·기후과학 기관들이 AI를 실제 업무에 적용하고 있으며, 적용 범위가 민간 기업뿐 아니라 공공 영역과 과학 연구까지 이어지고 있다고 밝혔다.`)}
  else if(/gemini/.test(lower)&&/access/.test(lower)&&/frontier model/.test(lower)){const product=productName(source,/Gemini\s+[A-Za-z0-9.-]+(?:\s+[A-Za-z0-9.-]+)?/i,'Gemini');topic=`${product} 공개와 이용 확대`;facts.push(`${josa(company,'은','는')} 공식 발표에서 개발자·기업·과학자와 일반 사용자에게 ${product} 이용 기회를 제공하고, 이를 최신 프런티어 모델로 소개했다. 공개 범위에는 연구와 기업 활용이 함께 포함됐다.`)}
  else if(/rtx\s+spark/.test(lower)&&/applications?/.test(lower)&&/games?/.test(lower)&&/models?/.test(lower)){topic='RTX Spark 생태계 출시 준비';facts.push(`${josa(company,'은','는')} 공식 발표에서 RTX Spark 출시를 앞두고 관련 응용 프로그램·게임·모델 생태계의 준비 현황을 공개했으며, 출시 시점에 맞춘 소프트웨어와 콘텐츠 지원 범위를 함께 제시했다.`);if(/friday|oct\.?\s*16/.test(lower))facts.push('공식 원문은 출시 시점을 10월 16일로 제시했다.')}
  else if(/vera\s+rubin/.test(lower)&&/google\s+cloud|a5x/.test(lower)&&/infrastructure|instances?|general availability/.test(lower)){topic='구글 클라우드의 베라 루빈 AI 인프라 상용화';facts.push(`${josa(company,'은','는')} 공식 발표에서 Google Cloud A5X 인스턴스에 NVIDIA Vera Rubin NVL72 시스템을 적용한 차세대 AI 인프라의 일반 제공을 발표했다.`);if(/agentic|reinforcement learning/.test(lower))facts.push('공식 원문은 에이전트형 AI와 강화학습 워크로드를 주요 활용 대상으로 제시했다.')}
  if(!topic||!facts.length)return null;
  return {topicId:input.topicId,publisher:input.publisher,company,topic,headline:`${company}, ${topic}`,facts,interpretation:`이 발표의 산업적 의미는 기술 공개 자체보다 실제 고객 채택과 운영 성과로 이어지는지에 달려 있다.`,watch:'후속 제품 지표, 고객 채택 사례, 설비투자와 실적 자료를 확인할 필요가 있다.',link:input.link,publishedAt:input.publishedAt};
}

export function buildAIEditorialDecision(events:KoreanAIEvent[],search:PreRenderSearchContext):AIEditorialDecision {
  if(!events.length)throw new Error('AI_KOREAN_SYNTHESIS_UNAVAILABLE');
  const byId=new Map(events.map(event=>[event.topicId,event])),ordered=search.orderedTopicIds.map(id=>byId.get(id)).filter((event):event is KoreanAIEvent=>Boolean(event));for(const event of events)if(!ordered.some(item=>item.topicId===event.topicId))ordered.push(event);
  const major=ordered[0]!,selected=search.selectedSecondaryTopicId?byId.get(search.selectedSecondaryTopicId):undefined,effects:Array<'TITLE'|'LEAD'|'ORDERING'|'DEPTH'>=[];
  const original=events.map(item=>item.topicId).join('|');if(ordered.map(item=>item.topicId).join('|')!==original)effects.push('ORDERING');
  const second=selected&&selected.topicId!==major.topicId?selected:undefined;
  // Luin DISAGREE 2026-12-02: when the official text says what was announced, the title says it too ('엔비디아, … 발표…
  // Agile ONE SN 2027년 초 예정'), instead of a type label such as 'AI 컴퓨팅 인프라 확충'.
  // Owner 12/16 benchmark ("AI가 쓴 것처럼 작성하면 안 된다"): '…, 구글 움직임까지 읽기' was a fixed tail that said nothing
  // about the second item (12/16·12/17 titles). A two-item title now states both items the way a wire headline does.
  const title=major.announced?major.headline:(second?twoItemTitle(major,second):null)??aiHeadline(major);
  const lead=second?`${aiLeadSubject(major)} 오늘 AI 산업의 중심축이다. 여기에 ${second.company}의 ${josa(second.topic,'을','를')} 함께 보면 경쟁이 제품 발표를 넘어 실제 도입과 운영 성과로 이동하는 흐름이 선명해진다. 각 항목은 공식 원문에서 확인한 사실과 MOTUS 분석을 나눠 적었다.`:`${aiLeadSubject(major)} 오늘 AI 산업의 핵심이다.${ordered.length>1?` ${ordered.slice(1).map(item=>`${item.company}의 ${item.topic}`).join(', ')} 발표도 함께 정리했다.`:''} 공식 원문에서 확인된 사실과 실제 도입·운영 성과에서 추가로 확인할 변수를 나눠 살펴본다.`;
  const depthByTopic=Object.fromEntries(ordered.map((event,index)=>[event.topicId,index===0||event.topicId===search.selectedSecondaryTopicId?2:1]));
  if(selected){effects.push('TITLE','LEAD','DEPTH')}
  return {ordered,title,lead,depthByTopic,searchEffects:[...new Set(effects)]};
}

/** Null when both items read the same, or when the result would fail the publication gate's Korean-first title rule
 *  (editorial-quality.ts: Latin letters > 1.5 x Hangul) or run past 60 characters; the caller then uses the one-item title. */
export function twoItemTitle(major:{company:string;topic:string;headline:string},second:{company:string;topic:string}):string|null {
  const tail=second.topic;
  // '<product> 관련 소식' (#209) would read '앤트로픽은 Claude 관련 소식'; that pair keeps the one-item title.
  if(tail===major.topic||/ 관련 소식$/.test(tail))return null;
  const title=second.company===major.company?`${major.headline}…${tail}도`:`${major.headline}…${josa(second.company,'은','는')} ${tail}`;
  const korean=(title.match(/[가-힣]/g)??[]).length,latin=(title.match(/[A-Za-z]/g)??[]).length;
  return title.length>60||latin>korean*1.2?null:title;
}
function productName(value:string,pattern:RegExp,fallback:string){return value.match(pattern)?.[0]?.replace(/\s+/g,' ').trim()??fallback}
function koreanCompany(value:string):string {return ({OpenAI:'오픈AI','Google AI':'구글','Google DeepMind':'구글 딥마인드',NVIDIA:'엔비디아',Microsoft:'마이크로소프트',Anthropic:'앤트로픽','Amazon AWS':'아마존웹서비스(AWS)',Meta:'메타','Mistral AI':'미스트랄',Cloudflare:'클라우드플레어',Salesforce:'세일즈포스'} as Record<string,string>)[value]??value}


// The headline follows what kind of event it is, so a launch, a partnership and an infrastructure deal do not all read the same.
const HEADLINE_BY_TYPE:Record<string,(company:string,topic:string)=>string>={
  launch:(company,topic)=>selfBrandedTitle({company,topic},'실제 도입으로 이어질까')??`${josa(company,'이','가')} 공개한 ${topic}, 실제 도입으로 이어질까`,
  infrastructure:(company,topic)=>`${company}의 ${topic}, AI 인프라 경쟁의 다음 단계`,
  partnership:(company,topic)=>`${company}의 ${topic}, 협력이 바꿀 AI 시장 구도`,
  adoption:(company,topic)=>`${company}의 ${topic}, 현장 도입이 보여 준 AI 활용 방식`,
  investment:(company,topic)=>`${company}의 ${topic}, 투자 확대가 가리키는 방향`,
  research:(company,topic)=>`${company}의 ${topic}, 연구 성과가 제품으로 이어질 시점`,
  security:(company,topic)=>`${company}의 ${topic}, AI 보안 기준이 달라지는 지점`,
  policy:(company,topic)=>`${company}의 ${topic}, 정책 변화가 AI 산업에 미칠 영향`,
  education:(company,topic)=>`${company}의 ${topic}, AI 인재 양성 경쟁`,
};
// When the topic already names what the type clause says ('Vera 관련 AI 인프라' + 'AI 인프라 경쟁의 다음 단계'), the
// clause would repeat it; this wording keeps the same meaning without the repeat (11/7 simulation, #109 review).
const HEADLINE_IF_REPEATED:Record<string,{repeat:RegExp;build:(company:string,topic:string)=>string}>={
  infrastructure:{repeat:/AI 인프라/,build:(company,topic)=>`${company}의 ${topic}, 경쟁의 다음 단계`},
  partnership:{repeat:/협력/,build:(company,topic)=>`${company}의 ${topic}, AI 시장 구도를 바꿀까`},
  adoption:{repeat:/도입/,build:(company,topic)=>`${company}의 ${topic}, 현장이 보여 준 AI 활용 방식`},
  investment:{repeat:/투자/,build:(company,topic)=>`${company}의 ${topic}, 자금이 가리키는 방향`},
  research:{repeat:/연구/,build:(company,topic)=>`${company}의 ${topic}, 제품으로 이어질 시점`},
  security:{repeat:/AI 보안/,build:(company,topic)=>`${company}의 ${topic}, 기준이 달라지는 지점`},
  policy:{repeat:/정책/,build:(company,topic)=>`${company}의 ${topic}, AI 산업에 미칠 영향`},
  education:{repeat:/인재|교육/,build:(company,topic)=>`${company}의 ${topic}, 다음 경쟁 무대`},
};
/** '구글이 공개한 X가' — but wider availability of a model is not something the publisher released (#210). */
export function aiLeadSubject(event:{company:string;topic:string}):string {
  return / (?:이용 확대|관련 소식|사무소 개설)$/.test(event.topic)?`${event.company}의 ${josa(event.topic,'이','가')}`:selfBranded(event)?`${event.topic} 공개가`:`${josa(event.company,'이','가')} 공개한 ${josa(event.topic,'이','가')}`;
}
// 2026-12-22 AI title "오픈AI가 공개한 OpenAI Voyager, …": a product whose official name starts with the publisher's own brand
// already says who made it, so '<회사>가 공개한' repeats the company. The name is kept as written; only the subject is dropped.
const BRANDS:Record<string,RegExp>={'오픈AI':/^OpenAI\s/,'구글':/^Google\s/,'구글 딥마인드':/^(?:Google DeepMind|Google|DeepMind)\s/,'엔비디아':/^NVIDIA\s/i,'마이크로소프트':/^Microsoft\s/,'앤트로픽':/^Anthropic\s/,'아마존웹서비스(AWS)':/^(?:AWS|Amazon)\s/,'메타':/^Meta\s/,'미스트랄':/^Mistral\s/,'클라우드플레어':/^Cloudflare\s/,'세일즈포스':/^Salesforce\s/};
export function selfBranded(event:{company:string;topic:string}):boolean {return Boolean(BRANDS[event.company]?.test(event.topic))}
/** '<topic> 공개, <tail>' for a self-branded name, unless dropping the Korean subject leaves the title Latin-heavy (the
 *  publication gate rejects Latin > 1.5 x Hangul; 1.2 keeps a margin, as twoItemTitle does). */
function selfBrandedTitle(event:{company:string;topic:string},tail:string):string|null {
  if(!selfBranded(event))return null;
  const title=`${event.topic} 공개, ${tail}`,korean=(title.match(/[가-힣]/g)??[]).length,latin=(title.match(/[A-Za-z]/g)??[]).length;
  return latin>korean*1.2?null:title;
}
export function aiHeadline(input:KoreanAIEvent&{eventType?:string}):string {
  // A partnership blocked to "… 관련 소식" (partner only in the body, #209) must not get partnership wording in the title.
  const event=input.eventType==='partnership'&&!/협력/.test(input.topic)?{...input,eventType:undefined}:input;
  const repeated=event.eventType?HEADLINE_IF_REPEATED[event.eventType]:undefined;
  if(repeated&&repeated.repeat.test(event.topic))return repeated.build(event.company,event.topic);
  // Wider availability of someone else's model is not something the publisher "공개한" (12/11 AWS Claude Sonnet 5.5 case).
  // A body-only partnership reduced to '<product> 관련 소식' (#209): the post is about the product, nothing more is claimed.
  // 12/25: an office opening is neither a release ('공개한') nor a partnership; it asks whether local customers follow.
  if(/ 사무소 개설$/.test(event.topic))return `${event.company}의 ${event.topic}, 현지 고객 확보로 이어질까`;
  if(/ 관련 소식$/.test(event.topic))return `${event.company} ${event.topic.replace(/ 관련 소식$/,'')} 관련 발표, 실제 이용으로 이어질까`;
  if(event.eventType==='launch'&&/이용 확대$/.test(event.topic))return `${event.company}의 ${event.topic}, 실제 도입으로 이어질까`;
  const build=event.eventType?HEADLINE_BY_TYPE[event.eventType]:undefined;
  return build?build(event.company,event.topic):selfBrandedTitle(event,'실제 산업 변화로 이어질까')??`${josa(event.company,'이','가')} 공개한 ${event.topic}, 실제 산업 변화로 이어질까`;
}
