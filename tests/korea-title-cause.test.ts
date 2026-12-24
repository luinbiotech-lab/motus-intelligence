import test from 'node:test';
import assert from 'node:assert/strict';
import {koreaFlowFocus,koreaTitle,koreaTitleCause,koreaTitleHead} from '../src/operations/market-deep-collect.js';
import {printedKoreaCauseQuote} from '../src/publishers/press-article.js';
import type {ArticleDeepSection} from '../src/intelligence/daily-masters.js';

// MO-2 (#97 12/23): the real 12/22 inputs. The title said only the flow; the quoted wire gave the reason.
// The printed lead quote (printedKoreaCauseQuote drops the bare session day).
const BODY_1222='투자자들이 미국의 반도체 수출통제 법안 통과에 따른 국내 반도체 업계 여파를 주시하면서 코스피가 2% 넘게 하락했다';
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
  assert.equal(koreaTitleCause(LINES_1222,-2.21,null),null);
  const q='관세 우려에 코스피가 1% 넘게 하락했다';
  // a rise with a negative noun
  assert.equal(koreaTitleCause(['코스피, 1%대 상승 마감…관세 우려(종합)'],1.4,'관세 부담에 코스피가 1% 넘게 상승했다'),null);
  for(const line of [
    '관세 우려에도 코스피 1%대 하락','관세 우려 완화에 코스피 1%대 하락','관세 우려에 코스피 하락 출발 후 반등',
    '관세 우려에 나스닥·코스피 동반 하락','관세 우려에 코스피 하락 전망','국고채 금리 인상 우려에 코스피 하락',
    // re-review 2a5912b probes: negated, eased, dismissed, past, questioned, other country, other market, a stock
    '관세 우려가 아닌 실적 부담에 코스피 1%대 하락','관세 우려가 완화됐지만 코스피는 1%대 하락','관세 우려는 덜었지만 코스피 1% 하락',
    '관세 우려 줄었지만 코스피 1% 하락','관세 우려는 제한적…코스피 1%대 하락','코스피 하락 마감…관세 우려 과도하다는 분석도',
    '반도체 수출통제 우려 일축…코스피 2% 하락','코스피 1% 하락…"관세 우려 지나쳐"','지난해 관세 우려 이후 최대 낙폭…코스피 3% 급락',
    '작년 관세 공포 재현되나…코스피 3% 급락','실적 우려 커지나…코스피 1% 하락','日 금리 인상 우려에 코스피 2% 하락',
    '일본 금리 인상 우려에 코스피 2% 하락','중국 관세 우려에 코스피 2% 하락','관세 우려에 코스닥 급락…코스피는 강보합',
    '코스닥 2% 하락…관세 우려, 코스피는 보합','반도체 수출통제 우려에 삼성전자 급락했지만 코스피는 1% 오름세',
    '관세 우려에 삼성전자 2% 하락','코스피, 1%대 하락 마감…관세 우려 속 반도체 약세',
  ])assert.equal(koreaTitleCause([line],-1.4,q+' 반도체 수출통제 금리 인상 실적'),null,line);
  // the printed quote never names the topic before the index
  assert.equal(koreaTitleCause(LINES_1222,-2.21,'코스피가 2% 넘게 하락했다'),null);
  assert.equal(koreaTitleCause(['관세 우려에 코스피 1%대 하락'],-1.4,'외국인 매도에 코스피가 1% 넘게 하락했다…관세'),null);
  // a topic outside the known list is not taken
  assert.equal(koreaTitleCause(['코스피, 2%대 하락 마감…중동 확전 우려'],-2.1,'중동 확전 우려에 코스피가 2% 넘게 하락했다'),null);
});

test('anchored shapes: cause right before the index, or after the wire headline move', () => {
  assert.equal(koreaTitleCause(['관세 우려에 코스피 1%대 하락'],-1.4,'관세 우려에 코스피가 1% 넘게 하락했다'),'관세 우려');
  assert.equal(koreaTitleCause(['코스피, 1%대 하락 마감…관세 우려(종합)'],-1.4,'관세 우려에 코스피가 1% 넘게 하락했다'),'관세 우려');
  assert.equal(koreaTitleCause(['미국 관세 부담에 코스피 1% 넘게 하락했다'],-1.4,'미국 관세 부담에 코스피가 1% 넘게 하락했다'),'관세 부담');
});

test('rise: a positive noun is taken; without a cause or past 65 characters the plain title stays', () => {
  assert.equal(koreaTitleCause(['금리 인하 기대감에 코스피 1%대 상승 마감'],1.3,'금리 인하 기대감에 코스피가 1% 넘게 상승했다'),'금리 인하 기대감');
  const head=koreaTitleHead(1.3,5300.12,'외국인 4천억 순매수')!;
  assert.equal(koreaTitle('12월 1일 ',head,null,'외국인 4천억 순매수'),'12월 1일 코스피 마감, 1.30% 상승 5,300.12…외국인 4천억 순매수');
  const long='아주 긴 종목 이름이 들어간 초점 문구가 붙어서 제목이 길어지는 경우';
  assert.equal(koreaTitle('12월 31일 ',head,'금리 인하 기대감',long),`12월 31일 ${head}…${long}`);
});

test('printedKoreaCauseQuote: the 12/22 lead quote (dateline and bare session day dropped); none on a small day', () => {
  const sections=[{key:'korea-causes',title:'상승·하락 요인',paragraphs:[
    {text:'연합뉴스는 “(서울=연합뉴스) 이지헌 기자 = 투자자들이 미국의 반도체 수출통제 법안 통과에 따른 국내 반도체 업계 여파를 주시하면서 코스피가 22일 2% 넘게 하락했다”고 전했다.'},
    {text:"연합인포맥스는 “전날 2.72% 급등하며 연말 '산타 랠리'에 대한 기대를 키웠던 코스피는 이날 장중 한 번도 상승세로 돌아서지 못했다”고 전했다."},
  ]}] as unknown as ArticleDeepSection[];
  const printed=printedKoreaCauseQuote(sections,'2026-12-22',-2.21);
  assert.equal(printed,BODY_1222);
  assert.equal(koreaTitleCause([printed??'','코스피, 2%대 하락 마감…美반도체 수출통제법 불똥 우려(종합)'],-2.21,printed),'반도체 수출통제 우려');
  assert.equal(printedKoreaCauseQuote(sections,'2026-12-22',-0.5),null);
  assert.equal(printedKoreaCauseQuote(sections,'2026-12-22',null),null);
});

test('re-review 059698f: a printed quote that eases, concedes or moves the cause abroad gives no cause', () => {
  for(const [printed,headline] of [
    ['관세 우려 완화에도 외국인 매도에 코스피가 1% 넘게 하락했다','코스피, 1%대 하락 마감…관세 우려'],
    ['관세 우려가 해소됐지만 외국인 매도에 코스피가 1% 넘게 하락했다','코스피, 1%대 하락 마감…관세 우려(종합)'],
    ['관세 협상 타결 기대에도 외국인 매도에 코스피가 1% 넘게 하락했다','코스피, 1%대 하락 마감…관세 부담'],
    ['日 금리 인상 우려에 코스피가 2% 넘게 하락했다','코스피, 2%대 하락 마감…금리 인상 우려'],
  ] as Array<[string,string]>)assert.equal(koreaTitleCause([printed,headline],-1.4,printed),null,printed);
});
