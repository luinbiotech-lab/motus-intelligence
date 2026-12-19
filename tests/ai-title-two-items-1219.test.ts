import test from 'node:test';
import assert from 'node:assert/strict';
import {twoItemTitle,buildAIEditorialDecision,type KoreanAIEvent} from '../src/operations/ai-editorial-synthesis.js';

// 12/16 '…Amazon Bedrock 신규 기능, 구글 움직임까지 읽기', 12/17 '…Gemini Live 신규 기능, 구글 움직임까지 읽기': the tail
// was a fixed phrase that never said what the second item was.
test('two-item AI title states both items and drops the fixed tail', () => {
  assert.equal(twoItemTitle({company:'구글 딥마인드',topic:'Gemini Live 신규 기능',headline:'구글 딥마인드, Gemini Live 신규 기능 공개'},{company:'구글',topic:'AI 연구 성과'}),
    '구글 딥마인드, Gemini Live 신규 기능 공개…구글은 AI 연구 성과');
  assert.equal(twoItemTitle({company:'아마존웹서비스(AWS)',topic:'Amazon Bedrock 신규 기능',headline:'아마존웹서비스(AWS), Amazon Bedrock 신규 기능 공개'},{company:'엔비디아',topic:'미국 AI 컴퓨팅 인프라 확충'}),
    '아마존웹서비스(AWS), Amazon Bedrock 신규 기능 공개…엔비디아는 미국 AI 컴퓨팅 인프라 확충');
});
test('same company twice is not repeated; a body-only partnership tail loses "관련 소식"', () => {
  assert.equal(twoItemTitle({company:'구글',topic:'Gemini 신규 기능',headline:'구글, Gemini 신규 기능 공개'},{company:'구글',topic:'SynthID Detector 관련 소식'}),'구글, Gemini 신규 기능 공개…SynthID Detector도');
});
test('the decision uses it when search demand selects a second item', () => {
  const ev=(topicId:string,company:string,topic:string):KoreanAIEvent=>({topicId,publisher:company,company,topic,headline:`${company}, ${topic} 공개`,facts:['사실'],interpretation:'해석',watch:'확인',link:'https://official.example/'+topicId,publishedAt:'2026-12-17T01:00:00Z'} as KoreanAIEvent);
  const d=buildAIEditorialDecision([ev('a','구글 딥마인드','Gemini Live 신규 기능'),ev('b','구글','AI 연구 성과')],{orderedTopicIds:['a','b'],selectedSecondaryTopicId:'b'} as never);
  assert.equal(d.title,'구글 딥마인드, Gemini Live 신규 기능 공개…구글은 AI 연구 성과');assert.doesNotMatch(d.title,/움직임까지 읽기/);
});
