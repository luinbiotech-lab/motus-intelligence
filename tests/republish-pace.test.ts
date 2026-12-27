// MOT-120 (12/27): the workflow itself keeps the approved republish pace (40 minutes apart, 10 per KST day).
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {REPUBLISH_PACE,republishPaceReason,republishedTimes} from '../src/operations/republish-pace.js';

test('a republish within 40 minutes of the previous one waits; 40 minutes or more runs',()=>{
  // The 12/27 case: US 12/08 republished 02:11:21Z, Korea 12/08 dispatched 02:48Z (37 minutes).
  assert.match(republishPaceReason(['2026-12-27T02:11:21Z'],'2026-12-27T02:48:30Z')!,/37\.\d min ago \(< 40\)/);
  assert.equal(republishPaceReason(['2026-12-27T02:11:21Z'],'2026-12-27T02:51:21Z'),null);
  assert.equal(republishPaceReason([],'2026-12-27T02:51:21Z'),null);
  // A time after 'now' (clock skew) is not counted as the previous republish.
  assert.equal(republishPaceReason(['2026-12-27T03:00:00Z'],'2026-12-27T02:51:21Z'),null);
  assert.equal(republishPaceReason([],'not a time'),'invalid clock');
});

test('the 11th republish of a KST day waits; the KST day starts at 15:00Z',()=>{
  const ten=Array.from({length:10},(_,i)=>new Date(Date.parse('2026-12-27T00:00:00Z')+i*41*60_000).toISOString());
  assert.equal(REPUBLISH_PACE.perDay,10);
  assert.match(republishPaceReason(ten,'2026-12-27T09:00:00Z')!,/10 republished today \(KST 2026-12-27, limit 10\)/);
  // 15:00Z is 00:00 KST of the next day: the count starts again.
  assert.equal(republishPaceReason(ten,'2026-12-27T15:00:00Z'),null);
  assert.equal(republishPaceReason(ten.slice(0,9),'2026-12-27T09:00:00Z'),null);
});

test('republished times are read from every category ledger; other events and broken lines are ignored',async()=>{
  const root=mkdtempSync(join(tmpdir(),'pace-'));
  const write=(date:string,cat:string,lines:string[])=>{mkdirSync(join(root,date,cat),{recursive:true});writeFileSync(join(root,date,cat,'publish-ledger.jsonl'),lines.join('\n'))};
  write('2026-12-08','us',[JSON.stringify({event:'PUBLISHED',at:'2026-12-08T22:00:00Z'}),JSON.stringify({event:'REPUBLISHED',at:'2026-12-27T02:11:21Z'})]);
  write('2026-12-08','korea',['{broken',JSON.stringify({event:'REPUBLISHED',at:'2026-12-27T02:50:00Z'})]);
  write('2026-12-09','ai',[JSON.stringify({event:'REPUBLISHED',at:'nope'})]);
  mkdirSync(join(root,'notes'),{recursive:true});
  assert.deepEqual(await republishedTimes(root),['2026-12-27T02:11:21Z','2026-12-27T02:50:00Z']);
  assert.deepEqual(await republishedTimes(join(root,'missing')),[]);
});

test('the republish CLI checks the pace before any Blogger call, only when executing',()=>{
  const cli=readFileSync('src/motus-republish-cli.ts','utf8');
  const pace=cli.indexOf('republishPaceReason('),adapter=cli.indexOf('new GoogleBloggerApiAdapter'),hydrated=cli.indexOf('.ops-data-hydrated');
  assert.ok(pace>hydrated&&hydrated>0,'after the ledger is hydrated');
  assert.ok(adapter<0||pace<adapter,'before the Blogger adapter is created');
  assert.match(cli,/if\(execute\)\{const pace=republishPaceReason/);
  assert.match(cli,/state:'WAIT',reason:'pace: '\+pace,patchCallCount:0/);
});
