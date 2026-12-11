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
});
