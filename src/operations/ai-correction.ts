/**
 * Owner-requested correction of an already published AI article (12/10 AI, 루치오 12/12): apply the rules added after
 * publication (#209 body-only partnership, #210 regional availability) to the STORED view model, so that the same post
 * can be republished in place without collecting again. Only what the stored facts prove is changed:
 *  - a "X, Y와의 AI 협력" item whose partner is named only in the body (the English title quoted in the first fact names
 *    no other company or place) becomes "X, <product> 관련 소식" when the facts or the title name a product, otherwise it
 *    is removed;
 *  - a "X, Y 공개" item whose only facts are "Y는 이제 이용할 수 있다" and whose title is a regional rollout without an
 *    announcement verb becomes "X, Y 이용 확대".
 * Everything built from the items (title, lead, bullets, connections, watch list, sources) is rebuilt from what remains.
 */
import type {AIIntelligenceDailyViewModel} from '../intelligence/daily-masters.js';
import {aiHeadline,aiLeadSubject} from './ai-editorial-synthesis.js';
import {availabilityAnalysis,blockedPartnerText,josa,launchAnalysis,officeOpeningPlace,officeOpeningText,partnerNotInTitle,titleNamedProduct,titlePartner,titleProduct} from './ai-generic-synthesis.js';
import {hasAnnounceVerb,isRegionalRollout,rolloutPlace} from './ai-announcement.js';

export interface AICorrectionChange {kind:'REMOVED_BODY_ONLY_PARTNERSHIP'|'RENAMED_BODY_ONLY_PARTNERSHIP'|'RENAMED_REGIONAL_AVAILABILITY'|'RENAMED_TITLE_PRODUCT'|'RENAMED_TITLE_PARTNER'|'RENAMED_OFFICE_OPENING'|'NEUTRAL_BODY_PRODUCT_ANALYSIS';before:string;after:string|null;evidence:string}
export interface AICorrectionResult {view:AIIntelligenceDailyViewModel;changes:AICorrectionChange[];titleBefore:string;titleAfter:string}

const englishTitle=(fact:string|undefined)=>fact?.match(/「(.+?)」/)?.[1]??null;
const AVAILABLE=/ 이제 (?:정식으로 )?이용할 수 있다\.$/;
type Issue=AIIntelligenceDailyViewModel['issues'][number];
interface Item {issue:Issue;company:string;topic:string;eventType?:string|undefined;ref:string;watchIndex:number;announced?:boolean;analysis?:string;watch?:string}

function parse(issue:Issue,index:number):Item {
  const [company,...rest]=issue.headline.split(', '),body=rest.join(', ');
  const launch=/ 공개$/.test(body),partnership=/[와과]의 AI 협력$/.test(body);
  return {issue,company:company!,topic:launch?body.replace(/ 공개$/,''):body,eventType:launch?'launch':partnership?'partnership':undefined,ref:issue.evidenceRefs[0]??'',watchIndex:index};
}

/** Returns null when the stored article already follows the current rules. Throws when nothing would be left. */
export function correctAIView(input:AIIntelligenceDailyViewModel):AICorrectionResult|null {
  const view=structuredClone(input),changes:AICorrectionChange[]=[],kept:Item[]=[],dropped=new Set<string>();
  for(const [index,issue] of view.issues.entries()){
    const item=parse(issue,index),title=englishTitle(issue.whatHappened[0]),publisher=view.sources.find(source=>source.url===item.ref)?.publisher;
    const bodyOnly=item.eventType==='partnership'&&issue.whatHappened.some(fact=>/^원문 본문은 AI 협력 확대에 관한 내용을 다룬다\./.test(fact));
    if(bodyOnly&&title&&publisher&&partnerNotInTitle({title,publisher},{type:'partnership',fromTitle:false})){
      const product=issue.whatHappened.join(' ').match(/발표의 중심 제품·플랫폼은 (.+?)이다\./)?.[1]??titleProduct(title);
      if(!product){changes.push({kind:'REMOVED_BODY_ONLY_PARTNERSHIP',before:issue.headline,after:null,evidence:item.ref});dropped.add(item.ref);continue}
      const text=blockedPartnerText(product),headline=`${item.company}, ${product} 관련 소식`;
      changes.push({kind:'RENAMED_BODY_ONLY_PARTNERSHIP',before:issue.headline,after:headline,evidence:item.ref});
      item.issue={...issue,headline,whatHappened:[issue.whatHappened[0]!,`발표의 중심 제품·플랫폼은 ${product}이다.`],whyItMatters:issue.whyItMatters?text.interpretation:issue.whyItMatters};item.analysis=text.interpretation;
      item.topic=`${product} 관련 소식`;item.eventType=undefined;kept.push(item);continue;
    }
    // #239 (12/14 AI article): 'Our work with the Farm Bureau to support U.S. farmers' was titled with the generic
    // 'AI 협력 확대'. When the title says it is a partnership and names the partner (and no product), the partner is named.
    const partner=item.topic==='AI 협력 확대'&&title&&publisher&&!titleProduct(title)?titlePartner(title,publisher):null;
    if(partner){
      const topic=`${josa(partner,'과','와')}의 AI 협력`,headline=`${item.company}, ${topic}`;
      changes.push({kind:'RENAMED_TITLE_PARTNER',before:issue.headline,after:headline,evidence:item.ref});
      item.issue={...issue,headline};item.topic=topic;item.eventType='partnership';kept.push(item);continue;
    }
    // 12/25 AI article (MOT-115): 'Opening an OpenAI Office in Canada' was titled with the generic 'AI 협력 확대'. A title
    // that opens an office in a named place is renamed to that office opening, with its own fact, analysis and watch text.
    const office=item.topic==='AI 협력 확대'&&title&&!titleProduct(title)?officeOpeningPlace(title):null;
    if(office){
      const topic=`${office} 사무소 개설`,headline=`${item.company}, ${topic}`,text=officeOpeningText(office);
      const whatHappened=[issue.whatHappened[0]!,...issue.whatHappened.slice(1).map(fact=>fact.replace(/^(?:원문 본문은|발표 제목과 본문은) AI 협력 확대에 관한 내용을 다룬다\./,`발표 제목과 본문은 ${item.company}의 ${topic}을 다룬다.`))];
      changes.push({kind:'RENAMED_OFFICE_OPENING',before:issue.headline,after:headline,evidence:item.ref});
      item.issue={...issue,headline,whatHappened,whyItMatters:issue.whyItMatters?text.interpretation:issue.whyItMatters};
      item.topic=topic;item.eventType=undefined;item.analysis=text.interpretation;item.watch=text.watch;kept.push(item);continue;
    }
    const facts=issue.whatHappened.slice(1);
    if(item.eventType==='launch'&&title&&facts.length&&facts.every(fact=>AVAILABLE.test(fact))&&isRegionalRollout(title)&&!hasAnnounceVerb(title,[])){
      const headline=`${item.company}, ${item.topic} 이용 확대`;
      changes.push({kind:'RENAMED_REGIONAL_AVAILABILITY',before:issue.headline,after:headline,evidence:item.ref});
      const place=rolloutPlace(title);
      // The stored fact ('X는 이제 이용할 수 있다.') read like a general release; the place from the title is added (review 6dee069).
      // A platform phrase ('X는 Amazon Bedrock에서 이제 …') gives way to the place, so the sentence never has two '에서' (review ace6b35).
      const whatHappened=place?[issue.whatHappened[0]!,...facts.map(fact=>fact.replace(/(?<=[은는]) (?:[^ ]+(?: [^ ]+){0,3}에서 )?이제 (정식으로 )?이용할 수 있다\.$/,(_,ga)=>` 이제 ${place}에서도 ${ga??''}이용할 수 있다.`))]:issue.whatHappened;
      item.analysis=availabilityAnalysis(item.topic,place);item.issue={...issue,headline,whatHappened,whyItMatters:issue.whyItMatters?item.analysis:issue.whyItMatters};item.topic=`${item.topic} 이용 확대`;item.announced=true;kept.push(item);continue;
    }
    // #212 (12/11 AI article): a body product ('원문에서 언급된 제품·플랫폼은 Gemini 4') stood in for the product the
    // title names ('Introducing GPT‑6.3 Astra'). The title's product replaces it; without one, the analysis drops it.
    const mentioned=issue.whatHappened.join(' ').match(/원문에서 언급된 제품·플랫폼은 (.+?)이다\./)?.[1];
    // Only the generic launch topic carries the stored body product; a research or other '… 공개' item is left alone.
    if(item.eventType==='launch'&&item.topic==='신규 AI 제품·기능'&&title&&mentioned&&!title.replace(/[\u2010-\u2015\u2212]/g,'-').includes(mentioned)){
      const named=publisher?titleNamedProduct(title,publisher):null;
      const fix=(text:string)=>text.replace(`원문에서 언급된 제품·플랫폼은 ${mentioned}이다.`,named?`발표의 중심 제품·플랫폼은 ${named}이다.`:'').replace(/\s{2,}/g,' ').trim();
      const whatHappened=[issue.whatHappened[0]!,...issue.whatHappened.slice(1).map(fix).filter(Boolean)];
      if(named){
        item.analysis=launchAnalysis(named);
        const headline=`${item.company}, ${named} 공개`;
        changes.push({kind:'RENAMED_TITLE_PRODUCT',before:issue.headline,after:headline,evidence:item.ref});
        item.issue={...issue,headline,whatHappened,whyItMatters:issue.whyItMatters?item.analysis:issue.whyItMatters};item.topic=named;kept.push(item);continue;
      }
      // Without a title product only the analysis changes, and only when it actually named the body product.
      const namedInAnalysis=[issue.whyItMatters??'',...view.industryConnections.filter(entry=>(entry.evidenceRefs[0]??"")===item.ref).map(entry=>entry.explanation)].some(text=>text.includes(`${mentioned} 같은 제품`));
      if(!namedInAnalysis){kept.push(item);continue}
      item.analysis=launchAnalysis(null);
      changes.push({kind:'NEUTRAL_BODY_PRODUCT_ANALYSIS',before:issue.headline,after:issue.headline,evidence:item.ref});
      item.issue={...issue,whyItMatters:issue.whyItMatters?item.analysis:issue.whyItMatters};kept.push(item);continue;
    }
    kept.push(item);
  }
  if(!changes.length)return null;
  if(!kept.length)throw new Error('correction would leave no AI item; the article must be withdrawn by hand, not republished');
  const changed=new Map(kept.map(item=>[item.ref,item]));
  view.issues=kept.map(item=>item.issue);
  const first=kept[0]!,titleBefore=view.title;
  // The title is rebuilt only when it was about an item that changed; otherwise the published title stays.
  // As in decideAIEditorial: an item summarized from the announcement text is titled by its headline, others by aiHeadline.
  // Rebuilt on any change, so a title naming a removed second item cannot survive (review 6dee069).
  view.title=first.announced?first.issue.headline:aiHeadline({topicId:'',publisher:'',company:first.company,topic:first.topic,headline:first.issue.headline,facts:[],interpretation:'',watch:'',link:first.ref,publishedAt:'',...(first.eventType?{eventType:first.eventType}:{})});
  const tail=view.todayCore.summary.match(/공식 AI 채널 .+$/)?.[0]?.replace(/검증된 \d+건/,`검증된 ${kept.length}건`)??'';
  const others=kept.slice(1).map(item=>`${item.company}의 ${item.topic}`);
  view.todayCore={headline:first.issue.headline,bullets:kept.map(item=>item.issue.headline),
    summary:`${aiLeadSubject(first)} 오늘 AI 산업의 핵심이다.${others.length?` ${others.join(', ')} 발표도 함께 정리했다.`:''} 공식 원문에서 확인된 사실과 실제 도입·운영 성과에서 추가로 확인할 변수를 나눠 살펴본다.${tail?` ${tail}`:''}`};
  view.industryConnections=view.industryConnections.filter(entry=>!entry.evidenceRefs.some(ref=>dropped.has(ref))).map(entry=>{const item=changed.get(entry.evidenceRefs[0]??'');return item?.analysis?{...entry,explanation:item.analysis}:entry});
  // The watch list was built one entry per item in the same order (evidence-bound articles); otherwise it is generic.
  if(view.whatToWatch.length===input.issues.length)view.whatToWatch=kept.map(item=>({...view.whatToWatch[item.watchIndex]!,headline:`${item.company} ${item.topic}`,
    ...(item.eventType===undefined&&/관련 소식$/.test(item.topic)?{watchFor:blockedPartnerText(item.topic).watch}:{}),...(item.watch?{watchFor:item.watch}:{})}));
  view.sources=view.sources.filter(source=>!dropped.has(source.url));
  // The hero image carries the old title as text; summaries and daily reports read it from the unit (review 6dee069).
  if(view.title!==titleBefore)delete (view as {heroImage?:unknown}).heroImage;
  return {view,changes,titleBefore,titleAfter:view.title};
}
