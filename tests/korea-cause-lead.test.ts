import test from 'node:test';
import assert from 'node:assert/strict';
import {pinKoreaWording} from '../src/publishers/press-article.js';
// 12/27 Korea template variation: these tests check the facts of the first wording (korea-wording.test.ts covers all three).
pinKoreaWording(0);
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

test('12/11 down day: the "도 지수보다 많이 내렸다" group follows the lead decliners, before the stocks that fell less', () => {
  const body=koreaPressText(view).stockParagraphs.join(' ');
  const more=body.indexOf('삼성전자(-5.89%)도 지수보다 많이 내렸다'),less=body.indexOf('지수보다 덜 내렸다');
  assert.ok(more>0&&less>more,body);
  assert.match(body,/^15시 30분 정규장 마감 기준으로 삼성전기가 8\.21% 내린 89만5천원, SK하이닉스가 8\.12% 내린 116만5천원에 거래를 마쳤다\. 삼성전자\(-5\.89%\)도/);
  assert.match(body,/엔키화이트햇\(\+230\.30%, 넥스트레이드 포함 17시 13분 시세\)은 정규장 종가가 아니다\./);
});

test('12/14: a bond-market wire is not quoted as the stock cause; the next equity quote is used', () => {
  const view14=JSON.parse(readFileSync(new URL('../../tests/fixtures/korea-view-20261214.json',import.meta.url),'utf8')) as KoreaMarketDailyViewModel;
  const text=koreaPressText(view14).paragraphs.join(' ');
  assert.doesNotMatch(text,/국고채 금리/);
  assert.match(text,/연합인포맥스는 "지수는 이번 주 마이크론·오라클 실적을 앞두고 관망세에 5,100선 위에서 소폭 등락했다"고 전했다\./);
});

test('12/15 (KOSPI -2.36%): a headline-form sentiment cause from the wire leads, not the side remark', () => {
  const view15=JSON.parse(readFileSync(new URL('../../tests/fixtures/korea-view-20261215.json',import.meta.url),'utf8')) as KoreaMarketDailyViewModel;
  const p=koreaPressText(view15).paragraphs;
  assert.equal(p[1],'연합뉴스는 "AI 투자 불확실성·추가 긴축 우려에 투자심리 위축"이라고 전했다.');
  assert.doesNotMatch(p.join(' '),/ETF\)의 이례적으로 큰 연말 분배금/,'only one wire quote is printed');
});

test('a sentiment phrase leads only on a 1%+ day in its own direction, and never as a forecast', () => {
  const view15=JSON.parse(readFileSync(new URL('../../tests/fixtures/korea-view-20261215.json',import.meta.url),'utf8')) as KoreaMarketDailyViewModel;
  const flip=structuredClone(view15);
  const cause=(flip.deepSections??[]).filter(item=>/causes/.test(item.key)).flatMap(item=>item.paragraphs)[0]!;
  cause.text=cause.text.replace('투자심리 위축','투자심리 개선');
  const p=koreaPressText(flip).paragraphs;
  assert.doesNotMatch(p.join(' '),/투자심리 개선/,'an up-mood phrase on a down day is not printed');
  cause.text=cause.text.replace('AI 투자 불확실성·추가 긴축 우려에 투자심리 개선','긴축 우려에 투자심리 위축 전망');
  assert.doesNotMatch(koreaPressText(flip).paragraphs.join(' '),/위축 전망/);
});
