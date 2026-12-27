import test from 'node:test';
import assert from 'node:assert/strict';
import {contradictedMove} from '../src/operations/quote-move-check.js';
import {composeAIDeepSections} from '../src/operations/market-deep-sections.js';

const moves=[{name:'앤트로픽',changePct:2.97},{name:'엔비디아',changePct:4.36},{name:'메타',changePct:-0.25}];

test('the 12/24 claim is contradicted by the collected close',()=>{
  assert.equal(contradictedMove('엔비디아 4% 상승, 메타 10% 급등',moves),'메타 10% 급등');
  assert.equal(contradictedMove('AI 기대 회복, 앤트로픽이 10% 급등',moves),'앤트로픽이 10% 급등');
  assert.equal(contradictedMove('엔비디아, 메타 10% 급등',moves),null);
  assert.equal(contradictedMove('AI 투자 심리 회복 속에 앤트로픽이 10% 넘게 급등.',moves),'앤트로픽이 10% 넘게 급등');
  assert.equal(contradictedMove('엔비디아 4% 하락',moves),'엔비디아 4% 하락');
});
test('matching, rounded and other-window claims stay',()=>{
  for(const text of ['엔비디아가 4% 넘게 급등했다.','엔비디아는 4.4% 올랐다.','앤트로픽이 3% 가까이 상승','앤트로픽은 올해 10% 넘게 급등','엔비디아 시간외 10% 급락',
    '앤트로픽 투자 소식에 아마존 10% 급등','메타버스 10% 급등','엔비디아 매출 40% 상승'])assert.equal(contradictedMove(text,moves),null,text);
});
test('conditional, negated, joint and earlier-day figures are not this session\'s move',()=>{
  for(const text of ['AI 수요가 유지되면 엔비디아는 10% 상승할 수 있다.','엔비디아가 4% 하락하지 않았다','엔비디아 10% 상승 여력','메타 10% 급등하면 부담','전일 엔비디아가 31% 급등한 뒤 차익실현',
    '엔비디아와 메타가 10% 급등','대만 증시에서 엔비디아 10% 급등'])assert.equal(contradictedMove(text,moves),null,text);
  assert.equal(contradictedMove('AI 투자 심리 회복 속에 앤트로픽이 10% 넘게 급등하며 매수세가 되돌아온 하루였습니다',moves),'앤트로픽이 10% 넘게 급등');
});
test('the verbatim 12/24 sentence and realized wordings are still caught',()=>{
  const real='“11월 근원 PCE가 3년래 최고치로 확인되며 연준 금리 인상 베팅이 강화됐지만, 앤트로픽이 10% 넘게 급등하며 AI 성장주로 매수세가 되돌아온 하루였습니다”';
  assert.equal(contradictedMove(real,moves,'2026-12-23'),'앤트로픽이 10% 넘게 급등');
  for(const text of ['앤트로픽이 10% 급등하면서 마감','앤트로픽이 10% 급등한 뒤 마감','간밤 앤트로픽이 10% 급등','23일 앤트로픽이 10% 급등','발표 결과 앤트로픽이 10% 급등'])
    assert.ok(contradictedMove(text,moves,'2026-12-23'),text);
  assert.equal(contradictedMove('18일 앤트로픽이 10% 급등',moves,'2026-12-23'),null);
});
test('company report summaries are checked too',()=>{
  const stock={symbol:'ANT',name:'앤트로픽',koreanName:'앤트로픽',changePct:2.97,close:100,date:'2026-12-23',trendingRank:null,mostActiveRank:null,marketCap:null};
  const company={title:'AI 투자 확대',company:'가나전자',stockCode:'000000',broker:'유안타증권',analysts:'',date:'2026-12-24',url:'https://example.com/c',rating:'매수',targetPrice:1000,summary:['앤트로픽이 10% 넘게 급등했다.']};
  const result=composeAIDeepSections({bundle:{briefs:[],company:[company],industry:[],audit:[]} as never,stocks:[],sessionDate:'2026-12-23',reference:[stock]});
  assert.ok(!JSON.stringify(result.sections).includes('10% 넘게'));
});
test('the AI composition drops the contradicted line and keeps the rest',()=>{
  const stock=(symbol:string,koreanName:string,changePct:number)=>({symbol,name:koreanName,koreanName,changePct,close:100,date:'2026-12-23',trendingRank:null,mostActiveRank:null,marketCap:null});
  const brief={publisher:'유안타증권',report:{title:'Daily',broker:'유안타증권',analysts:'',date:'2026-12-24',url:'https://example.com/a'},digests:[],statements:[
    {region:'US',text:'AI 투자 기대에 앤트로픽이 10% 넘게 급등.'},{region:'US',text:'AI 반도체 중심 매수세에 엔비디아가 강세를 보였다.'}]};
  const result=composeAIDeepSections({bundle:{briefs:[brief],company:[],industry:[],audit:[]} as never,stocks:[stock('NVDA','엔비디아',4.36),stock('MSFT','마이크로소프트',0.28),stock('META','메타',-0.25)],sessionDate:'2026-12-23',reference:[stock('ANT','앤트로픽',2.97)]});
  const printed=JSON.stringify(result.sections);
  assert.ok(!printed.includes('10% 넘게'));
  assert.ok(printed.includes('엔비디아가 강세'));
});
