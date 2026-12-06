import test from 'node:test';
import assert from 'node:assert/strict';
import {collectWireEvents,marketEventReports,type WireReport} from '../src/operations/market-wire.js';
import {composeKoreaDeepSections} from '../src/operations/market-deep-sections.js';

const item=(title:string,publishedAt:string,url:string,publisher='연합뉴스'):WireReport=>({publisher,title,url,publishedAt,sentence:null,feed:'https://www.yna.co.kr/rss/market.xml'});

test('MO-32: only triggered sidecar/circuit-breaker headlines of the session day (KST), one per measure, earliest first', () => {
  const reports=[
    item('코스피 4,700선 붕괴…매도 사이드카 발동(종합)','2026-11-25T01:20:00.000Z','https://example.test/e2'),
    item('[속보] 코스피 매도 사이드카 발동','2026-11-25T01:12:00.000Z','https://example.test/e1'),
    item('코스닥 매도 사이드카 발동 가능성','2026-11-25T01:30:00.000Z','https://example.test/x1'),
    item('서킷브레이커 발동될까?','2026-11-25T02:00:00.000Z','https://example.test/x2'),
    item('코스피 매도 사이드카 발동','2026-11-24T01:00:00.000Z','https://example.test/x3'),
    item('국고채 금리 혼조세','2026-11-25T06:00:00.000Z','https://example.test/x4'),
    item('코스닥 매도 사이드카 발동','2026-11-25T01:40:00.000Z','https://example.test/e3','뉴시스'),
  ];
  assert.deepEqual(marketEventReports(reports,'2026-11-25',Date.parse('2026-11-25T08:10:00Z')).map(r=>r.url),['https://example.test/e1','https://example.test/e3']);
  assert.deepEqual(marketEventReports(reports,'2026-11-25',Date.parse('2026-11-25T01:15:00Z')).map(r=>r.url),['https://example.test/e1'],'reports after the run time are not used');
  assert.deepEqual(marketEventReports(reports.slice(2,6),'2026-11-25',Date.parse('2026-11-25T08:10:00Z')),[],'speculation, other days and unrelated headlines are not events');
});

test('MO-32: the Korea cause section quotes the triggered measure with publisher and KST time, only once', () => {
  const close={...item('[증시-마감] 코스피, AI 투심 위축에 6.16% 급락','2026-11-25T06:45:00.000Z','https://example.test/c1','연합인포맥스'),sentence:'코스피가 AI 투심 위축에 급락했다.'};
  const event=item('[속보] 코스피 매도 사이드카 발동','2026-11-25T01:12:00.000Z','https://example.test/e1');
  const composed=composeKoreaDeepSections({bundle:null,searchTop:[],checkpoint:'다음 확인 지표.',wire:[close],events:[event],kospiChangePct:-6.16});
  const causes=composed.sections.find(s=>s.key==='korea-causes')!;
  assert.equal(causes.paragraphs.at(-1)!.text,'연합뉴스는 11월 25일 10:12(KST) 「코스피 매도 사이드카 발동」 기사로 장중 시장 안정화 장치 발동을 전했다.');
  assert.equal(causes.paragraphs.at(-1)!.source!.url,'https://example.test/e1');
  assert.ok(composed.sources.some(s=>s.url==='https://example.test/e1'));
  const already=composeKoreaDeepSections({bundle:null,searchTop:[],wire:[{...close,sentence:'매도 사이드카가 발동되며 코스피가 급락했다.'}],events:[event],kospiChangePct:-6.16});
  assert.equal(already.sections.find(s=>s.key==='korea-causes')!.paragraphs.filter(p=>/사이드카/.test(p.text)).length,1,'not repeated when the cause quote already names it');
  const none=composeKoreaDeepSections({bundle:null,searchTop:[],wire:[close],kospiChangePct:-6.16});
  assert.equal(none.sections.find(s=>s.key==='korea-causes')!.paragraphs.length,1,'no event, no extra paragraph');
  const noCause=composeKoreaDeepSections({bundle:null,searchTop:[],events:[event],kospiChangePct:-6.16});
  assert.equal(noCause.hasCoreCommentary,false,'an event headline is not core commentary on its own');
});

test('MO-32: event scan never throws and records only what it found', async () => {
  const feed=`<rss><channel><item><title>코스피 매수 사이드카 발동</title><link>https://example.test/e9</link><pubDate>Fri, 27 Nov 2026 10:05:00 +0900</pubDate><description></description></item></channel></rss>`;
  const fetcher=(async (url:string|URL|Request)=>{if(String(url).includes('yna.co.kr/rss/market'))return new Response(feed,{status:200});throw new Error('offline')}) as typeof fetch;
  const result=await collectWireEvents({sessionDate:'2026-11-27',fetcher,now:Date.parse('2026-11-27T08:10:00Z')});
  assert.deepEqual(result.events.map(r=>r.url),['https://example.test/e9']);
  assert.ok(result.audit.some(a=>a.status==='PASS'&&a.sourceId==='wire:event:example.test/e9'));
  const dead=await collectWireEvents({sessionDate:'2026-11-27',fetcher:(async()=>{throw new Error('offline')}) as typeof fetch});
  assert.deepEqual(dead.events,[]);
});

test('MO-32 (#169 review): a foreign market measure named with 증시 is never a Korean intraday event', () => {
  const at=Date.parse('2026-11-25T08:10:00Z');
  assert.deepEqual(marketEventReports([item('뉴욕증시 서킷브레이커 발동','2026-11-25T01:50:00.000Z','https://example.test/x5')],'2026-11-25',at),[]);
  assert.deepEqual(marketEventReports([item('美증시 폭락에 서킷브레이커 발동','2026-11-25T01:50:00.000Z','https://example.test/x6')],'2026-11-25',at),[]);
  assert.equal(marketEventReports([item('증시 급락에 코스피 매도 사이드카 발동','2026-11-25T01:50:00.000Z','https://example.test/k1')],'2026-11-25',at).length,1);
});
