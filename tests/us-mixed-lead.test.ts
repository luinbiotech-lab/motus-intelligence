import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {usMixedSplit,usPressText} from '../src/publishers/press-article.js';
import type {USMarketDailyViewModel} from '../src/intelligence/daily-masters.js';

// 12/11 (US session) view as published (ops-data 2026-12-12/us/published-unit.json): a mixed day whose lead said only
// '혼조세로 마감했다' and went to sector ETFs, while Broadcom +8.72% and SOX +4.24% carried the Nasdaq. Clark M5, 12/12.
const view=JSON.parse(readFileSync(new URL('../../tests/fixtures/us-view-20261211.json',import.meta.url),'utf8')) as USMarketDailyViewModel;

test('Clark M5 (12/12): a mixed-day lead names which indexes rose and fell and the chip group that stood out', () => {
  const lead=usPressText(view).paragraphs[0]!;
  assert.match(lead,/^11일\(현지시간\) 뉴욕증시 3대 지수가 혼조세로 마감했다\. 브로드컴이 8% 넘게 급등하는 등 반도체주가 강세를 보인 가운데 S&P 500지수와 나스닥지수는 각각 0\.28%, 1\.09% 올랐고, 다우지수는 0\.31% 내렸다\. 업종별로는 커뮤니케이션이 1\.32% 올라 가장 강했고 에너지는 4\.81% 내려 가장 약했다\.$/);
  // Paired as a concurrent move, never stated as the cause.
  assert.doesNotMatch(lead,/때문|영향으로|덕분|힘입어/);
});

test('the chip clause needs SOX 2%+ in the Nasdaq direction; a non-chip mover is never called a chip stock', () => {
  const main=[{key:'dow-jones',short:'다우',change:0.5},{key:'sp500',short:'S&P',change:-0.2},{key:'nasdaq',short:'나스닥',change:-1.3}];
  assert.equal(usMixedSplit(main,{change:2.5},{name:'애플',change:4}),' 다우지수는 0.50% 올랐고, S&P 500지수와 나스닥지수는 각각 0.20%, 1.30% 내렸다.');
  assert.equal(usMixedSplit(main,{change:-1.5},{name:'엔비디아',change:-4}),' 다우지수는 0.50% 올랐고, S&P 500지수와 나스닥지수는 각각 0.20%, 1.30% 내렸다.');
  assert.equal(usMixedSplit(main,{change:-3},{name:'애플',change:-4}),' 반도체주가 약세를 보인 가운데 다우지수는 0.50% 올랐고, S&P 500지수와 나스닥지수는 각각 0.20%, 1.30% 내렸다.');
  assert.equal(usMixedSplit(main,{change:-3},{name:'엔비디아',change:-4.2}),' 엔비디아가 4% 넘게 하락하는 등 반도체주가 약세를 보인 가운데 다우지수는 0.50% 올랐고, S&P 500지수와 나스닥지수는 각각 0.20%, 1.30% 내렸다.');
  assert.equal(usMixedSplit(main.map(item=>({...item,change:Math.abs(item.change)})),{change:3},undefined),'','not mixed');
});

test('a day when all three moved together keeps its lead', () => {
  const up={...view,marketHistory:{...view.marketHistory,series:view.marketHistory.series.map(s=>({...s,latestChangePct:Math.abs(s.latestChangePct)}))}} as USMarketDailyViewModel;
  const lead=usPressText(up).paragraphs[0]!;
  assert.doesNotMatch(lead,/각각|반도체주가/);
});

test('review 00c2ffd: a flat index, an exact whole-number move and a non-chip name that contains a chip name', () => {
  const main=[{key:'dow-jones',short:'다우',change:-0.3},{key:'sp500',short:'S&P',change:0},{key:'nasdaq',short:'나스닥',change:1.09}];
  assert.equal(usMixedSplit(main,{change:3},{name:'엔비디아',change:3}),' 엔비디아가 3% 상승하는 등 반도체주가 강세를 보인 가운데 나스닥지수는 1.09% 올랐고, 다우지수는 0.30% 내렸고, S&P 500지수는 보합으로 마감했다.');
  assert.equal(usMixedSplit(main,{change:3},{name:'인텔리아',change:6}),' 반도체주가 강세를 보인 가운데 나스닥지수는 1.09% 올랐고, 다우지수는 0.30% 내렸고, S&P 500지수는 보합으로 마감했다.');
});

test('review 00c2ffd: when every sector fell, the strongest is the one that fell least', () => {
  const down={...view,deepSections:view.deepSections!.map(s=>s.key==='us-sectors-stocks'?{...s,bars:(s.bars??[]).map(bar=>({...bar,value:-Math.abs(bar.value)-0.1}))}:s)} as USMarketDailyViewModel;
  const lead=usPressText(down).paragraphs[0]!;
  assert.match(lead,/내려 하락 폭이 가장 작았고 .+ 내려 가장 약했다\.$/);
});
