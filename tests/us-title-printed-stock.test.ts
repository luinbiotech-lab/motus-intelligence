import test from 'node:test';
import assert from 'node:assert/strict';
import {rateQuote} from '../src/operations/market-deep-sections.js';
import {usStockRows} from '../src/publishers/press-article.js';

const line=(name:string,ticker:string,pct:string,rank:number)=>({text:`${name}(${ticker})는 100.00달러로 ${pct}% 상승했다(야후 파이낸스 검색 ${rank}위).`});
const view=(title:string)=>({title,deepSections:[{key:'us-sectors-stocks',paragraphs:[line('크라우드스트라이크','CRWD','3.41',3),line('팔란티어','PLTR','2.11',2),line('루브릭','RBRK','10.17',5)]}]}) as never;

test('the stock the headline names is printed even under 5%',()=>{
  const rows=usStockRows(view('12월 30일 뉴욕증시 마감, 3대 지수 하락…크라우드스트라이크 3.4% 상승')).map(row=>row.name);
  assert.deepEqual(rows,['루브릭 (RBRK)','크라우드스트라이크 (CRWD)']);
});

test('a sentence about the dollar is not quoted as a rates reading',()=>{
  assert.equal(rateQuote('달러인덱스, FOMC 의사록에서 추가 금리 인상 가능성이 확인되며 상승'),false);
  for(const text of ['원/달러 환율은 미 금리 상승에 올랐다','원·달러 환율, 금리 인상 우려에 상승','미 달러화는 연준 금리 인상 우려에 상승'])assert.equal(rateQuote(text),false,text);
  assert.equal(rateQuote('미 국채 10년물 금리는 FOMC 의사록 공개 뒤 상승'),true);
  for(const text of ['유가 하락에 미 국채 10년물 금리 하락','유가 급등에 국채금리 5% 돌파','달러 강세 속 미 국채 10년물 금리 상승','유가 이틀째 하락에 국채금리 하락'])assert.equal(rateQuote(text),true,text);
});
