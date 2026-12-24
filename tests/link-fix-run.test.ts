// #196 follow-up (owner approval 2026-12-24): paced, reversible link-only fix of the 61 old posts, and its guards.
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {copyFileSync,existsSync,mkdirSync,mkdtempSync,readdirSync,readFileSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {LINK_FIX_ROOT,executeBlock,isLinkFixed,kstDay,linkFixProtection,loadLinkFixConfig,parseLinkFixConfig,readLinkFixLedgerSync,revertLinkFix,runLinkFix,sha256,type LinkFixAdapter,type LinkFixConfig,type LinkFixPostRead} from '../src/operations/link-fix-run.js';
import {rawLinkCount} from '../src/operations/link-fix.js';

const A='target="_blank" rel="nofollow noopener noreferrer" style="color:#0759a6"';
const body=(n:number)=>`<article data-layout="editorial-article-4q"><figure><img src="https://example.org/h${n}.png" alt="대표"></figure><p>본문 ${n}번 글입니다. 정규장 종가 · <a href="https://query1.finance.yahoo.com/v8/finance/chart/%5EKS11?period1=1&amp;period2=2" ${A}>Yahoo Finance</a></p><details><summary>출처 2건 보기</summary><ul><li style="margin:5px 0"><a href="https://m.stock.naver.com/api/index/KOSPI/price?pageSize=10&amp;page=1" ${A}>네이버금융 KOSPI</a></li><li style="margin:5px 0"><a href="https://www.yna.co.kr/view/A${n}" ${A}>연합뉴스</a></li></ul></details></article>`;
const url=(n:number)=>`https://motusnova.blogspot.com/2026/11/post-${n}.html`;
const config=(over:Partial<LinkFixConfig>={}):LinkFixConfig=>({enabled:true,perDay:10,minIntervalMinutes:30,posts:[1,2,3].map(n=>({postId:String(n),url:url(n)})),...over});

class FakeBlog implements LinkFixAdapter {
  posts=new Map<string,LinkFixPostRead>();reads:string[]=[];patches:string[]=[];mangle=false;failRead=new Set<string>();dropLabels=false;
  constructor(ids:number[]){for(const n of ids)this.posts.set(String(n),{postId:String(n),title:`제목 ${n}`,content:body(n),status:'PUBLISHED',url:url(n),labels:['국내증시']})}
  async readPost(id:string){this.reads.push(id);if(this.failRead.has(id))throw new Error('Blogger 503');const post=this.posts.get(id);if(!post)throw new Error('404');return {...post,labels:[...post.labels]}}
  async patchPostContent(id:string,input:{title:string;content:string;labels:string[]}){this.patches.push(id);const post=this.posts.get(id)!;post.content=this.mangle?input.content.replace('본문','본 문'):input.content;post.title=input.title;post.labels=this.dropLabels?[]:[...input.labels];return {...post,labels:[...post.labels]}}
}
const T0=new Date('2026-12-26T04:00:00Z');// 13:00 KST Saturday
const at=(minutes:number)=>new Date(T0.getTime()+minutes*60000);
const setup=(ids=[1,2,3],over:Partial<LinkFixConfig>={})=>{const root=mkdtempSync(join(tmpdir(),'linkfix-'));const blog=new FakeBlog(ids);let run=0;
  const go=(minutes:number,cfg=config(over))=>runLinkFix({root,config:cfg,adapter:blog,now:()=>at(minutes),attemptId:`run-${++run}`});
  return {root,blog,go}};

test('disabled: nothing is read or patched', async () => {
  const {blog,go}=setup();const result=await go(0,config({enabled:false}));
  assert.equal(result.state,'DISABLED');assert.deepEqual(blog.reads,[]);assert.deepEqual(blog.patches,[]);
});

test('a run executes only what an earlier run planned and persisted, then plans the next post', async () => {
  const {root,blog,go}=setup();
  const first=await go(0);
  assert.equal(first.state,'PLANNED');assert.equal(first.patchCallCount,0);assert.deepEqual(blog.patches,[]);
  const backup=JSON.parse(readFileSync(join(root,'1','original.json'),'utf8'));
  assert.equal(backup.content,body(1));assert.equal(backup.sha256,sha256(body(1)));
  assert.ok(existsSync(join(root,'1','proposed.html'))&&existsSync(join(root,'1','audit.json')));
  const audit=JSON.parse(readFileSync(join(root,'1','audit.json'),'utf8'));assert.equal(audit.rawBefore,2);assert.equal(audit.mapped,1);assert.equal(audit.plain,1);
  const second=await go(40);
  assert.equal(second.state,'LINKFIXED');assert.equal(second.patchCallCount,1);assert.deepEqual(blog.patches,['1']);
  const live=blog.posts.get('1')!.content;
  assert.equal(rawLinkCount(live),0);assert.equal(live,readFileSync(join(root,'1','proposed.html'),'utf8'));
  assert.ok(live.includes('https://finance.yahoo.com/quote/%5EKS11/history/')&&live.includes('<li data-source-plain="1" style="margin:5px 0">네이버금융 KOSPI</li>'));
  assert.equal(blog.posts.get('1')!.title,'제목 1');
  assert.deepEqual(second.planned&&second.planned.postId,'2');
  const ledger=readLinkFixLedgerSync(root);assert.deepEqual(ledger.map(entry=>entry.event),['PLANNED','LINKFIXED','PLANNED']);
  assert.ok(isLinkFixed(ledger,'1'));assert.equal(ledger[1]!.afterSha256,sha256(live));
});

test('a proposal planned by the same run is never executed (backup not yet persisted)', async () => {
  const root=mkdtempSync(join(tmpdir(),'linkfix-'));const blog=new FakeBlog([1,2]);
  await runLinkFix({root,config:config(),adapter:blog,now:()=>at(0),attemptId:'same'});
  const again=await runLinkFix({root,config:config(),adapter:blog,now:()=>at(40),attemptId:'same'});
  assert.equal(again.state,'STOPPED_FOR_DAY');assert.deepEqual(blog.patches,[]);
  assert.match(String(readLinkFixLedgerSync(root).at(-1)!.reason),/not yet persisted/);
});

test('pacing: 30+ minutes between LINKFIXED and at most perDay per KST day', async () => {
  const {blog,go}=setup([1,2,3],{perDay:2});
  await go(0);await go(40);
  const soon=await go(50);assert.equal(soon.state,'WAIT');assert.match(String(soon.executed!.reason),/min ago/);assert.equal(blog.patches.length,1);
  const second=await go(80);assert.equal(second.state,'LINKFIXED');assert.equal(blog.patches.length,2);
  const capped=await go(130);assert.equal(capped.state,'WAIT');assert.match(String(capped.executed!.reason),/daily limit reached \(2\/2/);
  // 15:00Z = 00:00 KST next day.
  const nextDay=await go(11*60+10);assert.equal(nextDay.state,'LINKFIXED');assert.equal(blog.patches.length,3);
});

test('config limits cannot be loosened past 10 a day or under 30 minutes', () => {
  const parsed=parseLinkFixConfig({enabled:true,perDay:50,minIntervalMinutes:5,posts:[{postId:'1',url:url(1)},{postId:'x',url:url(2)},{postId:'3',url:'https://evil.example/x.html'}]});
  assert.equal(parsed.perDay,10);assert.equal(parsed.minIntervalMinutes,30);assert.deepEqual(parsed.posts.map(post=>post.postId),['1']);
  assert.throws(()=>parseLinkFixConfig({posts:[{postId:'1',url:url(1)},{postId:'1',url:url(1)}]}),/duplicate/);
  assert.equal(parseLinkFixConfig({posts:[]}).enabled,false,'enabled must be literally true');
});

test('the repository config is the approved 61-post allowlist with the safety limits', () => {
  const repo=loadLinkFixConfig(process.cwd());
  assert.equal(repo.posts.length,61);assert.equal(new Set(repo.posts.map(post=>post.postId)).size,61);
  assert.equal(repo.enabled,true);assert.equal(repo.perDay,10);assert.equal(repo.minIntervalMinutes,30);
  for(const id of ['2973517992862169319','1679539622803046746','5630041542994590221'])assert.ok(repo.posts.some(post=>post.postId===id),id);
});

test('a live body changed since the backup is skipped and re-planned from the new GET, never patched', async () => {
  const {root,blog,go}=setup();
  await go(0);
  blog.posts.get('1')!.content=body(1).replace('본문','수정된 본문');
  const result=await go(40);
  assert.equal(blog.patches.length,0);
  const events=readLinkFixLedgerSync(root).map(entry=>entry.event);assert.deepEqual(events,['PLANNED','SKIPPED','PLANNED']);
  assert.equal(result.planned!.postId,'1');
  assert.equal(JSON.parse(readFileSync(join(root,'1','original.json'),'utf8')).content,blog.posts.get('1')!.content);
});

test('a readback that differs by one byte is FAILED and stops the rest of the KST day', async () => {
  const {root,blog,go}=setup();
  await go(0);blog.mangle=true;
  const failed=await go(40);
  assert.equal(failed.state,'STOPPED_FOR_DAY');assert.match(String(readLinkFixLedgerSync(root).at(-1)!.reason),/readback bytes differ/);
  blog.mangle=false;
  const later=await go(120);assert.equal(later.state,'STOPPED_FOR_DAY');assert.equal(blog.patches.length,1);
  assert.match(String(executeBlock(readLinkFixLedgerSync(root),config(),at(120))),/stopped for/);
  // Next KST day: the failed post is not retried automatically; the next one is planned.
  const nextDay=await go(11*60+10);assert.equal(nextDay.planned!.postId,'2');
});

test('a body the transform refuses is HOLD (day stopped); a clean body is skipped for good', async () => {
  const {root,blog,go}=setup();
  blog.posts.get('1')!.content='<div>not an article</div>';
  const held=await go(0);assert.equal(held.state,'STOPPED_FOR_DAY');assert.match(String(readLinkFixLedgerSync(root).at(-1)!.reason),/transform refused/);
  const {root:root2,blog:blog2,go:go2}=setup();
  blog2.posts.get('1')!.content='<article><p>원시 링크 없음</p></article>';
  const planned=await go2(0);assert.equal(planned.planned!.postId,'2');
  assert.deepEqual(readLinkFixLedgerSync(root2).map(entry=>[entry.event,entry.postId]),[['SKIPPED','1'],['PLANNED','2']]);
});

test('only allowlisted posts are read, and a pending post off the allowlist is HOLD', async () => {
  const {root,blog,go}=setup([1,2,3,4]);
  await go(0);assert.ok(blog.reads.every(id=>['1','2','3'].includes(id)));
  const result=await go(40,config({posts:[{postId:'2',url:url(2)}]}));
  assert.equal(result.state,'STOPPED_FOR_DAY');assert.equal(blog.patches.length,0);
  assert.match(String(readLinkFixLedgerSync(root).at(-1)!.reason),/not on the allowlist/);
});

test('revert restores the backup exactly; a post edited after the fix needs force', async () => {
  const {root,blog,go}=setup();
  await go(0);await go(40);
  const deps={root,config:config(),adapter:blog,now:()=>at(60),attemptId:'revert'};
  const result=await revertLinkFix(deps,'1');assert.equal(result.event,'REVERTED');assert.equal(blog.posts.get('1')!.content,body(1));
  assert.equal(isLinkFixed(readLinkFixLedgerSync(root),'1'),false);
  await assert.rejects(revertLinkFix(deps,'1'),/not link-fixed/);
  const other=setup();await other.go(0);await other.go(40);
  other.blog.posts.get('1')!.content+=' ';
  const deps2={root:other.root,config:config(),adapter:other.blog,now:()=>at(60),attemptId:'revert'};
  await assert.rejects(revertLinkFix(deps2,'1'),/changed after the link fix/);
  const forced=await revertLinkFix(deps2,'1',true);assert.equal(forced.forced,true);assert.equal(other.blog.posts.get('1')!.content,body(1));
});

test('KST day boundary', () => {
  assert.equal(kstDay('2026-12-24T14:59:59Z'),'2026-12-24');assert.equal(kstDay('2026-12-24T15:00:00Z'),'2026-12-25');
});

const fixture=(ledger?:string)=>{const cwd=mkdtempSync(join(tmpdir(),'linkfix-guard-'));mkdirSync(join(cwd,'config'));
  writeFileSync(join(cwd,'config','link-fix.json'),JSON.stringify({enabled:true,posts:[{postId:'1679539622803046746',url:'https://motusnova.blogspot.com/2026/11/062-5683-1-09.html'}]}));
  if(ledger){mkdirSync(join(cwd,'data','link-fix'),{recursive:true});writeFileSync(join(cwd,'data','link-fix','ledger.jsonl'),ledger)}
  return cwd};

test('guard: allowlisted or link-fixed posts are protected from body replacement', () => {
  const cwd=fixture(JSON.stringify({at:'2026-12-26T04:00:00Z',event:'LINKFIXED',postId:'42'})+'\n');
  assert.match(String(linkFixProtection(['1679539622803046746'],cwd)),/allowlist/);
  assert.match(String(linkFixProtection(['42'],cwd)),/is link-fixed/);
  assert.equal(linkFixProtection(['7',null],cwd),null);
});

const dist=resolve('dist/src');
const publishLedger=(date:string,category:string,postId:string)=>JSON.stringify({publicationIdentity:`${date}|${category}`,operationDate:date,category,at:'2026-11-04T08:00:00Z',event:'PUBLISHED',postId,publicPostUrl:'https://motusnova.blogspot.com/2026/11/062-5683-1-09.html',fingerprint:'sha256:x'})+'\n';

test('republish refuses an allowlisted post before anything else', () => {
  const cwd=fixture();const root=join(cwd,'data','operations','2026-11-05','korea');mkdirSync(root,{recursive:true});
  writeFileSync(join(root,'publish-ledger.jsonl'),publishLedger('2026-11-05','KOREA_MARKET','1679539622803046746'));
  const run=spawnSync('node',[join(dist,'motus-republish-cli.js'),'--date','2026-11-05','--category','korea','--execute'],{cwd,encoding:'utf8',env:{...process.env,GITHUB_ACTIONS:'',MOTUS_LIVE_PUBLISH_ENABLED:'true'}});
  assert.equal(run.status,1,'an executed republish that HOLDs fails the run');
  const result=JSON.parse(run.stdout.trim().split('\n').pop()!);
  assert.equal(result.state,'HOLD');assert.match(result.reason,/link-fix: .*allowlist/);assert.equal(result.patchCallCount,0);
});

test('rerender refuses an allowlisted post', () => {
  const cwd=fixture();const root=join(cwd,'data','operations','2026-11-05','korea');mkdirSync(root,{recursive:true});
  writeFileSync(join(root,'publish-ledger.jsonl'),publishLedger('2026-11-05','KOREA_MARKET','1679539622803046746'));
  const run=spawnSync('node',[join(dist,'motus-rerender-cli.js'),'--date','2026-11-05','--category','korea'],{cwd,encoding:'utf8'});
  assert.notEqual(run.status,0);assert.match(run.stderr,/"state":"HOLD","reasonCode":"link-fix: .*allowlist/);
});

test('backfill revert refuses an allowlisted or link-fixed post', () => {
  const cwd=fixture(JSON.stringify({at:'2026-12-26T04:00:00Z',event:'LINKFIXED',postId:'5630041542994590221'})+'\n');
  copyFileSync(resolve('config/publishing.json'),join(cwd,'config','publishing.json'));
  for(const id of ['1679539622803046746','5630041542994590221']){
    const run=spawnSync('node',[join(dist,'motus-backfill-cli.js'),'--revert',id],{cwd,encoding:'utf8',env:{...process.env,MOTUS_BACKFILL_ENABLED:'true'}});
    assert.notEqual(run.status,0,id);assert.match(run.stderr,/backfill revert refused: post \d+ is (on the link-fix allowlist|link-fixed)/,id);
  }
});

test('workflow: dispatch only, own concurrency group, hydrated ledger, ops-data merge persist, no force push', () => {
  const workflow=readFileSync('.github/workflows/motus-link-fix.yml','utf8');
  assert.match(workflow,/^on:\n  workflow_dispatch:/m);assert.doesNotMatch(workflow,/schedule:|cron:|workflow_run:|push:/);
  assert.match(workflow,/concurrency:\n  group: motus-link-fix\n  cancel-in-progress: false/);
  assert.match(workflow,/git rev-parse origin\/ops-data > data\/\.ops-data-hydrated/);
  assert.match(workflow,/node dist\/src\/motus-link-fix-cli\.js/);
  assert.match(workflow,/node persist-tool\/ops-data-merge-cli\.js bundle ops-data\/data/);
  assert.match(workflow,/git -C ops-data push origin HEAD:ops-data/);
  assert.doesNotMatch(workflow,/push[^\n]*(--force|-f\b|\+HEAD:)/);
  const cli=readFileSync('src/motus-link-fix-cli.ts','utf8');
  assert.match(cli,/data','\.ops-data-hydrated/);
});

// Review B1 (56df8d0 DISAGREE): a pending.json rolled back by another persist must never patch a post again.
test('B1: the link-fix root is outside data/daily-report and no other workflow uploads it', () => {
  assert.equal(LINK_FIX_ROOT,'data/link-fix');
  for(const file of readdirSync('.github/workflows').filter(name=>/\.ya?ml$/.test(name)&&name!=='motus-link-fix.yml')){
    const text=readFileSync(join('.github/workflows',file),'utf8');
    for(const block of text.split('upload-artifact').slice(1))assert.doesNotMatch(block.split(/retention-days/)[0]!,/data\/link-fix|^\s+data\/\s*$/m,`${file} must not upload data/link-fix`);
  }
  const report=readFileSync('.github/workflows/motus-daily-report.yml','utf8');
  assert.match(report,/git archive origin\/ops-data data\/link-fix \| tar -xf -/,'daily-report hydrates the link-fix ledger (read-only) for the backfill revert guard');
});

test('B1 (reviewer sim): plan A -> fix A -> revert A -> stale pending.json -> A is HOLD, not patched again', async () => {
  const {root,blog,go}=setup();
  await go(0);const stale=readFileSync(join(root,'pending.json'),'utf8');
  await go(40);assert.deepEqual(blog.patches,['1']);
  await revertLinkFix({root,config:config(),adapter:blog,now:()=>at(41),attemptId:'rv'},'1');
  assert.equal(blog.posts.get('1')!.content,body(1));
  writeFileSync(join(root,'pending.json'),stale);// an overlapping persist rolls pending.json back
  const result=await go(80);
  assert.deepEqual(blog.patches,['1','1'],'only the revert patched again');
  assert.equal(result.state,'STOPPED_FOR_DAY');
  assert.match(String(readLinkFixLedgerSync(root).at(-1)!.reason),/already has REVERTED in the ledger/);
  assert.equal(blog.posts.get('1')!.content,body(1),'the reverted post keeps its original body');
});

test('B1: a stale pending for a post already LINKFIXED is HOLD', async () => {
  const {root,blog,go}=setup();
  await go(0);const stale=readFileSync(join(root,'pending.json'),'utf8');
  await go(40);writeFileSync(join(root,'pending.json'),stale);
  const result=await go(80);assert.equal(result.state,'STOPPED_FOR_DAY');assert.equal(blog.patches.length,1);
  assert.match(String(readLinkFixLedgerSync(root).at(-1)!.reason),/already has LINKFIXED/);
});

test('readback must keep the labels', async () => {
  const {root,blog,go}=setup();
  await go(0);blog.dropLabels=true;
  const result=await go(40);assert.equal(result.state,'STOPPED_FOR_DAY');
  assert.match(String(readLinkFixLedgerSync(root).at(-1)!.reason),/labels changed/);
  assert.equal(readLinkFixLedgerSync(root).at(-1)!.event,'FAILED');
});

test('a failed revert readback is recorded as FAILED (and stops the day)', async () => {
  const {root,blog,go}=setup();
  await go(0);await go(40);blog.mangle=true;
  await assert.rejects(revertLinkFix({root,config:config(),adapter:blog,now:()=>at(50),attemptId:'rv'},'1'),/revert failed: readback after revert differs/);
  const last=readLinkFixLedgerSync(root).at(-1)!;assert.equal(last.event,'FAILED');assert.match(String(last.reason),/^revert: /);
  blog.mangle=false;const next=await go(90);assert.equal(next.state,'STOPPED_FOR_DAY');
});

test('a Blogger read error in execute or plan is recorded as HOLD and stops the day', async () => {
  const a=setup();a.blog.failRead.add('1');
  const planned=await a.go(0);assert.equal(planned.state,'STOPPED_FOR_DAY');
  assert.deepEqual(readLinkFixLedgerSync(a.root).map(entry=>[entry.event,entry.postId]),[['HOLD','1']]);
  assert.match(String(readLinkFixLedgerSync(a.root)[0]!.reason),/live read failed: Blogger 503/);
  const b=setup();await b.go(0);b.blog.failRead.add('1');
  const executed=await b.go(40);assert.equal(executed.state,'STOPPED_FOR_DAY');assert.equal(b.blog.patches.length,0);
  assert.match(String(readLinkFixLedgerSync(b.root).at(-1)!.reason),/live read failed/);
});

test('persist lost after a PATCH: the next run records LINKFIXED (recovered), it counts, and revert works', async () => {
  const {root,blog,go}=setup([1,2,3],{perDay:1});
  await go(0);
  const snapshot=new Map(['ledger.jsonl','pending.json'].map(name=>[name,readFileSync(join(root,name),'utf8')]));
  await go(40);assert.equal(blog.patches.length,1);
  for(const [name,text] of snapshot)writeFileSync(join(root,name),text);// run 2's persist never reached ops-data
  const recovered=await go(80);
  assert.equal(recovered.state,'LINKFIXED');assert.equal(recovered.executed!.recovered,true);assert.equal(blog.patches.length,1,'no second PATCH');
  const fixed=readLinkFixLedgerSync(root).filter(entry=>entry.event==='LINKFIXED');assert.equal(fixed.length,1);assert.equal(fixed[0]!.recovered,true);
  const capped=await go(130);assert.equal(capped.state,'WAIT');assert.match(String(capped.executed!.reason),/daily limit reached \(1\/1/);
  await revertLinkFix({root,config:config(),adapter:blog,now:()=>at(140),attemptId:'rv'},'1');
  assert.equal(blog.posts.get('1')!.content,body(1));
});
