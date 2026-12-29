// 12/29 US article: '…3대 지수 하락…엔비디아 0.0% 상승' (actual move 0.01%). A move that prints as 0.0% never leads a title.
import test from 'node:test';
import assert from 'node:assert/strict';
import {composeKoreaDeepSections,composeUSDeepSections} from '../src/operations/market-deep-sections.js';
import type {KoreaSearchStock,USAttentionStock} from '../src/operations/market-attention.js';
import {correctUSTitle} from '../src/operations/us-title-correction.js';
import type {USMarketDailyViewModel} from '../src/intelligence/daily-masters.js';

const us=(symbol:string,koreanName:string,changePct:number,bigMover=true)=>({symbol,name:symbol,koreanName,close:100,changePct,bigMover,inNews:false}) as USAttentionStock;
const compose=(stocks:USAttentionStock[])=>composeUSDeepSections({bundle:null,stocks,sectors:[]}).titleFocus;

test('US: a flat megacap gives way to the next named stock', () => {
  assert.equal(compose([us('NVDA','엔비디아',0.01),us('F','포드',1.2,false)]),'포드 1.2% 상승');
});
test('US: only flat names leave the title to the index fallback', () => {
  assert.equal(compose([us('NVDA','엔비디아',0.01),us('AAPL','애플',-0.04)]),null);
});
test('US: 0.05% is still printable', () => {
  assert.equal(compose([us('NVDA','엔비디아',-0.05)]),'엔비디아 0.1% 하락');
});
test('Korea: a flat top search stock is titled 보합', () => {
  const top={name:'삼성전자',code:'005930',rank:1,close:100000,changePct:0.02,date:'2026-12-28',url:'https://example.test/q',basis:'KRX_REGULAR_CLOSE',observedAt:'2026-12-28T16:00:00+09:00'} as unknown as KoreaSearchStock;
  assert.equal(composeKoreaDeepSections({bundle:null,searchTop:[top]}).titleFocus,'삼성전자 보합');
});

const view=(title:string)=>({title,marketHistory:{series:[{key:'sp500',latestChangePct:-0.2},{key:'nasdaq',latestChangePct:-0.38},{key:'dow-jones',latestChangePct:-0.1},{key:'russell-2000',latestChangePct:-2}]}}) as unknown as USMarketDailyViewModel;
test('correction: the published 0.0% tail becomes the largest index move', () => {
  const fixed=correctUSTitle(view('12월 28일 뉴욕증시 마감, 3대 지수 하락…엔비디아 0.0% 상승'));
  assert.equal(fixed?.titleAfter,'12월 28일 뉴욕증시 마감, 3대 지수 하락…나스닥 0.38%');
});
test('correction: a printable move is left alone', () => {
  assert.equal(correctUSTitle(view('12월 28일 뉴욕증시 마감, 3대 지수 하락…엔비디아 1.0% 상승')),null);
  assert.equal(correctUSTitle(view('12월 28일 뉴욕증시 마감, 3대 지수 하락…엔비디아 10.0% 상승')),null);
});
