// MO-111 (Clark motus-intelligence#196): on a KOSPI day under 1% the title never carried a cause, even when the wire quote
// the article prints first was an anchored same-session cause line. The 1% gate is now only on the body's lead placement;
// the title takes the same evidence rules as a 1%+ day (printed quote, anchored shape, same direction, stated size fits,
// no forecast, other day or other market). With no such quote the title stays as it was.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {koreaTitle,koreaTitleCause,koreaTitleHead} from '../src/operations/market-deep-collect.js';
import {koreaCauseLine,koreaCauseShape,koreaPressText,printedKoreaCauseQuote} from '../src/publishers/press-article.js';
import type {ArticleDeepSection,KoreaMarketDailyViewModel} from '../src/intelligence/daily-masters.js';

// The 12/24 close as published: KOSPI +0.44% to 5,246.43.
const v24=JSON.parse(readFileSync(new URL('../../tests/fixtures/korea-view-20261224-close.json',import.meta.url),'utf8')) as KoreaMarketDailyViewModel;
const CHANGE=0.44,CLOSE=5246.43,FOCUS='삼성전자 1.6% 상승',PREFIX='12월 24일 ';
const withCauses=(paragraphs:Array<{text:string}>)=>({...v24,deepSections:(v24.deepSections??[]).map(item=>item.key==='korea-causes'?{...item,paragraphs}:item)}) as KoreaMarketDailyViewModel;
/** The title as collectKoreaDeep builds it from the printed quote (the wire headline is optional). */
function title(view:KoreaMarketDailyViewModel,change:number,headline=''):string {
  const printed=printedKoreaCauseQuote(view.deepSections??[],'2026-12-24',change);
  const cause=koreaTitleCause([printed??'',headline],change,printed);
  return koreaTitle(PREFIX,koreaTitleHead(change,CLOSE,FOCUS)!,cause,FOCUS);
}

test('12/24 as published: the printed quote is an interpretation ("…것으로 풀이된다"), so the title stays', () => {
  assert.equal(v24.title,'12월 24일 코스피 마감, 0.44% 올라 5,246.43…삼성전자 1.6% 상승');
  assert.equal(printedKoreaCauseQuote(v24.deepSections??[],'2026-12-24',CHANGE),null);
  // The wire headline names '미래대응기금 호재', but the article never prints it as a cause line: no cause.
  assert.equal(title(v24,CHANGE,'[증시-마감] 코스피, 0.44% 상승한 5,246.43 마감…미래대응기금 호재'),v24.title);
});

// A probe quote (not a real wire line) in the shape the 1%+ path accepts.
const CAUSE_QUOTE='연합뉴스는 “금리 인하 기대감에 코스피가 0.4% 상승했다”고 전했다.';

test('a printed, anchored same-session cause line titles a 0.44% day, with the same evidence rules as a 1%+ day', () => {
  const view=withCauses([{text:CAUSE_QUOTE}]);
  // The body prints the quote (after the flows: the lead placement is still for 1%+ days only).
  const p=koreaPressText(view).paragraphs;
  const at=p.findIndex(x=>x.includes('금리 인하 기대감에 코스피가 0.4% 상승했다'));
  assert.ok(at>1,'printed, not moved into the lead');
  assert.equal(koreaCauseLine('금리 인하 기대감에 코스피가 0.4% 상승했다',CHANGE),false,'the 1% lead gate is unchanged');
  assert.equal(printedKoreaCauseQuote(view.deepSections??[],'2026-12-24',CHANGE),'금리 인하 기대감에 코스피가 0.4% 상승했다');
  const t=title(view,CHANGE);
  assert.equal(t,'12월 24일 코스피 마감, 금리 인하 기대감에 0.44% 올라 5,246.43…삼성전자 1.6% 상승');
  assert.ok(t.length<=65);
  // The wire headline form gives the same cause when its size fits the day.
  assert.equal(title(view,CHANGE,'코스피, 0.4% 상승 마감…금리 인하 기대감'),t);
});

test('small day: no cause without evidence the body prints, or when any rule fails', () => {
  for(const quote of [
    '연합뉴스는 “금리 인하 기대감에 코스피가 2% 넘게 상승했다”고 전했다.',      // size does not fit 0.44%
    '연합뉴스는 “금리 인하 기대감에 코스피가 1%대 상승했다”고 전했다.',          // size does not fit 0.44%
    '연합뉴스는 “금리 인하 기대감에 코스피가 상승할 것으로 보인다”고 전했다.',    // forecast
    '연합뉴스는 “금리 인하 기대감에 코스피가 상승 출발했다”고 전했다.',          // the open, not the close
    '연합뉴스는 “지난 23일 금리 인하 기대감에 코스피가 상승했다”고 전했다.',      // another day
    '연합뉴스는 “금리 인하 기대감에 뉴욕 증시와 코스피가 상승했다”고 전했다.',    // another market
    '연합뉴스는 “관세 우려에 코스피가 0.4% 하락했다”고 전했다.',                 // the wrong direction
    '연합뉴스는 “관세 우려 완화에 코스피가 0.4% 상승했다”고 전했다.',             // an eased cause
    '연합뉴스는 “외국인 순매수에 코스피가 0.4% 상승했다”고 전했다.',             // not a known topic
  ])assert.equal(title(withCauses([{text:quote}]),CHANGE),v24.title,quote);
  // A wire headline whose size does not fit the day gives nothing either, even with a printed cause line.
  assert.equal(koreaTitleCause(['코스피, 1%대 상승 마감…금리 인하 기대감'],CHANGE,'금리 인하 기대감에 코스피가 상승했다'),null);
  assert.equal(koreaTitleCause(['코스피, 0.4% 상승 마감…금리 인하 기대감'],CHANGE,'금리 인하 기대감에 코스피가 상승했다'),'금리 인하 기대감');
  // Only the printed quote counts: the same line in another section is never read for the title.
  const elsewhere={...v24,deepSections:[...(v24.deepSections??[]),{key:'korea-risks-extra',title:'',paragraphs:[{text:CAUSE_QUOTE}]} as unknown as ArticleDeepSection]} as KoreaMarketDailyViewModel;
  assert.equal(title(elsewhere,CHANGE),v24.title);
  // A flat day (보합) has no direction: no cause.
  assert.equal(koreaTitleCause(['금리 인하 기대감에 코스피가 상승했다'],0.001,'금리 인하 기대감에 코스피가 상승했다'),null);
  assert.equal(koreaTitleCause(['금리 인하 기대감에 코스피가 상승했다'],null,'금리 인하 기대감에 코스피가 상승했다'),null);
});

test('review of f98df18: under 1%, 급락·급등·덮쳤다·끌어내렸다 need a stated size that fits', () => {
  // Probe from the review.
  assert.equal(koreaTitleCause(['관세 우려에 코스피가 급락했다'],-0.1,'관세 우려에 코스피가 급락했다'),null);
  assert.equal(koreaTitleCause(['관세 우려에 코스피가 하락했다'],-0.1,'관세 우려에 코스피가 하락했다'),'관세 우려');
  for(const body of ['관세 우려에 코스피가 급락했다','관세 우려가 코스피를 덮쳤다','관세 우려가 코스피를 끌어내렸다'])
    assert.equal(koreaCauseShape(body,-0.6),false,body);
  assert.equal(koreaCauseShape('금리 인하 기대감에 코스피가 급등했다',0.6),false);
  // With a stated size that fits, the sharp word is the wire's own measured wording; a size that does not fit never passes.
  assert.equal(koreaCauseShape('관세 우려에 코스피가 0.9% 급락했다',-0.9),true);
  assert.equal(koreaTitleCause(['관세 우려에 코스피가 0.9% 급락했다'],-0.9,'관세 우려에 코스피가 0.9% 급락했다'),'관세 우려');
  assert.equal(koreaTitleCause(['관세 우려에 코스피가 2% 급락했다'],-0.9,'관세 우려에 코스피가 하락했다'),null);
  // A headline's sharp word with no size is refused under 1% even when the printed quote is plain.
  assert.equal(koreaTitleCause(['코스피, 급락 마감…관세 우려'],-0.6,'관세 우려에 코스피가 하락했다'),null);
  // A 1%+ day keeps the old rule.
  assert.equal(koreaCauseShape('관세 우려에 코스피가 급락했다',-2.1),true);
  assert.equal(koreaTitleCause(['관세 우려에 코스피가 급락했다'],-2.1,'관세 우려에 코스피가 급락했다'),'관세 우려');
});

test('review of f98df18: the KOSPI size is the one inside the matched shape, not the first % in the line', () => {
  // Probe from the review: the stock's 0.6% fits -0.6, but the index part says '2% 넘게'.
  assert.equal(koreaTitleCause(['삼성전자 0.6% 하락…관세 우려에 코스피 2% 넘게 하락'],-0.6,'관세 우려에 코스피가 하락했다'),null);
  // And the other way round: a stock's size that does not fit must not hide a KOSPI size that does.
  assert.equal(koreaTitleCause(['삼성전자 3% 하락…관세 우려에 코스피 0.6% 하락'],-0.6,'관세 우려에 코스피가 하락했다'),'관세 우려');
  assert.equal(koreaTitleCause(['코스피, 2%대 하락 마감…관세 우려'],-0.6,'관세 우려에 코스피가 하락했다'),null);
  assert.equal(koreaTitleCause(['코스피, 0.6% 하락 마감…관세 우려'],-0.6,'관세 우려에 코스피가 하락했다'),'관세 우려');
});
