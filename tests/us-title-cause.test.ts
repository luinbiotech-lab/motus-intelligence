import test from 'node:test';
import assert from 'node:assert/strict';
import {usTitleCause} from '../src/operations/market-deep-collect.js';

const DOWN=[-3.1,-2.9,-3.03];
const KB='통화정책 경계감에 이은 물가지표 부담에 AI 기업들에 대한 자금난 우려가 재부각되며 3대 지수 3% 내외 하락';

test('12/10: the KB line that explains the drop gives the title cause', () => {
  assert.equal(usTitleCause(['엔비디아·AMD 급락',KB],DOWN),'자금난 우려');
});

test('no cause on a small, mixed or opposite day', () => {
  assert.equal(usTitleCause([KB],[-0.4,-0.3,-0.5]),null);
  assert.equal(usTitleCause([KB],[-1.2,0.3,-0.5]),null);
  assert.equal(usTitleCause([KB],[1.2,1.3,1.5]),null);
  assert.equal(usTitleCause(['금리 인하 기대감에 3대 지수 상승'],DOWN),null);
});

test('negative cases: other market, forecast, recap, easing, non-noun, no cause clause', () => {
  for(const line of [
    '반도체 우려에 코스피와 3대 지수 하락',
    '자금난 우려에 3대 지수 하락 전망',
    '전일 자금난 우려에 3대 지수 하락',
    '자금난 우려 완화에 3대 지수 하락',
    'AI에 대한 우려가 커지며 3대 지수 하락',
    '3대 지수 하락, 자금난 우려',
    '자금난 우려에 다우케미칼 하락',
  ])assert.equal(usTitleCause([line],DOWN),null,line);
});

test('up day takes a positive noun only', () => {
  assert.equal(usTitleCause(['금리 인하 기대감에 3대 지수 동반 상승'],[1.1,1.4,1.2]),'금리 인하 기대감');
  assert.equal(usTitleCause(['관세 우려에도 3대 지수 상승'],[1.1,1.4,1.2]),null);
});

test('a particle-ending word before the noun is dropped', () => {
  assert.equal(usTitleCause(['실적에 대한 자금난 우려에 3대 지수 하락'],DOWN),'자금난 우려');
  assert.equal(usTitleCause(['연준 긴축 우려에 뉴욕증시 급락'],DOWN),'연준 긴축 우려');
});

test('12/10 title carries the cause and stays within 65 characters', async () => {
  const {usTitle}=await import('../src/operations/market-deep-collect.js');
  const title=usTitle('12월 10일 ','자금난 우려','3대 지수 하락·다우 3.1% 하락','캐터필러 7.8% 급락');
  assert.equal(title,'12월 10일 뉴욕증시 마감, 자금난 우려에 3대 지수 하락·다우 3.1% 하락…캐터필러 7.8% 급락');
  assert.ok(title.length<=65);
  assert.equal(usTitle('12월 10일 ','아주 긴 원인 설명 우려','3대 지수 하락·다우 3.1% 하락','엔비디아 마이크로시스템 12.3% 급락 그리고 더 긴 종목명'),'12월 10일 뉴욕증시 마감, 3대 지수 하락·다우 3.1% 하락…엔비디아 마이크로시스템 12.3% 급락 그리고 더 긴 종목명');
});
