// MOT-038 (2026-12-18): 2027 NYSE/KRX calendars. Sources are recorded in src/operations/market-calendar.ts.
import test from 'node:test';
import assert from 'node:assert/strict';
import {isCompletedSession,latestCompletedSession,marketSession,nextSessionDate} from '../src/operations/market-calendar.js';
import {koreaEveningWindow,koreaPublicationSlot} from '../src/operations/internal-live-daily.js';

const KRX_2027=['2027-01-01','2027-02-08','2027-02-09','2027-03-01','2027-05-03','2027-05-05','2027-05-13','2027-07-19','2027-08-16','2027-09-14','2027-09-15','2027-09-16','2027-10-04','2027-10-11','2027-12-27','2027-12-31'];
const NYSE_2027=['2027-01-01','2027-01-18','2027-02-15','2027-03-26','2027-05-31','2027-06-18','2027-07-05','2027-09-06','2027-11-25','2027-12-24'];
const weekday=(date:string)=>![0,6].includes(new Date(date+'T12:00:00Z').getUTCDay());

test('every 2027 KRX holiday is a weekday holiday by rule', () => {
  for(const date of KRX_2027){assert.ok(weekday(date),date);const s=marketSession('KOREA',date);assert.equal(s.state,'HOLIDAY',date);assert.equal(s.reason,'KRX_HOLIDAY_RULE',date)}
  assert.equal(KRX_2027.length,16);
});

test('every 2027 NYSE holiday is closed and 11/26 closes at 13:00', () => {
  for(const date of NYSE_2027){assert.ok(weekday(date),date);const s=marketSession('US',date);assert.equal(s.state,'HOLIDAY',date);assert.equal(s.reason,'NYSE_OFFICIAL_HOLIDAY',date)}
  const early=marketSession('US','2027-11-26');assert.equal(early.state,'EARLY_CLOSE');assert.equal(early.closeLocal,'13:00');
  // no 2027 Christmas Eve early close (12/24 is the observed Christmas holiday); 12/23 and 12/31 are full sessions
  assert.equal(marketSession('US','2027-12-23').closeLocal,'16:00');assert.equal(marketSession('US','2027-12-31').closeLocal,'16:00');
});

test('days next to holidays stay regular sessions', () => {
  for(const date of ['2027-01-05','2027-02-10','2027-05-04','2027-05-06','2027-05-14','2027-09-13','2027-09-17','2027-12-28','2027-12-30'])assert.equal(marketSession('KOREA',date).state,'REGULAR',date);
  for(const date of ['2027-01-19','2027-03-25','2027-06-17','2027-07-06','2027-11-24'])assert.equal(marketSession('US',date).state,'REGULAR',date);
});

test('year boundary: KRX 2026-12-31 closed, 2027-01-04 is the first session', () => {
  assert.equal(marketSession('KOREA','2026-12-31').state,'HOLIDAY');
  assert.equal(marketSession('KOREA','2027-01-01').state,'HOLIDAY');
  const first=marketSession('KOREA','2027-01-04');assert.equal(first.state,'REGULAR');assert.equal(first.closeLocal,'15:30');  // opens 10:00, close unchanged
  assert.equal(nextSessionDate('KOREA','2026-12-30'),'2027-01-04');
  assert.equal(latestCompletedSession('KOREA','2027-01-03T03:00:00Z').date,'2026-12-30');   // Sun 12:00 KST
  assert.equal(latestCompletedSession('KOREA','2027-01-04T05:00:00Z').date,'2026-12-30');   // Mon 14:00 KST, before close
  assert.equal(latestCompletedSession('KOREA','2027-01-04T06:30:00Z').date,'2027-01-04');   // Mon 15:30 KST
});

test('year boundary: US 2026-12-31 is a full session, 2027-01-01 closed, 2027-01-04 next session', () => {
  assert.equal(marketSession('US','2026-12-31').state,'REGULAR');
  assert.equal(marketSession('US','2027-01-01').state,'HOLIDAY');
  assert.equal(nextSessionDate('US','2026-12-31'),'2027-01-04');
  assert.equal(latestCompletedSession('US','2027-01-01T15:00:00Z').date,'2026-12-31');      // 10:00 ET New Year's Day
  assert.equal(latestCompletedSession('US','2027-01-04T20:59:00Z').date,'2026-12-31');      // 15:59 ET
  assert.equal(latestCompletedSession('US','2027-01-04T21:00:00Z').date,'2027-01-04');      // 16:00 ET
  assert.equal(isCompletedSession(marketSession('US','2027-11-26'),'2027-11-26T18:00:00Z'),true);   // 13:00 ET early close
  assert.equal(isCompletedSession(marketSession('US','2027-11-26'),'2027-11-26T17:59:00Z'),false);
  assert.equal(latestCompletedSession('US','2027-11-25T22:00:00Z').date,'2027-11-24');      // Thanksgiving
});

test('koreaEveningWindow and slots across 2027 holidays', () => {
  assert.equal(koreaEveningWindow('2027-01-04T08:10:00Z','2027-01-04'),true);    // first session, 17:10 KST
  assert.equal(koreaEveningWindow('2027-01-01T08:10:00Z','2027-01-01'),false);   // New Year
  assert.equal(koreaEveningWindow('2027-02-09T08:10:00Z','2027-02-09'),false);   // Seollal substitute
  assert.equal(koreaEveningWindow('2027-12-31T08:10:00Z','2027-12-31'),false);   // year-end closing
  assert.deepEqual(koreaPublicationSlot('2026-12-30T08:10:00Z','2026-12-30'),{evening:true,slotDate:'2027-01-04'});
  assert.deepEqual(koreaPublicationSlot('2027-02-05T08:10:00Z','2027-02-05'),{evening:true,slotDate:'2027-02-10'});
  assert.deepEqual(koreaPublicationSlot('2027-09-13T08:10:00Z','2027-09-13'),{evening:true,slotDate:'2027-09-17'});
  assert.deepEqual(koreaPublicationSlot('2027-12-24T08:10:00Z','2027-12-24'),{evening:true,slotDate:'2027-12-28'});
});

test('the 2027 -> 2028 boundary still fails closed until 2028 is verified', () => {
  assert.throws(()=>nextSessionDate('KOREA','2027-12-30'),/KOREA_CALENDAR_YEAR_UNVERIFIED/);
  assert.throws(()=>nextSessionDate('US','2027-12-31'),/US_CALENDAR_YEAR_UNVERIFIED/);
});
