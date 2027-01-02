import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {describe,it} from 'node:test';
import {applyCorrection,type PostCorrection} from '../src/operations/post-correction.js';
import {withRevisionNote} from '../src/operations/feature-post.js';

const load=async()=>JSON.parse(await readFile('content/features/2027-01-01-ai-correction/correction.json','utf8')) as PostCorrection;

describe('published post correction',()=>{
  it('swaps each passage once, including entity-encoded punctuation, and takes the note',async()=>{
    const correction=await load();
    const live=`<article><figure></figure>${correction.replacements.map(item=>item.from.replace(/「/g,'&#12300;')).join('<p>x</p>')}</article>`;
    const fixed=applyCorrection(live,correction);
    assert.deepEqual(fixed.problems,[]);
    for(const item of correction.replacements)assert.ok(fixed.html.includes(item.to));
    assert.ok(withRevisionNote(fixed.html,correction.note).includes('data-revision-note'));
  });
  it('holds when a passage is missing or the post is already corrected',async()=>{
    const correction=await load();
    assert.deepEqual(applyCorrection('<p data-revision-note="true"></p>',correction).problems,['ALREADY_CORRECTED','REPLACEMENT_0_FOUND_0','REPLACEMENT_1_FOUND_0']);
  });
});
