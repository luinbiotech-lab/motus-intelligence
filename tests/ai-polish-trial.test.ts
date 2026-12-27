// AI rewrite trial (12/28-1/3): only the text of body paragraphs changes, and every failure keeps the original.
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {cpSync,mkdtempSync,mkdirSync,readFileSync,writeFileSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {applyParagraphs,bodyParagraphs,sha256} from '../src/motus-polish-cli.js';
import {renderAIEditorialArticle} from '../src/publishers/editorial-article.js';
import {createFirstSplitDailyProductionRun} from '../src/intelligence/split-daily-production.js';
import type {AIIntelligenceDailyViewModel} from '../src/intelligence/daily-masters.js';

const html='<p data-section="editorial-lead" style="font-size:17px;line-height:1.85;margin:0">첫 &quot;문단&quot;</p><table><tr><td>1.5%</td></tr></table><p style="font-size:17px;line-height:1.85;margin:0">둘째 <a href="x">링크</a></p><p style="font-size:17px;line-height:1.85;margin:0">셋째 문단</p><p style="margin:0 0 6px">출처</p>';
test('only plain body paragraphs are offered and replaced; tags, links and other paragraphs stay byte-identical',()=>{
  assert.deepEqual(bodyParagraphs(html),[{index:0,text:'첫 "문단"'},{index:1,text:'셋째 문단'}]);
  const out=applyParagraphs(html,{'1':'셋째 문단을 고쳐 쓴 글'});
  assert.deepEqual(out.changed,[1]);
  assert.equal(out.html,html.replace('셋째 문단</p>','셋째 문단을 고쳐 쓴 글</p>'));
  assert.equal(applyParagraphs(html,{'0':'첫 "문단"'}).changed.length,0);
});
test('markup, empty text and unknown paragraphs are refused',()=>{
  assert.throws(()=>applyParagraphs(html,{'0':'<b>굵게</b>'}),/markup/);
  assert.throws(()=>applyParagraphs(html,{'0':'  '}),/empty/);
  assert.throws(()=>applyParagraphs(html,{'5':'없는 문단'}),/does not exist/);
});
test('the CLI keeps the original on a missing file, a changed number or a stale fingerprint, and records each outcome',()=>{
  const cli=join(process.cwd(),'dist','src','motus-polish-cli.js');
  const root=mkdtempSync(join(tmpdir(),'polish-test-')),dir=join(root,'data','operations','2026-12-28','ai');mkdirSync(dir,{recursive:true});
  cpSync(join(process.cwd(),'scripts','polish-guard.mjs'),join(root,'scripts','polish-guard.mjs'));
  const unit=structuredClone(createFirstSplitDailyProductionRun().units.find(item=>item.category==='AI_INTELLIGENCE')!);
  const render=renderAIEditorialArticle(unit.viewModel as AIIntelligenceDailyViewModel);
  const live={...unit,render,contentFingerprint:sha256(render.html)};
  writeFileSync(join(dir,'live-unit.json'),JSON.stringify(live));writeFileSync(join(dir,'live-collection.json'),JSON.stringify({state:'LIVE_READY'}));
  const run=(...argv:string[])=>JSON.parse(execFileSync('node',[cli,...argv,'--date','2026-12-28','--category','ai'],{cwd:root,encoding:'utf8'}).trim().split('\n').pop()!);
  run('draft');
  const draft=JSON.parse(readFileSync(join(dir,'polish-draft.json'),'utf8')) as {fingerprint:string;paragraphs:{index:number;text:string}[]};
  assert.equal(draft.fingerprint,'sha256:'+live.contentFingerprint);
  const before=readFileSync(join(dir,'live-unit.json'),'utf8');
  assert.equal(run('apply','--polished',join(root,'none.json')).state,'NO_POLISHED');
  const withNumber=draft.paragraphs.find(p=>/\d/.test(p.text));
  if(withNumber){
    writeFileSync(join(root,'b.json'),JSON.stringify({fingerprint:draft.fingerprint,paragraphs:{[withNumber.index]:withNumber.text.replace(/\d/,d=>String((Number(d)+1)%10))}}));
    assert.equal(run('apply','--polished',join(root,'b.json')).state,'GUARD_FAIL');
  }
  writeFileSync(join(root,'s.json'),JSON.stringify({fingerprint:'sha256:0',paragraphs:{'0':'다른 글'}}));
  assert.equal(run('apply','--polished',join(root,'s.json')).state,'STALE');
  assert.equal(readFileSync(join(dir,'live-unit.json'),'utf8'),before);
  assert.equal(run('result','--state','TIMEOUT').state,'TIMEOUT');
  assert.ok(existsSync(join(dir,'polish-result.json')));
});
test('the workflow runs the trial only for new AI posts, caps the wait and keeps publishing the original on any failure',()=>{
  const flow=readFileSync(join(process.cwd(),'.github','workflows','motus-daily-production.yml'),'utf8');
  assert.match(flow,/AI rewrite trial - write the draft[\s\S]*?if: env\.CATEGORY == 'ai' && env\.RERENDER != 'true' && env\.REPUBLISH != 'true'[\s\S]*?continue-on-error: true/);
  assert.match(flow,/"\$RUN_DATE" > "2026-12-27" && "\$RUN_DATE" < "2027-01-04" \]\]; then WAIT=15/);
  assert.match(flow,/\(\( WAIT <= 30 \)\) \|\| WAIT=0/);
  assert.match(flow,/wait for the rewritten paragraphs[\s\S]*?continue-on-error: true\n\s+timeout-minutes: 32/);
  assert.ok(flow.indexOf('AI rewrite trial - wait')<flow.indexOf('Evaluate gate without live publication'));
});
test('facts mode refuses a dropped negation or a dropped hedge (Codex P1 on #370)',()=>{
  const dir=mkdtempSync(join(tmpdir(),'guard-')),guard=join(process.cwd(),'scripts','polish-guard.mjs');
  const check=(a:string,b:string)=>{writeFileSync(join(dir,'a'),a);writeFileSync(join(dir,'b'),b);try{return JSON.parse(execFileSync('node',[guard,join(dir,'a'),join(dir,'b'),'--facts','--json'],{encoding:'utf8'})).verdict}catch(error){return JSON.parse((error as {stdout:string}).stdout).verdict}};
  assert.equal(check('<p>제품은 출시되지 않았다.</p>','<p>제품은 출시됐다.</p>'),'FAIL');
  assert.equal(check('<p>효과는 단정하기 어렵다.</p>','<p>효과가 크다.</p>'),'FAIL');
  assert.equal(check('<p>효과는 단정하기 어렵다.</p>','<p>아직 효과를 단정하기는 어렵다.</p>'),'PASS');
});
test('APPLIED path on the real 12/25 AI article: VERIFIED, fingerprints agree, the publish gate is ready (review 5116fa6)',async()=>{
  const cli=join(process.cwd(),'dist','src','motus-polish-cli.js'),root=mkdtempSync(join(tmpdir(),'polish-ok-')),dir=join(root,'data','operations','2026-12-25','ai');
  mkdirSync(dir,{recursive:true});cpSync(new URL('../../tests/fixtures/polish-ai-20261225/',import.meta.url),dir,{recursive:true});
  cpSync(join(process.cwd(),'scripts','polish-guard.mjs'),join(root,'scripts','polish-guard.mjs'));
  const run=(...argv:string[])=>JSON.parse(execFileSync('node',[cli,...argv,'--date','2026-12-25','--category','ai'],{cwd:root,encoding:'utf8',env:{...process.env,GITHUB_RUN_ID:'42'}}).trim().split('\n').pop()!);
  run('draft');
  const draft=JSON.parse(readFileSync(join(dir,'polish-draft.json'),'utf8')) as {fingerprint:string;paragraphs:{index:number;text:string}[]};
  const p=draft.paragraphs.find(x=>x.text.startsWith('캐나다 사무소 개설은'))!;
  assert.ok(p,'fixture paragraph');
  writeFileSync(join(root,'c.json'),JSON.stringify({fingerprint:draft.fingerprint,paragraphs:{[p.index]:p.text.replace('캐나다 사무소 개설은 기업·공공','이번 사무소 개설은 캐나다의 기업·공공').replace('현지 고객 계약과 채용 규모가 확인될 때 의미가 커지는 것으로 보인다.','의미는 현지 고객 계약과 채용 규모가 확인될 때 커지는 것으로 보인다.')}}));
  const result=run('apply','--polished',join(root,'c.json'));
  assert.equal(result.state,'APPLIED');assert.deepEqual(result.changed,[p.index]);
  const unit=JSON.parse(readFileSync(join(dir,'live-unit.json'),'utf8')),verification=JSON.parse(readFileSync(join(dir,'verification.json'),'utf8')),plan=JSON.parse(readFileSync(join(dir,'editorial-plan.json'),'utf8'));
  assert.equal(verification.verification,'VERIFIED');
  assert.equal(verification.articleFingerprint,'sha256:'+sha256(unit.render.html));assert.equal(unit.contentFingerprint,sha256(unit.render.html));
  assert.equal(plan.articleFingerprint,verification.articleFingerprint);
  assert.ok(existsSync(join(dir,'polish-result-42.json'))&&existsSync(join(dir,'live-unit.before-polish.json')));
  assert.ok(!unit.render.html.includes('캐나다 사무소 개설은 기업')&&unit.render.html.includes('이번 사무소 개설은 캐나다의'));
});
