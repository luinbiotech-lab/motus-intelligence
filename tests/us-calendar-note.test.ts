import test from 'node:test';
import assert from 'node:assert/strict';
import {usCalendarNote} from '../src/publishers/press-article.js';
import {NYSE_HOLIDAYS,NYSE_EARLY_CLOSES} from '../src/operations/official-schedule.js';

test('Christmas Eve early close names the 13:00 close and the next-day holiday', () => {
  assert.equal(usCalendarNote('2026-12-24'),' 이날은 성탄절 전날이어서 정규장이 평소보다 3시간 이른 오후 1시(현지시간)에 끝났다. 25일(현지시간)은 성탄절로 휴장한다.');
});
test('the day before Thanksgiving notes only the holiday; the day after notes the early close', () => {
  assert.equal(usCalendarNote('2026-11-25'),' 26일(현지시간)은 추수감사절로 휴장한다.');
  assert.equal(usCalendarNote('2026-11-27'),' 이날은 추수감사절 다음 날이어서 정규장이 평소보다 3시간 이른 오후 1시(현지시간)에 끝났다.');
});
test('a Friday session looks past the weekend to a Monday holiday', () => {
  assert.equal(usCalendarNote('2027-01-15'),' 18일(현지시간)은 마틴 루서 킹 데이로 휴장한다.');
});
test('an ordinary session adds nothing', () => {
  assert.equal(usCalendarNote('2026-12-22'),'');
  assert.equal(usCalendarNote('2026-12-23T00:00:00Z'),'');
});
test('every calendar label takes the particles used (로 after no final consonant or ㄹ; 이어서 after a final consonant)', () => {
  const batchim=(w:string)=>{const c=w.charCodeAt(w.length-1)-0xac00;return c>=0&&c<11172?c%28:-1};
  for(const [,label] of NYSE_HOLIDAYS)assert.ok([0,8].includes(batchim(label)),label);
  for(const [,label] of NYSE_EARLY_CLOSES)assert.ok(batchim(label)>0,label);
});
