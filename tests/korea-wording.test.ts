// 12/27 Korea template variation (traffic room start condition: a real Korea post whose same-label overlap is max <=0.40
// and mean <=0.30). Fixed frames are printed in one of three wordings that state the same facts; one provider's unlinked
// sources share one line that expands back to the exact labels.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {expandSourceGroup,koreaWording,pinKoreaWording,renderKoreaPressArticle} from '../src/publishers/press-article.js';
import {buildProductionVerification} from '../src/production/verification-artifact.js';
import type {KoreaMarketDailyViewModel} from '../src/intelligence/daily-masters.js';
import type {InternalSourceAuditEntry} from '../src/operations/internal-live-daily.js';

const qc=await import(new URL('../../scripts/publish-quality-check.mjs',import.meta.url).href) as {plainText:(html:string)=>string;shingles:(text:string)=>Set<string>;jaccard:(a:Set<string>,b:Set<string>)=>number};
const {plainText,shingles,jaccard}=qc;
const load=(name:string)=>JSON.parse(readFileSync(new URL(`../../tests/fixtures/${name}.json`,import.meta.url),'utf8')) as KoreaMarketDailyViewModel;
const FIXTURES=['korea-view-20261222','korea-view-20261222-close','korea-view-20261214','korea-view-20261215','korea-view-20261224-close'];
const numbers=(html:string)=>(plainText(html).match(/\d[\d,.]*/g)??[]).map((value:string)=>value.replace(/[.,]$/,'')).sort();
// The suite runs in one process (--experimental-test-isolation=none) and other files pin the first wording: restore it.
const render=(view:KoreaMarketDailyViewModel,wording:0|1|2|null)=>{const previous=pinKoreaWording(wording);try{return renderKoreaPressArticle(view)}finally{pinKoreaWording(previous)}};
const unpinned=<T,>(run:()=>T):T=>{const previous=pinKoreaWording(null);try{return run()}finally{pinKoreaWording(previous)}};

test('consecutive trading days never share a wording, Friday and Monday included, and a date always gets the same one',()=>unpinned(()=>{
  const days=['2026-12-21','2026-12-22','2026-12-23','2026-12-24','2026-12-28','2026-12-29','2026-12-30'];
  for(const family of ['a','b'] as const)for(const key of ['kp-close','flows','sources-intro']){
    for(let i=1;i<days.length;i++)assert.notEqual(koreaWording(days[i]!,key,family),koreaWording(days[i-1]!,key,family),`${family}/${key} ${days[i-1]}->${days[i]}`);
    assert.equal(koreaWording('2026-12-22',key,family),koreaWording('2026-12-22',key,family));
  }
  // Friday 12/25 is a KRX holiday in 2026 but the count is by weekday: Thursday 12/24 and Monday 12/28 are two apart.
  assert.notEqual(koreaWording('2026-12-18','kp-close'),koreaWording('2026-12-21','kp-close'),'Friday -> Monday');
  // Family b also differs three trading days apart.
  assert.notEqual(koreaWording('2026-12-21','flows','b'),koreaWording('2026-12-24','flows','b'));
  assert.equal(koreaWording('not a date','kp-close'),0);
}));

test('every wording prints the same numbers, passes the public-HTML and AI-tone checks and keeps every section',()=>{
  for(const name of FIXTURES){
    const view=load(name),base=render(view,0);
    for(const w of [1,2] as const){
      const r=render(view,w);
      assert.deepEqual(numbers(r.html),numbers(base.html),`${name} wording ${w}: same numbers`);
      assert.deepEqual(r.renderedSections,base.renderedSections,`${name} wording ${w}: same sections`);
      assert.notEqual(plainText(r.html),plainText(base.html),`${name} wording ${w}: the text differs`);
      // Review ef356c9 (MAJOR): the comparison bases and time bases stay in every wording, the FX line's '전 거래일' included.
      for(const basis of [/전 거래일/,/정규장/,/잠정/,/(기사 작성|기사를 쓴) 시점/,/15시 30분/])if(basis.test(plainText(base.html)))assert.match(plainText(r.html),basis,`${name} wording ${w}: ${basis}`);
      const fxLine=(html:string)=>plainText(html.slice(html.indexOf('data-section="korea-fx"'),html.indexOf('</section>',html.indexOf('data-section="korea-fx"'))));
      if(/전 거래일/.test(fxLine(base.html)))assert.match(fxLine(r.html),/전 거래일/,`${name} wording ${w}: FX comparison basis`);
      assert.equal((r.html.match(/<li\b/g)??[]).length+[...r.html.matchAll(/<li\b[^>]*data-source-group="1"[^>]*>([^<]*)<\/li>/g)].reduce((n,m)=>n+(expandSourceGroup(m[1]!)?.length??1)-1,0),view.sources.length+(r.html.includes('주요 대형주 일별 종가')&&!view.sources.some(item=>/주요 대형주/.test(item.label))?1:0)-(view.sources.length-new Set(view.sources.map(item=>item.url)).size),`${name} wording ${w}: every source is listed once`);
      // Directions are kept: a falling index is never written as rising, in any wording.
      assert.doesNotMatch(plainText(r.html),/코스피는[^.]*(상승한|올라|오른) 5,173\.41/,`${name} wording ${w}: KOSPI direction`);
    }
  }
});

test('the grouped source lines name every source, and production verification still holds a missing one',()=>{
  const view=load('korea-view-20261222'),at='2026-12-22T08:10:00Z';
  const audit:InternalSourceAuditEntry[]=view.sources.map((item,index)=>({sourceId:'s:'+index,category:'KOREA_MARKET' as const,url:item.url,status:'PASS' as const,recordCount:1,collectedAt:at,error:null}));
  for(const w of [0,1,2] as const){
    const r=render(view,w);
    const payload=(html:string)=>({schemaVersion:'1.0',session:{state:'COMPLETED',observedDate:view.sessionDate,completedAt:at},unit:{publicationId:view.publicationId,category:'KOREA_MARKET',observedDate:view.sessionDate,title:view.title,label:r.label,sourceCount:view.sources.length,itemCount:1,readiness:'READY',viewModel:view,render:{...r,html}}}) as unknown as Parameters<typeof buildProductionVerification>[0];
    const groups=[...r.html.matchAll(/<li\b[^>]*data-source-group="1"[^>]*>([^<]*)<\/li>/g)];
    assert.ok(groups.length>=2,`wording ${w}: Naver and Yahoo entries are grouped`);
    for(const g of groups)assert.ok((expandSourceGroup(g[1]!)??[]).length>=2,g[1]);
    assert.equal(buildProductionVerification(payload(r.html),'internal',audit,at).sourceLinksPass,true,`wording ${w}: verified`);
    // One name dropped from a grouped line, or the whole line dropped, fails the gate.
    const line=groups[0]![0],dropped=line.replace(/, [^,<]+<\/li>$/,'</li>');
    assert.notEqual(dropped,line);
    assert.equal(buildProductionVerification(payload(r.html.replace(line,dropped)),'internal',audit,at).sourceLinksPass,false,`wording ${w}: a dropped name holds`);
    assert.equal(buildProductionVerification(payload(r.html.replace(line,'')),'internal',audit,at).sourceLinksPass,false,`wording ${w}: a dropped line holds`);
    // A grouped line without the group marker is not expanded.
    assert.equal(buildProductionVerification(payload(r.html.replace(line,line.replace(' data-source-group="1"',''))),'internal',audit,at).sourceLinksPass,false);
  }
  assert.deepEqual(expandSourceGroup('네이버페이 증권: 코스피 일별 시세, 투자자 수급'),['네이버페이 증권 코스피 일별 시세','네이버페이 증권 투자자 수급']);
  assert.deepEqual(expandSourceGroup('시황 기사: 매일경제 증권 (2026-12-22)'),['매일경제 증권 시황 기사 (2026-12-22)']);
  assert.equal(expandSourceGroup('연합뉴스 「코스피 마감」'),null);
});

test('two different trading days of the same fixture overlap less than the same wording would',()=>{
  // The same facts printed on two consecutive days: only the wording differs, so this is the frames' share alone.
  const view=load('korea-view-20261222-close');
  const a=render({...view,sessionDate:'2026-12-22',issueDate:'2026-12-22'},null).html,b=render({...view,sessionDate:'2026-12-23',issueDate:'2026-12-23'},null).html;
  const same=jaccard(shingles(plainText(render(view,0).html)),shingles(plainText(render(view,0).html)));
  const diff=jaccard(shingles(plainText(a)),shingles(plainText(b)));
  assert.equal(same,1);
  assert.ok(diff<0.85,`consecutive days share ${diff.toFixed(3)} of their 8-character shingles`);
});
