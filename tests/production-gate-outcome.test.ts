import test from 'node:test';
import assert from 'node:assert/strict';
import {assessProductionGateOutcome} from '../src/production/production-gate-outcome.js';

const publicUrl='https://motusnova.blogspot.com/2026/10/1q-sk.html';
test('existing-session Korea skip must be identified as no new Blogger article',()=>{
 const result=assessProductionGateOutcome({state:'SKIP',reasonCode:'ALREADY_PUBLISHED_SAME_SESSION',postId:'310165270483019628',sessionDate:'2026-10-28',publicPostUrl:publicUrl});
 assert.equal(result.disposition,'EXISTING_SESSION_POST');
 assert.equal(result.ok,true);
 assert.match(result.message,/No new post/);
});
test('new publication is distinct from a previous-session duplicate',()=>{
 const result=assessProductionGateOutcome({state:'PUBLISHED',draftPostId:'310165270483019628',publicPostUrl:publicUrl});
 assert.equal(result.disposition,'PUBLISHED');
});
test('skip without independently identifiable prior post must not be called success',()=>{
 for(const outcome of [
  {state:'SKIP',reasonCode:'ALREADY_PUBLISHED_SAME_SESSION',postId:'310165270483019628',sessionDate:'2026-10-28'},
  {state:'SKIP',reasonCode:'ALREADY_PUBLISHED_SAME_SESSION',postId:'not-a-post',sessionDate:'2026-10-28',publicPostUrl:publicUrl},
  {state:'SKIP',reasonCode:'ALREADY_PUBLISHED_SAME_SESSION',postId:'310165270483019628',publicPostUrl:publicUrl},
  {state:'HOLD',reasonCode:'EDITORIAL_GATE',postId:'310165270483019628',sessionDate:'2026-10-28',publicPostUrl:publicUrl}
 ])assert.equal(assessProductionGateOutcome(outcome).disposition,'FAILED');
});

test('a late schedule on a non-trading day is a no-op, not a failed publication (12/12 run 48921694011)',()=>{
  const r=assessProductionGateOutcome({state:'SKIP',reasonCode:'KOREA_OPERATION_DATE_HOLIDAY',reason:'KOREA_OPERATION_DATE_HOLIDAY',insertCallCount:0,publishCallCount:0});
  assert.equal(r.disposition,'NO_SESSION');assert.equal(r.ok,true);
  // A retired-morning skip in an empty slot means the evening edition was missed: it must stay red.
  assert.equal(assessProductionGateOutcome({state:'SKIP',reasonCode:'KOREA_MORNING_EDITION_RETIRED',publishCallCount:0}).ok,false);
  // Anything attempted, any HOLD, or any other skip stays a failure.
  assert.equal(assessProductionGateOutcome({state:'SKIP',reasonCode:'KOREA_OPERATION_DATE_HOLIDAY',publishCallCount:1}).ok,false);
  assert.equal(assessProductionGateOutcome({state:'HOLD',reasonCode:'KOREA_OPERATION_DATE_HOLIDAY',publishCallCount:0}).ok,false);
  assert.equal(assessProductionGateOutcome({state:'SKIP',reasonCode:'SOMETHING_ELSE',publishCallCount:0}).ok,false);
});
