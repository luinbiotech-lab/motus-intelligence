import assert from 'node:assert/strict';
import {describe,it} from 'node:test';
import {usSearchMoverSentences} from '../src/publishers/press-article.js';

const stock=(ticker:string,change:number,tags=`야후 파이낸스 검색 1위`)=>({name:ticker.toLowerCase(),ticker,change,tags});
describe('U.S. searched movers wording',()=>{
  it('joins three or more searched big gainers into one ranked sentence without a count',()=>{
    const text=usSearchMoverSentences([stock('WNW',763.49),stock('FCX',12.53),stock('TGB',24.18),stock('TSLA',0.63),stock('COPR',154.1)]);
    assert.equal(text.match(/급등했다|\d개/g),null);
    assert.match(text,/가운데서는 wnw\(WNW\) 763\.49%, copr\(COPR\) 154\.10%, tgb\(TGB\) 24\.18%, fcx\(FCX\) 12\.53% 순으로 크게 올랐다\./);
    assert.match(text,/검색 상위 종목 중 tsla\(TSLA\)[은는] 0\.63% 올랐다\./);
  });
  it('never labels a stock without a search rank as searched',()=>{
    const text=usSearchMoverSentences([stock('MU',-6,'리포트·기사 언급 종목'),stock('AAA',-9),stock('BBB',-8),stock('CCC',-7)]);
    assert.match(text,/aaa\(AAA\) 9\.00%, bbb\(BBB\) 8\.00%, ccc\(CCC\) 7\.00% 순으로 크게 내렸다\. mu\(MU\)[은는] 6\.00% 급락했다\.$/);
  });
});
