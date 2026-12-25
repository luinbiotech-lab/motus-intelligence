import test from 'node:test';
import assert from 'node:assert/strict';
import {usIndexFocus,usIndexPhrase,usTitle} from '../src/operations/market-deep-collect.js';

const title=(prefix:string,c:Array<{name:string;value:number}>)=>{const p=usIndexPhrase(c);const f=usIndexFocus(c,p);return f===null?null:usTitle(prefix,null,p,f)};
test('MOT-113: a day with no 3% stock still gets the dated close title (12/24 session)', () => {
  assert.equal(title('12월 24일 ',[{name:'S&P 500',value:0.32},{name:'나스닥',value:0.22},{name:'다우',value:0.86}]),'12월 24일 뉴욕증시 마감, 3대 지수 상승…다우 0.86%');
});
test('a mixed day names the largest move with its direction', () => {
  assert.equal(title('11월 25일 ',[{name:'S&P 500',value:-0.25},{name:'나스닥',value:-0.62},{name:'다우',value:0.33}]),'11월 25일 뉴욕증시 마감, 3대 지수 혼조…나스닥 0.62% 하락');
});
test('the largest index is not repeated when the index phrase already names it', () => {
  assert.equal(title('12월 22일 ',[{name:'S&P 500',value:-1.2},{name:'나스닥',value:-1.5},{name:'다우',value:-0.5}]),'12월 22일 뉴욕증시 마감, 3대 지수 하락·나스닥 1.5% 하락');
});
test('a flat day or missing names', () => {
  assert.equal(title('1월 2일 ',[{name:'S&P 500',value:0},{name:'나스닥',value:0.001},{name:'다우',value:-0.001}]),'1월 2일 뉴욕증시 마감, 3대 지수 혼조');
  assert.equal(usIndexFocus([{name:'',value:1}],'3대 지수 상승'),null);
  assert.equal(usIndexFocus([],'3대 지수 혼조'),null);
});
test('a stock focus keeps the old shape', () => {
  assert.equal(usTitle('12월 22일 ',null,'3대 지수 하락·나스닥 1.1% 하락','AMD 5.8% 급락'),'12월 22일 뉴욕증시 마감, 3대 지수 하락·나스닥 1.1% 하락…AMD 5.8% 급락');
});
