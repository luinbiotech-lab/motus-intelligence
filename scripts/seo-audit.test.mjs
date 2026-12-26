import test from 'node:test';import assert from 'node:assert/strict';
import {pick,failures,compareGroups} from './seo-audit.mjs';
test('pick takes posts only, per cause',()=>{
 const agent={urls:[{url:'https://x/',cause:'INDEXED'},{url:'https://x/2026/11/a.html',cause:'INDEXED'},{url:'https://x/2026/12/b.html',cause:'CRAWLED_NOT_INDEXED'},{url:'https://x/2026/12/c.html',cause:'NOT_MEASURED'}]};
 assert.deepEqual(pick(agent),{indexed:['https://x/2026/11/a.html'],notIndexed:['https://x/2026/12/b.html']});
});
test('failures ignore not-applicable audits',()=>{
 const r={categories:{seo:{auditRefs:[{id:'a'},{id:'b'},{id:'c'}]}},audits:{a:{score:0},b:{score:1},c:{score:null}}};
 assert.deepEqual(failures(r),['a']);
});
test('a failure on both groups is shared, not a cause; errors and empty groups are NOT_TESTED',()=>{
 const res=[{group:'indexed',failures:['meta-description']},{group:'notIndexed',failures:['meta-description','canonical']},{group:'notIndexed',failures:['meta-description','canonical']},{group:'notIndexed',error:'x'}];
 const r=compareGroups(res);
 assert.equal(r.state,'MEASURED');assert.deepEqual(r.candidateCauses,['canonical']);assert.deepEqual(r.shared,['meta-description']);
 assert.equal(compareGroups(res.filter(x=>x.group==='notIndexed')).state,'NOT_TESTED');
});
