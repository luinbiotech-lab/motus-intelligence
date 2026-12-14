import test from 'node:test';
import assert from 'node:assert/strict';
import {collectMarketResearch,collectKbBrokerResearch,collectGoldmanBrokerResearch,selectMarketResearch,type ResearchFeed} from '../src/operations/market-research-feeds.js';
const feed:ResearchFeed={publisher:'Test Finance',url:'https://news.example.com/rss',domains:['news.example.com'],region:'US_MARKET',kind:'FINANCIAL_MEDIA'};
const xml='<rss><channel>'+
'<item><title>Nasdaq stocks rise as analysts study earnings</title><link>https://news.example.com/markets/article-1</link><pubDate>Wed, 28 Oct 2026 13:00:00 GMT</pubDate><description>Headlines only</description></item>'+
'<item><title>Cooking recipes for autumn</title><link>https://news.example.com/life/recipe</link><pubDate>Wed, 28 Oct 2026 12:00:00 GMT</pubDate></item>'+
'<item><title>Stocks jump on fake third-party domain</title><link>https://other.example.org/markets</link><pubDate>Wed, 28 Oct 2026 12:00:00 GMT</pubDate></item>'+
'<item><title>Markets jump from future</title><link>https://news.example.com/markets/future</link><pubDate>Wed, 29 Oct 2026 13:00:00 GMT</pubDate></item>'+
'</channel></rss>';
test('financial media intake keeps only dated market headlines on the approved publisher domain',()=>{
 const result=selectMarketResearch(xml,feed,'2026-10-28T14:00:00Z');
 assert.equal(result.length,1);assert.equal(result[0]?.publisher,'Test Finance');assert.equal(result[0]?.kind,'FINANCIAL_MEDIA');assert.equal(result[0]?.headline,'Nasdaq stocks rise as analysts study earnings');
});
test('RSS publisher outage is recorded without fabricating research',async()=>{
 const collector=await collectMarketResearch('US_MARKET','2026-10-28T14:00:00Z',(async()=>new Response('blocked',{status:403})) as typeof fetch,[feed]);
 assert.equal(collector.entries.length,0);assert.equal(collector.audit[0]?.error,'FEED_HTTP_403');
});
test('RSS feed passes through published market headlines with provenance',async()=>{
 const collector=await collectMarketResearch('US_MARKET','2026-10-28T14:00:00Z',(async()=>new Response(xml,{status:200})) as typeof fetch,[feed]);
 assert.equal(collector.entries.length,1);assert.equal(collector.entries[0]?.url,'https://news.example.com/markets/article-1');assert.equal(collector.audit[0]?.status,'PASS');
});

test('first-party KB research site yields broker-labeled dated report reference without invented opinions',async()=>{
 const html='<div class="grp__item"><h2>KB Core View</h2><a onclick="toParent(\'/detailView.able?documentid=20261021144128693K\');"><div class="tit">금리와 인플레의 중심 이동</div><div class="date">2026. 10. 21</div></a></div>';
 const result=await collectKbBrokerResearch('2026-10-28T14:00:00Z',(async()=>new Response(html,{status:200})) as typeof fetch);
 assert.equal(result.entries.length,1);assert.equal(result.entries[0]?.kind,'BROKER_RESEARCH');assert.equal(result.entries[0]?.publisher,'KB증권 리서치');
 assert.equal(result.entries[0]?.publishedAt,'2026-10-21T00:00:00.000Z');
 assert.ok(result.entries[0]?.url.endsWith('documentid=20261021144128693K'));
});

test('Goldman Sachs first-party insights are dated and broker-labeled without invented targets',async()=>{
 const html='<a href="/insights/articles/will-30-year-us-treasury-yields-climb-higher"><div>Markets</div><h3>Will 30-Year US Treasury Yields Climb Higher?</h3><div>Oct 6, 2026</div></a>';
 const result=await collectGoldmanBrokerResearch('2026-10-28T14:00:00Z',(async()=>new Response(html)) as typeof fetch);
 assert.equal(result.entries.length,1);assert.equal(result.entries[0]?.kind,'BROKER_RESEARCH');
 assert.equal(result.entries[0]?.publisher,'Goldman Sachs');assert.equal(result.entries[0]?.publishedAt,'2026-10-06T00:00:00.000Z');
 assert.ok(result.entries[0]?.url.startsWith('https://www.goldmansachs.com/insights/articles/'));
});

test('KB public report-card bullets become first-party evidence for the same dated report',async()=>{
 const html='<div class="grp__item"><h2>KB Core View</h2><a onclick="toParent(\'/detailView.able?documentid=20261021144128693K\');"><div class="tit">금리와 물가 전망</div><div class="date">2026. 10. 21</div><ul class="has-dot"><li>주식: 견조한 실적 흐름과 AI 투자</li><li>채권: 금리 변동성에 유의</li><li>대체: 과도한 추가 문장은 제외</li></ul></a></div>';
 const result=await collectKbBrokerResearch('2026-10-28T14:00:00Z',(async()=>new Response(html)) as typeof fetch);
 assert.deepEqual(result.entries[0]?.evidence,['주식: 견조한 실적 흐름과 AI 투자','채권: 금리 변동성에 유의']);
 assert.equal(result.entries[0]?.publishedAt,'2026-10-21T00:00:00.000Z');
});

test('a feed item re-dated after an update keeps its first-publication day from the URL (CNBC 12/04 → 12/10 case)',()=>{
 const cnbc='<rss><channel>'+
 '<item><title>Junk bond yields top 18% as CCC stress grows. What it means for fund investors</title><link>https://news.example.com/2026/12/04/junk-bond-ccc-yields-bond-funds.html</link><pubDate>Thu, 10 Dec 2026 12:42:37 GMT</pubDate></item>'+
 '<item><title>Stocks slide as AI funding worries return</title><link>https://news.example.com/2026/12/10/stocks-ai-funding.html</link><pubDate>Thu, 10 Dec 2026 21:30:00 GMT</pubDate></item>'+
 '</channel></rss>';
 const result=selectMarketResearch(cnbc,feed,'2026-12-10T22:00:00Z');
 assert.deepEqual(result.map(item=>item.url),['https://news.example.com/2026/12/10/stocks-ai-funding.html']);
 assert.equal(result[0]?.publishedAt,'2026-12-10T21:30:00.000Z');
});
test('a URL date one day before the feed date inside the window is printed with the URL day',()=>{
 const late='<rss><channel><item><title>Stocks fall into the close</title><link>https://news.example.com/2026/12/09/stocks-close.html</link><pubDate>Thu, 10 Dec 2026 02:00:00 GMT</pubDate></item></channel></rss>';
 const result=selectMarketResearch(late,feed,'2026-12-10T22:00:00Z');
 assert.equal(result[0]?.publishedAt.slice(0,10),'2026-12-09');
});
