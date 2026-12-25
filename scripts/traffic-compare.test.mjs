import test from 'node:test';import assert from 'node:assert/strict';
import {metrics,compare,table} from './traffic-compare.mjs';
const ins=(rows)=>({state:'PASS',indexed:rows.filter(r=>r.verdict==='PASS').length,inspections:rows});
test('traffic compare: missing data stays null, never 0; deltas only between numbers; common URLs compared', () => {
  const day=metrics({input:{pageviews:{state:'PASS',sevenDays:260},
    indexStatus:{...ins([{url:'a',source:'fixed',verdict:'PASS',coverageState:'제출되고 색인이 생성되었습니다.'},{url:'b',source:'recent',verdict:'NEUTRAL',coverageState:'크롤링됨 - 현재 색인이 생성되지 않음'},{url:'c',source:'recent',error:'X'}]),
      recrawlSinceFix:{recrawled:1,republished:{count:5,crawledAfterRepublish:2,indexed:1}}},
    searchConsole:{state:'PASS',range:['2026-12-23','2026-12-31'],lastDataDate:'2026-12-30',pages:[{clicks:1,impressions:3},{impressions:2}]}},
    naver:{summary:{measured:0,siteFound:0,naverBlogFound:0}},bing:{state:'MEASURED',summary:{inIndex:22,crawlDate:'2026-12-30'}}});
  assert.equal(day.views7d,260);assert.equal(day.fixedIndexed,1);assert.equal(day.scClicksWindow,1);assert.equal(day.scImpressionsWindow,5);
  assert.equal(day.scWindow,'2026-12-23~2026-12-31 (last data 2026-12-30)');
  assert.equal(day.naverWebFound,null,'nothing measured is not 0');assert.equal(day.bingInIndex,22);
  const base=metrics({input:{pageviews:{state:'PASS',sevenDays:192},indexStatus:ins([{url:'a',verdict:'NEUTRAL'},{url:'b',verdict:'NEUTRAL'},{url:'z',verdict:'PASS'}]),searchConsole:{state:'FAILED',pages:[]}},bing:{state:'FAILED'}});
  assert.equal(base.scClicksWindow,null,'a failed collector is not 0');assert.equal(base.bingInIndex,null);
  const rows=compare(base,day);const get=k=>rows.find(r=>r.metric===k);
  assert.equal(get('views7d').delta,68);assert.equal(get('commonUrls').day,2);assert.deepEqual([get('commonIndexed').base,get('commonIndexed').day],[0,1]);
  const md=table(rows,'2026-12-24','2026-12-31');assert.ok(md.includes('| views7d | 192 | 260 | +68 |'));assert.ok(md.includes('데이터 미연결'));assert.ok(!md.includes('_verdicts'));
});
