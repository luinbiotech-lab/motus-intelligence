// 12/22 length review: KOSDAQ investor flows (same Naver trend API, same session) follow the KOSPI flows sentence.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {koreaPressText} from '../src/publishers/press-article.js';
import type {KoreaMarketDailyViewModel} from '../src/intelligence/daily-masters.js';

const base=JSON.parse(readFileSync(new URL('../../tests/fixtures/korea-view-20261222-close.json',import.meta.url),'utf8')) as KoreaMarketDailyViewModel;
const flow=(label:string,value:string)=>({factId:'flow:x',group:'FLOW',label,displayValue:value,direction:value.startsWith('-')?'DOWN':'UP',source:{label:'네이버금융',url:'https://m.stock.naver.com/api/index/KOSDAQ/trend'}});

test('KOSDAQ flows are added after the KOSPI flows in the same form',()=>{
  const view={...base,kosdaqFlows:[flow('개인','+2,345억원'),flow('외국인','-1,200억원'),flow('기관','-1,010억원')]} as unknown as KoreaMarketDailyViewModel;
  const line=koreaPressText(view).paragraphs.find(p=>p.startsWith('유가증권시장에서 '))!;
  assert.ok(line.endsWith(' 코스닥시장에서는 개인은 2천345억원어치를 순매수했다. 외국인과 기관은 각각 1천200억원, 1천10억원어치를 순매도했다.'),line);
});

test('no KOSDAQ flows, or an incomplete set: the KOSPI sentence is unchanged',()=>{
  const plain=koreaPressText(base).paragraphs.find(p=>p.startsWith('유가증권시장에서 '))!;
  assert.ok(!plain.includes('코스닥시장에서는'));
  const partial={...base,kosdaqFlows:[flow('개인','+2,345억원')]} as unknown as KoreaMarketDailyViewModel;
  assert.equal(koreaPressText(partial).paragraphs.find(p=>p.startsWith('유가증권시장에서 ')),plain);
});
