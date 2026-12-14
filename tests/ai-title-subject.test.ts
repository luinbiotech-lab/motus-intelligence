import test from 'node:test';import assert from 'node:assert/strict';
import {announcedFeature,synthesizeEvidenceBoundAIEvent,titleSubject} from '../src/operations/ai-generic-synthesis.js';
import {aiHeadline,type KoreanAIEvent} from '../src/operations/ai-editorial-synthesis.js';
import {titlePolicyViolations} from '../src/production/editorial-quality.js';

// MO-24 (2026-11-24): the 11/18·11/19·11/20 AI titles named a product the announcement was not about.
const make=(publisher:string,sourceId:string,title:string,evidence:string)=>synthesizeEvidenceBoundAIEvent({topicId:'t',publisher,sourceId,title,link:'https://example.com/post',publishedAt:'2026-11-19T17:00:00Z',evidence,basis:'OFFICIAL_PAGE'});
const headline=(event:ReturnType<typeof make>)=>aiHeadline(event as unknown as KoreanAIEvent);

test('a feature introduced in a product is named in the topic (11/20 "Gemini 공개" was Tool Retrieval)',()=>{
  const event=make('Google AI','google-ai','Introducing Tool Retrieval in the Gemini API','Tool Retrieval lets developers using the Gemini API pick tools at run time. It is available now.')!;
  assert.equal(event.topic,'Gemini API Tool Retrieval');
  assert.equal(headline(event),'구글이 공개한 Gemini API Tool Retrieval, 실제 도입으로 이어질까');
  assert.deepEqual(titlePolicyViolations(headline(event)),[]);
});

test('an availability post keeps the app word and reads as wider access, not a new feature (11/19)',()=>{
  const event=make('Google AI','google-ai','The Gemini app is now available on lower-memory Android devices.','The Gemini app now runs on Android phones with less memory, so more people can use it.')!;
  assert.equal(event.topic,'Gemini app 이용 확대');
  // 12/11: availability is not something the publisher "공개한" (AWS Claude Sonnet 5.5 case).
  assert.match(headline(event),/^구글의 Gemini app 이용 확대/);
});

test('a longer product name in the title is not cut to the catalogued word (11/18 Copilotforce)',()=>{
  assert.equal(titleSubject('Microsoft and Salesforce Announce Copilotforce, Bringing Trusted Customer Context','Copilot')?.name,'Copilotforce');
  const event=make('Microsoft','microsoft-source','Microsoft and Salesforce Announce Copilotforce, Bringing Trusted Customer Context and Action into Microsoft AI Experiences','Microsoft and Salesforce announced Copilotforce. The companies announced it brings Salesforce customer context into Copilot for sales teams.')!;
  assert.ok(!/Copilot 신규 기능/.test(event.topic),event.topic);
  assert.match(event.headline,/Copilotforce/);
});

test("another company's platform is named with its owner (11/20 엔비디아 + Azure)",()=>{
  const event=make('NVIDIA','nvidia','NVIDIA and Microsoft Expand Accelerated Computing From Azure to Windows PCs','NVIDIA and Microsoft expand accelerated computing infrastructure from Azure data centers to Windows PCs.')!;
  assert.match(event.topic,/마이크로소프트 Azure/);
  assert.ok(!/^엔비디아(?:가|의) Azure/.test(headline(event)),headline(event));
});

test('titles that already named the product the old way are unchanged',()=>{
  const event=make('Google AI','google-ai','Gemini Omni 1.2 Flash: Fast and cost-effective with longer clips','Gemini Omni 1.2 Flash is fast. '.repeat(30))!;
  assert.match(event.headline,/^구글, Gemini Omni 1\.2 Flash/);
  assert.equal(titleSubject('Introducing ChatGPT Atlas','ChatGPT')?.name,'ChatGPT');
  assert.equal(titleSubject('Copilotforce arrives','Copilot Studio'),null);
  assert.equal(titleSubject('Walter Isaacson on curiosity and creativity in the AI age.','Isaac'),null,'a longer word is not a product unless the title announces it');
});

// MO-50 (2026-12-07): the 12/1 AI article's second issue was titled 'SageMaker AI 신규 기능' although the official title
// names the feature right after the second mention of the product.
const SAGEMAKER_1201='Amazon SageMaker AI announces SageMaker AI optimizer, an agent-guided experience to evaluate, improve, and monitor models';

test('a feature named after the product\'s second mention is the topic (12/1 SageMaker AI optimizer)',()=>{
  assert.deepEqual(titleSubject(SAGEMAKER_1201,'SageMaker AI'),{name:'SageMaker AI',feature:'optimizer',announced:true});
  const event=make('Amazon AWS','aws-whats-new',SAGEMAKER_1201,'Amazon SageMaker AI optimizer is an agent-guided experience that helps customers evaluate, improve, and monitor models.')!;
  assert.equal(event.topic,'SageMaker AI optimizer');
  assert.ok(!/신규 기능/.test(event.headline),event.headline);
  assert.deepEqual(titlePolicyViolations(headline(event)),[]);
});

test('the feature stops at a comma, colon or connecting word and keeps at most three words',()=>{
  assert.equal(titleSubject('Amazon Bedrock announces Bedrock AgentCore Policy Studio Pro: governed agents','Amazon Bedrock')?.feature,undefined,'the catalogued name is not repeated, nothing read');
  assert.equal(titleSubject('Amazon Bedrock announces Bedrock AgentCore Policy Studio Pro: governed agents','Bedrock')?.feature,'AgentCore Policy Studio','three words at most');
  assert.equal(titleSubject('Kiro announces Kiro for teams','Kiro')?.feature,undefined,'a connecting word right after the product is not a feature');
  assert.equal(titleSubject('Kiro announces Kiro spec mode for enterprise teams','Kiro')?.feature,'spec mode');
  assert.equal(titleSubject('Kiro announces Kiro alpha beta gamma delta','Kiro')?.feature,'alpha beta gamma');
});

test('titles that do not repeat the product are unchanged (still "신규 기능")',()=>{
  assert.deepEqual(titleSubject('Amazon SageMaker AI adds support for new instance types','SageMaker AI'),{name:'SageMaker AI'});
  const event=make('Amazon AWS','aws-whats-new','Amazon SageMaker AI adds support for new instance types','Amazon SageMaker AI now supports new instance types for training models in more regions.')!;
  assert.match(event.topic,/SageMaker AI/);
});

test('MO-50 review: generic nouns after the repeated product are not a feature name', ()=>{
  for(const title of ['Amazon SageMaker AI announces SageMaker AI integration with Snowflake','Amazon SageMaker AI announces SageMaker AI support for P6 instances','Amazon SageMaker AI launches SageMaker AI pricing changes','Amazon SageMaker AI announces SageMaker AI availability in Seoul','Amazon SageMaker AI announces SageMaker AI HyperPod updates'])
    assert.equal(announcedFeature(title.slice('Amazon SageMaker AI'.length),'SageMaker AI'),null,title);
  assert.equal(announcedFeature(' announces SageMaker AI optimizer, an agent-guided experience','SageMaker AI'),'optimizer');
});
