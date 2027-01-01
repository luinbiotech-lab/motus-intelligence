import test from 'node:test';
import assert from 'node:assert/strict';
import {featureHeroUrl,featureProblems,loadFeature,withRevisionNote,findLivePost,FEATURE_LABEL,type FeaturePost} from '../src/operations/feature-post.js';

const base=(over:Partial<FeaturePost>={}):FeaturePost=>({slug:'sample-feature',title:'2026 증시 폐장일 12월 30일…새해 첫 거래일 1월 4일',labels:[FEATURE_LABEL],notBefore:null,html:`<article data-product="motus-feature" data-feature="sample-feature"><img src="${featureHeroUrl('sample-feature')}"><p>본문이다.</p></article>`,...over});

test('a well-formed feature has no problems', () => {assert.deepEqual(featureProblems(base()),[])});
test('form checks', () => {
  assert.ok(featureProblems(base({title:'짧은 제목'})).includes('TITLE_LENGTH'));
  assert.ok(featureProblems(base({labels:[]})).includes('LABEL_MISSING'));
  assert.ok(featureProblems(base({html:'<div>본문</div>'})).includes('ARTICLE_WRAPPER'));
  assert.ok(featureProblems(base({html:'<article data-product="motus-feature"><p>x</p></article>'})).includes('FEATURE_MARKER'));
  assert.ok(featureProblems(base({html:base().html.replace('<p>','<p onclick="x">')})).includes('UNSAFE_HTML'));
  assert.ok(featureProblems(base({html:base().html.replace('</p>','<a href="https://query1.finance.yahoo.com/v7/finance/spark">x</a></p>')})).includes('RAW_ENDPOINT_LINK'));
  assert.ok(featureProblems(base({html:base().html.replace('본문이다.','관전 포인트는 이렇다.')})).some(item=>item.startsWith('AI_TONE')));
  assert.ok(featureProblems(base({notBefore:'later'})).includes('NOT_BEFORE_FORMAT'));
  assert.ok(featureProblems(base({notAfter:'soon'})).includes('NOT_AFTER_FORMAT'));
});
test('the year-end calendar manuscript passes the form checks', async () => {
  const post=await loadFeature('2026-yearend-market-calendar');
  assert.deepEqual(featureProblems(post,{heroOnDisk:true}),[]);
  assert.equal(post.notBefore,'2026-12-28T17:30:00+09:00');
  assert.equal(post.notAfter,'2026-12-30T15:00:00+09:00');
  assert.ok(!post.html.includes('연간 성적표'));
});
test('an unknown slug is refused', async () => {await assert.rejects(loadFeature('../config'));await assert.rejects(loadFeature('no-such-feature'))});
test('the representative image is required (format standard MOT-052)', () => {
  assert.ok(featureProblems(base({html:'<article data-product="motus-feature" data-feature="sample-feature"><p>x</p></article>'})).includes('HERO_IMAGE_MISSING'));
  assert.ok(featureProblems(base(),{heroOnDisk:false}).includes('HERO_IMAGE_MISSING'));
  assert.deepEqual(featureProblems(base({html:'<article data-product="motus-feature" data-feature="sample-feature"><p>x</p></article>'}),{heroRequired:false}),[]);
});

test('backfill leaves feature articles alone', async()=>{
  const {eligibility}=await import('../src/operations/backfill-links.js');
  const state=eligibility('<article data-product="motus-feature" data-feature="x"><p>본문</p></article>');
  assert.equal(state.eligible,false);
});

test('a revision note sits under the representative image and is escaped', () => {
  const html=withRevisionNote('<article><figure><img></figure>\n<p>본문</p></article>','수정(1월 1일): <확정> 종가');
  assert.match(html,/<\/figure>\n<p data-revision-note="true"[^>]*>수정\(1월 1일\): &lt;확정&gt; 종가<\/p>\n<p>본문/);
  assert.throws(()=>withRevisionNote('<article></article>','x'));
});
test('the annual scorecard carries its revision note', async () => {assert.match((await loadFeature('2026-annual-market-scorecard')).revisionNote??'',/12월 31일/)});

test('a live post whose list entry has no status is found by reading it back; drafts are not', async () => {
  const reads:string[]=[],read=async(postId:string):Promise<{postId:string;status:string;url:string|null}>=>{reads.push(postId);return {postId,status:'PUBLISHED',url:'https://motusnova.blogspot.com/2026/12/x.html'}};
  const live=await findLivePost([{postId:'1',status:'DRAFT',url:null},{postId:'2',status:'UNKNOWN',url:null}],read);
  assert.equal(live?.postId,'2');assert.deepEqual(reads,['2']);
  assert.equal(await findLivePost([{postId:'1',status:'DRAFT',url:null}],read),null);
});
