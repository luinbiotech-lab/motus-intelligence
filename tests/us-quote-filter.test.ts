import test from 'node:test';
import assert from 'node:assert/strict';
import {hasBrokerCause} from '../src/operations/market-deep-sections.js';
import {US_KOREAN_NAMES} from '../src/operations/market-attention.js';
import type {BrokerBrief} from '../src/operations/broker-briefs.js';

const brief=(texts:string[]):BrokerBrief=>({report:{kind:'MARKET',date:'2026-12-09',title:'Daily',broker:'테스트증권',analysts:'',url:'https://example.com/r.pdf',summary:[],targetPrice:null,rating:null,stockCode:null,company:null},statements:texts.map(text=>({region:'US' as const,text,heading:null})),digests:[]});

// Clark M5 12/9 (US close 12/8 session): an off-market line and an agenda list were quoted as the session's cause.
test('M5 12/9: a European index line or an agenda list is not a US cause', ()=>{
  assert.equal(hasBrokerCause([brief(['자동차주 약세에 유럽 대표지수 0.3% 하락, 3거래일 연속 약세'])],'US'),false);
  assert.equal(hasBrokerCause([brief(['한- GDP, 미- 금리결정, FOMC 기자 회견에 관심'])],'US'),false);
  assert.equal(hasBrokerCause([brief(['MS 실적 기대에 뉴욕증시가 반등했다'])],'US'),true);
  // A foreign cause that moved a US stock is kept.
  assert.equal(hasBrokerCause([brief(['중국 수출 규제 우려에 엔비디아 하락'])],'US'),true);
  // Review MINOR 12/9: a particle after the name, and a US index line that names a foreign cause, are kept.
  for(const text of ['중국 수출 규제 우려에 엔비디아가 하락','중국 판매 부진 우려에 테슬라가 급락','중국 관세 우려에 뉴욕 3대 대표지수 하락'])
    assert.equal(hasBrokerCause([brief([text])],'US'),true,text);
  // Review BLOCKER 12/9: sector words, foreign-listed names and name substrings do not make a foreign line a US one.
  for(const text of ['유럽 반도체주 약세 우려에 범유럽 지수 하락','대만 반도체주 강세 기대에 가권지수 상승','일본 기술주 약세 영향으로 닛케이 하락','홍콩 증시에서 알리바바 급등 기대에 항셍지수 상승','유럽 메타버스 관련주 강세 기대에 지수 상승','중국 비자 면제 확대 기대에 소비주 강세'])
    assert.equal(hasBrokerCause([brief([text])],'US'),false,text);
});
test('M5 12/9: search-trend tickers have Korean names', ()=>{
  assert.equal(US_KOREAN_NAMES.APP,'앱러빈');
  assert.equal(US_KOREAN_NAMES.LULU,'룰루레몬');
});
