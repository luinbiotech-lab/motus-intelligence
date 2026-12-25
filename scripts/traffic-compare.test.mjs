import test from 'node:test';import assert from 'node:assert/strict';
import {metrics,compare,table} from './traffic-compare.mjs';
test('traffic compare: missing data stays null, never 0; deltas only between numbers', () => {
  const day=metrics({input:{pageviews:{sevenDays:260},indexStatus:{indexed:2,inspections:[{coverageState:'A'},{coverageState:'A'},{error:'X'}],recrawlSinceFix:{recrawled:1,republished:{count:5,crawledAfterRepublish:2,indexed:1}}},searchConsole:{pages:[{clicks:1,impressions:3},{impressions:2}]}},naver:null,bing:{summary:{inIndex:22}}});
  assert.equal(day.views7d,260);assert.deepEqual(day.sampleCoverage,{A:2,X:1});assert.equal(day.scClicks,1);assert.equal(day.scImpressions,5);
  assert.equal(day.naverBlogFound,null);assert.equal(day.bingInIndex,22);assert.deepEqual(day.republished,{count:5,crawledAfterRepublish:2,indexed:1});
  const base=metrics({input:{pageviews:{sevenDays:192},indexStatus:{indexed:2}}});
  const rows=compare(base,day);const v=rows.find(r=>r.metric==='views7d');assert.equal(v.delta,68);
  assert.equal(rows.find(r=>r.metric==='naverBlogFound').delta,null);
  const md=table(rows,'2026-12-24','2026-12-31');assert.ok(md.includes('| views7d | 192 | 260 | +68 |'));assert.ok(md.includes('데이터 미연결'));
});
