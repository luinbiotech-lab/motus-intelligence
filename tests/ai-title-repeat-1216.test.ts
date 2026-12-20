import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,mkdirSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {findPublishedTitle} from '../src/production/publication-operation.js';

// 12/16 AI HOLD: the deep title '오라클 9.9% 급등…증권가가 짚은 AI 투자 쟁점' repeated 12/15's; the event title is used instead.
test('an already published AI deep title falls back to the event title', async () => {
  const src=readFileSync(new URL('../../src/operations/internal-live-daily.ts',import.meta.url),'utf8');
  assert.match(src,/const aiDeepTitle=aiDeep\.title&&!\(await findPublishedTitle\(join\(process\.cwd\(\),'data','operations'\),'ai',observedDate,aiDeep\.title\)/);
  assert.match(src,/title:aiDeepTitle\?\?decision\.title,/);
  const root=mkdtempSync(join(tmpdir(),'ops-')),d=join(root,'2026-12-15','ai');mkdirSync(d,{recursive:true});
  writeFileSync(join(d,'live-unit.json'),JSON.stringify({title:'오라클 9.9% 급등…증권가가 짚은 AI 투자 쟁점'}));
  writeFileSync(join(d,'publish-ledger.jsonl'),JSON.stringify({event:'PUBLISHED',publicPostUrl:'https://motusnova.blogspot.com/2026/12/31-ai.html'})+'\n');
  assert.equal((await findPublishedTitle(root,'ai','2026-12-16','오라클 9.9% 급등…증권가가 짚은 AI 투자 쟁점'))?.operationDate,'2026-12-15');
  assert.equal(await findPublishedTitle(root,'ai','2026-12-16','엔비디아 3.1% 하락…증권가가 짚은 AI 투자 쟁점'),null);
});
