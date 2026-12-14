import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {usPressText} from '../src/publishers/press-article.js';
import type {USMarketDailyViewModel} from '../src/intelligence/daily-masters.js';

// MO-76: the 2026-12-10 (ET) US close as published 12/11 08:42 KST (ops-data data/operations/2026-12-11/us/published-unit.json viewModel).
// Paragraph wording since #217 (usSectorSentence); this PR keeps only the head fix.
// All 11 SPDR sector ETFs fell; the article said '필수소비재 하락·기술 하락' and '필수소비재가 1.62% 내려 가장 강했고'.
const dec10=():USMarketDailyViewModel=>JSON.parse(readFileSync(new URL('../../tests/fixtures/us-20261210-view.json',import.meta.url),'utf8'));
const us1126=():USMarketDailyViewModel=>JSON.parse(readFileSync(new URL('../../tests/fixtures/us-20261126-view.json',import.meta.url),'utf8'));

test('all sectors down: the smallest fall is not called the strongest',()=>{
  const t=usPressText(dec10());
  assert.equal(t.sectorHead,'업종 11개 모두 하락…기술 4.15% 하락 가장 커');
  assert.equal(t.sectorParagraphs[0],'S&P 500 업종 ETF 11종이 모두 내렸다. 필수소비재가 1.62% 내려 하락 폭이 가장 작았고 기술은 4.15% 내려 가장 약했다.');
  assert.doesNotMatch([t.sectorHead,...t.sectorParagraphs].join(' '),/가장 강했/);
});

test('all sectors up: the smallest rise reads as the smallest rise',()=>{
  const v=dec10();
  const sec=(v.deepSections??[]).find(item=>item.key==='us-sectors-stocks')!;
  sec.bars=sec.bars!.map(bar=>({...bar,value:-bar.value}));
  const t=usPressText(v);
  assert.equal(t.sectorHead,'업종 11개 모두 상승…기술 4.15% 상승 가장 커');
  assert.equal(t.sectorParagraphs[0],'S&P 500 업종 ETF 11종이 모두 올랐다. 기술이 4.15% 올라 가장 강했고 소재(3.92%)·산업재(3.63%)도 올랐다. 필수소비재는 1.62% 올라 상승 폭이 가장 작았다.');
});

test('mixed day keeps the published wording (2026-11-26 article)',()=>{
  const t=usPressText(us1126());
  assert.match(t.sectorHead??'',/…업종 11개 중 \d+개 상승$/);
  assert.match(t.sectorParagraphs[0]!,/가장 강했고/);
});
