import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {koreaPressText,koreaCauseLine} from '../src/publishers/press-article.js';
import type {KoreaMarketDailyViewModel} from '../src/intelligence/daily-masters.js';

// 12/11 KOSPI -5.36% as published (ops-data 2026-12-14/korea/published-unit.json, Friday evening run): the CPI cause quote
// was the fourth paragraph. Clark M5, 2026-12-11.
const view=JSON.parse(readFileSync(new URL('../../tests/fixtures/korea-view-20261211.json',import.meta.url),'utf8')) as KoreaMarketDailyViewModel;

test('Clark M5 국내 12/11: the cause quote follows the first sentence on a 1%+ day', () => {
  const p=koreaPressText(view).paragraphs;
  assert.match(p[1]!,/^연합인포맥스는 "간밤 미국 소비자물가지수\(CPI\)로 촉발된 위험회피 심리가 코스피를 덮쳤다"고 전했다\.$/);
  assert.match(p[2]!,/^11일 유가증권시장에서 코스피는/);
  assert.equal(p.filter(x=>x.includes('위험회피 심리')).length,1);
});

test('only a same-direction line that explains KOSPI after a cause clause, on a 1%+ day', () => {
  assert.equal(koreaCauseLine('간밤 미국 소비자물가지수(CPI)로 촉발된 위험회피 심리가 코스피를 덮쳤다',-0.6),false);
  assert.equal(koreaCauseLine('반도체 강세에 코스피가 2% 상승했다',-2),false);
  assert.equal(koreaCauseLine('코스피가 2% 하락했다',-2),false);
  assert.equal(koreaCauseLine('외국인 매도에 코스피는 하락 출발이 예상된다',-2),false);
  assert.equal(koreaCauseLine('CPI 충격에 뉴욕 증시와 코스피가 급락했다',-2),false);
  assert.equal(koreaCauseLine('전날 외국인 매도에 코스피가 하락했다',-2),false);
  assert.equal(koreaCauseLine('반도체 강세에 코스피가 2% 상승했다',2),true);
  // review a8604af
  for(const [line,change] of [
    ['지난 9일 외국인 매도에 코스피가 급락했다',-2],['10일 외국인 매도에 코스피가 하락했다',-2],
    ['외국인 매도에 코스피가 추가 하락할 수 있다',-2],['금리 부담에 코스피가 하락 압력을 받을 것으로 보인다',-2],
    ['CPI 충격에 코스피가 하락세를 이어갈 우려가 크다',-2],['반도체 약세에 홍콩 증시와 코스피가 급락했다',-2],
    ['금리 부담에 코스피200 선물이 급락했다',-2],['차익실현 매물에 코스피가 상승분 일부를 반납했다',2],
    ['저가 매수세 유입에 코스피가 하락폭을 줄였다',-2],['외국인 매도에 코스피가 하락 출발했다',-2],['변동성 확대에 코스피가 급등락했다',2],
  ] as const)assert.equal(koreaCauseLine(line,change),false,line);
});

test('korea cause lead: quoted size far from the close is rejected', () => {
  assert.equal(koreaCauseLine('외국인 매도에 코스피가 1% 하락했다', -5.36), false);
  assert.equal(koreaCauseLine('외국인 매도에 코스피가 5% 넘게 하락했다', -5.36), true);
  assert.equal(koreaCauseLine('외국인 매도에 코스피가 5.36% 급락했다', -5.36), true);
  assert.equal(koreaCauseLine('외국인 매도에 코스피가 4% 넘게 하락했다', -5.36), true);
  assert.equal(koreaCauseLine('외국인 매도에 코스피가 5%대 하락했다', -5.36), true);
  assert.equal(koreaCauseLine('외국인 매도에 코스피가 6% 하락했다', -5.36), false);
  assert.equal(koreaCauseLine('외국인 매도에 코스피가 2% 이상 하락했다', -1.2), false);
  assert.equal(koreaCauseLine('외국인 매도에 코스피가 4%대 하락했다', -5.36), false);
});
