import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const cli=fileURLToPath(new URL('../src/motus-publish-cli.js',import.meta.url));

test('a run after publication keeps the quality report written at publication',async()=>{
  const cwd=await mkdtemp(join(tmpdir(),'motus-quality-')),root=join(cwd,'data','operations','2026-12-29','korea');
  try{
    await mkdir(root,{recursive:true});
    await writeFile(join(root,'live-unit.json'),JSON.stringify({readiness:'READY',category:'KOREA_MARKET',label:'국내증시',observedDate:'2026-12-28',viewModel:{},render:{html:'<p>x</p>'}}));
    await writeFile(join(root,'verification.json'),'{}');
    await writeFile(join(root,'publish-ledger.jsonl'),JSON.stringify({identity:'2026-12-29|KOREA_MARKET',operationDate:'2026-12-29',sessionDate:'2026-12-28',category:'KOREA_MARKET',at:'2026-12-28T08:12:32Z',event:'PUBLISHED',postId:'1',publicPostUrl:'https://example.invalid/a',fingerprint:'sha256:a',detail:'AUTO_PUBLISH_READY'})+'\n');
    await writeFile(join(root,'quality-check.json'),'AT_PUBLICATION');
    try{execFileSync(process.execPath,[cli,'--date','2026-12-29','--category','korea'],{cwd,stdio:'ignore',timeout:30000})}catch{/* the gate may reject this minimal unit; only the report matters */}
    assert.equal(await readFile(join(root,'quality-check.json'),'utf8'),'AT_PUBLICATION');
  }finally{await rm(cwd,{recursive:true,force:true})}
});
