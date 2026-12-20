import test from 'node:test';
import assert from 'node:assert/strict';
import {aiMoveTail} from '../src/operations/market-deep-sections.js';
import type {USAttentionStock} from '../src/operations/market-attention.js';
import {titlePolicyViolations,titleParticleMismatch,evaluateEditorialQuality} from '../src/production/editorial-quality.js';

const KO:Record<string,string>={NVDA:'엔비디아',AMD:'AMD',AVGO:'브로드컴',TSM:'TSMC',ORCL:'오라클',PLTR:'팔란티어',GOOGL:'알파벳',MSFT:'마이크로소프트',META:'메타',AMZN:'아마존'};
const stocks=(moves:Record<string,number>):USAttentionStock[]=>Object.entries(moves).map(([symbol,changePct])=>({symbol,name:symbol,koreanName:KO[symbol]??null,changePct,close:100,date:'2026-12-17',trendingRank:null,mostActiveRank:null,marketCap:null}));
const title=(focus:string,tail:string|null)=>`${focus}…${tail??'증권가가 짚은 AI 투자 쟁점'}`;
const clean=(text:string)=>{assert.deepEqual(titlePolicyViolations(text),[]);assert.equal(titleParticleMismatch(text),false);assert.ok(text.length>=12&&text.length<=60);assert.deepEqual(evaluateEditorialQuality(text,'<p>'+'본문 '.repeat(400)+'</p>').reasons.filter(reason=>/title/i.test(reason)),[])};

// Bellwether moves as printed in the published articles (ops-data data/operations/<date>/ai/live-unit.json).
test('12/18: every bellwether rose, so the title says so instead of the stock phrase', () => {
  const all=stocks({NVDA:11.7537,AMD:11.603,AVGO:7.8657,TSM:7.0996,ORCL:6.7515,PLTR:6.4714,GOOGL:5.2331,MSFT:4.0044,META:3.8191,AMZN:3.6518});
  const tail=aiMoveTail(all[0]!,all);assert.equal(tail,'AI 대표주 10종목 모두 상승');clean(title('엔비디아 12% 급등',tail));
});
test('12/15: the largest move against the headline stock is named', () => {
  const all=stocks({ORCL:9.858,AMD:1.7846,PLTR:1.1769,AVGO:0.5257,META:-0.2154,AMZN:-0.9515,MSFT:-1.3802,GOOGL:-1.5079,TSM:-1.7915,NVDA:-3.5593});
  const tail=aiMoveTail(all[0]!,all);assert.equal(tail,'엔비디아는 3.6% 하락');clean(title('오라클 9.9% 급등',tail));
});
test('12/8: a 2%+ move the other way comes before a same-way move; the word follows the printed figure', () => {
  const all=stocks({META:3.9795,MSFT:1.9044,GOOGL:0.8269,AMZN:0.2907,PLTR:-0.2023,AVGO:-2.1943,ORCL:-2.7892,TSM:-4.9134,AMD:-4.9763,NVDA:-5.72});
  const nvda=all.find(stock=>stock.symbol==='NVDA')!;
  assert.equal(aiMoveTail(nvda,all),'메타는 4.0% 상승');clean(title('엔비디아 5.7% 급락',aiMoveTail(nvda,all)));
  // Without the opposite mover, the next largest same-way move is named; 4.976 prints as 5.0% and is called 급락, never '5.0% 하락'.
  const noMeta=all.filter(stock=>stock.symbol!=='META');
  assert.equal(aiMoveTail(nvda,noMeta),'AMD도 5.0% 급락');
});
test('12/3: no 2% move against and no 3% move along keeps the old wording; too few stocks also', () => {
  const all=stocks({PLTR:1.8222,MSFT:0.2271,AMZN:-0.0038,META:-0.2577,AVGO:-0.4388,AMD:-1.2832,ORCL:-1.8676,TSM:-2.038,GOOGL:-2.7835,NVDA:-3.1595});
  const nvda=all.find(stock=>stock.symbol==='NVDA')!;
  assert.equal(aiMoveTail(nvda,all),null);
  assert.equal(title('엔비디아 3.2% 하락',aiMoveTail(nvda,all)),'엔비디아 3.2% 하락…증권가가 짚은 AI 투자 쟁점');
  assert.equal(aiMoveTail(nvda,all.slice(-4)),null);
});
test('a flat stock is not counted as "all rose"', () => {
  const all=stocks({NVDA:6,AMD:4,AVGO:3,TSM:2,ORCL:0.01});
  assert.equal(aiMoveTail(all[0]!,all),'AMD도 4.0% 상승');
});
