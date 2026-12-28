/**
 * What an official AI announcement actually announced (Luin DISAGREE 2026-12-02 on PR #152, BLOCKING 2).
 *
 * The 12/2 article filed NVIDIA's GTC Washington post under 'AI 컴퓨팅 인프라 확충' because the body's background
 * ($600 billion of U.S. infrastructure) carried the most infrastructure keywords; the news itself was robot open
 * models, a safety-certified robot chip and a research humanoid due in early 2027. This module reads, without an LLM:
 * - the announcement sentence ('… announced X, Y and Z') and the page description ('new skills, A and B, help …');
 * - named items with a small set of general statements: certified by, will arrive in, is an open model, is now
 *   available, built with.
 * English is rendered in Korean only through a fixed glossary; a phrase with any unknown word is not translated and
 * the item is named as written instead (fail closed). Every Korean sentence keeps the English source sentence.
 */
import {josa} from './ai-generic-synthesis.js';

export interface AnnouncedItem {name:string;facts:string[];open?:boolean;when?:string;partner?:string}
export interface AnnouncementSummary {
  /** Korean noun phrases of what was announced, in source order ('휴머노이드 로봇·내비게이션용 공개 모델'). */
  what:string[];
  items:AnnouncedItem[];
  /** What the tools are for ('과학자의 데이터셋 정리와 인용 검증'), from a 'help(s) <who> <do>' clause. */
  purpose:string|null;
  /** Headline without the company: '… 발표…Agile ONE SN 2027년 초 예정'. */
  headline:string;
  /** Korean fact sentences, announcement first. */
  facts:string[];
  watch:string|null;
  /** The English sentences the facts were read from (provenance). */
  sources:string[];
}

// Longest phrases first. Only words listed here are ever translated.
const GLOSSARY:Array<[string,string]>=[
  ['humanoid robots','휴머노이드 로봇'],['humanoid robot','휴머노이드 로봇'],['research humanoids','연구용 휴머노이드'],['research humanoid','연구용 휴머노이드'],
  ['robot chips','로봇 칩'],['robot chip','로봇 칩'],['open-source models','오픈소스 모델'],['open-source model','오픈소스 모델'],['open models','공개 모델'],['open model','공개 모델'],
  ['open weights','공개 가중치'],['physical ai','피지컬 AI'],['autonomous vehicles','자율주행차'],['literature skills','문헌 작업 기능'],['literature customizations','문헌 작업 기능'],
  ['coding agents','코딩 에이전트'],['coding agent','코딩 에이전트'],['ai agents','AI 에이전트'],['ai agent','AI 에이전트'],['language models','언어 모델'],['language model','언어 모델'],
  ['reasoning models','추론 모델'],['reasoning model','추론 모델'],['navigation models','내비게이션 모델'],['navigation model','내비게이션 모델'],
  ['safety-certified','안전 인증'],['open-source','오픈소스'],['agentic','에이전트형'],['multimodal','멀티모달'],['generative','생성형'],
  ['models','모델'],['model','모델'],['humanoids','휴머노이드'],['humanoid','휴머노이드'],['robots','로봇'],['robot','로봇'],['robotics','로봇'],['navigation','내비게이션'],
  ['chips','칩'],['chip','칩'],['agents','에이전트'],['agent','에이전트'],['skills','기능'],['skill','기능'],['tools','도구'],['tool','도구'],['features','기능'],['feature','기능'],
  ['datasets','데이터셋'],['dataset','데이터셋'],['citations','인용'],['citation','인용'],['vehicles','차량'],['vehicle','차량'],['simulation','시뮬레이션'],['factories','공장'],['factory','공장'],
  ['plugin','플러그인'],['platform','플랫폼'],['api','API'],['sdk','SDK'],['open','공개'],['research','연구용'],['small','소형'],['coding','코딩'],['reasoning','추론'],['speech','음성'],['video','영상'],['image','이미지'],['images','이미지'],
];
const GENERIC=new Set(['모델','도구','기능','에이전트','칩','로봇','플랫폼','데이터셋','차량','공장','이미지','영상','음성','연구용']);
const DROP=new Set(['a','an','the','new','its','our','their','two','three','several']);
// 'help(s) <who> <verb phrase>' purposes; the who-word becomes '…의'.
const WHO:Record<string,string>={scientists:'과학자',researchers:'연구자',developers:'개발자',enterprises:'기업',businesses:'기업',customers:'고객',users:'사용자',teams:'팀',engineers:'엔지니어',doctors:'의사',students:'학생'};
const DOING:Array<[RegExp,string]>=[
  [/^curate datasets?$/i,'데이터셋 정리'],[/^verify citations?$/i,'인용 검증'],[/^write code$/i,'코드 작성'],[/^build agents$/i,'에이전트 개발'],[/^train models$/i,'모델 학습'],
  [/^analy[sz]e data$/i,'데이터 분석'],[/^find papers$/i,'논문 검색'],[/^review code$/i,'코드 검토'],[/^automate workflows$/i,'업무 자동화'],[/^deploy models$/i,'모델 배포'],
];
const MONTH:Record<string,number>={january:1,february:2,march:3,april:4,may:5,june:6,july:7,august:8,september:9,october:10,november:11,december:12};
const BRAND=/^(?:NVIDIA|Google|Microsoft|Amazon|AWS|OpenAI|Meta|Anthropic|Apple|Intel|AMD|Qualcomm|Samsung|Mistral|Cloudflare|Salesforce)\s+/;
// A product name: capitalised or numeric tokens, at least one with a digit, an inner capital or two capitals in a row,
// or two or more tokens ('Agile ONE SN', 'IGX Thor', 'GR00T 2', 'Dataset Curator').
const DAY_OR_MONTH=/^(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|January|February|March|April|May|June|July|August|September|October|November|December)\b/;
const AVAILABLE_FACT=/ 이제 (?:정식으로 )?이용할 수 있다\.$/;
const NAME_SRC="(?:[A-Z][\\w\\u00C0-\\u017F+.-]*|\\d[\\w.]*)(?: (?:[A-Z][\\w\\u00C0-\\u017F+.-]*|\\d[\\w.]*)){0,3}";
const isName=(value:string)=>{const words=value.split(' ');return words.length>=2||/\d|[a-z][A-Z]|[A-Z]{2}/.test(value)};
const cleanName=(raw:string)=>{const value=raw.replace(/^(?:The|A|An|This|Our|Its|Supporting this,?)\s+/,'');const name=value.replace(BRAND,'').trim();return name&&isName(name)?name:isName(value)?value:''};

/** One English noun phrase in Korean, or null when any word is not in the glossary. */
export function koreanNounPhrase(phrase:string):string|null {
  let text=phrase.trim().replace(/\s+(?:built|developed|made|created) (?:with|by) .+$/i,'').replace(/[.,;:]+$/,'');
  const forMatch=text.match(/^(.+?) for (.+)$/);
  if(forMatch){const head=koreanNounPhrase(forMatch[1]!),uses=forMatch[2]!.split(/,\s*(?:and\s+)?|\s+and\s+/).map(koreanNounPhrase);return head&&uses.every(Boolean)?`${uses.join('·')}용 ${head}`:null}
  const words=text.toLowerCase().split(/\s+/).filter(word=>word&&!DROP.has(word)),out:string[]=[];
  for(let i=0;i<words.length;){
    let hit:[string,string]|undefined;
    for(const entry of GLOSSARY){const n=entry[0].split(' ').length;if(words.slice(i,i+n).join(' ')===entry[0]){hit=entry;break}}
    if(!hit)return null;out.push(hit[1]);i+=hit[0].split(' ').length;
  }
  return out.length?out.join(' ').replace(/(\S+) \1/g,'$1'):null;
}

function sentences(text:string):string[] {
  return text.replace(/\s+/g,' ').split(/(?<=[.!?])\s+(?=[A-Z“"])/).map(value=>value.trim()).filter(value=>value.length>=20);
}
function when(timing:RegExpMatchArray):string {
  const part=(timing[1]??'').toLowerCase(),month=timing[2]?MONTH[timing[2].toLowerCase()]:undefined,year=timing[3]!;
  return `${year}년 ${month?`${month}월`:part==='early'?'초':part==='mid'?'중반':part==='late'?'말':''}`.trim();
}

export function summarizeAnnouncement(input:{title:string;evidence:string;description?:string|null}):AnnouncementSummary|null {
  const description=(input.description??'').trim(),all=sentences(`${description}${description&&!/[.!?]$/.test(description)?'.':''} ${input.evidence}`.slice(0,6000)),used:string[]=[];
  const what:string[]=[],items=new Map<string,AnnouncedItem>();
  const item=(raw:string)=>{const name=cleanName(raw);if(!name)return null;let found=items.get(name);if(!found){found={name,facts:[]};items.set(name,found)}return found};
  // 1. The announcement sentence near the top: '… (he|we|NVIDIA) announced <list>'.
  for(const sentence of all.slice(0,4)){
    // 2026-12-21 (MOT-101): "how we train publicly released models, in order to …" (Anthropic, 'Expanding our safeguards on AI
    // research') was read as an announcement of '모델' and headlined "앤트로픽, 모델 발표". A participle used as an adjective
    // ('publicly released', 'previously announced', 'was launched') is not the announcement. Adverbs that only qualify a real
    // announcement ('officially announced', 'jointly unveiled') still count, and every verb in the sentence is tried, so
    // "we have publicly released X and today announced Y" keeps Y (review 773cb2b). The object is captured inside a lookahead so
    // a skipped verb does not swallow the next one; it stops before ', and NVIDIA today announced …' (review 580ead7).
    // A later verb counts only when it continues the same subject: ', and (NVIDIA|we)? (also|today|then)? announced …'. Gap words
    // are a capitalised name or a few adverbs, never another clause's subject ('so partners released …') or a negation
    // ('but has not released …') (review e3af6bb).
    // Case-sensitive on purpose: GAP's capitalised name must not match any lowercase word (review 473d9a9).
    const VERB='[Aa]nnounced|[Uu]nveiled|[Ii]ntroduced|[Ll]aunched|[Dd]ebuted|[Rr]eleased|is introducing|are introducing|is launching|are launching';
    const GAP='(?:(?:[A-Z][\\w.&-]*|we|it|also|today|then|has|have|officially|formally|jointly)\\s+){0,3}?';
    const CONTINUES=new RegExp(`,?\\s+(?:and|so|but)\\s+${GAP}$`);
    // 2026-12-22: once a verb has counted, a capitalised gap name must be that verb's own subject. ', and Meta released …' after
    // "Google announced X" is another company's announcement, not Google's. Before any verb counts (an adjectival 'publicly
    // released' was skipped), the later subject is the sentence's announcer.
    let first=true,subject:string|null=null;
    for(const verb of sentence.matchAll(new RegExp(`\\b(?:${VERB})\\s+(?=(.+?)(?:,?\\s+(?:and|so|but)\\s+${GAP}(?:${VERB})\\b|\\.|$))`,'g'))){
      const head=sentence.slice(0,verb.index),later=!first;first=false;
      if(later){
        const gap=head.match(CONTINUES);
        if(!gap)continue;
        const names=gap[0].match(/\b[A-Z][\w.&-]*/g)??[];
        if(subject!==null&&names.some(name=>!new RegExp(`(?:^|[^\\w.&-])${name.replace(/[.&-]/g,'\\$&')}(?![\\w.&-])`).test(subject!)))continue;
      }
      const before=head.trim().split(/\s+/).pop()??'';
      if(/^(?:\w+ly|been|be|was|were|is|are|already|newly|not|never)$/i.test(before)&&!/^(?:officially|formally|jointly|today)$/i.test(before))continue;
      if(subject===null)subject=head;
      // A bare generic noun ('models', 'new tools') says nothing about what was announced: not an announced item.
      for(const phrase of verb[1]!.split(/,\s*(?:and\s+)?|\s+and\s+(?=(?:a|an|the|new|its)\s)/i)){const ko=koreanNounPhrase(phrase);if(ko&&!GENERIC.has(ko)&&!what.includes(ko))what.push(ko)}
    }
    if(what.length){used.push(sentence);break}
  }
  // 2. A named list: 'new literature skills, Dataset Curator and Citation Checker, help scientists curate datasets …'.
  let purpose:string|null=null;
  for(const sentence of all.slice(0,6)){
    const list=sentence.match(new RegExp(`new ([a-z][a-z -]{2,40}?), (${NAME_SRC}) and (${NAME_SRC}),\\s+(?:help|helps|let|lets|enable|enables) (\\w+) (.+?)(?:\\.|$)`));
    if(!list)continue;
    const kind=koreanNounPhrase(list[1]!),a=item(list[2]!),b=item(list[3]!),who=WHO[list[4]!.toLowerCase()];
    const doing=list[5]!.split(/\s+and\s+/).map(part=>DOING.find(([pattern])=>pattern.test(part.trim()))?.[1]);
    if(who&&doing.length&&doing.every(Boolean))purpose=`${who}의 ${(doing as string[]).map((text,i,list)=>i<list.length-1?josa(text,'과','와'):text).join(' ')}`;
    if(a&&b){what.push(kind?`${kind}인 ${a.name}·${b.name}`:`${a.name}·${b.name}`);used.push(sentence)}
    break;
  }
  // 3. General statements about named items anywhere in the body.
  for(const sentence of all){
    let hit=false;
    for(const match of sentence.matchAll(new RegExp(`(?:[Tt]he )?(${NAME_SRC})(?: [a-z][a-z-]+){0,2} (?:is|are|has been|have been) (?:now )?(safety[- ])?certified by (${NAME_SRC})`,'g'))){
      const found=item(match[1]!);if(found){found.facts.push(`${josa(found.name,'은','는')} ${match[3]}의 ${match[2]?'안전 ':''}인증을 받았다.`);hit=true}
    }
    for(const match of sentence.matchAll(new RegExp(`(?:[Tt]he )?(${NAME_SRC})(?: [a-z][a-z-]+){0,2}(?:, (?:built|developed) with (${NAME_SRC}),)? will (?:arrive|launch|ship|be available|become available|roll out|debut) in (?:(early|mid|late)[- ])?(?:(January|February|March|April|May|June|July|August|September|October|November|December) )?(\\d{4})`,'g'))){
      const found=item(match[1]!);if(!found)continue;
      found.when=when([match[0],match[3],match[4],match[5]] as unknown as RegExpMatchArray);if(match[2])found.partner=match[2];
      found.facts.push(`${match[2]?`${josa(match[2],'과','와')} 함께 만든 `:''}${josa(found.name,'은','는')} ${found.when} 나올 예정이다.`);hit=true;
    }
    // Definitions: 'GR00T 2 is an open model that …', 'Alpamayo 2 Edge model is a navigation model for robots and vehicles'.
    for(const match of sentence.matchAll(new RegExp(`(${NAME_SRC})(?: model| chip| robot| agent)? (?:is|are) an? ([a-z][a-z -]+?)(?= that| which| with| to|,|\\.|$)`,'g'))){
      const found=item(match[1]!),ko=koreanNounPhrase(match[2]!);if(!found||!ko||found.facts.some(fact=>fact.endsWith(`${ko}이다.`)))continue;
      if(/\bopen\b/.test(match[2]!))found.open=true;found.facts.push(`${josa(found.name,'은','는')} ${ko}이다.`);hit=true;
    }
    // 2026-12-23: "GPT-6.2 Cyber from OpenAI is now available on Amazon Bedrock" (AWS What's New) gave "OpenAI는 이제 이용할 수
    // 있다." and the headline "OpenAI·GPT-6.2 Cyber 공개": the maker after 'from' was read as the subject. A match may not start
    // inside a word ('Open|AI') or anywhere in a name after 'from|by' ('from Mistral AI' → not 'AI'); 'of|with' are not guarded,
    // so 'version of Claude Opus 6' keeps the whole name (review ace6b35). 'X from Y' keeps X. A platform after 'on|through|via' is
    // kept ('… Amazon Bedrock에서') unless it is a day or month ('on Monday') or the sentence is a regional rollout, where the place
    // matters and ai-correction adds it. 'in …' never counts as a platform.
    for(const match of sentence.matchAll(new RegExp(`(?<![\\w.+-])(?<!\\b(?:from|by) (?:[A-Z\\d][\\w.+-]* ){0,3})(${NAME_SRC})(?: from ${NAME_SRC})? (?:is|are) now (generally )?available(?: (?:on|through|via) (${NAME_SRC}))?`,'g'))){
      // 2026-12-24: "Anthropic's Claude Fable 5.2 and Claude Mythos 5.2 are now available on Amazon Bedrock" kept only the name next
      // to the verb; a name joined by 'and' right before it shares the same availability (kept in the sentence's order).
      const joined=sentence.slice(0,match.index).match(new RegExp(`(?<![\\w.+-])(${NAME_SRC}),? and $`))?.[1],partner=joined?item(joined):null;
      const found=item(match[1]!);if(!found)continue;
      const raw=match[3]?.replace(/\.+$/,''),platform=raw&&!DAY_OR_MONTH.test(raw)&&!isRegionalRollout(sentence)&&!/\bRegions?\b/.test(sentence)?raw:null;
      const fact=`${josa(found.name,'은','는')} ${platform?`${platform}에서 `:''}이제 ${match[2]?'정식으로 ':''}이용할 수 있다.`;
      // One availability fact per item; a later one replaces an earlier one only when it says more (정식, a platform).
      const score=(text:string)=>(/정식으로/.test(text)?1:0)+(/에서 이제/.test(text)?1:0);
      for(const target of partner&&partner!==found?[partner,found]:[found]){
        const own=fact.replace(new RegExp(`^${found.name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}[은는] `),`${josa(target.name,'은','는')} `);
        const at=target.facts.findIndex(existing=>AVAILABLE_FACT.test(existing));
        if(at<0)target.facts.push(own);else if(score(own)>score(target.facts[at]!))target.facts[at]=own;else continue;
        hit=true;
      }
    }
    if(hit&&!used.includes(sentence))used.push(sentence);
  }
  const named=[...items.values()].filter(entry=>entry.facts.length||what.some(text=>text.includes(entry.name)));
  if(!what.length&&!named.length)return null;
  // #196 (MOT-102 follow-up): where the data stays and how a regional rollout is served. Read only after an item was found, and
  // printed after the item facts, so the availability headline and item checks are unchanged.
  const located=locationFacts(all);
  for(const {sentence} of located)if(!used.includes(sentence))used.push(sentence);
  const timed=named.find(entry=>entry.when);
  // 2026-12-11: "Claude Sonnet 5.5 … is now available in Japan" (AWS What's New) was headlined "AWS, Claude Sonnet 5.5 공개", as if AWS
  // had released the model. When the only thing said about the named items is that they are now available, it is wider availability.
  const announcedVerb=hasAnnounceVerb(input.title,all.slice(0,4));
  // Only a rollout to more places (a region, GovCloud, cross-Region) is "이용 확대"; a first-party GA ("Gemini 5 is now available in
  // the Gemini app") stays a release (review be2e86e: GPT-6, Gemini 5, Nova 3).
  const regional=isRegionalRollout(`${input.title} ${all.slice(0,3).join(' ')}`);
  const onlyAvailable=regional&&!what.length&&!announcedVerb&&named.every(entry=>entry.facts.length>0&&entry.facts.every(fact=>/ 이제 (?:정식으로 )?이용할 수 있다\.$/.test(fact)));
  const lead=what.length?`${what.slice(0,2).map((text,i,list)=>i<list.length-1?josa(text,'과','와'):text).join(' ')} ${purpose?'공개':'발표'}`:`${shareLead(named.slice(0,3).map(entry=>entry.name)).join('·')} ${onlyAvailable?'이용 확대':'공개'}`;
  const headline=`${lead}${purpose?`…${purpose} 지원`:timed?`…${timed.name} ${timed.when} 예정`:''}`;
  const facts:string[]=[];
  if(what.length)facts.push(`이번 발표에서 ${what.map((text,i,list)=>i<list.length-1?text:josa(text,'을','를')).join(', ')} 내놓았다.`);
  if(purpose)facts.push(`${josa(purpose,'을','를')} 돕는 기능이다.`);
  for(const entry of named)facts.push(...entry.facts);
  // 2026-12-24 AI 글: "Claude Fable 5.2는 이제 이용할 수 있다. Claude Mythos 5.2는 이제 이용할 수 있다." — consecutive availability
  // facts with the same predicate are one sentence ("Claude Fable 5.2와 Mythos 5.2는 이제 이용할 수 있다.").
  const merged=mergeAvailability(facts);facts.length=0;facts.push(...merged,...located.map(entry=>entry.fact));
  const openItems=named.filter(entry=>entry.open).map(entry=>entry.name),watchParts=[openItems.length?`${openItems.join('·')}의 실제 공개 범위`:'',timed?`${timed.name}의 출시 일정`:''].filter(Boolean);
  return {what,items:named,purpose,headline,facts,watch:watchParts.length?`${josa(watchParts.map((text,i,list)=>i<list.length-1?josa(text,'과','와'):text).join(' '),'을','를')} 확인할 필요가 있다.`:null,sources:used};
}

/** 'Claude Fable 5.2', 'Claude Mythos 5.2' → 'Claude Fable 5.2', 'Mythos 5.2': a family word shared by every name is written once (12/24). */
export function shareLead(names:string[]):string[] {
  const first=names[0]?.split(' ')[0];
  if(names.length<2||!first||!names.every(name=>name.startsWith(`${first} `)&&name.split(' ').length>2))return names;
  // 'Llama 4 Scout', 'Llama 4 Maverick' would leave '4 Maverick' (a bare number as a name): keep the full names (review 7a62604).
  if(names.slice(1).some(name=>/^\d/.test(name.slice(first.length+1))))return names;
  return names.map((name,i)=>i===0?name:name.slice(first.length+1));
}
/** Announcement wording in the title or the opening sentences: the post is a release, not a rollout notice (#210). */
export function hasAnnounceVerb(title:string,sentences:string[]):boolean {
  // 2026-12-24: "We're excited to announce that Anthropic's Claude Fable 5.2 and Claude Mythos 5.2 are now available on Amazon Bedrock
  // with EU cross-Region inference" announces availability, not a release: AWS was headlined as releasing Anthropic's model.
  const availabilityOnly=(sentence:string)=>/\bannounc\w* (?:that\b.*\b(?:is|are) now (?:generally )?available\b|the (?:general )?availability of\b)/i.test(sentence)&&!/\b(?:unveil\w*|introduc\w*|launch\w*|debut\w*|releas\w*)\b/i.test(sentence);
  return /^(?:introducing|announcing|meet|launching)\b/i.test(title.trim())||sentences.some(sentence=>!availabilityOnly(sentence)&&/\b(?:announc\w*|unveil\w*|introduc\w*|launch\w*|debut\w*|releas\w*|rolling out|rolls out)\b/i.test(sentence));
}
/** A rollout to more places (a region, GovCloud, cross-Region), as opposed to a first-party general availability (#210). */
export function isRegionalRollout(text:string):boolean {return /\bcross-Region\b|\bGovCloud\b|\b(?:additional|more|new) (?:AWS )?Regions?\b|\bRegions? in\b|\b(?:available|expand\w*) (?:in|to) (?:Japan|Korea|India|Europe|the EU|Canada|Australia|Brazil|Singapore|Indonesia|Taiwan|Mexico|the UK|Germany|France|Spain|Italy|the Middle East|Asia Pacific)\b/i.test(text)}
const ROLLOUT_PLACES:Record<string,string>={Japan:'일본',Korea:'한국',India:'인도',Europe:'유럽','the EU':'유럽연합',Canada:'캐나다',Australia:'호주',Brazil:'브라질',Singapore:'싱가포르',Indonesia:'인도네시아',Taiwan:'대만',Mexico:'멕시코','the UK':'영국',Germany:'독일',France:'프랑스',Spain:'스페인',Italy:'이탈리아','the Middle East':'중동','Asia Pacific':'아시아·태평양'};
/** The Korean name of the place a rollout notice names ('… is now available in Japan' → '일본'), if one. */
export function rolloutPlace(text:string):string|null {
  const match=text.match(new RegExp(`\\b(?:available|expand\\w*) (?:in|to) (${Object.keys(ROLLOUT_PLACES).join('|')})\\b`,'i'));
  return match?Object.entries(ROLLOUT_PLACES).find(([name])=>name.toLowerCase()===match[1]!.toLowerCase())?.[1]??null:null;
}

/** Consecutive '<name>은/는 <same predicate>' availability facts joined into one: 'A와 B는 AWS에서 이제 이용할 수 있다.' (12/24). */
export function mergeAvailability(facts:string[]):string[] {
  const out:string[]=[];
  // A subject already joined by 와/과 ('Claude Fable 5.2와 Mythos 5.2') is a merged sentence: left alone, so the merge is idempotent.
  const parse=(fact:string)=>{const m=fact.match(/^(.+?)[은는] ((?:[^ ]+(?: [^ ]+){0,3}에서 )?이제 (?:정식으로 )?이용할 수 있다\.)$/);return m&&!/[와과] /.test(m[1]!)?{name:m[1]!,rest:m[2]!}:null};
  for(let i=0;i<facts.length;){
    const head=parse(facts[i]!);
    if(!head){out.push(facts[i]!);i++;continue}
    const names=[head.name];let j=i+1;
    for(;j<facts.length;j++){const next=parse(facts[j]!);if(!next||next.rest!==head.rest)break;names.push(next.name)}
    if(names.length===1){out.push(facts[i]!);i++;continue}
    const shared=shareLead(names);
    const subject=shared.map((name,k)=>k<shared.length-1?josa(name,'과','와'):name).join(' ');
    out.push(`${josa(subject,'은','는')} ${head.rest}`);i=j;
  }
  return out;
}

/*
 * #196 (MOT-102 follow-up): two recurring sentences of cloud availability notices were dropped, so the article said only
 * "X는 이제 이용할 수 있다." (12/24: nothing said the models run in Europe). Real AWS What's New sentences (12/7, 12/24):
 *   'Customers with European data residency requirements can now use these models at scale while keeping inference within Europe.'
 *   'Customers in the Asia Pacific (Tokyo) and Asia Pacific (Osaka) Regions can route requests across Regions in Japan to keep data
 *    processing in Japan while getting higher throughput.'
 *   '… are now available on Amazon Bedrock with Europe (EU) geographic cross-Region inference.'
 *   'Claude Sonnet 5.5 is now available in Japan through cross-Region inference on Amazon Bedrock.'
 * Each is restated, never interpreted: the place and the platform are words of the sentence, and a sentence with a negation, a
 * hedge, a condition or a future/plan word is not read at all (fail closed). One fact per kind per notice.
 */
const LOCATION_GUARD=/\b(?:not|no|never|cannot|can't|won't|will|would|may|might|could|should|plans?|planned|planning|expect\w*|intend\w*|soon|upcoming|coming|later|preview|if|unless|only|except)\b|n't\b/i;
// 'EU' is one name everywhere in these facts (review of 8ff749d): 유럽연합(EU); AWS's 'Europe (EU)' geography is 유럽(EU).
const EU_KO='유럽연합(EU)';
const RESIDENT_ADJ:Record<string,string>={European:'유럽',EU:EU_KO,Japanese:'일본',Korean:'한국',Indian:'인도',Canadian:'캐나다',Australian:'호주',Brazilian:'브라질',German:'독일',French:'프랑스',British:'영국',UK:'영국',Swiss:'스위스'};
const REGION_AREA:Record<string,string>={'Asia Pacific':'아시아·태평양',Europe:'유럽'};
const REGION_CITY:Record<string,string>={Tokyo:'도쿄',Osaka:'오사카',Seoul:'서울',Singapore:'싱가포르',Sydney:'시드니',Mumbai:'뭄바이',Frankfurt:'프랑크푸르트',Ireland:'아일랜드',London:'런던',Paris:'파리',Stockholm:'스톡홀름',Milan:'밀라노',Spain:'스페인',Zurich:'취리히'};
const LOCATION_PLACES:Record<string,string>={...ROLLOUT_PLACES,'the EU':EU_KO};
const CRIS_PLACES:Record<string,string>={...LOCATION_PLACES,'Europe (EU)':'유럽(EU)',EU:EU_KO,US:'미국'};
const alt=(keys:string[])=>keys.sort((a,b)=>b.length-a.length).map(key=>key.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|');
/** 'Asia Pacific (Tokyo) and Asia Pacific (Osaka)' → '아시아·태평양(도쿄·오사카)'; null when any part is not in the lists. */
function regionList(text:string):string|null {
  const parts=text.split(/,\s*(?:and\s+)?|\s+and\s+/).map(part=>part.trim().match(/^(.+?) \((.+)\)$/));
  if(!parts.length||parts.some(part=>!part||!REGION_AREA[part[1]!]||!REGION_CITY[part[2]!]))return null;
  const areas=[...new Set(parts.map(part=>REGION_AREA[part![1]!]!))];
  return areas.length===1?`${areas[0]}(${parts.map(part=>REGION_CITY[part![2]!]).join('·')})`:parts.map(part=>`${REGION_AREA[part![1]!]}(${REGION_CITY[part![2]!]})`).join('·');
}
/** Data-locality and cross-Region inference facts, each with the English sentence it restates. */
export function locationFacts(sentences:string[]):Array<{fact:string;sentence:string}> {
  const out:Array<{fact:string;sentence:string;kind:'residency'|'cris'}>=[],places=alt(Object.keys(LOCATION_PLACES));
  const residency=new RegExp(`^Customers(?: with (${alt(Object.keys(RESIDENT_ADJ))}) data residency requirements| in the (.+?) Regions?)? can (?:now )?[a-z][^.]*? (?:while keeping|to keep|and keep|keeping) (inference|data processing|their data|data) (?:within|in) (${places})(?=,| while| and|\\.?$)`);
  const cris=new RegExp(`\\b(?:is|are) now (?:generally )?available (?:on (${NAME_SRC}) with (${alt(Object.keys(CRIS_PLACES))}) (?:geographic )?cross-Region inference|in (${alt(Object.keys(CRIS_PLACES))}) through (?:geographic )?cross-Region inference on (${NAME_SRC}))(?=[.,]|$)`);
  for(const sentence of sentences){
    // Boilerplate that repeats the title ('Discover more about what's new at AWS with …') is not the notice's own statement.
    if(LOCATION_GUARD.test(sentence)||/^Discover more\b/.test(sentence))continue;
    const r=out.some(entry=>entry.kind==='residency')?null:sentence.match(residency);
    if(r){
      const place=LOCATION_PLACES[Object.keys(LOCATION_PLACES).find(key=>key.toLowerCase()===r[4]!.toLowerCase())!]!;
      // A named region that is not in the lists is not widened to every customer (review of 8ff749d): the sentence is skipped.
      const regions=r[2]?regionList(r[2]):null;if(r[2]&&!regions)continue;
      const who=r[1]?`${RESIDENT_ADJ[r[1]]} 데이터 보관 요건이 있는 고객은`:regions?`${regions} 리전의 고객은`:'고객은';
      // inference / data processing are processed there; data kept there is stored there (보관), not processed.
      const fact=r[3]==='inference'?`추론을 ${place} 안에서 처리할 수 있다.`:r[3]==='data processing'?`데이터를 ${place} 안에서 처리할 수 있다.`:`데이터를 ${place} 안에 보관할 수 있다.`;
      out.push({fact:`${who} ${fact}`,sentence,kind:'residency'});continue;
    }
    const c=out.some(entry=>entry.kind==='cris')?null:sentence.match(cris);
    if(c){
      const platform=(c[1]??c[4])!.replace(/\.+$/,''),place=CRIS_PLACES[(c[2]??c[3])!]!;
      if(DAY_OR_MONTH.test(platform))continue;
      out.push({fact:`제공 방식은 ${platform}의 ${place} 교차 리전 추론(cross-Region inference)이다.`,sentence,kind:'cris'});
    }
  }
  return out.map(({fact,sentence})=>({fact,sentence}));
}
