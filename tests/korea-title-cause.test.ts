import test from 'node:test';
import assert from 'node:assert/strict';
import {koreaFlowFocus,koreaTitle,koreaTitleCause,koreaTitleHead} from '../src/operations/market-deep-collect.js';

// MO-2 (#97 12/23): the real 12/22 inputs. The title said only the flow; the quoted wire gave the reason.
const BODY_1222='연합뉴스는 “투자자들이 미국의 반도체 수출통제 법안 통과에 따른 국내 반도체 업계 여파를 주시하면서 코스피가 22일 2% 넘게 하락했다”고 전했다.';
const LINES_1222=[
  '투자자들이 미국의 반도체 수출통제 법안 통과에 따른 국내 반도체 업계 여파를 주시하면서 코스피가 22일 2% 넘게 하락했다.',
  '코스피, 2%대 하락 마감…美반도체 수출통제법 불똥 우려(종합)',
  "[증시-마감] '산타랠리' 언제오나…'삼전닉스' 약세에 코스피 2%대 하락",
];

test('12/22 title names the wire cause after 코스피 마감 and keeps the flow focus', () => {
  const cause=koreaTitleCause(LINES_1222,-2.21,BODY_1222);
  assert.equal(cause,'반도체 수출통제 우려');
  const focus=koreaFlowFocus(-2.21,[{label:'개인',value:10134},{label:'기관',value:59},{label:'외국인',value:-11422}])!;
  const title=koreaTitle('12월 22일 ',koreaTitleHead(-2.21,5173.41,focus)!,cause,focus);
  assert.equal(title,'12월 22일 코스피 마감, 반도체 수출통제 우려에 2.21% 급락 5,173.41…외국인 1조1천억 순매도');
  assert.ok(title.length<=65);
});

test('no cause: small day, wrong direction, conceded or eased cause, other market, forecast, or topic not in the body', () => {
  assert.equal(koreaTitleCause(LINES_1222,-0.6,BODY_1222),null);
  assert.equal(koreaTitleCause(LINES_1222,null,BODY_1222),null);
  // a rise with a negative noun
  assert.equal(koreaTitleCause(['코스피, 1%대 상승 마감…관세 우려(종합)'],1.4,'관세'),null);
  assert.equal(koreaTitleCause(['관세 우려에도 코스피 1%대 하락'],-1.4,'관세'),null);
  assert.equal(koreaTitleCause(['관세 우려 완화에 코스피 1%대 하락'],-1.4,'관세'),null);
  assert.equal(koreaTitleCause(['관세 우려에 코스피 하락 출발 후 반등'],-1.4,'관세'),null);
  assert.equal(koreaTitleCause(['관세 우려에 나스닥·코스피 동반 하락'],-1.4,'관세'),null);
  assert.equal(koreaTitleCause(['관세 우려에 코스피 하락 전망'],-1.4,'관세'),null);
  assert.equal(koreaTitleCause(['국고채 금리 인상 우려에 코스피 하락'],-1.4,'금리 인상'),null);
  // the article never printed the topic
  assert.equal(koreaTitleCause(LINES_1222,-2.21,'코스피가 2% 넘게 하락했다.'),null);
  // a topic outside the known list is not taken
  assert.equal(koreaTitleCause(['코스피, 2%대 하락 마감…중동 확전 우려'],-2.1,'중동 확전'),null);
});

test('rise: a positive noun is taken; without a cause or past 65 characters the plain title stays', () => {
  assert.equal(koreaTitleCause(['금리 인하 기대감에 코스피 1%대 상승 마감'],1.3,'금리 인하 기대'),'금리 인하 기대감');
  const head=koreaTitleHead(1.3,5300.12,'외국인 4천억 순매수')!;
  assert.equal(koreaTitle('12월 1일 ',head,null,'외국인 4천억 순매수'),'12월 1일 코스피 마감, 1.30% 상승 5,300.12…외국인 4천억 순매수');
  const long='아주 긴 종목 이름이 들어간 초점 문구가 붙어서 제목이 길어지는 경우';
  assert.equal(koreaTitle('12월 31일 ',head,'금리 인하 기대감',long),`12월 31일 ${head}…${long}`);
});
