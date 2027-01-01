/**
 * Evidence-bound Korean synthesis for official AI announcements without an LLM.
 *
 * Facts are limited to what can be read mechanically from the official text: who published it, when,
 * the announcement title, the event type named in the title/body, products, organisations, places and
 * explicit figures (amounts, counts, power, speed-ups). Everything interpretive is emitted separately
 * and prefixed "MOTUS 분석", so facts and analysis never blend. No figure is attributed a meaning the
 * text does not give it.
 */
import type {KoreanAIEvent} from './ai-editorial-synthesis.js';
import type {AIEvidenceBasis} from './ai-sources.js';
import {rolloutPlace,summarizeAnnouncement} from './ai-announcement.js';

export interface EvidenceBoundAIInput {
  topicId:string;publisher:string;sourceId:string;title:string;link:string;publishedAt:string;
  evidence:string;basis:AIEvidenceBasis;
  /** Why the official page itself was not used as evidence (only for RSS-based evidence). */
  fallbackReason?:'PAGE_BLOCKED'|'PAGE_TEXT_INSUFFICIENT';
}

export type AIEventType='infrastructure'|'launch'|'partnership'|'adoption'|'manufacturing'|'investment'|'research'|'security'|'policy'|'education';

const TYPE_RULES:Array<{type:AIEventType;pattern:RegExp}>=[
  {type:'infrastructure',pattern:/\b(?:data ?cent(?:er|re)s?|supercomput\w*|compute capacity|expands? compute|ai factor(?:y|ies)|gpu clusters?|gigawatts?|infrastructure|sovereign (?:ai|cloud)|compute for)\b/i},
  {type:'security',pattern:/\b(?:secur\w*|safety|safeguards?|vulnerabilit\w*|threats?|cyber\w*|fraud|abuse|misuse)\b/i},
  {type:'partnership',pattern:/\b(?:partner(?:s|ship|ships)?|collaborat\w*|teams? up|alliance|joins? forces|agreement with)\b/i},
  {type:'investment',pattern:/\b(?:invest(?:s|ment|ments|ing)?|funding|fund\b|commits? \$|\$\d[\d.,]* (?:billion|million|trillion))\b/i},
  {type:'education',pattern:/\b(?:literacy|skilling|upskill\w*|training programs?|skills? (?:training|programs?)|curricul\w*|educators?|teachers?|classrooms?|librar(?:y|ies))\b/i},
  {type:'launch',pattern:/\b(?:launch(?:es|ed)?|introduc(?:es|ed|ing)|unveil(?:s|ed)?|announc(?:es|ed|ing)|now (?:generally )?available|general availability|now supports?|adds? support|releas(?:es|ed)|debuts?|rolls? out)\b/i},
  {type:'adoption',pattern:/\b(?:deploy(?:s|ed|ing|ment)? (?:across|to|at)|adopt(?:s|ed|ion)?|putting [\w\s]+ to work|selects?|chooses?|case study)\b/i},
  // PR #198: a supplier / manufacturing post ('American Manufacturing Needs You, NVIDIA’s Suppliers Say') is not an investment announcement; checked after the investment, launch and adoption rules so 'invests in …' or 'Introducing … for manufacturing' keep their type.
  {type:'manufacturing',pattern:/\b(?:manufactur\w*|suppliers?|supply[- ]chains?|reindustriali[sz]\w*|reshoring|onshoring|fabs?\b|foundr(?:y|ies))/i},
  {type:'research',pattern:/\b(?:research|paper|study|benchmark|scientists?|discover(?:y|ies)|breakthrough|mapping)\b/i},
  {type:'policy',pattern:/\b(?:government|public sector|policy|regulat\w*|nation(?:al|s)?|sovereignty|ministry)\b/i},
];

const TYPE_KO:Record<AIEventType,{topic:string;short:string;analysis:(ctx:AnalysisContext)=>string;watch:string}>={
  infrastructure:{topic:'AI 컴퓨팅 인프라 확충',short:'AI 인프라',watch:'실제 가동 시점, 전력·부지 확보, 확보된 고객 계약과 가동률 자료를 확인할 필요가 있다.',
    analysis:ctx=>`MOTUS 분석: AI 인프라 발표의 가치는 발표 규모보다 실제 가동 시점과 전력·부지 확보, 그리고 그 위에서 돌아갈 고객 수요가 확인되는지에 달려 있다.${ctx.place?` ${ctx.place}처럼 국가·지역 단위로 컴퓨팅 자원을 확보하려는 움직임이 이어지면 GPU·네트워크·전력 설비 공급망 전반의 수요가 함께 움직일 수 있다.`:''}`},
  launch:{topic:'신규 AI 제품·기능',short:'신규 AI 제품',watch:'제공 지역과 가격, 기존 고객의 실제 사용량과 경쟁 서비스 대비 차별점을 확인할 필요가 있다.',
    analysis:ctx=>`MOTUS 분석: 신규 기능 공개의 의미는 기술 사양보다 실제로 쓰는 고객이 얼마나 빨리 늘어나는지와 과금 구조에 달려 있다.${ctx.product?` ${ctx.product} 같은 제품이 기존 고객 기반에 기본 기능으로 붙으면 확산 속도가 빨라질 수 있지만, 사용량 지표가 공개되기 전까지는 효과를 단정하기 어렵다.`:''}`},
  partnership:{topic:'AI 협력 확대',short:'AI 협력',watch:'협력의 계약 기간과 범위, 공동 고객 사례와 매출 기여가 공개되는지 확인할 필요가 있다.',
    analysis:ctx=>`MOTUS 분석: 협력 발표는 실제 공동 고객과 매출로 이어질 때 의미가 커진다.${ctx.orgs?` ${ctx.orgs} 등이 함께 언급된 만큼, 각 사의 제품이 어떤 고객층에 함께 공급되는지가 후속 판단의 기준이 된다.`:''}`},
  adoption:{topic:'기업 AI 도입 사례',short:'AI 도입',watch:'도입 범위와 비용 절감·생산성 지표, 다른 고객으로의 확산 여부를 확인할 필요가 있다.',
    analysis:ctx=>`MOTUS 분석: 도입 사례는 AI가 시범 단계를 넘어 실제 업무 흐름에 들어가는지를 보여 주는 신호다.${ctx.orgs?` ${ctx.orgs}의 사례가 반복 가능한 성과로 확인되면 같은 산업의 다른 기업으로 확산될 여지가 있다.`:''} 다만 공개된 성과 지표가 없다면 효과는 아직 검증 전 단계로 봐야 한다.`},
  manufacturing:{topic:'AI 공급망·제조',short:'AI 공급망',watch:'생산 거점과 가동 시점, 참여 공급사와 실제 발주 규모를 확인할 필요가 있다.',
    analysis:ctx=>`MOTUS 분석: 공급망·제조 발표는 생산 거점과 공급사 참여가 실제 발주와 가동으로 이어질 때 의미가 생긴다.${ctx.orgs?` ${ctx.orgs} 등 함께 언급된 기업의 생산 일정이 구체화되는지가 판단의 기준이 된다.`:''} 다만 발주 규모가 공개되기 전까지는 효과를 단정하기 어렵다.`},
  investment:{topic:'AI 투자 확대',short:'AI 투자',watch:'투자 집행 일정과 자금 사용처, 실제 설비·인력 확충 진행 상황을 확인할 필요가 있다.',
    analysis:()=>'MOTUS 분석: 투자 발표는 집행 일정과 사용처가 구체화될수록 신뢰도가 높아진다. 발표 금액이 실제 설비 발주와 인력 채용으로 이어지는지 확인해야 관련 공급망에 미치는 영향을 판단할 수 있다.'},
  research:{topic:'AI 연구 성과 공개',short:'AI 연구',watch:'재현 가능성, 공개 데이터·모델 여부, 실제 제품 적용 계획을 확인할 필요가 있다.',
    analysis:()=>'MOTUS 분석: 연구 성과는 곧바로 매출로 이어지지는 않지만, 공개된 데이터·모델이 다른 연구자와 기업에 활용될 때 산업적 의미가 생긴다. 제품 적용 일정이 제시되는지가 다음 확인 지점이다.'},
  security:{topic:'AI 보안·안전 강화',short:'AI 보안',watch:'적용 대상 서비스와 시점, 외부 검증 결과가 공개되는지 확인할 필요가 있다.',
    analysis:()=>'MOTUS 분석: AI 서비스 이용자가 늘수록 보안과 안전 체계는 기업 고객의 도입 여부를 가르는 조건이 된다. 공개된 조치가 실제 사고 예방이나 인증 획득으로 이어지는지가 신뢰도의 기준이다.'},
  education:{topic:'AI 교육·역량 강화',short:'AI 교육',watch:'교육 대상과 규모, 참여 기관 확대와 이수·활용 성과가 공개되는지 확인할 필요가 있다.',
    analysis:ctx=>`MOTUS 분석: AI 교육 프로그램은 당장의 매출보다 이용자 저변과 기업·공공 부문의 도입 준비도를 넓히는 장기 투자에 가깝다.${ctx.orgs?` ${ctx.orgs} 등 참여 기관이 늘어나는지가 프로그램의 실제 파급력을 가늠하는 기준이 된다.`:''}`},
  policy:{topic:'공공·주권 AI 협력',short:'공공 AI',watch:'정부 예산과 조달 일정, 참여 기업과 실제 서비스 적용 범위를 확인할 필요가 있다.',
    analysis:ctx=>`MOTUS 분석: 공공·국가 단위 AI 사업은 예산 집행과 조달 일정에 따라 속도가 정해진다.${ctx.place?` ${ctx.place}의 사례는 각국이 AI 역량을 자국 내에 확보하려는 흐름의 연장선으로 볼 수 있다.`:''}`},
};

interface AnalysisContext {place:string|null;product:string|null;orgs:string|null}

const COMPANIES:Array<[RegExp,string]>=[
  [/\bNVIDIA\b/,'엔비디아'],[/\bMicrosoft\b/,'마이크로소프트'],[/\bGoogle DeepMind\b/,'구글 딥마인드'],[/\bGoogle\b/,'구글'],[/\bAmazon Web Services\b|\bAWS\b/,'아마존웹서비스(AWS)'],[/\bAmazon\b/,'아마존'],
  [/\bMeta\b/,'메타'],[/\bOpenAI\b/,'오픈AI'],[/\bAnthropic\b/,'앤트로픽'],[/\bApple\b/,'애플'],[/\bOracle\b/,'오라클'],[/\bIBM\b/,'IBM'],[/\bIntel\b/,'인텔'],[/\bAMD\b/,'AMD'],
  [/\bQualcomm\b/,'퀄컴'],[/\bSamsung\b/,'삼성'],[/\bSK hynix\b/i,'SK하이닉스'],[/\bTSMC\b/,'TSMC'],[/\bDell\b/,'델'],[/\bHPE\b|Hewlett Packard Enterprise/,'HPE'],[/\bCisco\b/,'시스코'],
  [/\bSalesforce\b/,'세일즈포스'],[/\bSAP\b/,'SAP'],[/\bServiceNow\b/,'서비스나우'],[/\bAdobe\b/,'어도비'],[/\bVolkswagen\b/,'폭스바겐'],[/\bToyota\b/,'도요타'],[/\bSiemens\b/,'지멘스'],
  [/\bMercedes-Benz\b/,'메르세데스-벤츠'],[/\bBMW\b/,'BMW'],[/\bAccenture\b/,'액센츄어'],[/\bDeloitte\b/,'딜로이트'],[/\bHugging Face\b/,'허깅페이스'],[/\bMistral\b/,'미스트랄'],[/\bCloudflare\b/,'클라우드플레어'],[/\bxAI\b/,'xAI'],
  [/\bDatabricks\b/,'데이터브릭스'],[/\bSnowflake\b/,'스노우플레이크'],[/\bCoreWeave\b/,'코어위브'],[/\bFoxconn\b/,'폭스콘'],[/\bArm\b/,'Arm'],[/\bBroadcom\b/,'브로드컴'],[/\bMicron\b/,'마이크론'],
  [/\bSupermicro\b/,'슈퍼마이크로'],[/\bLenovo\b/,'레노버'],[/\bNokia\b/,'노키아'],[/\bEricsson\b/,'에릭슨'],[/\bHyundai\b/,'현대자동차'],[/\bSoftBank\b/,'소프트뱅크'],[/\bLG\b/,'LG'],[/\bNaver\b/,'네이버'],
  [/\bKakao\b/,'카카오'],[/\bTesla\b/,'테슬라'],[/\bUber\b/,'우버'],[/\bNetflix\b/,'넷플릭스'],[/\bPfizer\b/,'화이자'],[/\bNovartis\b/,'노바티스'],[/\bMayo Clinic\b/,'메이요 클리닉'],[/\bWalmart\b/,'월마트'],
];

const PLACES:Array<[RegExp,string]>=[
  [/\bSouth Korea\b|(?<!North )\bKorea\b/,'한국'],[/\bJapan\b/,'일본'],[/\bChina\b/,'중국'],[/\bIndia\b/,'인도'],[/\bKazakhstan\b/,'카자흐스탄'],[/\bUnited States\b|\bU\.S\.(?=[\s,])/,'미국'],[/\bUnited Kingdom\b|\bU\.K\.(?=[\s,])|\bUK\b|\bBritain\b/,'영국'],
  [/\bGermany\b/,'독일'],[/\bFrance\b/,'프랑스'],[/\bItaly\b/,'이탈리아'],[/\bSpain\b/,'스페인'],[/\bCanada\b/,'캐나다'],[/\bAustralia\b/,'호주'],[/\bSingapore\b/,'싱가포르'],[/\bIndonesia\b/,'인도네시아'],
  [/\bVietnam\b/,'베트남'],[/\bThailand\b/,'태국'],[/\bMalaysia\b/,'말레이시아'],[/\bPhilippines\b/,'필리핀'],[/\bTaiwan\b/,'대만'],[/\bSaudi Arabia\b/,'사우디아라비아'],[/\bUnited Arab Emirates\b|\bUAE\b/,'아랍에미리트'],
  [/\bIsrael\b/,'이스라엘'],[/\bBrazil\b/,'브라질'],[/\bMexico\b/,'멕시코'],[/\bNetherlands\b/,'네덜란드'],[/\bSweden\b/,'스웨덴'],[/\bNorway\b/,'노르웨이'],[/\bDenmark\b/,'덴마크'],[/\bFinland\b/,'핀란드'],
  [/\bPoland\b/,'폴란드'],[/\bSwitzerland\b/,'스위스'],[/\bTurkey\b|\bTürkiye\b/,'튀르키예'],[/\bQatar\b/,'카타르'],[/\bGreece\b/,'그리스'],[/\bIreland\b/,'아일랜드'],[/\bBelgium\b/,'벨기에'],[/\bAustria\b/,'오스트리아'],
  [/\bPortugal\b/,'포르투갈'],[/\bChile\b/,'칠레'],[/\bArgentina\b/,'아르헨티나'],[/\bColombia\b/,'콜롬비아'],[/\bNew Zealand\b/,'뉴질랜드'],[/\bNigeria\b/,'나이지리아'],[/\bKenya\b/,'케냐'],[/\bEgypt\b/,'이집트'],
  [/\bSoutheast Asia\b/,'동남아시아'],[/\bEurope(?:an Union)?\b|\bEU\b/,'유럽'],[/\bMiddle East\b/,'중동'],[/\bAfrica\b/,'아프리카'],[/\bLatin America\b/,'중남미'],
];

const PRODUCT=/\b(?:Vera Rubin|Vera(?: CPU)?(?= )|(?:Google )?Antigravity|Blackwell(?: Ultra)?|Rubin|DGX(?: [A-Z0-9]+)?|NIM|Omniverse|Cosmos|Isaac|Jetson(?: [A-Z][a-z]+)?|CUDA|Gemini(?: (?:Enterprise|Pro|Flash|Ultra|Nano|Omni|\d[\w.]*))*|Gemma(?: \d[\w.]*)?|Veo(?: \d[\w.]*)?|Imagen(?: \d[\w.]*)?|NotebookLM|Microsoft 365 Copilot|GitHub Copilot|Copilot(?: Studio)?|Azure AI Foundry|Microsoft Foundry|Azure|Claude(?: (?:Opus|Sonnet|Haiku|Fable|Mythos)(?: \d[\w.]*)?| Code)?|ChatGPT(?: (?:Enterprise|Edu|Pro|Atlas))?|GPT-\d[\w.]*|OpenAI Voyager|Le Chat|Agentforce(?: \d[\w.]*)?|Workers AI|Codex|Sora(?: \d)?|Llama(?: \d[\w.]*)?|Meta AI|Amazon Connect(?: Customer)?|Amazon Bedrock(?: AgentCore)?|Bedrock(?: AgentCore)?|SageMaker(?: AI)?|Amazon Nova(?: [A-Z][a-z]+)?|Amazon Q|Trainium\d?|Inferentia\d?|Kiro|SynthID(?: Detector)?)\b/;

const COUNT_NOUNS:Array<[RegExp,string,string]>=[
  [/GPUs?/i,'GPU','개'],[/chips?/i,'칩','개'],[/countries/i,'국가','개국'],[/languages/i,'언어','개'],[/customers/i,'고객','곳'],[/users/i,'이용자','명'],[/developers/i,'개발자','명'],
  [/startups/i,'스타트업','곳'],[/employees/i,'직원','명'],[/students/i,'학생','명'],[/businesses|companies|organizations/i,'기업·기관','곳'],[/partners/i,'파트너','곳'],[/data cent(?:er|re)s/i,'데이터센터','곳'],
  [/hospitals/i,'병원','곳'],[/schools/i,'학교','곳'],[/cities/i,'도시','곳'],[/people/i,'명','명'],
];

// -ng also closes the syllable when read in Korean (삼성 Samsung, 보잉 Boeing).
function stem(word:string):string {return word.trim().replace(/\s*\([^()]*\)$/u,'').replace(/[)\]」』"'”’.,]+$/u,'')}
const asciiDashes=(text:string)=>text.replace(/[\u2010-\u2015\u2212]/g,'-');
/**
 * The thing a release title says was released, read only from the title: 'Introducing GPT-6.3 Astra', 'Amazon Neptune
 * announces NeptuneMemory, open source …', 'Amazon SES introduces Autonomous Replies to enable …'. Nothing is translated.
 * Conservative (review b5d504e): Title Case newsroom titles ('NVIDIA Announces Financial Results …', '… Partnership With
 * Samsung', '… New Planned Investments …', 'Introducing OpenAI for Countries') must not turn a generic noun or the
 * publisher itself into a product, so such captures are rejected and the caller keeps its previous behavior.
 */
const TITLE_STOP=/\s*[:,|]|\s+[-–—]\s|\s+(?:for|in|on|to|with|that|now|is|are|at|by|from|of|and|as|into|across|via|through)\s/i;
const GENERIC_TITLE_WORD=/^(?:access|expanded|expanding|wider|broader|general|limited|early|partnerships?|investments?|planned|financial|results|earnings|quarter|fiscal|dividends?|upcoming|events?|research|updates?|support|plans?|collaborations?|agreements?|programs?|initiatives?|funds?|funding|grants?|awards?|winners|reports?|acquisitions?|expansions?|commitments?|milestones?|features?|capabilities|improvements?|tools?|ways?|availability|pricing|preview|news|changes|leadership|board|ceo|executive|appointments?|conference|keynote|summit|forum|webinar|series|days?|week|alliances?|datacenters?|data|centers?|labs?|campus|facilit(?:y|ies)|institutes?|foundation|council)$/i;
export function titleNamedProduct(title:string,publisher=''):string|null {
  const text=asciiDashes(title).trim();
  const leading=/^(?:introducing|meet|announcing|launching)\s+(?:the\s+|new\s+)?/i.exec(text);
  const start=leading??/\b(?:announces|introduces|unveils|launches)\s+(?:the\s+|new\s+|general availability of\s+)?/i.exec(text);
  if(!start)return null;
  const rest=text.slice(start.index+start[0].length),stop=TITLE_STOP.exec(rest);
  // '<name> as Chairman', '<name> returns as CEO', '<name> joins …': a person, not a product (re-review 5ac446b).
  if(/^\s*(?:as|returns|joins|named|appointed|to lead|steps)\b/i.test(stop?rest.slice(stop.index):'')||/\b(?:returns|joins|named|appointed)\b/i.test(rest.split(/\s*[:,|]/)[0]!))return null;
  const original=(stop?rest.slice(0,stop.index):rest).trim().replace(/[.!?]$/,'').split(/\s+/).filter(Boolean);
  let words=[...original];
  // The publisher's own name alone is not the product ('Introducing OpenAI for Countries'); 'AWS Assurance' stays.
  const own=companyKorean(publisher),ownPatterns=COMPANIES.filter(([,name])=>name===own||own.startsWith(name)).map(([pattern])=>pattern);
  if(ownPatterns.some(pattern=>new RegExp(`^(?:${pattern.source})$`).test(words.join(' '))))return null;
  while(words.length&&/^[a-z]+$/.test(words[words.length-1]!))words.pop(); // 'Gemini 5 family', 'Copilot features'
  // 'SageMaker AI optimizer' must not become 'SageMaker AI' (the product itself launched): a dropped lowercase noun
  // after a catalogued name means a feature of it, which the catalogued subject already handles ('… 신규 기능').
  if(words.length<original.length&&PRODUCT.test(words.join(' '))&&words.join(' ')===words.join(' ').match(PRODUCT)?.[0])return null;
  if(!words.length||words.length>5||!(/^[A-Z0-9]/.test(words[0]!)||/^[a-z]+\d/.test(words[0]!)))return null;
  if(words.some(word=>GENERIC_TITLE_WORD.test(word.replace(/[^A-Za-z]/g,'')))||/^(?:a|an|our|new|more|faster|improved|AI)$/i.test(words[0]!))return null;
  // Without 'Introducing/Announcing/Meet', a plain Title Case phrase may be a person or a program; only a name that looks
  // like a product (CamelCase, a digit, a hyphen or an acronym) is taken.
  if(!leading&&!words.some(word=>/[a-z][A-Z]|\d|-|^[A-Z]{2,}$/.test(word)))return null;
  return words.join(' ');
}
/**
 * MO-89 (2026-12-17): 'Muse Is Now Available in India: The World’s First Personal AI Agent …' (Meta, 12/16) opens with the
 * product and says it is now available, but Muse is not catalogued and there is no 'Introducing/announces' verb, so the
 * title became the type label '신규 AI 제품·기능'. One to three capitalised words at the very start of the title, right
 * before '<is|are> now [generally] available', are the product whose availability widened. Generic words, the publisher's
 * own name, a company or a place there ('Partnerships Are Now Available', 'Meta Is Now Available', 'India Is …') are not
 * a product. Only the title is read; nothing is translated.
 */
export function titleAvailableProduct(title:string):string|null {
  const match=/^\s*([A-Z][\w.+-]*(?:\s+[A-Za-z0-9][\w.+-]*){0,2})\s+(?:is|are)\s+now\s+(?:generally\s+)?available\b/i.exec(asciiDashes(title));
  if(!match)return null;
  const name=match[1]!.trim(),words=name.split(/\s+/);
  if(!/^[A-Z]/.test(words[0]!)||words.some(word=>FEATURE_STOP.test(word)||GENERIC_TITLE_WORD.test(word.replace(/[^A-Za-z]/g,''))||/^(?:a|an|our|new|more|AI|it|this|that|these|now)$/i.test(word)))return null;
  // Any company name, the publisher's own included ('Meta Is Now Available on …'), is not the product.
  if(COMPANIES.some(([pattern])=>new RegExp(`^(?:${pattern.source})$`,pattern.flags).test(name)))return null;
  if(PLACES.some(([pattern])=>new RegExp(`^(?:${pattern.source})$`,pattern.flags).test(name)))return null;
  return name;
}
/** The product a post's title is about, if it names a known one. */
export function titleProduct(title:string):string|null {return title.match(PRODUCT)?.[0]??null}
/** Wider availability of an existing model is not a product launch (#210, 12/11 AWS Claude Sonnet 5.5 in Japan). */
export function availabilityAnalysis(product:string,place:string|null=null):string {
  const where=place?`${place}에서도`:'더 많은 지역에서',who=place?`${place} 기업이`:'새로 제공되는 지역의 기업이';
  return `MOTUS 분석: 이미 공개된 ${josa(product,'을','를')} ${where} 쓸 수 있게 된 것으로, 새 제품 출시와는 성격이 다른 것으로 풀이된다. ${who} 데이터 보관·응답 속도 요건을 충족할 수 있게 되면 실제 사용량이 늘어날 수 있다.`;
}
/** The launch analysis as the generator writes it; product only when the title is about it (#212). */
export function launchAnalysis(product:string|null):string {return TYPE_KO.launch.analysis({place:null,product,orgs:null})}
/** A partnership found only in the body (#209): neutral analysis and watch text, no partner list. */
export function blockedPartnerText(subject:string):{interpretation:string;watch:string} {
  return {interpretation:`MOTUS 분석: ${subject} 관련 발표의 의미는 실제 이용자와 매출이 늘어나는지로 판단해야 한다.`,watch:'후속 이용 지표와 적용 사례가 공개되는지 확인할 필요가 있다.'};
}
export function josa(word:string,withBatchim:string,withoutBatchim:string):string {
  // A trailing ticker or note in parentheses is not read aloud before the particle: 샌디스크(SNDK)는.
  const last=word.trim().replace(/\s*\([^()]*\)$/u,'').replace(/[)\]」』"'”’.,]+$/u,'').slice(-1);
  if(/[가-힣]/u.test(last)){const code=last.charCodeAt(0)-0xac00;return word+((code%28)!==0?withBatchim:withoutBatchim)}
  if(/[0-9]/.test(last))return word+('013678'.includes(last)?withBatchim:withoutBatchim);
  // Latin words are read by sound: only a final l/m/n closes the syllable (인텔은, IBM은, 네이버(NAVER)는, 샌디스크는).
  if(/[A-Za-z]/.test(last))return word+(/[lmn]/i.test(last)||/ng$/i.test(stem(word))?withBatchim:withoutBatchim);
  return word+withoutBatchim;
}

function koreanCount(value:number):string {
  if(value>=100000000)return `${trim(value/100000000)}억`;
  if(value>=10000)return `${trim(value/10000)}만`;
  return value.toLocaleString('en-US');
}
function trim(value:number){return Number.isInteger(value)?String(value):value.toFixed(1).replace(/\.0$/,'')}

/** Explicit figures stated in the text, rendered in Korean units. Figures without a recognisable noun are ignored. */
export function extractFigures(text:string):string[] {
  const out:string[]=[];
  for(const match of text.matchAll(/(?<![A-Za-z0-9])\$\s?(\d+(?:\.\d+)?)\s*(trillion|billion|million)\b/gi)){
    const value=Number(match[1]),unit=match[2]!.toLowerCase();
    out.push(unit==='trillion'?`${trim(value)}조 달러`:unit==='billion'?(value*10>=10000?`${trim(value/1000)}조 달러`:`${trim(value*10)}억 달러`):`${koreanCount(value*1000000)} 달러`);
  }
  // The noun must directly follow the number, optionally after a known qualifier or product/brand token;
  // arbitrary words are never skipped ("10 tools for developers" yields nothing).
  const qualifier='(?:(?:new|more|additional|NVIDIA|AMD|Intel|Arm|Google|Microsoft|AWS|Amazon|Meta|Blackwell|Hopper|Rubin|Vera Rubin|Grace|H100|H200|B200|B300|GB200|GB300|TPU|AI|Copilot|ChatGPT|Gemini|Claude|Bedrock)\\s+){0,2}';
  // A number right after a capitalised token is usually a model/version identifier ("Gemini 3 users"), not a count.
  const counted=new RegExp(`(?<![A-Za-z0-9.,$-])(?<![A-Z][\\w-]*\\s)(\\d{1,3}(?:,\\d{3})+|\\d+(?:\\.\\d+)?)\\s*(billion|million|thousand)?\\+?\\s+${qualifier}([Gg][Pp][Uu]s?|[Cc]hips?|[Cc]ountries|[Ll]anguages|[Cc]ustomers|[Uu]sers|[Dd]evelopers|[Ss]tartups|[Ee]mployees|[Ss]tudents|[Bb]usinesses|[Cc]ompanies|[Oo]rganizations|[Pp]artners|[Dd]ata cent(?:er|re)s|[Hh]ospitals|[Ss]chools|[Cc]ities|[Pp]eople)\\b`,'g');
  for(const match of text.matchAll(counted)){
    let value=Number(match[1]!.replaceAll(',',''));const scale=match[2]?.toLowerCase();if(scale==='billion')value*=1000000000;if(scale==='million')value*=1000000;if(scale==='thousand')value*=1000;
    const noun=COUNT_NOUNS.find(([pattern])=>pattern.test(match[3]!));if(!noun||!Number.isFinite(value)||value<2)continue;
    out.push(noun[1]==='명'?`${koreanCount(value)}명`:`${noun[1]} ${koreanCount(value)}${noun[2]}`);
  }
  for(const match of text.matchAll(/(?<![A-Za-z0-9.,])(\d+(?:\.\d+)?)\s*(gigawatts?|GW|megawatts?|MW)\b/g)){out.push(`${trim(Number(match[1]))}${/^g/i.test(match[2]!)?'기가와트':'메가와트'}`)}
  for(const match of text.matchAll(/(?<![A-Za-z0-9.,])(\d+(?:\.\d+)?)\s*(?:x|times)\s+(faster|more efficient|more energy[- ]efficient|lower cost|cheaper|higher throughput)/gi)){
    const kind=match[2]!.toLowerCase();out.push(`${trim(Number(match[1]))}배 ${kind.startsWith('faster')?'빠른 처리':kind.includes('efficient')?'높은 효율':kind.includes('throughput')?'높은 처리량':'낮은 비용'}`);
  }
  return [...new Set(out)].slice(0,4);
}

/**
 * MOT-033 (2026-11-07): official posts whose title names a known product but carries none of the type keywords
 * ('Gemini Omni 1.2 Flash: Fast and cost-effective…', 'Agentic cheminformatics with Google Antigravity') were
 * dropped, leaving only AWS What's New items and a single-publisher HOLD. A title that names a catalogued product
 * is treated as that product's announcement (DeepMind and /research/ pages as research). Only the title decides.
 */
export function productTitleFallback(input:{title:string;publisher:string;link:string}):{type:AIEventType;fromTitle:boolean}|null {
  if(!PRODUCT.test(input.title))return null;
  return {type:/deepmind/i.test(input.publisher)||/\/research\//i.test(input.link)?'research':'launch',fromTitle:true};
}

const PRODUCT_OWNER:Array<[RegExp,string]>=[
  [/^(?:Azure|Microsoft|GitHub Copilot|Copilot)/,'마이크로소프트'],[/^(?:Google |Gemini|Gemma|Veo|Imagen|NotebookLM|Antigravity)/,'구글'],
  [/^Claude/,'앤트로픽'],[/^(?:ChatGPT|GPT-|Codex|Sora)/,'오픈AI'],[/^(?:Llama|Meta AI)/,'메타'],[/^Le Chat/,'미스트랄'],[/^Agentforce/,'세일즈포스'],[/^Workers AI/,'클라우드플레어'],
  [/^(?:Amazon|Bedrock|SageMaker|Trainium|Inferentia|Kiro)/,'아마존웹서비스(AWS)'],[/^(?:Vera|Blackwell|Rubin|DGX|NIM|Omniverse|Cosmos|Isaac|Jetson|CUDA)/,'엔비디아'],
];
function productOwner(product:string):string|null {return PRODUCT_OWNER.find(([pattern])=>pattern.test(product))?.[1]??null}
const SUBJECT_SUFFIX=/^ (app|API|CLI|SDK|Live|Studio|Workspace|Enterprise|agents?|extension)\b/i;
const escapeRegExp=(value:string)=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
/**
 * MO-24 (2026-11-24): how the title itself names the announced thing. A catalogued product only counts when it is a
 * whole word in the title ('Copilotforce' is not 'Copilot'; the longer name is kept), a following app/API word stays
 * with it ('Gemini app', 'Gemini API'), and 'Introducing X in the Gemini API' names X as the feature. Nothing is
 * translated or inferred: every word comes from the official title.
 */
export function titleSubject(title:string,product:string):{name:string;feature?:string;announced?:boolean;available?:boolean}|null {
  const at=new RegExp(`(?<![A-Za-z0-9-])${escapeRegExp(product)}([A-Za-z0-9]*)`).exec(title);
  if(!at)return null;
  const before=title.slice(0,at.index),announced=/\b(?:announces?|introduces?|unveils?|launch(?:es)?)\s+(?:the\s+|new\s+)?$/i.test(before);
  // A longer word ('Copilotforce') only stands for the announcement when the title says that word is what was announced.
  if(at[1]&&!announced)return null;
  let name=product+(at[1]??'');const rest=title.slice(at.index+at[0].length),suffix=SUBJECT_SUFFIX.exec(rest);
  if(suffix&&!at[1])name+=` ${suffix[1]}`;
  // MO-89 (12/17): 'Advancing frontier cyber defense with Gemini Titanium' ends with '<with> <catalogued> <Name>': the
  // capitalised words that close the title after the catalogued name are part of the product's name ('Gemini Titanium'),
  // not the bare family 'Gemini'. Only at the very end of the title, right after 'with', and never a generic word.
  const closing=/^((?:\s+[A-Z][A-Za-z0-9]*){1,2})\s*[.!?]?\s*$/.exec(rest);
  if(!suffix&&!at[1]&&closing&&/\bwith\s+$/i.test(before)&&!closing[1]!.trim().split(/\s+/).some(word=>GENERIC_TITLE_WORD.test(word)||/^(?:partners?|customers?|developers?|teams?|users?|everyone)$/i.test(word)))name+=closing[1]!.replace(/\s+/g,' ');
  const feature=new RegExp(`^(?:introducing|meet|announcing)\\s+(.{3,40}?)\\s+(?:in|for|on|to)\\s+(?:the\\s+)?${escapeRegExp(name)}\\b`,'i').exec(title)?.[1]?.trim()
    ??announcedFeature(rest,product)??featureOnProduct(title,name);
  const announcedAgain=!announced&&Boolean(announcedFeature(rest,product));
  return {name,
    ...(feature&&feature.split(/\s+/).length<=5?{feature}:{}),
    ...(announced||announcedAgain?{announced:true}:{}),
    ...(/\b(?:is|are) now (?:generally )?available\b/i.test(title)?{available:true}:{})};
}

/**
 * MO-87 (2026-12-16): 'Web Search on Amazon Bedrock now available for OpenAI GPT models' (12/9) names the feature before
 * the product, so the topic became 'Amazon Bedrock 신규 기능'. The words at the very start of the title, right before
 * '<on|in> [the] <product> [is|are] now [generally] available', are the feature ('Web Search'): one to four plain words,
 * none generic. A catalogued product or a versioned name there ('Claude Sonnet 5.5 on Amazon Bedrock is now available')
 * is a model offered on the product, not its feature, so it stays an availability post. Only the title is read.
 */
export function featureOnProduct(title:string,name:string):string|null {
  const match=new RegExp(`^\\s*([A-Za-z][\\w.+-]*(?:\\s+[A-Za-z][\\w.+-]*){0,3})\\s+(?:on|in)\\s+(?:the\\s+)?${escapeRegExp(name)}\\s+(?:(?:is|are)\\s+)?now\\s+(?:generally\\s+)?available\\b`,'i').exec(title);
  if(!match)return null;
  const words=match[1]!.trim().split(/\s+/);
  if(words.some(word=>FEATURE_STOP.test(word)||GENERIC_TITLE_WORD.test(word)||/\d/.test(word)))return null;
  const feature=words.join(' ');
  if(new RegExp(PRODUCT.source).test(feature))return null;
  return feature;
}

/**
 * MO-50 (2026-12-07): 'Amazon SageMaker AI announces SageMaker AI optimizer, an agent-guided experience…' names the
 * product twice; the words after the second mention (up to three, until a comma, colon or connecting word) are the
 * announced feature ('optimizer'). Only the title is read; nothing is translated. Returns null when the title does not
 * say '<verb> <product> <words>' right after the first mention.
 */
const FEATURE_STOP=/^(?:for|to|in|on|with|that|and|now|is|are|from|by|at|the|a|an)$/i;
export function announcedFeature(rest:string,product:string):string|null {
  const match=new RegExp(`^\\s+(?:announces?|introduces?|unveils?|launch(?:es)?)\\s+(?:the\\s+|new\\s+)?${escapeRegExp(product)}\\s+([^,:;—–()]+)`,'i').exec(rest);
  if(!match)return null;
  const words:string[]=[];
  for(const word of match[1]!.trim().split(/\s+/)){
    if(FEATURE_STOP.test(word)||!/^[A-Za-z0-9][\w.+-]*$/.test(word))break;
    words.push(word);if(words.length===3)break;
  }
  // A generic noun ('integration', 'support', 'availability', 'updates', 'pricing changes') is not a feature name; the
  // caller then keeps '신규 기능' (and wider availability stays '이용 확대', #210).
  if(words.some(word=>GENERIC_TITLE_WORD.test(word)||/^integrations?$/i.test(word)))return null;
  return words.length?words.join(' '):null;
}

/**
 * MO-39 (2026-12-02): a research post's title names what the model was shown to do ('GPT-6 models demonstrate intrinsic
 * protein-design capabilities'). Only these exact research tasks are put in Korean; a title that names none keeps the
 * product alone ('GPT-6 연구 성과'), and nothing is read from the body.
 */
const RESEARCH_TASKS:Array<[RegExp,string]>=[
  [/\bprotein[- ]design\w*/i,'단백질 설계'],[/\bprotein[- ]structures?\b|\bprotein[- ]folding\b/i,'단백질 구조 예측'],
  [/\bdrug[- ]discovery\b/i,'신약 개발'],[/\bweather[- ]forecast\w*/i,'날씨 예측'],[/\bmaterials?[- ]discovery\b/i,'신소재 발견'],
  [/\bchip[- ]design\w*/i,'칩 설계'],[/\bgenom(?:e|es|ic|ics)\b/i,'유전체'],[/\bfusion energy\b|\bnuclear fusion\b/i,'핵융합'],
  [/\bmath(?:s|ematics|ematical)?\b/i,'수학'],[/\banimat(?:e|es|ed|ing|ion|ions)\b/i,'애니메이션 제작'],[/\bcod(?:e|ing)[- ]generation\b/i,'코드 생성'],
];
/**
 * MO-53: the phrase an official title puts in quotes ('…Into ‘One Computer’' → 'One Computer'), 3–40 characters (a bare 'AI' is not a subject).
 * An apostrophe inside a word ('NVIDIA’s') is not an opening quote. Null when the title quotes nothing.
 */
export function titleQuotedSubject(title:string):string|null {
  const match=title.match(/(?:^|\s)[‘“"']([^‘’“”"']{2,40})[’”"'](?=$|[\s.,:;!?])/);
  const phrase=match?match[1]!.trim():'';
  // A bare 'AI' or a 1–2 letter quote names nothing ('The ‘AI’ race' would read 'AI 관련 AI 인프라').
  return phrase.length<3||/^ai$/i.test(phrase)?null:phrase;
}
/**
 * 12/14: Google's 'Our work with the Farm Bureau to support U.S. farmers' became '구글, AI 협력 확대' because the
 * counterpart is not a catalogued company. The organisation a title names after 'with' ('Farm Bureau') is the partner.
 * Null when the title names none, or only the publisher, a product or a generic word.
 */
export function titlePartner(title:string,publisher:string):string|null {
  // Only a title that itself says it is a partnership ('work with', 'partner', 'collaborate', 'team up with') names a
  // partner after 'with'; 'learn to code with Codex' or 'inference with NVIDIA Blackwell' names a tool (review DISAGREE).
  if(!/\b(?:partner\w*|work(?:s|ing)? with|collaborat\w*|team(?:s|ed|ing)? up with|allian\w*)\b/i.test(title))return null;
  const match=asciiDashes(title).match(/\bwith (?:the )?((?:[A-Z][\w&.'’-]*)(?: (?:of |for |and |& )?[A-Z][\w&.'’-]*){0,4})/);
  const name=match?.[1]?.replace(/[.,]+$/,'').trim()??'';
  if(name.length<3||/^(?:AI|Gemini|Copilot|ChatGPT|GPT|Claude|Llama|Our|Us|You|Your|New|Help)\b/i.test(name))return null;
  const own=publisher.toLowerCase().split(/\s+/)[0]!;
  // A product, a catalogued company (already handled as org) or a place is never this partner.
  if(PRODUCT.test(name)||productOwner(name)||COMPANIES.some(([pattern])=>pattern.test(name))||PLACES.some(([pattern])=>pattern.test(name)))return null;
  return name.toLowerCase().includes(own)?null:name;
}
/** The place a title opens an office in ('Opening an OpenAI Office in Canada' → '캐나다'). Null when the title opens no office or names no place. */
export function officeOpeningPlace(title:string):string|null {
  if(/\bMicrosoft Office\b|\bOffice ?365\b/i.test(title))return null; // the product, not a workplace
  // The verb must open the office itself ('Opening an OpenAI Office', 'opens new office in'): 'New AI agents for back office',
  // 'the Office of the Chief Economist' or 'the Federal Office for …' are not openings (review DISAGREE 998562a).
  const verb=/\b(?:[Oo]pen(?:s|ed|ing)?|[Ll]aunch(?:es|ed|ing)?|[Ee]stablish(?:es|ed|ing)?)\s+(?:(?:an?|our|its|the|their|first|new|[A-Z][\w-]*)\s+){0,3}[Oo]ffices?\b(?!\s+(?:(?:of|hours|for)\b|[A-Z]))/; // 'Office Assistant' is a product name (review e2dd51c)
  const match=verb.exec(title)??/\b[Nn]ew\s+[Oo]ffices?\s+in\b/.exec(title);
  if(!match)return null;
  return findAll(title.slice(match.index+match[0].length),PLACES)[0]??findAll(title.slice(0,match.index),PLACES)[0]??null;
}
/** Analysis and watch text of an office opening ('캐나다 사무소 개설'), shared with the stored-article correction. */
export function officeOpeningText(place:string):{interpretation:string;watch:string} {
  return {interpretation:`MOTUS 분석: ${place} 사무소 개설은 기업·공공 고객 영업과 정책 대응을 직접 맡겠다는 신호다. 현지 고객 계약과 채용 규모가 확인될 때 의미가 커진다.`,
    watch:`${place} 현지 고객 계약과 채용 규모, 현지 데이터 보관·규제 대응 계획이 공개되는지 확인할 필요가 있다.`};
}
/**
 * MO-101 (2026-12-22): 「Meta’s 2026 Highlights: Muse, AI Glasses, and Building a Positive AI Future」 (12/19) has no type
 * word in its title, so the body's 'launched/introduced' made it '메타, 신규 AI 제품·기능 공개' — the lead of the 12/21 AI
 * article. 「Google’s 2026 year in review: Research breakthroughs …」 became 'AI 연구 성과 공개'. A title that puts a year
 * right next to 'highlights / year in review / in review / recap / wrapped' (or 'looking back on <year>') is a year-end
 * recap of things already announced, not an announcement. The items are only the Title Case names the title lists after
 * its colon ('Muse', 'AI Glasses'); a phrase with lowercase words ('Building a Positive AI Future', 'Research breakthroughs
 * for …') or a generic word is not an item. Nothing is translated. Null when the title is not a recap.
 */
const YEAR_REVIEW=/\b(20\d{2})(?:['’]s)?\s+(?:year\s+in\s+review|in\s+review|highlights|recap|wrapped|year[- ]end\s+(?:review|recap))\b|\b(?:year\s+in\s+review|look(?:ing)?\s+back)\s+(?:on|at)\s+(?:the\s+year\s+)?(20\d{2})\b/i;
export function yearReviewTitle(title:string):{year:string;items:string[]}|null {
  const text=asciiDashes(title),match=YEAR_REVIEW.exec(text);
  if(!match)return null;
  const colon=text.indexOf(':',match.index+match[0].length-1),list=colon>=0?text.slice(colon+1):'';
  const items=list.split(/\s*,\s*(?:and\s+|&\s+)?|\s+and\s+|\s*&\s*/).map(item=>item.trim().replace(/[.!?]$/,'')).filter(item=>{
    const words=item.split(/\s+/).filter(Boolean);
    if(!words.length||words.length>3)return false;
    if(!words.every(word=>/^[A-Z0-9]/.test(word)))return false;
    if(/ing$/i.test(words[0]!)||(words.length===1&&/^(?:AI|Our|The|More|New)$/i.test(words[0]!)))return false;
    return !words.some(word=>GENERIC_TITLE_WORD.test(word.replace(/[^A-Za-z]/g,''))||/^(?:breakthroughs?|moments?|stories|highlights|year)$/i.test(word));
  });
  return {year:(match[1]??match[2])!,items:items.slice(0,3)};
}
export function researchTask(title:string):string|null {return RESEARCH_TASKS.find(([pattern])=>pattern.test(title))?.[1]??null}

export function classifyAIEvent(title:string,text:string,link=''):{type:AIEventType;fromTitle:boolean}|null {
  if(/^[A-Z][\w.&-]*(?: [A-Z][\w.&-]*)* and (?:the )?[A-Z][\w.&-]*(?: [A-Z][\w.&-]*)* [a-z]+s\b/.test(title)&&!/\b(?:data ?cent|supercomput|compute)\w*/i.test(title))return {type:'partnership',fromTitle:true};
  if(/\/research\//i.test(link)&&!/\b(?:launch|available|introduc\w*|announc\w*)\b/i.test(title))return {type:'research',fromTitle:false};
  for(const rule of TYPE_RULES)if(rule.pattern.test(title))return {type:rule.type,fromTitle:true};
  // MOT-167: 'Microsoft researchers test …' is a research post. Only a title that opens with the researchers as the
  // actor counts; 'for / helping / lets researchers' names an audience.
  if(/^(?:(?:Microsoft|Google|Google DeepMind|OpenAI|Anthropic|NVIDIA|Meta|AWS|Amazon)(?: Research| AI)? )?researchers (?:test|find|show|study|develop|build|demonstrate|explore|investigate|examine|discover|propose)s?\b/i.test(title))return {type:'research',fromTitle:true};
  let best:{type:AIEventType;hits:number}|null=null;
  for(const rule of TYPE_RULES){const hits=(text.match(new RegExp(rule.pattern.source,'gi'))??[]).length;if(hits>=2&&(!best||hits>best.hits))best={type:rule.type,hits}}
  return best?{type:best.type,fromTitle:false}:null;
}

function findAll(text:string,table:Array<[RegExp,string]>,exclude:string[]=[]):string[] {
  const hits:Array<{index:number;name:string}>=[];
  for(const [pattern,name] of table){if(exclude.includes(name))continue;const match=new RegExp(pattern.source,pattern.flags.includes('g')?pattern.flags:pattern.flags+'g').exec(text);if(match)hits.push({index:match.index,name})}
  return [...new Set(hits.sort((a,b)=>a.index-b.index).map(hit=>hit.name))];
}

export function companyKorean(publisher:string):string {
  return ({OpenAI:'오픈AI','Google AI':'구글','Google DeepMind':'구글 딥마인드',NVIDIA:'엔비디아',Microsoft:'마이크로소프트',Anthropic:'앤트로픽','Amazon AWS':'아마존웹서비스(AWS)',Meta:'메타','Mistral AI':'미스트랄',Cloudflare:'클라우드플레어',Salesforce:'세일즈포스'} as Record<string,string>)[publisher]??publisher;
}

/** The channel is named from the article URL itself, since one feed can carry posts from several of the publisher's sites. */
export function channelLabel(link:string,sourceId:string):string {
  let host='',path='';try{const url=new URL(link);host=url.hostname.toLowerCase();path=url.pathname}catch{}
  if(host==='aws.amazon.com')return path.startsWith('/about-aws/whats-new/')?'What’s New 공지':'블로그';
  if(/^(?:news\.microsoft\.com|nvidianews\.nvidia\.com|about\.fb\.com|(?:www\.|investor\.)?salesforce\.com|(?:www\.)?mistral\.ai)$/.test(host))return host.endsWith('mistral.ai')?'뉴스 페이지':host.endsWith('salesforce.com')&&!/(?:^|\/)news\//.test(path)?'블로그':'뉴스룸';
  if(host.endsWith('anthropic.com'))return '뉴스 페이지';
  if(host)return '블로그';
  return ({'aws-whats-new':'What’s New 공지','nvidia-newsroom':'뉴스룸','microsoft-source':'뉴스룸',meta:'뉴스룸',anthropic:'뉴스 페이지'} as Record<string,string>)[sourceId]??'블로그';
}

/** A company named only as part of an API or SDK name ("OpenAI Responses API") is a compatibility detail, not a party to the announcement. */
function withoutApiMentions(text:string):string {
  return text.replace(/\b(?:OpenAI|Anthropic|Google|Microsoft|Meta|NVIDIA|Amazon)(?:[-‑ ]compatible|(?:'s)? (?:Responses |Chat Completions |Messages |Agents )?(?:API|SDK)s?)\b/g,' ');
}

export function kstDateLabel(iso:string):string {
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'numeric',day:'numeric'}).formatToParts(new Date(iso)),get=(type:string)=>parts.find(part=>part.type===type)?.value??'';
  return `${get('year')}년 ${get('month')}월 ${get('day')}일`;
}

/** Minimum official text before an evidence-bound item is attempted (internal-live-daily uses the same numbers). */
export function evidenceBoundMinimumChars(basis:AIEvidenceBasis):number {return basis==='OFFICIAL_PAGE'?200:100}

export type AISynthesisNullReason='EVIDENCE_SHORT'|'NO_TYPE'|'NO_DETAIL'|'PARTNER_NOT_IN_TITLE';
/**
 * 2026-12-11 (12/10 AI article): Google's "New updates to SynthID Detector" became "구글, 오픈AI와의 AI 협력" because the body used
 * partner words and named OpenAI. A partnership read only from the body may not name a partner in the headline unless the title
 * names another company or a country/region; the announcement path (what the text says was announced) is unaffected.
 */
export function partnerNotInTitle(input:{title:string;publisher:string},classified:{type:AIEventType;fromTitle:boolean}):boolean {
  if(classified.type!=='partnership'||classified.fromTitle)return false;
  const own=companyKorean(input.publisher);
  return !COMPANIES.some(([pattern,name])=>name!==own&&!own.startsWith(name)&&pattern.test(input.title))&&!PLACES.some(([pattern])=>pattern.test(input.title));
}
/**
 * MO-33 (2026-11-30, re-ported 2026-12-07 after #169): why an official candidate did not become an event. Diagnostics
 * only, written to the run log so a Monday/holiday HOLD can be traced; it never changes a gate. It calls the synthesis
 * itself, so the reason can never disagree with the real result.
 * EVIDENCE_SHORT: official text below the minimum; NO_TYPE: no event type from title/body/product name;
 * NO_DETAIL: typed, but nothing to state beyond the headline.
 */
export function evidenceBoundNullReason(input:EvidenceBoundAIInput):AISynthesisNullReason|null {
  if(input.evidence.length<evidenceBoundMinimumChars(input.basis))return 'EVIDENCE_SHORT';
  if(synthesizeEvidenceBoundAIEvent(input))return null;
  const classified=classifyAIEvent(input.title,input.evidence,input.link)??productTitleFallback(input);
  if(!classified)return 'NO_TYPE';
  return partnerNotInTitle(input,classified)?'PARTNER_NOT_IN_TITLE':'NO_DETAIL';
}

/**
 * MO-101 / MOT-183: a year-end or monthly recap lists things already announced. The 12/21 article led with Meta's
 * '2026 Highlights' and the 1/1 article with Google's '60 of our biggest announcements in 2026', both as new features.
 * A recap is not a new event, so it never becomes an article item and never counts toward the two-publisher gate.
 * The builder applies this before either synthesis: the known-event path has no recap rule of its own.
 */
const MONTH='(?:(?:January|February|March|April|May|June|July|August|September|October|November|December)\\b|Jan\\.|Feb\\.|Aug\\.|Sept?\\.|Oct\\.|Nov\\.|Dec\\.)';
const EVENT_NAME='(?:re:Invent|I\\/O|GTC|CES|Next|Ignite|Build|WWDC|Connect|MWC|Summit)';
// A title that announces something in the present tense is news even when it also says 'highlights' or 'best'.
const ANNOUNCES=/\b(?:introducing|announces|announcing|unveils|unveiling|rolls\s+out|now\s+available|is\s+available|launches(?!\s*(?:,|(?:of|in|from|and|this)\b)))\b/i;
const RECAP_TITLES:RegExp[]=[
  new RegExp(`(?<!${EVENT_NAME}\\s)\\b20\\d{2}(?:['’]s)?\\s+(?:highlights|recap|wrapped|year[- ]end\\s+(?:review|recap))(?=\\s*(?::|$))`,'i'),
  /\byear\s+in\s+review\b|\b20\d{2}\s+in\s+review\b|\bthe\s+year\s+in\s+AI\b|\blook(?:ing)?\s+back\s+(?:on|at)\s+(?:a\s+year\b|(?:the\s+year\s+)?20\d{2}\b)/i,
  /(?:\b\d{2,3}\s+of\s+our\b|\bour\s+(?:biggest|top|best|favou?rite|most\s+\w+)\b)[^:]*\b(?:announcements|launches|moments|stories|updates|breakthroughs|tips)\b[^:]*\b(?:(?:in|of|from)\s+20\d{2}|of\s+the\s+year)\b/i,
  new RegExp(`\\b(?:news|updates|announcements)\\s+(?:that\\s+)?we\\s+(?:announced|shared)\\s+in\\s+(?:${MONTH}|20\\d{2})|^what\\s+we\\s+announced\\s+in\\s+${MONTH}|\\b(?:everything|all)\\s+(?:that\\s+)?we\\s+(?:announced|launched|shipped)\\s+in\\s+(?:${MONTH}|20\\d{2})|\\bAI\\s+(?:announcements|news|updates)\\s+from\\s+${MONTH}|\\b${MONTH}(?:\\s+20\\d{2})?\\s+AI\\s+(?:news\\s+)?recap\\b`,'i'),
];
// The official blog slugs of recap posts ('…-announcements-recap-2026', 'google-ai-updates-december-2026').
const RECAP_LINK=/(?:recap-20\d{2}|20\d{2}-recap|year-in-review|-(?:news|updates)-(?:january|february|march|april|may|june|july|august|september|october|november|december)-20\d{2})(?:[/?#]|$)/i;
export function isRecap(title:string,link=''):boolean {
  if(RECAP_LINK.test(link))return true;
  const text=asciiDashes(title);
  return !ANNOUNCES.test(text)&&RECAP_TITLES.some(pattern=>pattern.test(text));
}

export function synthesizeEvidenceBoundAIEvent(original:EvidenceBoundAIInput):(KoreanAIEvent&{basis:AIEvidenceBasis;eventType:AIEventType;evidenceBound:true;richness:number})|null {
  // 12/12: 'GPT‑6.3' (U+2011) did not match 'GPT-\d', so a body product (Gemini 4) stood in for OpenAI's own model.
  const input={...original,title:asciiDashes(original.title),evidence:asciiDashes(original.evidence)};
  if(isRecap(input.title,input.link))return null;
  // Entities and figures are read from the title and the opening of the official body only, so page
  // chrome (related posts, footers, region lists) cannot be presented as part of the announcement.
  const text=`${input.title}. ${input.evidence.slice(0,1500)}`,classified=classifyAIEvent(input.title,input.evidence,input.link)??productTitleFallback(input);
  if(!classified)return null;
  const partnerBlocked=partnerNotInTitle(input,classified);
  const company=companyKorean(input.publisher),type=TYPE_KO[classified.type];
  const places=findAll(text,PLACES),orgs=findAll(withoutApiMentions(text),COMPANIES).filter(name=>name!==company&&!company.startsWith(name)&&!name.startsWith(company));
  const rawProduct=(input.title.match(PRODUCT)??input.evidence.match(PRODUCT))?.[0]??null,figures=extractFigures(text);
  const place=places[0]??null,org=orgs[0]??null;
  // MO-24: the subject is read from the title as written, so the headline names what was actually announced.
  const catalogued=rawProduct?titleSubject(input.title,rawProduct):null,titled=titleNamedProduct(input.title,input.publisher);
  // 12/12: a title that names its own (uncatalogued) product — 'Amazon Neptune announces NeptuneMemory' — is about that
  // product, never about a catalogued one that only the body mentions (Kiro). A longer title name keeps the catalogued
  // one inside it ('GPT-6.3 Astra').
  // MO-89: '<Product> Is Now Available in <place>' names an uncatalogued product whose availability widened (Muse, 12/16).
  const available=!titled&&!catalogued?titleAvailableProduct(input.title):null;
  const subject=titled&&(!catalogued||titled.includes(catalogued.name))?{name:titled,announced:true}:available?{name:available,available:true}:catalogued;
  const productInTitle=Boolean(subject);
  const product=subject?.name??rawProduct;
  const owner=rawProduct?productOwner(rawProduct):null;
  const named=product&&productInTitle&&owner&&owner!==company&&!company.startsWith(owner)?`${owner} ${product}`:product;
  const newProduct=productInTitle&&(/^(?:introducing|meet|announcing|launching)\b/i.test(input.title)||Boolean(subject?.announced));
  // MO-53 (2026-12-05, MOT-071): a type read from the body only (fromTitle=false) is background, not the news. Two
  // different NVIDIA GTC DC speaker posts (12/2, 12/4) both became '미국 AI 컴퓨팅 인프라 확충', so the 12/4 AI title
  // repeated the 12/2 one. Such an item names the phrase its own title quotes ('One Computer'), never the place+type.
  // A product named in the title still leads ('마이크로소프트 Azure 관련 AI 인프라').
  const bodyOnly=!classified.fromTitle&&!productInTitle&&(classified.type==='infrastructure'||classified.type==='policy'),quoted=bodyOnly?titleQuotedSubject(input.title):null;
  const topic=bodyOnly?(quoted?`${quoted} 관련 ${type.short}`:type.topic)
    :classified.type==='launch'&&productInTitle?(subject?.feature?`${named} ${subject.feature}`:newProduct?`${named}`:subject?.available?`${named} 이용 확대`:`${named} 신규 기능`)
    :(classified.type==='infrastructure'||classified.type==='policy')&&place?`${place} ${type.topic}`
    :partnerBlocked?(productInTitle?`${named} 관련 소식`:'')
    :classified.type==='partnership'&&org?`${josa(org,'과','와')}의 AI 협력`
    :classified.type==='partnership'&&!productInTitle&&titlePartner(input.title,input.publisher)?`${josa(titlePartner(input.title,input.publisher)!,'과','와')}의 AI 협력`
    :classified.type==='adoption'&&org?`${org}의 AI 도입`
    :classified.type==='research'?(()=>{const task=researchTask(input.title);return productInTitle?`${named} ${task?`${task} 연구`:'연구 성과'}`:task?`${task} AI 연구`:type.topic})()
    :productInTitle?`${named} 관련 ${type.short}`
    :type.topic;
  const channel=channelLabel(input.link,input.sourceId);
  const facts:string[]=[`${josa(company,'은','는')} ${kstDateLabel(input.publishedAt)}(한국 시간) 공식 ${channel}에 「${input.title}」 제목의 발표를 게시했다.`];
  const subjects=[...places.slice(0,3),...(partnerBlocked?[]:orgs.slice(0,3))],detail=partnerBlocked?[]:[`${classified.fromTitle?'발표 제목과 본문은':'원문 본문은'} ${type.topic}${classified.type==='launch'?' 공개':''}에 관한 내용을 다룬다.`];
  if(product)detail.push(productInTitle?`발표의 중심 제품·플랫폼은 ${product}이다.`:`원문에서 언급된 제품·플랫폼은 ${product}이다.`);
  if(subjects.length)detail.push(`원문에서 함께 언급된 국가·기업은 ${subjects.join(', ')}이다.`);
  if(detail.length)facts.push(detail.join(' '));
  if(figures.length)facts.push(`원문은 ${figures.join(', ')} 등의 수치를 명시했다.`);
  if(input.basis==='OFFICIAL_PAGE_SUMMARY')facts.push(`원문 페이지에서 기사 본문을 추출하지 못해 이 항목은 ${company} 공식 페이지의 요약 설명을 근거로 정리했다.`);
  else if(input.basis!=='OFFICIAL_PAGE')facts.push(`${input.fallbackReason==='PAGE_TEXT_INSUFFICIENT'?'원문 페이지에서 본문을 충분히 추출하지 못해':'원문 페이지가 자동 수집을 허용하지 않아'} 이 항목은 ${company} 공식 RSS에 게시된 ${input.basis==='OFFICIAL_RSS_FULLTEXT'?'본문':'요약'}을 근거로 정리했으며, 발표일은 공식 RSS 기록으로 확인했다.`);
  const richness=(productInTitle?1:product?0.5:0)+(place?1:0)+(org?1:0)+Math.min(figures.length,2);
  // Short product-update notices (e.g. AWS What's New) rank below announcements from blogs and newsrooms.
  // MO-53: a body-only infrastructure/policy reading ranks below items whose title states the type, so it does not lead.
  const priority=(input.sourceId==='aws-whats-new'?-2:0)+(bodyOnly?-1:0);
  // MO-101: a year-end recap is written as '<year>년 결산', with the items its title names, never as a launch or a result
  // '공개'. It recaps things already announced, so it ranks one step below an announcement of the same richness.
  const review=yearReviewTitle(input.title);
  if(review){
    const label=review.items.length?review.items.join('·'):type.short,reviewTopic=`${review.year}년 결산: ${label}`;
    const notes=facts.slice(detail.length?2:1);
    const reviewFacts=[facts[0]!,`원문은 ${company}의 ${review.year}년 한 해를 정리한 결산 글로, 새 제품·서비스 발표가 아니다.${review.items.length?` 제목에서 앞세운 항목은 ${josa(review.items.join(', '),'이다','다')}.`:''}`,...notes];
    const reviewBase=(review.items.length?1:0)+(place?1:0)+(org?1:0)+Math.min(figures.length,2);
    // Same gate as below: a recap with nothing beyond its title is not an article item.
    if(reviewBase===0&&!summarizeAnnouncement({title:input.title,evidence:input.evidence}))return null;
    const reviewRichness=reviewBase-1+priority;
    return {topicId:input.topicId,publisher:input.publisher,company,topic:reviewTopic,headline:`${company}, ${reviewTopic}`,facts:reviewFacts,
      interpretation:`MOTUS 분석: 연말 결산 글은 한 해 동안 이미 공개한 제품과 성과를 정리한 것으로, 새 발표와는 성격이 다르다.${review.items.length?` 결산에서 앞세운 ${review.items.join('·')}의 이용 지표와 다음 해 계획이 구체적으로 나오는지가 판단 기준이 된다.`:' 결산에서 강조한 분야가 다음 해 제품 계획과 투자로 이어지는지가 판단 기준이 된다.'}`,
      watch:'결산에서 언급된 제품의 이용 지표와 다음 해 출시·투자 일정이 공식 발표로 확인되는지 볼 필요가 있다.',
      link:input.link,publishedAt:input.publishedAt,basis:input.basis,eventType:classified.type,evidenceBound:true,richness:reviewRichness};
  }
  // Too little first-party detail to state anything beyond the headline: not an article item.
  const announced=summarizeAnnouncement({title:input.title,evidence:input.evidence});
  if(richness===0&&!announced)return null;
  // Only a product the title is about is named in the analysis ('Gemini 4 같은 제품' under an OpenAI post, 12/12).
  const interpretation=type.analysis({place,product:productInTitle?product:null,orgs:orgs.slice(0,2).join('·')||null});
  // Luin DISAGREE 2026-12-02 (BLOCKING 2): when the official text says what was announced, that is the headline and the
  // facts; the keyword type ('AI 컴퓨팅 인프라 확충' from background figures) is no longer the news.
  if(announced){
    const launch=TYPE_KO.launch,lead=announced.items[0]?.name??product;
    // Figures are kept unless an announcement sentence exists: then they are usually background ($600 billion invested).
    const notes=facts.slice(2).filter(text=>!announced.what.length||!/^원문은 .+ 등의 수치를 명시했다\.$/.test(text));
    // 2026-12-24: a cloud notice that another company's model is now available ('AWS, Claude Mythos 5.2 공개') read as if the cloud
    // made the model. An availability headline names the model's maker before it: 'AWS, 앤트로픽 Claude Fable 5.2·Mythos 5.2 이용 확대'.
    // The same notice without a region ('Claude Sonnet 5.6 and Claude Opus 5.6 are now available on AWS') is the cloud offering it: '… 제공'.
    const owner=lead?productOwner(lead):null,thirdParty=Boolean(owner&&owner!==company&&!company.startsWith(owner)),availabilityOnly=!announced.what.length&&announced.items.length>0&&announced.items.every(entry=>entry.facts.length>0&&entry.facts.every(fact=>/ 이제 (?:정식으로 )?이용할 수 있다\.$/.test(fact)));
    const offered=thirdParty&&availabilityOnly?announced.headline.replace(/ 공개$/,' 제공'):announced.headline;
    const maker=/ (?:이용 확대|제공)$/.test(offered)&&thirdParty?owner:null,headline=maker&&!offered.startsWith(maker)?`${maker} ${offered}`:offered;
    return {topicId:input.topicId,publisher:input.publisher,company,topic:headline.replace(/ (?:발표|공개)(?:….*)?$/,''),headline:`${company}, ${headline}`,
      facts:[facts[0]!,(productInTitle&&product&&!announced.facts.join(' ').includes(product)?announced.facts.join(' ').replace(/^이번 발표에서 /,`이번 발표에서 ${product}용 `):announced.facts.join(' ')),...notes],interpretation:/ 이용 확대$/.test(announced.headline)&&lead?availabilityAnalysis(lead,rolloutPlace(input.title)):launch.analysis({place,product:lead,orgs:orgs.slice(0,2).join('·')||null}),watch:announced.watch??launch.watch,
      link:input.link,publishedAt:input.publishedAt,basis:input.basis,eventType:'launch',evidenceBound:true,richness:Math.max(richness,2)+priority,announced:{sources:announced.sources}};
  }
  // 12/25 AI article: OpenAI's 'Opening an OpenAI Office in Canada' was read as a body-only partnership and became
  // '오픈AI, AI 협력 확대'. A title that opens an office in a named place is that office opening, not a partnership.
  const officePlace=!productInTitle?officeOpeningPlace(input.title):null;
  if(officePlace){
    const others=[...places.filter(name=>name!==officePlace).slice(0,2),...orgs.slice(0,2)];
    const officeFacts=[facts[0]!,`발표 제목과 본문은 ${company}의 ${officePlace} 사무소 개설을 다룬다.${product?` 원문에서 언급된 제품·플랫폼은 ${product}이다.`:''}${others.length?` 원문에서 함께 언급된 국가·기업은 ${others.join(', ')}이다.`:''}`,...facts.slice(2)];
    return {topicId:input.topicId,publisher:input.publisher,company,topic:`${officePlace} 사무소 개설`,headline:`${company}, ${officePlace} 사무소 개설`,facts:officeFacts,
      ...officeOpeningText(officePlace),
      link:input.link,publishedAt:input.publishedAt,basis:input.basis,eventType:classified.type,evidenceBound:true,richness:richness+priority};
  }
  if(partnerBlocked&&!topic)return null;
  // A blocked partnership must not reappear in the analysis: neutral text, no partner list (review ad02742).
  const neutral=partnerBlocked?blockedPartnerText(product??company):null;
  return {topicId:input.topicId,publisher:input.publisher,company,topic,headline:`${company}, ${topic}${classified.type==='launch'?' 공개':''}`,facts,interpretation:neutral?.interpretation??interpretation,watch:neutral?.watch??type.watch,link:input.link,publishedAt:input.publishedAt,basis:input.basis,eventType:classified.type,evidenceBound:true,richness:richness+priority};
}
/** Read-only view of the per-type templates, so the press renderer's hedging can be tested against every reading. */
export const AI_EVENT_TEMPLATES:Readonly<typeof TYPE_KO>=TYPE_KO;
