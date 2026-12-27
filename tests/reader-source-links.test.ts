// #196 (indexing, 2026-12-24): the press source list links no raw data endpoint (JSON/CSV/XML).
import test from 'node:test';
import assert from 'node:assert/strict';
import {expandSourceGroup,pinKoreaWording} from '../src/publishers/press-article.js';
// 12/27 Korea template variation: these tests check the facts of the first wording (korea-wording.test.ts covers all three).
pinKoreaWording(0);
import {readFileSync} from 'node:fs';
import {readerSourceUrl} from '../src/publishers/source-links.js';
import {renderKoreaPressArticle,renderUSPressArticle} from '../src/publishers/press-article.js';
import {buildProductionVerification} from '../src/production/verification-artifact.js';
import type {InternalSourceAuditEntry} from '../src/operations/internal-live-daily.js';
import type {KoreaMarketDailyViewModel,USMarketDailyViewModel} from '../src/intelligence/daily-masters.js';

const RAW=/https:\/\/(?:query[12]\.finance\.yahoo\.com|api\.stock\.naver\.com|m\.stock\.naver\.com\/api\/|fred\.stlouisfed\.org\/graph\/fredgraph\.csv|home\.treasury\.gov\/[^"]*\/pages\/xml)/;
const hrefs=(html:string)=>[...html.matchAll(/<a\b[^>]*href="([^"]+)"/g)].map(match=>match[1]!.replace(/&amp;/g,'&'));

test('raw endpoints map to the same series\' reader page, or to no link', () => {
  assert.equal(readerSourceUrl('https://query1.finance.yahoo.com/v8/finance/chart/%5EGSPC?period1=1&period2=2&interval=1d'),'https://finance.yahoo.com/quote/%5EGSPC/history/');
  assert.equal(readerSourceUrl('https://query2.finance.yahoo.com/v8/finance/chart/005930.KS?range=5d&interval=1d'),'https://finance.yahoo.com/quote/005930.KS/history/');
  assert.equal(readerSourceUrl('https://query1.finance.yahoo.com/v8/finance/chart/DX-Y.NYB?period1=1'),'https://finance.yahoo.com/quote/DX-Y.NYB/history/');
  assert.equal(readerSourceUrl('https://fred.stlouisfed.org/graph/fredgraph.csv?id=DJIA&cosd=2019-04-25'),'https://fred.stlouisfed.org/series/DJIA');
  assert.equal(readerSourceUrl('https://home.treasury.gov/resource-center/data-chart-center/interest-rates/pages/xml?data=daily_treasury_yield_curve&field_tdr_date_value=2026'),'https://home.treasury.gov/resource-center/data-chart-center/interest-rates/TextView?type=daily_treasury_yield_curve&field_tdr_date_value=2026');
  assert.equal(readerSourceUrl('https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/all/202612?type=daily_treasury_yield_curve&field_tdr_date_value_month=202612'),'https://home.treasury.gov/resource-center/data-chart-center/interest-rates/TextView?field_tdr_date_value_month=202612&type=daily_treasury_yield_curve');
  for(const raw of ['https://query1.finance.yahoo.com/v7/finance/spark?symbols=NVDA,MSFT&range=5d','https://query1.finance.yahoo.com/v1/finance/trending/US?count=20','https://m.stock.naver.com/api/index/KOSPI/price?pageSize=10&page=1','https://api.stock.naver.com/marketindex/exchange/FX_USDKRW','https://m.stock.naver.com/api/stock/480200/price?pageSize=5&page=1','https://example.com/data/feed.json'])assert.equal(readerSourceUrl(raw),null,raw);
  // Articles, broker PDFs and official pages are linked as they are.
  for(const url of ['https://www.yna.co.kr/view/AKR20261221122851008','https://stock.pstatic.net/stock-research/market/40/20261211_market_661.pdf','https://www.nyse.com/trade/hours-calendars','https://m.stock.naver.com/research/company/123'])assert.equal(readerSourceUrl(url),url);
});

const korea=()=>JSON.parse(readFileSync('tests/fixtures/korea-view-20261222.json','utf8')) as KoreaMarketDailyViewModel;
const us=()=>JSON.parse(readFileSync('tests/fixtures/us-view-20261210.json','utf8')) as USMarketDailyViewModel;

test('Korea and US press articles link no raw data endpoint and keep every source as attribution', () => {
  for(const [view,html] of [[korea(),renderKoreaPressArticle(korea()).html],[us(),renderUSPressArticle(us()).html]] as const){
    const links=hrefs(html);
    assert.deepEqual(links.filter(url=>RAW.test(url)),[],'no raw endpoint is linked');
    const sources=html.slice(html.indexOf('data-section="sources"'),html.indexOf('data-section="telegram"'));
    // 12/27: a grouped line counts once per label it names.
    const groupedLabels=[...sources.matchAll(/<li\b[^>]*data-source-group="1"[^>]*>([^<]*)<\/li>/g)].map(m=>(expandSourceGroup(m[1]!.replace(/&amp;/g,'&'))??[]).length);
    const entries=(sources.match(/<li\b/g)??[]).length+groupedLabels.reduce((a,b)=>a+b-1,0),plain=(sources.match(/data-source-plain="1"/g)??[]).length;
    assert.ok(plain>0,'raw endpoints without a reader page are printed as text');
    assert.match(sources,new RegExp(`출처 ${entries}건 보기`),'the count matches the listed entries');
    const rawCount=view.sources.filter(source=>RAW.test(source.url)).length,before=view.sources.length;
    assert.ok(links.length<=before+15,'link count does not grow');
    assert.ok(rawCount>=10,`fixture carries the raw endpoints measured on 12/24 (${rawCount})`);
  }
  const usHtml=renderUSPressArticle(us()).html;
  assert.match(usHtml,/href="https:\/\/finance\.yahoo\.com\/quote\/%5EGSPC\/history\/"/);
  assert.match(usHtml,/href="https:\/\/fred\.stlouisfed\.org\/series\/DJIA"/);
  assert.match(usHtml,/href="https:\/\/home\.treasury\.gov\/resource-center\/data-chart-center\/interest-rates\/TextView\?/);
});

test('production verification accepts reader pages and plain attribution, and still holds a missing source', () => {
  const view=korea(),render=renderKoreaPressArticle(view),at='2026-12-22T08:10:00Z';
  const audit:InternalSourceAuditEntry[]=view.sources.map((item,index)=>({sourceId:'s:'+index,category:'KOREA_MARKET' as const,url:item.url,status:'PASS' as const,recordCount:1,collectedAt:at,error:null}));
  const payload=(html:string)=>({schemaVersion:'1.0',session:{state:'COMPLETED',observedDate:view.sessionDate,completedAt:at},unit:{publicationId:view.publicationId,category:'KOREA_MARKET',observedDate:view.sessionDate,title:view.title,label:render.label,sourceCount:view.sources.length,itemCount:1,readiness:'READY',viewModel:view,render:{...render,html}}}) as unknown as Parameters<typeof buildProductionVerification>[0];
  assert.equal(buildProductionVerification(payload(render.html),'internal',audit,at).sourceLinksPass,true);
  // A plain entry removed from the list, or a reader-page link removed, fails the gate.
  const withoutPlain=render.html.replace(/<li data-source-plain="1"[^>]*>[^<]*<\/li>/,'');
  assert.equal(buildProductionVerification(payload(withoutPlain),'internal',audit,at).sourceLinksPass,false);
  const withoutReader=render.html.replace(/<li[^>]*><a href="https:\/\/finance\.yahoo\.com\/quote\/[^"]+"[^>]*>[^<]*<\/a><\/li>/,'');
  assert.equal(buildProductionVerification(payload(withoutReader),'internal',audit,at).sourceLinksPass,false);
  // #196 review (12/26): every source anchor turned into a plain entry (names still shown) must fail; plain text never stands alone.
  const allPlain=render.html.replace(/<li([^>]*)><a href="https?:\/\/[^"]+"[^>]*>([^<]*)<\/a>(.*?)<\/li>/g,'<li data-source-plain="1">$2$3</li>');
  assert.doesNotMatch(allPlain.slice(allPlain.indexOf('data-section="sources"')>=0?allPlain.indexOf('data-section="sources"'):0),/<li[^>]*><a href=/);
  assert.equal(buildProductionVerification(payload(allPlain),'internal',audit,at).sourceLinksPass,false);
});
