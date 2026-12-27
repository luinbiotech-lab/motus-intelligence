import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('a capture within 30 minutes stops a second collection; anything else collects',async()=>{
  const {recentCapture}=await import(process.cwd()+'/scripts/traffic-recent-capture.mjs');
  const now=Date.parse('2026-12-27T04:41:23Z'),file=(capturedAt:string)=>JSON.stringify({pageviews:{capturedAt}});
  assert.equal(recentCapture(file('2026-12-27T04:40:36.000Z'),now),'2026-12-27T04:40:36.000Z');
  assert.equal(recentCapture(file('2026-12-27T04:10:00.000Z'),now),null);
  assert.equal(recentCapture(file('2026-12-27T05:00:00.000Z'),now),null);
  for(const text of ['','not json','{}',JSON.stringify({pageviews:{state:'BLOCKED'}})])assert.equal(recentCapture(text,now),null);
});
test('the workflow runs the guard before collecting and lets force override it',()=>{
  const yml=readFileSync('.github/workflows/motus-traffic-daily.yml','utf8');
  assert.ok(yml.includes("collect:\n    needs: guard\n    if: ${{ !cancelled() && needs.guard.outputs.skip != 'true' }}"));
  assert.ok(yml.includes("if: ${{ !cancelled() && needs.collect.result == 'success' }}"));
  assert.match(yml,/FORCE: \$\{\{ inputs\.force \}\}/);
});
