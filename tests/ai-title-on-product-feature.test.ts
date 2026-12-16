import test from 'node:test';import assert from 'node:assert/strict';
import {featureOnProduct,synthesizeEvidenceBoundAIEvent,titleSubject} from '../src/operations/ai-generic-synthesis.js';

// MO-87 (2026-12-16): the 12/9 AWS title put the feature before the product, and the topic became 'Amazon Bedrock 신규 기능'.
// Official title from ops-data 2026-12-09/ai/ai-fact-bundle.json (F2). The evidence below is a test sentence, not the AWS body.
const title1209='Web Search on Amazon Bedrock now available for OpenAI GPT models on the bedrock-runtime endpoint';
const make=(title:string,evidence:string)=>synthesizeEvidenceBoundAIEvent({topicId:'t',publisher:'Amazon AWS',sourceId:'aws-whats-new',title,link:'https://aws.amazon.com/about-aws/whats-new/2026/12/bedrock-web-search-runtime/',publishedAt:'2026-12-08T00:00:00Z',evidence,basis:'OFFICIAL_PAGE'});

test('12/9 title: the words before "on <product> now available" are the feature',()=>{
  assert.equal(featureOnProduct(title1209,'Amazon Bedrock'),'Web Search');
  assert.equal(titleSubject(title1209,'Amazon Bedrock')?.feature,'Web Search');
});

test('12/9 title: the topic names the feature, not "신규 기능"',()=>{
  const event=make(title1209,'Amazon Bedrock now supports Web Search for OpenAI GPT models on the bedrock-runtime endpoint. Customers can launch the new web search tool to ground responses in current web results, now available in all commercial Regions.');
  assert.ok(event,'event');
  assert.equal(event!.topic,'Amazon Bedrock Web Search');
  assert.ok(!/신규 기능/.test(event!.headline),event!.headline);
});

test('a model offered on the product, a generic word or a mid-title phrase is not read as a feature',()=>{
  assert.equal(featureOnProduct('Claude Sonnet 5.5 on Amazon Bedrock is now available','Amazon Bedrock'),null,'versioned model');
  assert.equal(featureOnProduct('Gemini on Amazon Bedrock now available','Amazon Bedrock'),null,'catalogued product');
  assert.equal(featureOnProduct('New features on Amazon Bedrock now available','Amazon Bedrock'),null,'generic words');
  assert.equal(featureOnProduct('Claude Sonnet 5.5 on Amazon Bedrock cross-Region inference is now available in Japan','Amazon Bedrock'),null,'words between product and "now available"');
  assert.equal(featureOnProduct('Amazon Bedrock now available in Seoul','Amazon Bedrock'),null,'nothing before the product');
});
