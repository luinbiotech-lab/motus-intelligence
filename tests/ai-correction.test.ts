import test from 'node:test';
import assert from 'node:assert/strict';
import {correctAIView} from '../src/operations/ai-correction.js';
import {synthesizeEvidenceBoundAIEvent} from '../src/operations/ai-generic-synthesis.js';
import type {AIIntelligenceDailyViewModel} from '../src/intelligence/daily-masters.js';
import {renderAIEditorialArticle} from '../src/publishers/editorial-article.js';

const G='https://blog.google/innovation-and-ai/technology/ai/new-updates-to-synthid-detector/',A='https://aws.amazon.com/about-aws/whats-new/2026/12/claude-sonnet-5-5-japan-cris/';
const issue=(headline:string,facts:string[],why:string,ref:string)=>({headline,whatHappened:facts,coreContent:'',whyItMatters:why,relatedCompaniesIndustries:[headline.split(', ')[0]!,'AI 산업'],marketConnection:'시장 평가는 …',institutionView:null,evidenceRefs:[ref]});
// The 12/10 AI article as published (ops-data 2026-12-11/ai/published-unit.json), reduced to the fields the correction reads.
function published():AIIntelligenceDailyViewModel {
  return {publicationId:'motus-live-2026-12-10:ai',issueDate:'2026-12-10',issueNumber:20261210,title:'구글의 오픈AI와의 AI 협력, AI 시장 구도를 바꿀까',subtitle:'s',category:'AI_INTELLIGENCE',canonicalLabel:'AI Intelligence',displayLabel:'AI 인텔리전스 (AI Intelligence)',
    todayCore:{headline:'구글, 오픈AI와의 AI 협력',summary:'구글이 공개한 오픈AI와의 AI 협력이 오늘 AI 산업의 핵심이다. 아마존웹서비스(AWS)의 Claude Sonnet 5.5 발표도 함께 정리했다. 공식 원문에서 확인된 사실과 실제 도입·운영 성과에서 추가로 확인할 변수를 나눠 살펴본다. 공식 AI 채널 11곳에서 최근 4일간 게시된 AI 발표 27건을 확인했고, 원문 출처와 발표일이 검증된 2건을 골라 정리했다.',bullets:['구글, 오픈AI와의 AI 협력','아마존웹서비스(AWS), Claude Sonnet 5.5 공개']},
    issues:[issue('구글, 오픈AI와의 AI 협력',['구글은 2026년 12월 11일(한국 시간) 공식 블로그에 「New updates to SynthID Detector」 제목의 발표를 게시했다.','원문 본문은 AI 협력 확대에 관한 내용을 다룬다. 원문에서 함께 언급된 국가·기업은 오픈AI, 엔비디아, 카카오이다.'],'MOTUS 분석: 협력 발표는 실제 공동 고객과 매출로 이어질 때 의미가 커진다. 오픈AI·엔비디아 등이 함께 언급된 만큼, …',G),
      issue('아마존웹서비스(AWS), Claude Sonnet 5.5 공개',['아마존웹서비스(AWS)는 2026년 12월 07일(한국 시간) 공식 What’s New 공지에 「Claude Sonnet 5.5 on Amazon Bedrock cross-Region inference is now available in Japan」 제목의 발표를 게시했다.','Claude Sonnet 5.5는 이제 이용할 수 있다.'],'MOTUS 분석: 신규 기능 공개의 의미는 …',A)],
    deepSections:[],industryFlow:[],
    industryConnections:[{title:'구글 발표의 산업 연결',explanation:'MOTUS 분석: 협력 발표는 …',connectedCompanies:['구글'],connectedIndustries:['AI 산업'],evidenceRefs:[G],optionalWatchPoint:''},{title:'아마존웹서비스(AWS) 발표의 산업 연결',explanation:'MOTUS 분석: 신규 기능 공개의 의미는 …',connectedCompanies:['아마존웹서비스(AWS)'],connectedIndustries:['AI 산업'],evidenceRefs:[A],optionalWatchPoint:''}],
    whatToWatch:[{headline:'구글 오픈AI와의 AI 협력',watchFor:'협력의 계약 기간과 범위, 공동 고객 사례와 매출 기여가 공개되는지 확인할 필요가 있다.',validityHorizon:'NEXT_30_DAYS'},{headline:'아마존웹서비스(AWS) Claude Sonnet 5.5',watchFor:'제공 지역과 가격 …',validityHorizon:'NEXT_30_DAYS'}],
    sources:[{label:'구글 공식 발표',url:G,publisher:'Google AI'},{label:'아마존웹서비스(AWS) 공식 발표',url:A,publisher:'Amazon AWS'}],relatedPosts:[]} as unknown as AIIntelligenceDailyViewModel;
}

test('12/10 AI correction: body-only partnership and regional availability are corrected in place', () => {
  const result=correctAIView(published());
  assert.ok(result);
  const {view,changes}=result!;
  assert.deepEqual(changes.map(change=>change.kind),['RENAMED_BODY_ONLY_PARTNERSHIP','RENAMED_REGIONAL_AVAILABILITY']);
  assert.equal(view.title,'구글 SynthID Detector 관련 발표, 실제 이용으로 이어질까');
  assert.deepEqual(view.todayCore.bullets,['구글, SynthID Detector 관련 소식','아마존웹서비스(AWS), Claude Sonnet 5.5 이용 확대']);
  assert.match(view.todayCore.summary,/^구글의 SynthID Detector 관련 소식이 오늘 AI 산업의 핵심이다\. 아마존웹서비스\(AWS\)의 Claude Sonnet 5\.5 이용 확대 발표도/);
  assert.match(view.todayCore.summary,/검증된 2건을 골라 정리했다\.$/);
  const text=JSON.stringify(view);
  assert.ok(!/협력|오픈AI|카카오|공개한 Claude|신규 기능 공개/.test(text),text);
  assert.equal(view.issues.length,2);
  assert.equal(view.sources.length,2);
  assert.deepEqual(view.whatToWatch.map(entry=>entry.headline),['구글 SynthID Detector 관련 소식','아마존웹서비스(AWS) Claude Sonnet 5.5 이용 확대']);
  assert.equal(view.issues[1]!.whatHappened[1],'Claude Sonnet 5.5는 이제 일본에서도 이용할 수 있다.');
});

test('the correction reaches the rendered article: place and availability analysis survive the press renderer (review 6dee069)', () => {
  const view={...published(),heroImage:{url:'https://example.invalid/hero.png',alt:'구글의 오픈AI와의 AI 협력',width:1200,height:630}} as AIIntelligenceDailyViewModel;
  const corrected=correctAIView(view)!.view;
  assert.equal((corrected as {heroImage?:unknown}).heroImage,undefined);
  const text=renderAIEditorialArticle(corrected).html.replace(/<[^>]+>/g,' ');
  assert.match(text,/이제 일본에서도 이용할 수 있다/);
  assert.match(text,/일본에서도 쓸 수 있게 된 것으로, 새 제품 출시와는 성격이 다른 것으로 풀이된다/);
  assert.match(text,/일본 기업이 데이터 보관/);
  assert.ok(!/협력|오픈AI|카카오|신규 기능 공개|해당 지역/.test(text),text);
});

test('a title naming a removed second item is rebuilt (review 6dee069)', () => {
  const view=published();
  view.issues.reverse();view.sources.reverse();view.industryConnections.reverse();view.whatToWatch.reverse();
  view.title='아마존웹서비스(AWS)가 공개한 Claude Sonnet 5.5, 구글 움직임까지 읽기';
  view.issues[1]!.whatHappened[0]='구글은 2026년 12월 11일(한국 시간) 공식 블로그에 「What we learned this year」 제목의 발표를 게시했다.';
  const result=correctAIView(view)!;
  assert.equal(result.view.issues.length,1);
  assert.ok(!/구글/.test(result.view.title),result.view.title);
});

test('a body-only partnership with no product anywhere is removed, and the count follows', () => {
  const view=published();
  view.issues[0]!.whatHappened[0]='구글은 2026년 12월 11일(한국 시간) 공식 블로그에 「What we learned this year」 제목의 발표를 게시했다.';
  const result=correctAIView(view)!;
  assert.equal(result.changes[0]!.kind,'REMOVED_BODY_ONLY_PARTNERSHIP');
  assert.equal(result.view.issues.length,1);
  assert.equal(result.view.title,'아마존웹서비스(AWS), Claude Sonnet 5.5 이용 확대');
  assert.match(result.view.todayCore.summary,/^아마존웹서비스\(AWS\)의 Claude Sonnet 5\.5 이용 확대가 오늘 AI 산업의 핵심이다\. 공식 원문/);
  assert.match(result.view.todayCore.summary,/검증된 1건/);
  assert.ok(!result.view.sources.some(source=>source.url===G));
  assert.ok(!result.view.industryConnections.some(entry=>entry.evidenceRefs.includes(G)));
});

test('an article that already follows the rules is not touched; a partner named in the title stays a partnership', () => {
  const view=published();
  view.issues[0]!.whatHappened[0]='구글은 2026년 12월 11일(한국 시간) 공식 블로그에 「Google and OpenAI expand SynthID partnership」 제목의 발표를 게시했다.';
  view.issues[1]!.whatHappened[0]='아마존웹서비스(AWS)는 2026년 12월 07일(한국 시간) 공식 What’s New 공지에 「Introducing Amazon Nova 3」 제목의 발표를 게시했다.';
  assert.equal(correctAIView(view),null);
});

test('the generator now names the SynthID product and gives availability its own analysis', () => {
  const event=synthesizeEvidenceBoundAIEvent({topicId:'g',publisher:'Google AI',sourceId:'google-ai',title:'New updates to SynthID Detector',link:G,publishedAt:'2026-12-11T00:00:00Z',
    evidence:'We are expanding SynthID Detector. We are working with partners including OpenAI, NVIDIA and Kakao to watermark AI-generated content with SynthID.',basis:'OFFICIAL_PAGE'});
  if(event){assert.ok(!/협력|오픈AI/.test(event.headline),event.headline);assert.ok(!/오픈AI|협력/.test(event.interpretation),event.interpretation)}
});

test('12/11 AI correction: the product the title names replaces a body product (#212)', () => {
  const O='https://openai.com/index/introducing-gpt-6-3-astra',N='https://aws.amazon.com/about-aws/whats-new/2026/12/neptunememory-amazon-neptune/',S='https://aws.amazon.com/about-aws/whats-new/2026/12/amazon-ses-autonomous-replies/';
  const analysis=(p:string)=>`MOTUS 분석: 신규 기능 공개의 의미는 기술 사양보다 실제로 쓰는 고객이 얼마나 빨리 늘어나는지와 과금 구조에 달려 있다. ${p} 같은 제품이 기존 고객 기반에 기본 기능으로 붙으면 확산 속도가 빨라질 수 있지만, 사용량 지표가 공개되기 전까지는 효과를 단정하기 어렵다.`;
  const fact=(c:string,t:string,p:string)=>[`${c}는 2026년 12월 11일(한국 시간) 공식 블로그에 「${t}」 제목의 발표를 게시했다.`,`발표 제목과 본문은 신규 AI 제품·기능 공개에 관한 내용을 다룬다. 원문에서 언급된 제품·플랫폼은 ${p}이다.`];
  const view={...published(),title:'오픈AI가 공개한 신규 AI 제품·기능, 실제 도입으로 이어질까',
    todayCore:{headline:'오픈AI, 신규 AI 제품·기능 공개',summary:'오픈AI가 공개한 신규 AI 제품·기능이 오늘 AI 산업의 핵심이다. … 공식 AI 채널 11곳에서 최근 4일간 게시된 AI 발표 31건을 확인했고, 원문 출처와 발표일이 검증된 3건을 골라 정리했다.',bullets:[]},
    issues:[issue('오픈AI, 신규 AI 제품·기능 공개',fact('오픈AI','Introducing GPT‑6.3 Astra','Gemini 4'),analysis('Gemini 4'),O),issue('아마존웹서비스(AWS), 신규 AI 제품·기능 공개',fact('아마존웹서비스(AWS)','Amazon Neptune announces NeptuneMemory, open source persistent memory for AI agents','Kiro'),'',N),issue('아마존웹서비스(AWS), 신규 AI 제품·기능 공개',fact('아마존웹서비스(AWS)','Amazon SES introduces Autonomous Replies to enable AI-powered email conversations','Amazon Bedrock AgentCore'),'',S)],
    industryConnections:[O,N,S].map((ref,i)=>({title:'x',explanation:analysis(['Gemini 4','Kiro','Amazon Bedrock AgentCore'][i]!),connectedCompanies:[],connectedIndustries:[],evidenceRefs:[ref],optionalWatchPoint:''})),
    whatToWatch:[0,1,2].map(()=>({headline:'x 신규 AI 제품·기능',watchFor:'w',validityHorizon:'NEXT_30_DAYS'})),
    sources:[{label:'a',url:O,publisher:'OpenAI'},{label:'b',url:N,publisher:'Amazon AWS'},{label:'c',url:S,publisher:'Amazon AWS'}]} as unknown as AIIntelligenceDailyViewModel;
  const result=correctAIView(view)!;
  assert.equal(result.view.title,'오픈AI가 공개한 GPT-6.3 Astra, 실제 도입으로 이어질까');
  assert.deepEqual(result.view.todayCore.bullets,['오픈AI, GPT-6.3 Astra 공개','아마존웹서비스(AWS), NeptuneMemory 공개','아마존웹서비스(AWS), 신규 AI 제품·기능 공개']);
  const text=JSON.stringify(result.view);
  assert.ok(!/Gemini 4|Kiro|AgentCore 같은/.test(text),text);
  assert.equal(result.view.issues[1]!.whyItMatters,'','a withheld repeated analysis stays withheld');
  assert.equal(correctAIView(result.view),null,'idempotent');
  const html=renderAIEditorialArticle(result.view).html.replace(/<[^>]+>/g,' ');
  assert.ok(!/Gemini 4|Kiro/.test(html));
});

test('a research item whose headline ends in 공개 is not treated as a product launch (follow-up to #214 review)', () => {
  const R='https://openai.com/index/introducing-astra-reasoning-study';
  const analysis='MOTUS 분석: 연구 성과는 실제 제품에 적용될 때 의미가 커진다. Gemini 4 같은 제품과의 비교는 후속 평가가 필요하다.';
  const view={...published(),title:'오픈AI가 공개한 AI 연구 성과, 실제 제품으로 이어질까',
    todayCore:{headline:'오픈AI, AI 연구 성과 공개',summary:'… 공식 AI 채널 11곳에서 최근 4일간 게시된 AI 발표 9건을 확인했고, 원문 출처와 발표일이 검증된 1건을 골라 정리했다.',bullets:[]},
    issues:[issue('오픈AI, AI 연구 성과 공개',['오픈AI는 2026년 12월 11일(한국 시간) 공식 블로그에 「Introducing GPT‑6.3 Astra reasoning study」 제목의 발표를 게시했다.','원문에서 언급된 제품·플랫폼은 Gemini 4이다.'],analysis,R)],
    industryConnections:[{title:'x',explanation:analysis,connectedCompanies:[],connectedIndustries:[],evidenceRefs:[R],optionalWatchPoint:''}],
    whatToWatch:[{headline:'오픈AI AI 연구 성과',watchFor:'w',validityHorizon:'NEXT_30_DAYS'}],
    sources:[{label:'a',url:R,publisher:'OpenAI'}]} as unknown as AIIntelligenceDailyViewModel;
  assert.equal(correctAIView(view),null,'only the generic launch topic is corrected; research analysis is left as published');
});

test('review 784640b: a connection shared by two items is judged by the same ref the rewrite uses (idempotent)', () => {
  const A='https://example.com/a',B='https://aws.amazon.com/about-aws/whats-new/2026/12/amazon-ses-autonomous-replies/';
  const fact=(c:string,t:string,p:string)=>[`${c}는 2026년 12월 11일(한국 시간) 공식 블로그에 「${t}」 제목의 발표를 게시했다.`,`발표 제목과 본문은 신규 AI 제품·기능 공개에 관한 내용을 다룬다. 원문에서 언급된 제품·플랫폼은 ${p}이다.`];
  const view={...published(),title:'t',todayCore:{headline:'h',summary:'… 공식 AI 채널 11곳에서 최근 4일간 게시된 AI 발표 9건을 확인했고, 원문 출처와 발표일이 검증된 2건을 골라 정리했다.',bullets:[]},
    issues:[issue('구글, AI 연구 성과 공개',['구글은 2026년 12월 11일(한국 시간) 공식 블로그에 「Research note」 제목의 발표를 게시했다.'],'MOTUS 분석: 연구 …',A),issue('아마존웹서비스(AWS), 신규 AI 제품·기능 공개',fact('아마존웹서비스(AWS)','Amazon SES introduces Autonomous Replies to enable AI-powered email conversations','Kiro'),'',B)],
    industryConnections:[{title:'x',explanation:'MOTUS 분석: Kiro 같은 제품이 …',connectedCompanies:[],connectedIndustries:[],evidenceRefs:[A,B],optionalWatchPoint:''}],
    whatToWatch:[0,1].map(()=>({headline:'x',watchFor:'w',validityHorizon:'NEXT_30_DAYS'})),
    sources:[{label:'a',url:A,publisher:'Google AI'},{label:'b',url:B,publisher:'Amazon AWS'}]} as unknown as AIIntelligenceDailyViewModel;
  const first=correctAIView(view);
  assert.equal(first===null?null:correctAIView(first.view),null,'a second run finds nothing left to change');
});

test('a platform fact under a regional title keeps the whole subject (review f730362)', () => {
  const view=published();
  view.issues[1]!.whatHappened[1]='Claude Sonnet 5.5는 Amazon Bedrock에서 이제 이용할 수 있다.';
  const corrected=correctAIView(view)!.view;
  assert.equal(corrected.issues[1]!.whatHappened[1],'Claude Sonnet 5.5는 이제 일본에서도 이용할 수 있다.');
});
