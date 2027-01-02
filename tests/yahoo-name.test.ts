import assert from 'node:assert/strict';
import {test} from 'node:test';
import {yahooName} from '../src/operations/market-attention.js';

test('a Yahoo shortName cut mid-word gives way to longName',()=>{
  assert.equal(yahooName('Meiwu Technology Company Limite','Meiwu Technology Company Limited'),'Meiwu Technology Company Limited');
  assert.equal(yahooName('Tesla, Inc.','Tesla, Inc.'),'Tesla, Inc.');
  assert.equal(yahooName('NVIDIA Corporation','NVIDIA Corporation Common Stock'),'NVIDIA Corporation');
  assert.equal(yahooName(undefined,'Long Name'),'Long Name');
  assert.equal(yahooName(undefined,undefined),undefined);
});
