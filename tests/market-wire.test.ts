import test from 'node:test';
import assert from 'node:assert/strict';
import {causalSentence,collectWireCloses,contradictsDirection,isCloseReport,parseWireFeed,selectWireReports,usCloseUtc,wireMissSummary,wireTime,wireWindow,type WireReport} from '../src/operations/market-wire.js';
import {composeKoreaDeepSections,composeUSDeepSections} from '../src/operations/market-deep-sections.js';

// Synthetic fixtures in the feed formats observed on the wire RSS endpoints (RFC 822 dates; bare KST dates).
const rfcFeed=`<rss><channel>
<item><title><![CDATA[AI 투자 우려 재점화…뉴욕증시 일제히 하락(종합)]]></title><link>https://example.test/wire/a1</link><pubDate>Fri, 30 Oct 2026 06:30:36 +0900</pubDate><description><![CDATA[(뉴욕=통신) 홍길동 특파원 = 29일(현지시간) 미국 뉴욕 증시 3대 지수가 일제히 하락 마감했다.]]></description></item>
<item><title><![CDATA[뉴욕증시, 기업 실적 소화하며 하락 출발]]></title><link>https://example.test/wire/a0</link><pubDate>Thu, 29 Oct 2026 23:05:00 +0900</pubDate><description><![CDATA[개장 직후 기사.]]></description></item>
</channel></rss>`;
const bareFeed=`<rss><channel>
<item><title>[뉴욕증시] 대형 기술주 흔들린다…나스닥 1.38%↓</title><link>https://example.test/wire/b1</link><description><![CDATA[뉴욕증시의 3대 주가지수가 동반 하락했다.대형 기술주의 3분기 실적이 예상에 못 미치면서 시장에 충격을 줬고 기술주 전반의 투심이 꺾였다.다우지수는 132.54포인트(0.25%) 떨어진 52,342.56에 마감했다.]]></description><pubDate>2026-10-30 05:54:11</pubDate></item>
<item><title>[뉴욕증시-1보] 대형 기술주 흔들린다…나스닥 1.38%↓</title><link>https://example.test/wire/b0</link><description><![CDATA[1보.]]></description><pubDate>2026-10-30 05:12:33</pubDate></item>
<item><title>[증시-마감] 코스피, 대형주 실망에 1.24% 하락</title><link>https://example.test/wire/b2</link><description><![CDATA[코스피가 대형 반도체주의 실적 실망에 하락 마감했다.]]></description><pubDate>2026-10-29 15:41:00</pubDate></item>
</channel></rss>`;

test('wire dates: RFC 822 keeps its zone and bare dates are Korean time', () => {
  assert.equal(new Date(wireTime('Fri, 30 Oct 2026 06:30:36 +0900')).toISOString(),'2026-10-29T21:30:36.000Z');
  assert.equal(new Date(wireTime('2026-10-30 05:54:11')).toISOString(),'2026-10-29T20:54:11.000Z');
});

test('causal sentence skips the byline and index-only sentences', () => {
  assert.equal(causalSentence('(뉴욕=통신) 홍길동 특파원 = 29일(현지시간) 미국 뉴욕 증시 3대 지수가 일제히 하락 마감했다.'),null);
  assert.equal(causalSentence('뉴욕증시의 3대 주가지수가 동반 하락했다.대형 기술주의 3분기 실적이 예상에 못 미치면서 시장에 충격을 줬다.'),'대형 기술주의 3분기 실적이 예상에 못 미치면서 시장에 충격을 줬다.');
  assert.equal(causalSentence('[서울=통신] 김기자 기자 = 다우지수는 132.54포인트(0.25%) 내린 52342.56에 거래를 마쳤다.'),null);
});

test('only close reports qualify: openings, flashes and first takes do not', () => {
  assert.equal(isCloseReport('US','뉴욕증시, 기업 실적 소화하며 하락 출발'),false);
  assert.equal(isCloseReport('US','[속보]뉴욕증시, 하락 마감'),false);
  assert.equal(isCloseReport('US','[뉴욕증시-1보] 나스닥 1.38%↓'),false);
  assert.equal(isCloseReport('US','AI 투자 우려 재점화…뉴욕증시 일제히 하락(종합)'),true);
  assert.equal(isCloseReport('KOREA','[증시-마감] 코스피, 대형주 실망에 1.24% 하락'),true);
  assert.equal(isCloseReport('KOREA','[코스피·코스닥 전 거래일(29일) 주요공시]'),false);
  assert.equal(isCloseReport('KOREA','코스피, 외국인 매도에 하락 출발'),false);
  assert.equal(isCloseReport('US','코스피, 뉴욕증시 하락에 2%대 급락'),false);
  assert.equal(isCloseReport('KOREA','뉴욕증시 상승에 코스피도 오를까'),false);
  assert.equal(isCloseReport('KOREA','코스피 반등할까?'),false);
});

test('windows follow the U.S. close across daylight time and stop at Korean midnight', () => {
  assert.deepEqual(wireWindow('US','2026-10-29').map(value=>new Date(value).toISOString()),['2026-10-29T20:00:00.000Z','2026-10-30T03:00:00.000Z']);
  assert.equal(new Date(wireWindow('US','2026-11-02')[0]).toISOString(),'2026-11-02T21:00:00.000Z');
  assert.equal(new Date(wireWindow('US','2026-03-09')[0]).toISOString(),'2026-03-09T20:00:00.000Z');
  assert.equal(new Date(wireWindow('US','2026-03-06')[0]).toISOString(),'2026-03-06T21:00:00.000Z');
  assert.deepEqual(wireWindow('KOREA','2026-10-29').map(value=>new Date(value).toISOString()),['2026-10-29T06:30:00.000Z','2026-10-29T15:00:00.000Z']);
});

test('a headline naming only the opposite direction is dropped', () => {
  assert.equal(contradictsDirection('코스피, 1.2% 하락',1.1),true);
  assert.equal(contradictsDirection('코스피, 1.2% 하락',-1.2),false);
  assert.equal(contradictsDirection('뉴욕증시 혼조',0.3),false);
  assert.equal(contradictsDirection('뉴욕증시 일제히 하락',null),false);
});

test('selection keeps one close report per publisher inside the session window', () => {
  const reports=[...parseWireFeed(rfcFeed,{url:'https://example.test/a.xml',publisher:'연합뉴스'}),...parseWireFeed(bareFeed,{url:'https://example.test/b.xml',publisher:'연합인포맥스'})];
  const now=Date.parse('2026-10-29T23:30:00Z');
  const us=selectWireReports(reports,'US','2026-10-29',-0.6,now);
  assert.deepEqual(us.map(item=>item.url).sort(),['https://example.test/wire/a1','https://example.test/wire/b1']);
  assert.equal(us.find(item=>item.publisher==='연합인포맥스')!.sentence,'대형 기술주의 3분기 실적이 예상에 못 미치면서 시장에 충격을 줬고 기술주 전반의 투심이 꺾였다.');
  // A verified up session drops the down headlines; a report published after 'now' is not yet known.
  assert.equal(selectWireReports(reports,'US','2026-10-29',0.8,now).length,0);
  assert.equal(selectWireReports(reports,'US','2026-10-29',-0.6,Date.parse('2026-10-29T20:00:00Z')).length,0);
  // The Korea close for the 29th sits in its own window, not in the next session's.
  assert.deepEqual(selectWireReports(reports,'KOREA','2026-10-29',-1.24,now).map(item=>item.url),['https://example.test/wire/b2']);
  assert.equal(selectWireReports(reports,'KOREA','2026-10-30',-1.24,Date.parse('2026-10-30T23:00:00Z')).length,0);
});

const wire:WireReport[]=[{publisher:'연합인포맥스',title:'[뉴욕증시] 대형 기술주 흔들린다…나스닥 1.38%↓',url:'https://example.test/wire/b1',publishedAt:'2026-10-29T20:54:11.000Z',sentence:'대형 기술주의 3분기 실적이 예상에 못 미치면서 시장에 충격을 줬다.',feed:'https://example.test/b.xml'},{publisher:'연합뉴스',title:'AI 투자 우려 재점화…뉴욕증시 일제히 하락(종합)',url:'https://example.test/wire/a1',publishedAt:'2026-10-29T21:30:36.000Z',sentence:null,feed:'https://example.test/a.xml'}];

test('without a broker brief, wire close reports become the attributed core commentary', () => {
  const none=composeUSDeepSections({bundle:null,stocks:[],sectors:[],checkpoint:'다음 확인 지표.'});
  assert.equal(none.hasCoreCommentary,false);
  const composed=composeUSDeepSections({bundle:null,stocks:[],sectors:[],checkpoint:'다음 확인 지표.',wire});
  assert.equal(composed.hasCoreCommentary,true);
  const section=composed.sections.find(item=>item.key==='us-causes')!;
  assert.equal(section.paragraphs[0]!.text,'연합인포맥스는 “대형 기술주의 3분기 실적이 예상에 못 미치면서 시장에 충격을 줬다”고 전했다.');
  assert.equal(section.paragraphs[1]!.text,'연합뉴스는 이날 장을 “AI 투자 우려 재점화…뉴욕증시 일제히 하락”이라고 요약했다.');
  assert.equal(section.paragraphs[0]!.source!.url,'https://example.test/wire/b1');
  assert.deepEqual(composed.leadAddition,[],'the cause section follows the lead, so the lead does not repeat its first quote');
  assert.deepEqual(composed.sources.map(item=>[item.publisher,item.date]),[['연합인포맥스','2026-10-30'],['연합뉴스','2026-10-30']]);
  const korea=composeKoreaDeepSections({bundle:null,searchTop:[],checkpoint:'다음 확인 지표.',wire:[{...wire[0]!,title:'[증시-마감] 코스피, 대형주 실망에 1.24% 하락',publishedAt:'2026-10-29T06:41:00.000Z',sentence:'코스피가 대형 반도체주의 실적 실망에 하락 마감했다.'}]});
  assert.equal(korea.hasCoreCommentary,true);
  assert.deepEqual(korea.leadAddition,[]);
});

test('wire collection records failed feeds without throwing', async () => {
  const fetcher=(async (url:string|URL|Request)=>{const href=String(url);if(href.includes('einfomax'))return new Response(bareFeed,{status:200});if(href.includes('newsis'))return new Response('no',{status:503});throw new Error('offline')}) as typeof fetch;
  const result=await collectWireCloses({region:'US',sessionDate:'2026-10-29',change:-0.6,fetcher,now:Date.parse('2026-10-29T23:30:00Z')});
  assert.deepEqual(result.reports.map(item=>item.url),['https://example.test/wire/b1']);
  assert.ok(result.audit.some(item=>item.status==='FAILED'&&item.error==='WIRE_HTTP_503'));
  assert.ok(result.audit.some(item=>item.status==='FAILED'&&item.error==='WIRE_FETCH_FAILED'));
  assert.ok(result.audit.some(item=>item.status==='PASS'&&item.url==='https://example.test/wire/b1'));
});

test('wire paragraphs link as articles; Latin names take the particle by sound', async () => {
  const {deepSection}=await import('../src/publishers/editorial-article.js');
  const {josa}=await import('../src/operations/ai-generic-synthesis.js');
  const composed=composeUSDeepSections({bundle:null,stocks:[],sectors:[],checkpoint:'다음 확인 지표.',wire});
  const html=deepSection(composed.sections.find(item=>item.key==='us-causes')!);
  assert.match(html,/\[기사 원문\]/);
  assert.doesNotMatch(html,/\[리포트 원문\]/);
  assert.equal(josa('NAVER','은','는'),'NAVER는');
  assert.equal(josa('Sandisk(SNDK)','은','는'),'Sandisk(SNDK)는');
  assert.equal(josa('IBM','은','는'),'IBM은');
  assert.equal(josa('Intel','은','는'),'Intel은');
  assert.equal(josa('Microsoft','은','는'),'Microsoft는');
  assert.equal(josa('삼성전자(005930)','은','는'),'삼성전자(005930)는');
  assert.equal(josa('Samsung','은','는'),'Samsung은','-ng is read with a final consonant (삼성)');
  assert.equal(josa('Boeing(BA)','이','가'),'Boeing(BA)이');
  assert.equal(josa('AMD','은','는'),'AMD는');assert.equal(josa('RTX Spark','은','는'),'RTX Spark는');
});

// MOT-068 / MO-48: the 2026-11-30 국내 저녁판 quoted a 연합뉴스 summary cut mid-number ('…오르며 4..').
test('causal sentence skips feed summaries cut with a truncation marker', () => {
  const cut='30일 코스피가 증권시장안정펀드(증안펀드) 가동 기대감과 AI 관련 저가 매수세에 힘입어 6% 이상 오르며 4..';
  assert.equal(causalSentence(cut),null);
  assert.equal(causalSentence('코스피가 반도체 실적 우려에 하락했다는 분석이 나오면서 투자심리가 위축됐…'),null);
  assert.equal(causalSentence('외국인 순매도에 코스피가 밀리며 투자심리가 흔들렸고...”'),null);
  // A complete causal sentence after a cut fragment is still found; decimals inside a sentence are not markers.
  assert.equal(causalSentence(`${cut}\n외국인 순매수에 힘입어 코스피가 6.2% 급등 마감했다.`),'외국인 순매수에 힘입어 코스피가 6.2% 급등 마감했다.');
  assert.equal(causalSentence('증안펀드 기대감에 힘입어 코스피가 크게 올랐다.'),'증안펀드 기대감에 힘입어 코스피가 크게 올랐다.');
});

test('a close report whose only summary is cut keeps no sentence, so its article is read instead', () => {
  const feed=`<rss><channel><item><title><![CDATA[코스피, 증안펀드 기대감에 6.2% 급등…'5천피' 탈환(종합)]]></title><link>https://example.test/wire/k1</link><pubDate>Mon, 30 Nov 2026 16:05:00 +0900</pubDate><description><![CDATA[(서울=통신) 기자 = 30일 코스피가 증권시장안정펀드(증안펀드) 가동 기대감과 AI 관련 저가 매수세에 힘입어 6% 이상 오르며 4..]]></description></item></channel></rss>`;
  const [report]=parseWireFeed(feed,{url:'https://example.test/k.xml',publisher:'연합뉴스'});
  assert.equal(report?.sentence,null);
});

// MO-43: 11/27/2026 (day after Thanksgiving) closed at 13:00 ET; the Saturday run held with no wire report and no audit row.
const earlyCloseFeed=`<rss><channel>
<item><title>[뉴욕증시] 조기 마감 속 블랙프라이데이 기대…3대 지수 상승</title><link>https://example.test/wire/e1</link><description><![CDATA[뉴욕증시가 연말 쇼핑 시즌 소비 기대에 힘입어 상승 마감했다.]]></description><pubDate>2026-11-28 03:41:00</pubDate></item>
<item><title>[뉴욕증시] 블랙프라이데이 단축 거래 시작…상승 출발</title><link>https://example.test/wire/e0</link><description><![CDATA[개장 직후 기사.]]></description><pubDate>2026-11-27 23:35:00</pubDate></item>
</channel></rss>`;

test('NYSE early-close sessions open the U.S. wire window at 13:00 ET', () => {
  assert.equal(new Date(usCloseUtc('2026-11-27')).toISOString(),'2026-11-27T18:00:00.000Z');
  assert.equal(new Date(wireWindow('US','2026-12-24')[0]).toISOString(),'2026-12-24T18:00:00.000Z');
  // Ordinary sessions keep 16:00 ET, in standard and daylight time.
  assert.equal(new Date(wireWindow('US','2026-11-25')[0]).toISOString(),'2026-11-25T21:00:00.000Z');
  assert.equal(new Date(wireWindow('US','2026-12-04')[0]).toISOString(),'2026-12-04T21:00:00.000Z');
  assert.equal(new Date(wireWindow('US','2026-10-29')[0]).toISOString(),'2026-10-29T20:00:00.000Z');
  const reports=parseWireFeed(earlyCloseFeed,{url:'https://example.test/e.xml',publisher:'연합인포맥스'});
  const now=Date.parse('2026-11-28T03:00:00Z');
  // 03:41 KST = 18:41Z: after the 13:00 ET close, before 16:00 ET — kept now, dropped by the old fixed window.
  assert.deepEqual(selectWireReports(reports,'US','2026-11-27',0.5,now).map(item=>item.url),['https://example.test/wire/e1']);
  assert.ok(Date.parse(reports[0]!.publishedAt)<Date.parse('2026-11-27T21:00:00Z'));
});

test('no wire report leaves a FAILED audit row with the reason counts', async () => {
  const reports=parseWireFeed(earlyCloseFeed,{url:'https://example.test/e.xml',publisher:'연합인포맥스'});
  // A down session: the up headline is against the direction; the opening headline is not a close report.
  assert.deepEqual(wireMissSummary(reports,'US','2026-11-27',-0.5,Date.parse('2026-11-28T03:00:00Z')),{parsed:2,outsideWindow:1,notCloseReport:0,oppositeDirection:1,noCause:0});
  const fetcher=(async (url:string|URL|Request)=>String(url).includes('einfomax.co.kr/rss/allArticle')?new Response(earlyCloseFeed,{status:200}):new Response('<rss><channel></channel></rss>',{status:200})) as typeof fetch;
  const result=await collectWireCloses({region:'US',sessionDate:'2026-11-27',change:-0.5,fetcher,now:Date.parse('2026-11-28T03:00:00Z')});
  assert.equal(result.reports.length,0);
  const none=result.audit.find(item=>item.sourceId==='wire:none:US:2026-11-27');
  assert.equal(none?.status,'FAILED');
  assert.equal(none?.error,'WIRE_NO_CLOSE_REPORT parsed=2 outsideWindow=1 notCloseReport=0 oppositeDirection=1 noCause=0');
  // With a report kept, no miss row is written.
  const kept=await collectWireCloses({region:'US',sessionDate:'2026-11-27',change:0.5,fetcher,now:Date.parse('2026-11-28T03:00:00Z')});
  assert.equal(kept.reports.length,1);
  assert.ok(!kept.audit.some(item=>item.sourceId.startsWith('wire:none:')));
});
