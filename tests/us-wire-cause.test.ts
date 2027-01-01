import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {usPressText,usWireQuote} from '../src/publishers/press-article.js';
import type {USMarketDailyViewModel} from '../src/intelligence/daily-masters.js';

// MO-79 (유입 분석 12/13): the 12/11 session article (published 12/12 06:47 KST, ops-data 2026-12-12/us) had no broker close
// note to quote, so the body gave no reason for the move (energy -4.81%, SOX +4.24%) while us-causes held three wire lines.
const view=JSON.parse(readFileSync(new URL('../../tests/fixtures/us-view-20261211.json',import.meta.url),'utf8')) as USMarketDailyViewModel;
const withCauses=(lines:string[]):USMarketDailyViewModel=>({...view,deepSections:(view.deepSections??[]).map(s=>s.key==='us-causes'?{...s,paragraphs:lines.map(text=>({text}))}:s)} as USMarketDailyViewModel);

test('MO-79: with no broker quote, one wire line about this US session is carried in the body', () => {
  const text=usPressText(view);
  const line='뉴시스는 "미국 증시는 11일(현지시각) 유가하락과 함께 인공지능 데이터 센터 구축과 관련된 주식들의 안정세에 힘입어 전날 매도세에서 반등했다"고 전했다.';
  assert.equal(text.paragraphs.filter(p=>p===line).length,1,text.paragraphs.join('\n'));
  // The wire line is never the lead (mixed-day lead stays measured moves only, #216).
  assert.doesNotMatch(text.paragraphs[0]!,/전했다|힘입어/);
  // Only one wire line, and the line without a US market subject (연합인포맥스) is not taken.
  assert.equal(text.paragraphs.filter(p=>/전했다\.$/.test(p)).length,1);
});

test('MO-79: wire dateline/byline is stripped; other markets, forecasts, wrong dates and truncated lines are not carried', () => {
  assert.equal(usWireQuote(withCauses(['연합뉴스는 “(뉴욕=연합뉴스) 김연숙 특파원 = 11일(현지시간) 미국 뉴욕증시는 전날 급락에 따른 반발 매수세가 유입되면서 기술주를 중심으로 반등하며 혼조 마감했다”고 전했다.'])),
    '연합뉴스는 "11일(현지시간) 미국 뉴욕증시는 전날 급락에 따른 반발 매수세가 유입되면서 기술주를 중심으로 반등하며 혼조 마감했다"고 전했다.');
  for(const text of [
    '연합뉴스는 “10일(현지시간) 미국 뉴욕증시는 물가 지표 부담에 3대 지수가 3% 안팎 급락했다”고 전했다.', // another session
    '연합뉴스는 “코스피는 미국 증시 반등에 힘입어 오를 것으로 예상된다”고 전했다.', // another market + forecast
    '뉴시스는 “미국 증시는 유가하락과 함께 반발 매수에 힘입어 전날 매도세에서 반등하며..”고 전했다.', // truncated
    '연합인포맥스는 “반도체주를 비롯한 기술주에 강한 반발 매수세가 유입되면서 매도세는 일단 진정됐다”고 전했다.', // no US market subject
    'KB증권은 “미국 증시는 유가 하락과 기술주 반발 매수에 반등했다”고 전했다.', // a broker is not a wire line here
  ])assert.equal(usWireQuote(withCauses([text])),null,text);
});

test('MO-79: when a broker quote exists the wire is not added (broker lines keep their slots)', () => {
  const broker={key:'us-broker-analysis',title:'증권가',paragraphs:[{text:'KB증권은 「美 증시 마감」에서 “유가 급락과 반도체 반발 매수에 나스닥이 1% 넘게 올랐다”고 진단했다.'}]};
  const v={...view,deepSections:[...(view.deepSections??[]).filter(s=>s.key!=='us-broker-analysis'),broker]} as unknown as USMarketDailyViewModel;
  const text=usPressText(v);
  assert.equal(text.paragraphs.filter(p=>/전했다\.$/.test(p)).length,0,text.paragraphs.join('\n'));
  assert.ok(text.paragraphs.some(p=>p.startsWith('KB증권은')));
});

test('review fe7d36e: the wire line must agree with the measured moves; recaps and openings are not carried', () => {
  const idx=(sp:number,nq:number,dj:number):USMarketDailyViewModel=>{const v=withCauses(['연합뉴스는 “미국 증시는 연준 매파 발언에 일제히 하락했다”고 전했다.']);
    return {...v,marketHistory:{...v.marketHistory,series:v.marketHistory.series.map(item=>item.key==='sp500'?{...item,latestChangePct:sp}:item.key==='nasdaq'?{...item,latestChangePct:nq}:item.key==='dow-jones'?{...item,latestChangePct:dj}:item)}} as USMarketDailyViewModel};
  // The 12/11 session was mixed: '일제히 하락' is refused there, accepted on an all-down day.
  assert.equal(usWireQuote(withCauses(['연합뉴스는 “미국 증시는 연준 매파 발언에 일제히 하락했다”고 전했다.'])),null);
  for(const text of [
    '연합뉴스는 “전날 미국 증시는 물가 부담에 일제히 급락했다”고 전했다.',
    '연합뉴스는 “지난주 미국 증시는 금리 인하 기대에 3주 연속 올랐다”고 전했다.',
    '연합뉴스는 “뉴욕증시는 유가 급락 속에 하락 출발했다”고 전했다.',
  ])assert.equal(usWireQuote(withCauses([text])),null,text);
  assert.equal(usWireQuote(idx(-1.2,-1.8,-0.9)),'연합뉴스는 "미국 증시는 연준 매파 발언에 일제히 하락했다"고 전했다.');
  assert.equal(usWireQuote(idx(-1.2,0.3,-0.9)),null);
  const at=(text:string,v:USMarketDailyViewModel)=>usWireQuote({...v,deepSections:withCauses([text]).deepSections} as USMarketDailyViewModel);
  // Review 66a697c: the closing verb, not a move word in the cause clause, decides the direction.
  assert.equal(at('연합뉴스는 “뉴욕증시는 국채금리 상승 부담에 3대 지수가 일제히 내렸다”고 전했다.',idx(1,1.5,0.5)),null);
  assert.ok(at('연합뉴스는 “뉴욕증시는 국채금리 상승 부담에 3대 지수가 일제히 내렸다”고 전했다.',idx(-1,-1.5,-0.5)));
  assert.equal(at('연합뉴스는 “뉴욕증시는 유가 하락에 3대 지수가 모두 올랐다”고 전했다.',idx(-1,-1.5,-0.5)),null);
  assert.ok(at('연합뉴스는 “뉴욕증시는 유가 하락에 3대 지수가 모두 올랐다”고 전했다.',idx(1,1.5,0.5)));
  assert.equal(at('연합뉴스는 “미국 증시는 엔비디아 약세에도 3대 지수가 모두 올랐다”고 전했다.',idx(-1,-1.5,-0.5)),null);
  for(const text of ['연합뉴스는 “미국 증시는 기술주 매도에 반등에 실패했다”고 전했다.','연합뉴스는 “미국 증시는 금리 부담에 장 초반 상승분을 모두 반납했다”고 전했다.'])
    assert.equal(at(text,idx(1,1.5,0.5)),null,text);
});

test('12/21 follow-up: 밀렸 is a down close; 꺾였·벗어났 depend on what turned and are refused', () => {
  const idx=(sp:number,nq:number,dj:number):USMarketDailyViewModel=>({...view,marketHistory:{...view.marketHistory,series:view.marketHistory.series.map(item=>item.key==='sp500'?{...item,latestChangePct:sp}:item.key==='nasdaq'?{...item,latestChangePct:nq}:item.key==='dow-jones'?{...item,latestChangePct:dj}:item)}} as USMarketDailyViewModel);
  const at=(text:string,v:USMarketDailyViewModel)=>usWireQuote({...v,deepSections:withCauses([text]).deepSections} as USMarketDailyViewModel);
  assert.ok(at('연합뉴스는 “뉴욕증시는 국채금리 급등 부담에 3대 지수가 일제히 밀렸다”고 전했다.',idx(-1,-1.5,-0.5)));
  assert.equal(at('연합뉴스는 “뉴욕증시는 국채금리 급등 부담에 3대 지수가 일제히 밀렸다”고 전했다.',idx(1,1.5,0.5)),null);
  for(const text of ['연합뉴스는 “뉴욕증시는 금리 부담에 3대 지수의 상승세가 꺾였다”고 전했다.','연합뉴스는 “뉴욕증시는 저가 매수에 3대 지수가 하락세에서 벗어났다”고 전했다.','연합뉴스는 “뉴욕증시는 저가 매수에 하락세를 꺾었다”고 전했다.','연합뉴스는 “뉴욕증시는 저가 매수에 하락세에서 벗어난 채 장을 마쳤다”고 전했다.','연합뉴스는 “뉴욕증시는 사흘 연속 하락을 끊었다”고 전했다.','연합뉴스는 “뉴욕증시는 약세에서 탈출했다”고 전했다.']){
    assert.equal(at(text,idx(1,1.5,0.5)),null,text);assert.equal(at(text,idx(-1,-1.5,-0.5)),null,text);
  }
});

// MOT-180: the 2027-01-01 article had two wire reasons collected and printed neither, because neither sentence named the index.
test('MOT-180: a cause sentence from a New York close report is carried when all three indexes moved its way', () => {
  const label='연합인포맥스 「[뉴욕증시] 트럼프 머리에 들어간 이란 공격…3대 지수 나흘째↓」 (1월 1일)';
  const text='연합인포맥스는 “이란 긴장과 구리 관세가 물가 우려를 키웠고 인공지능(AI) 악재까지 겹쳤다”고 전했다.';
  const at=(moves:number[],line=text,source:string|undefined=label)=>{const v=withCauses([line]);
    const keys=['sp500','nasdaq','dow-jones'];
    return usWireQuote({...v,deepSections:v.deepSections!.map(s=>s.key==='us-causes'?{...s,paragraphs:[{text:line,...(source?{source:{label:source}}:{})}]}:s),
      marketHistory:{...v.marketHistory,series:v.marketHistory.series.map(item=>keys.includes(item.key)?{...item,latestChangePct:moves[keys.indexOf(item.key)]!}:item)}} as USMarketDailyViewModel)};
  assert.equal(at([-0.9,-0.96,-0.88]),'연합인포맥스는 "이란 긴장과 구리 관세가 물가 우려를 키웠고 인공지능(AI) 악재까지 겹쳤다"고 전했다.');
  assert.equal(at([0.9,0.96,0.88]),null);
  assert.equal(at([-0.9,0.96,-0.88]),null);
  assert.equal(at([-0.9,-0.96,-0.88],text,'연합뉴스 「테슬라 리콜」 (1월 1일)'),null);
  assert.equal(at([-0.9,-0.96,-0.88],text,''),null);
  for(const bad of [
    '반도체주를 비롯한 기술주에 강한 반발 매수세가 유입되면서 매도세는 일단 진정됐다',
    '금리 인하 기대가 커지면서 경기 침체 우려를 눌렀다','관세 유예 소식이 물가 우려를 짓눌렀다',
    '수요 둔화 우려가 국제유가를 끌어내렸다','안전자산 선호가 강해지며 미국 국채금리를 끌어내렸다','규제 우려가 비트코인 가격을 끌어내렸다',
    '미국발 긴장 우려가 아시아 증시를 덮쳤다','엔화 강세 부담이 도쿄 증시를 끌어내렸다',
    '테슬라는 리콜에 중국 판매 부진 악재까지 겹쳤다','엔비디아는 수출 규제 우려에 소송 악재까지 겹쳤다',
    '장 초반에는 이란 긴장이 투자심리를 위축시켰다','장중 한때 관세 우려가 지수를 끌어내렸다','지난달 고용 부진이 경기 침체 우려를 키웠다',
    '엔비디아가 소송에 휘말린 데 이어 수출 규제 악재까지 겹쳤다','애플이 리콜 부담에 관세 악재까지 겹쳤다','반도체 업종에 수출 규제 악재까지 겹쳤다',
    '업황 둔화 우려가 필라델피아 반도체 지수를 끌어내렸다','전 거래일 이란 긴장이 투자심리를 위축시켰다','저가 매수세가 유입됐으나 경계감이 지수를 눌렀다',
  ])assert.equal(at([-0.9,-0.96,-0.88],'연합인포맥스는 “'+bad+'”고 전했다.'),null,bad);
});
