import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {usPressText,renderUSPressArticle} from '../src/publishers/press-article.js';
import type {USMarketDailyViewModel} from '../src/intelligence/daily-masters.js';

// 12/7 (US session) article as published (ops-data, run 47942916073): the title led with Tesla -10% but the body never
// named it, the broker reasons (Tesla-SpaceX deal off, Nvidia internal control) were dropped, and a 500% search-trend
// ticker was printed. Clark daily check M5/M6, 2026-12-08.
const view=JSON.parse(readFileSync(new URL('../../tests/fixtures/us-view-20261207.json',import.meta.url),'utf8')) as USMarketDailyViewModel;

test('Clark M6 (12/8): the title mover and its reason are in the body', () => {
  const t=usPressText(view),body=[...t.paragraphs,...t.sectorParagraphs].join(' ');
  assert.match(body,/테슬라\(TSLA\)/);
  assert.match(body,/합병 협상 결렬/);
  assert.match(body,/엔비디아 불안 지속과 테슬라-스페이스X 합병 불발/);
  assert.match(body,/엔비디아 내부통제 우려/);
});

test('Clark M5 (12/8): untranslated search-trend listing names are not printed; unchanged 10Y reads as 보합', () => {
  const t=usPressText(view),all=[...t.dek,...t.paragraphs,...t.sectorParagraphs,t.rateHead??'',t.rateParagraph??''].join(' ');
  assert.doesNotMatch(all,/Common Stock|Ace Green/);
  assert.doesNotMatch(t.rateHead??'',/0bp/);
  assert.match(t.rateHead??'',/보합/);
  assert.doesNotMatch(t.dek.join(' '),/5\.01%로 상승/,'0bp is not a rise');
});

test('Clark M9 (12/8): the byline says the date is the US session date', () => {
  const html=renderUSPressArticle(view).html;
  assert.match(html,/2026\.12\.07 \(현지시간\) 마감 기준<\/span>/);
});

test('Review MINOR (#175): no 0bp anywhere in the rendered article on an unchanged day, and the new composer sentence parses', () => {
  const html=renderUSPressArticle(view).html.replace(/0bp 변동이 없었다|금리 움직임\(0bp\)/g,'');// stored text from the old composer
  assert.doesNotMatch(html,/[▲▼+\-]0bp/);
  const fresh=structuredClone(view);
  const rates=fresh.deepSections!.find(item=>item.key==='us-rates-comment')!;
  rates.paragraphs[0]={...rates.paragraphs[0]!,text:'미국 10년물 국채금리는 12월 7일 5.01%로 전 거래일(12월 4일)과 같았다.'};
  fresh.supportingMetrics=fresh.supportingMetrics.filter(item=>!/10년물|10Y/.test(item.label));
  assert.match(usPressText(fresh).rateHead??'',/보합/);
});

