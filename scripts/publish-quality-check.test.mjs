import test from 'node:test';import assert from 'node:assert/strict';
import {check,links,jaccard,shingles,plainText} from './publish-quality-check.mjs';
const body=(n,extra='')=>`<p>코스피가 ${n}% 올랐다. 외국인이 반도체를 샀다. ${extra}</p>`;
test('publish quality: link count, template similarity, report vs enforce', () => {
  assert.equal(links('<a href="https://x/1">a</a><a href=\'/p/b\'>b</a><a href="#top">t</a>').length,2);
  assert.equal(jaccard(shingles(plainText(body(1))),shingles(plainText(body(2)))),1,'digits are ignored so a date/number swap is the same template');
  const many=Array.from({length:12},(_,i)=>`<a href="https://motusnova.blogspot.com/${i}">l</a>`).join('');
  const others=[{url:'u1',title:'t',html:body(3)}];
  const w=check({html:body(5)+many,others});assert.equal(w.state,'WARN');assert.equal(w.problems[0],'LINKS_12_OVER_10');assert.match(w.problems[1],/^SIMILARITY_0\.\d+_OVER_0\.3$/);assert.equal(w.internalLinks,12);
  assert.equal(check({html:body(5)+many,others,mode:'enforce'}).state,'FAIL');
  const fresh='<p>엔비디아는 12월 한 달 동안 네 번 크게 움직였고 그때마다 증권가가 꼽은 원인이 달랐다. 첫째는 수출 규제, 둘째는 실적 기대였다.</p><a href="https://a">a</a>';
  const p=check({html:fresh,others,mode:'enforce'});assert.equal(p.state,'PASS');assert.ok(p.maxSimilarity<0.3);
  assert.equal(check({html:fresh,others:[]}).state,'NOT_TESTED_SIMILARITY');
  assert.equal(check({html:fresh,others:[{url:'self',html:body(1)}],selfUrl:'self'}).compared,0);
});
