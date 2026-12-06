import test from 'node:test';
import assert from 'node:assert/strict';
import {createFirstSplitDailyProductionRun} from '../src/intelligence/split-daily-production.js';
import type {USMarketDailyViewModel} from '../src/intelligence/daily-masters.js';
import {renderUSEditorialArticle} from '../src/publishers/editorial-article.js';

function coreView() {
  const unit = createFirstSplitDailyProductionRun().units.find(item => item.category === 'US_MARKET')!;
  const view = structuredClone(unit.viewModel) as USMarketDailyViewModel;
  view.marketHistory.series = view.marketHistory.series.slice(0, 3);
  return view;
}
test('verified three-core-index history renders when optional Russell is unavailable', () => {
  const view = coreView();
  const html = renderUSEditorialArticle(view).html;
  // Press layout (owner card 2026-12-01): the closes are written in the text and the table, not drawn as chart cards.
  assert.match(html, /data-history-status="verified"/);
  for (const series of view.marketHistory.series) {
    assert.ok(html.includes(({'Nasdaq':'나스닥','Dow Jones':'다우존스','Russell 2000':'러셀 2000'} as Record<string,string>)[series.label] ?? series.label.replaceAll('&', '&amp;')));
    assert.ok(html.includes(series.latestClose.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})));
  }
  assert.doesNotMatch(html, /러셀 2000/);
});
test('missing core index and invalid series still fail closed in renderer', () => {
  // An unverified history prints no index close at all (the summary sentence only).
  const missing = coreView();
  missing.marketHistory.series.pop();
  const a = renderUSEditorialArticle(missing).html;
  assert.match(a, /data-history-status="fallback"/);assert.doesNotMatch(a, /data-section="press-table"[\s\S]*S&amp;P 500<\/td>/);
  const invalid = coreView();
  invalid.marketHistory.series[0]!.closes.pop();
  const b = renderUSEditorialArticle(invalid).html;
  assert.match(b, /data-history-status="fallback"/);assert.doesNotMatch(b, /뉴욕증권거래소\(NYSE\)에서/);
});
