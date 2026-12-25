import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {koreaHolidayNotice,KRX_HOLIDAY_SOURCE} from '../src/operations/official-schedule.js';
import {koreaPressText} from '../src/publishers/press-article.js';
import type {KoreaMarketDailyViewModel} from '../src/intelligence/daily-masters.js';
import {attachHolidayNotice,type InternalSourceAuditEntry} from '../src/operations/internal-live-daily.js';
import {renderKoreaEditorialArticle} from '../src/publishers/editorial-article.js';
import {buildProductionVerification} from '../src/production/verification-artifact.js';
import type {LiveDailyPayload} from '../src/operations/live-daily.js';

// MO-55 (#97 12/25): the 12/24 Korea close had no word on the 12/25 holiday; the top '코스피 마감' post led with it.
test('a weekday KRX holiday before the next session is named with the reopening day', () => {
  assert.equal(koreaHolidayNotice('2026-12-24'),'12월 25일(금)은 성탄절로 국내 증시가 휴장하며, 다음 거래일은 12월 28일(월)이다.');
  assert.equal(koreaHolidayNotice('2026-12-30'),'국내 증시는 12월 31일(목)·1월 1일(금) 연말 휴장일·새해 첫날로 휴장하며, 다음 거래일은 1월 4일(월)이다.');
});
test('consecutive holidays: two days are listed, three or more are a range; the month is said once', () => {
  assert.equal(koreaHolidayNotice('2027-02-05'),'국내 증시는 2월 8일(월)·9일(화) 설 연휴로 휴장하며, 다음 거래일은 2월 10일(수)이다.');
  assert.equal(koreaHolidayNotice('2027-09-13'),'국내 증시는 9월 14일(화)~16일(목) 추석 연휴로 휴장하며, 다음 거래일은 9월 17일(금)이다.');
});
test('no notice on an ordinary day, over a plain weekend, or outside the verified calendar years', () => {
  assert.equal(koreaHolidayNotice('2026-12-23'),null);
  assert.equal(koreaHolidayNotice('2026-12-18'),null);// Friday → Monday
  assert.equal(koreaHolidayNotice('2028-12-22'),null);// calendar year not verified
});
test('a holiday without a verified name is announced without a guessed reason', () => {
  // 2026-10-05 is in KOREA_HOLIDAYS but has no KRX_HOLIDAY_NAMES entry.
  assert.equal(koreaHolidayNotice('2026-10-02'),'10월 5일(월)은 국내 증시가 휴장하며, 다음 거래일은 10월 6일(화)이다.');
});
test('the Korea press closing carries the notice before the dated releases, and nothing without one', () => {
  const view=JSON.parse(readFileSync('tests/fixtures/korea-view-20261211.json','utf8')) as KoreaMarketDailyViewModel;
  assert.equal(koreaPressText(view).closing,null);
  view.nextSessionNotice='12월 25일(금)은 성탄절로 국내 증시가 휴장하며, 다음 거래일은 12월 28일(월)이다.';
  assert.equal(koreaPressText(view).closing,view.nextSessionNotice);
  view.nextSchedule=[{at:'2026-12-26T13:30:00.000Z',label:'미국 PPI 발표'}];
  assert.equal(koreaPressText(view).closing,`${view.nextSessionNotice} 12월 26일(토) 오후 10시 30분에는 미국 PPI 발표가 예정돼 있다.`);
});
test('provenance gate: the notice lists the KRX holiday page with its own PASS audit row', () => {
  const view=JSON.parse(readFileSync('tests/fixtures/korea-view-20261211.json','utf8')) as KoreaMarketDailyViewModel;
  view.sessionDate='2026-12-24';
  const at='2026-12-24T08:10:00Z',audit:InternalSourceAuditEntry[]=view.sources.map((item,index)=>({sourceId:'s:'+index,category:'KOREA_MARKET' as const,url:item.url,status:'PASS' as const,recordCount:1,collectedAt:at,error:null}));
  const before=audit.length;attachHolidayNotice(view,audit,at);
  assert.equal(view.nextSessionNotice,'12월 25일(금)은 성탄절로 국내 증시가 휴장하며, 다음 거래일은 12월 28일(월)이다.');
  assert.equal(view.sources.at(-1)?.url,KRX_HOLIDAY_SOURCE.url);
  assert.equal(audit.length,before+1);assert.equal(audit.at(-1)?.sourceId,'calendar:krx:holidays');assert.equal(audit.at(-1)?.referenceDate,'2026-12-28');
  const render=renderKoreaEditorialArticle(view);
  assert.match(render.html,/12월 25일\(금\)은 성탄절로 국내 증시가 휴장하며, 다음 거래일은 12월 28일\(월\)이다\./);
  const payload={schemaVersion:'1.0',session:{state:'COMPLETED',observedDate:view.sessionDate,completedAt:at},unit:{publicationId:view.publicationId,category:'KOREA_MARKET',observedDate:view.sessionDate,title:view.title,label:render.label,sourceCount:view.sources.length,itemCount:1,readiness:'READY',readinessReasons:[],viewModel:view,render}} as unknown as LiveDailyPayload;
  const verified=buildProductionVerification(payload,'internal',audit,at);
  assert.equal(verified.provenancePass,true);assert.equal(verified.sourceLinksPass,true);
  // An ordinary day adds neither the notice, the source nor the row.
  const plain=JSON.parse(readFileSync('tests/fixtures/korea-view-20261211.json','utf8')) as KoreaMarketDailyViewModel,plainAudit:InternalSourceAuditEntry[]=[];
  plain.sessionDate='2026-12-23';const sources=plain.sources.length;attachHolidayNotice(plain,plainAudit,at);
  assert.equal(plain.nextSessionNotice,undefined);assert.equal(plainAudit.length,0);assert.equal(plain.sources.length,sources);
});
