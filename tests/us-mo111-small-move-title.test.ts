// MO-111 (Clark motus-intelligence#196): on a US day where all three indexes moved the same way but none by 1%, the title
// never carried a cause. It now takes one under the same rules as a 1%+ day: only from a quote the article prints
// (printedUSQuotes), anchored shape, US owner, the day's direction, a stated size that fits every named index, no forecast,
// recap or other market. With no such quote the title stays as it was.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {usCloseTitle,usTitleCause,type USTitleParts} from '../src/operations/market-deep-collect.js';
import {printedUSQuotes} from '../src/publishers/press-article.js';
import type {USMarketDailyViewModel} from '../src/intelligence/daily-masters.js';

const load=(name:string)=>JSON.parse(readFileSync(new URL(`../../tests/fixtures/${name}`,import.meta.url),'utf8')) as USMarketDailyViewModel;
const NAMES=['S&P 500','나스닥','다우'];
// 12/21 session (us-view-20261222.json): S&P 500 +0.66%, Nasdaq +0.52%, Dow +0.45%.
const d22=load('us-view-20261222.json'),C1221=[0.66,0.52,0.45];
const P1221:USTitleParts={prefix:'12월 21일 ',indexPhrase:'3대 지수 상승',focus:'포드 5.4% 급등',changes:C1221,names:NAMES};
// 12/23 session (us-view-20261224.json): S&P 500 +0.40%, Nasdaq +0.05%, Dow +0.65%.
const d24=load('us-view-20261224.json'),C1223=[0.40,0.05,0.65];
const P1223:USTitleParts={prefix:'12월 23일 ',indexPhrase:'3대 지수 상승',focus:'AMD 3.4% 하락',changes:C1223,names:NAMES};
const withCauses=(view:USMarketDailyViewModel,extra:Array<{text:string}>)=>({...view,deepSections:(view.deepSections??[]).map(item=>item.key==='us-causes'?{...item,paragraphs:[...item.paragraphs,...extra]}:item)}) as USMarketDailyViewModel;

test('the real small days keep their titles: no printed quote is an anchored cause line', () => {
  assert.equal(usCloseTitle(d22,P1221),d22.title);
  assert.equal(d22.title,'12월 21일 뉴욕증시 마감, 3대 지수 상승…포드 5.4% 급등');
  // '…매물에도 …강세' is a concession, '빅테크 주도 …' has no cause clause, the KB line puts the index first, the
  // China export-control line is another country's.
  assert.equal(usTitleCause(printedUSQuotes(d22),C1221,NAMES),null);
  assert.equal(usCloseTitle(d24,P1223),d24.title);
  assert.equal(d24.title,'12월 23일 뉴욕증시 마감, 3대 지수 상승…AMD 3.4% 하락');
  // SK's '트럼프의 반도체 수출 규제 반대에 상승 마감' names no index: no cause.
  assert.equal(usTitleCause(printedUSQuotes(d24),C1223,NAMES),null);
});

// A probe broker line (not a real report) in a shape the 1%+ path accepts.
const PROBE='연준 금리 인하 기대감에 반도체주 강세, 3대 지수 일제히 상승';

test('a printed anchored cause line titles a small same-direction day', () => {
  const view=withCauses(d22,[{text:`KB증권은 「12/22 KB 리서치 모닝코멘트」에서 “${PROBE}”이라고 진단했다.`}]);
  assert.ok(printedUSQuotes(view).includes(PROBE));
  const title=usCloseTitle(view,P1221);
  assert.equal(title,'12월 21일 뉴욕증시 마감, 금리 인하 기대감에 3대 지수 상승…포드 5.4% 급등');
  assert.ok(title.length<=65);
  // The MOT-110 event shape on a small down day, with plain move words.
  assert.equal(usTitleCause(['엔비디아 신용등급 강등까지 겹치며 반도체주 하락, 3대 지수 5거래일 만에 하락'],[-0.4,-0.6,-0.1],NAMES),'엔비디아 신용등급 강등');
});

test('review of f98df18: under 1%, sharp-move wording needs a stated size that fits', () => {
  // Probe from the review: '급락' with no size on a 0.1% day.
  assert.equal(usTitleCause(['미국 관세 부과에 3대 지수 급락'],[-0.05,-0.1,-0.02],NAMES),null);
  assert.equal(usTitleCause(['미국 관세 부과에 3대 지수 하락'],[-0.05,-0.1,-0.02],NAMES),'관세 부과');
  assert.equal(usTitleCause(['연준 금리 인하 기대감에 3대 지수 급등'],C1221,NAMES),null);
  // A stated size that fits the measured closes makes the sharp word a fact; one that does not fit never passes.
  assert.equal(usTitleCause(['미국 관세 부과에 나스닥 0.9% 급락'],[-0.5,-0.9,-0.3],NAMES),'관세 부과');
  assert.equal(usTitleCause(['미국 관세 부과에 나스닥 2% 급락'],[-0.5,-0.9,-0.3],NAMES),null);
  // A stock group's sharp move has no size of its own: refused on a small day, kept on a 1%+ day.
  const SK='엔비디아 신용등급 강등까지 겹치며 반도체주 급락, 3대 지수 5거래일 만에 하락';
  assert.equal(usTitleCause([SK],[-0.4,-0.6,-0.1],NAMES),null);
  assert.equal(usTitleCause([SK],[-0.42,-1.08,-0.04],NAMES),'엔비디아 신용등급 강등');
  // A 1%+ day keeps the old rule: '급락' with no size is accepted.
  assert.equal(usTitleCause(['미국 관세 부과에 3대 지수 급락'],[-1.2,-1.5,-1.1],NAMES),'관세 부과');
});

test('small day: no cause when the line is not printed or any rule fails', () => {
  // Only in a broker summary ('요약:'), never quoted in the article.
  const summary={...d22,deepSections:(d22.deepSections??[]).map(item=>item.key==='us-broker-analysis'?{...item,paragraphs:[{text:`KB증권은 12월 22일 「모닝코멘트」 리포트에서 관련 분석을 내놨다. 요약: “${PROBE}”.`}]}:item)} as USMarketDailyViewModel;
  assert.ok(!printedUSQuotes(summary).includes(PROBE));
  assert.equal(usCloseTitle(summary,P1221),d22.title);
  for(const line of [
    '연준 금리 인하 기대감에 3대 지수 1% 넘게 상승',     // size does not fit
    '연준 금리 인하 기대감에 나스닥 2%대 상승',          // size does not fit the Nasdaq
    '연준 금리 인하 기대감에 3대 지수 상승할 듯',        // forecast
    '연준 금리 인하 기대감에 3대 지수 상승 전망',        // forecast
    '中 부양 기대감에 3대 지수 상승',                    // another country
    '지난주 금리 인하 기대감에 3대 지수 상승',           // a past cause
    '관세 우려 완화에 3대 지수 상승',                    // an eased cause
    '미국 관세 우려에 3대 지수 하락',                    // the wrong direction
    '금리 인하 기대감에 3대 지수 상승',                  // no US owner
  ])assert.equal(usTitleCause([line],C1221,NAMES),null,line);
  // Mixed or flat days never get a cause.
  assert.equal(usTitleCause([PROBE],[0.4,-0.2,0.3],NAMES),null);
  assert.equal(usTitleCause([PROBE],[0.4,0.001,0.3],NAMES),null);
});
