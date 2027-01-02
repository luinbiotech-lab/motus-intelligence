import assert from 'node:assert/strict';
import {describe,it} from 'node:test';
import {usSearchMoverSentences} from '../src/publishers/press-article.js';

const stock=(ticker:string,change:number)=>({name:ticker.toLowerCase(),ticker,change});
describe('U.S. searched movers wording',()=>{
  it('joins three or more big gainers into one ranked sentence and keeps the title stock apart',()=>{
    const text=usSearchMoverSentences([stock('WNW',763.49),stock('FCX',12.53),stock('TGB',24.18),stock('TSLA',0.63),stock('COPR',154.1)]);
    assert.equal(text.match(/급등했다/g),null);
    assert.match(text,/5% 넘게 오른 종목은 4개로, wnw\(WNW\) 763\.49%, copr\(COPR\) 154\.10%, tgb\(TGB\) 24\.18%, fcx\(FCX\) 12\.53% 순이었다\./);
    assert.match(text,/이 밖에 tsla\(TSLA\)[은는] 0\.63% 올랐다\./);
  });
  it('keeps single sentences for one or two movers',()=>{
    assert.match(usSearchMoverSentences([stock('SLS',7.45),stock('ABC',-6)]),/^야후 파이낸스 검색 상위 종목인 sls\(SLS\)[은는] 7\.45% 급등했다\. abc\(ABC\)[은는] 6\.00% 급락했다\.$/);
  });
});
