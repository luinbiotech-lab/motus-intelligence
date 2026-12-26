import test from 'node:test';import assert from 'node:assert/strict';
import {parse,fetchAll} from './post-labels.mjs';
test('parse and paginate the public feed',async()=>{
  const e=(u,l)=>({link:[{rel:'alternate',href:u}],category:[{term:l}],published:{$t:'2026-12-28T17:00:00+09:00'}});
  const pages={1:{feed:{entry:[e('a','국내증시'),e('b','미국증시')]}},3:{feed:{entry:[e('c','AI 인텔리전스')]}},4:{feed:{}}};
  const out=await fetchAll(async url=>pages[Number(new URL(url).searchParams.get('start-index'))]);
  assert.deepEqual(Object.keys(out),['a','b','c']);assert.deepEqual(out.b.labels,['미국증시']);
  assert.deepEqual(parse({}),{});
});
