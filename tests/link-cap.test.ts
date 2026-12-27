// Clark order #196 (link budget, 2026-12-26): every published body carries at most 10 anchors, and every source is
// still named. Fixtures: the 12/22–12/25 daily views already used by the renderer tests and the 12/14 weekly outlook
// as stored in ops-data (data/weekly/2026-12-14/weekly-article.json).
import test from 'node:test';
import assert from 'node:assert/strict';
import {expandSourceGroup,pinKoreaWording} from '../src/publishers/press-article.js';
// 12/27 Korea template variation: these tests check the facts of the first wording (korea-wording.test.ts covers all three).
pinKoreaWording(0);
import {readFileSync,mkdtempSync,readFileSync as read} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {renderKoreaPressArticle,renderUSPressArticle,renderAIPressArticle,readerSourceLabel} from '../src/publishers/press-article.js';
import {renderWeeklyEditorialArticle,weeklyLinkPlan} from '../src/publishers/editorial-article.js';
import {MAX_BODY_ANCHORS,pickLinkedSources,linkDomain} from '../src/publishers/source-links.js';
import {loadQualityCheck,writeQualityReport} from '../src/production/publish-quality-report.js';
import type {AIIntelligenceDailyViewModel,KoreaMarketDailyViewModel,USMarketDailyViewModel} from '../src/intelligence/daily-masters.js';
import type {WeeklyArticle} from '../src/operations/weekly-review.js';

const load=<T>(name:string)=>JSON.parse(readFileSync(new URL(`../../tests/fixtures/${name}.json`,import.meta.url),'utf8')) as T;
const anchors=(html:string)=>(html.match(/<a /g)??[]).length;
const text=(html:string)=>html.replace(/<[^>]+>/g,' ').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&').replace(/\s+/g,' ');
const squash=(value:string)=>value.replace(/\s+/g,' ').trim();

const daily:Array<{category:string;fixture:string;render:(view:never)=>{html:string}}>=[
  ...['korea-view-20261222','korea-view-20261222-close','korea-view-20261224-close','korea-view-20261215'].map(fixture=>({category:'korea',fixture,render:renderKoreaPressArticle as (view:never)=>{html:string}})),
  ...['us-view-20261222','us-view-20261223','us-view-20261224','us-view-20261210'].map(fixture=>({category:'us',fixture,render:renderUSPressArticle as (view:never)=>{html:string}})),
  ...['ai-view-20261222','ai-view-20261224','ai-view-20261225','ai-view-20261216'].map(fixture=>({category:'ai',fixture,render:renderAIPressArticle as (view:never)=>{html:string}}))
];
const weekly=()=>load<WeeklyArticle>('weekly-article-20261214');

test('#196: every category\'s rendered body carries at most 10 anchors', () => {
  for(const item of daily){
    const html=item.render(load<never>(item.fixture)).html;
    assert.ok(anchors(html)<=MAX_BODY_ANCHORS,`${item.fixture}: ${anchors(html)} anchors`);
    assert.ok(anchors(html)>=5,`${item.fixture}: the post still links its sources and related posts (${anchors(html)})`);
  }
  const html=renderWeeklyEditorialArticle(weekly()).html;
  assert.ok(anchors(html)<=MAX_BODY_ANCHORS,`weekly: ${anchors(html)} anchors`);
  // A week rendered before --attach-pdf keeps one slot free, so adding the PDF section later stays within the cap.
  const noPdf={...weekly(),sections:weekly().sections.filter(section=>section.key!=='weekly-pdf')};
  assert.ok(anchors(renderWeeklyEditorialArticle(noPdf).html)<=MAX_BODY_ANCHORS-1);
});

test('#196: attribution names, the disclaimer and the source count stay after the anchors are cut', () => {
  for(const item of daily){
    const view=load<{sources:Array<{label:string;url:string}>}>(item.fixture),html=item.render(view as never).html,visible=text(html);
    // 12/27: a grouped line ('네이버페이 증권: 코스피 일별 시세, …') names each of its labels.
    const grouped=[...html.matchAll(/<li\b[^>]*data-source-group="1"[^>]*>([^<]*)<\/li>/g)].flatMap(m=>expandSourceGroup(m[1]!.replace(/&amp;/g,'&'))??[]);
    for(const source of view.sources)assert.ok(visible.includes(squash(readerSourceLabel(source.label)))||grouped.includes(readerSourceLabel(source.label)),`${item.fixture}: source named: ${source.label}`);
    assert.match(visible,/투자 권유가 아니며 투자 판단과 책임은 투자자 본인에게 있다/,`${item.fixture}: legal disclaimer`);
    const listed=(html.slice(html.indexOf('data-section="sources"')).match(/<li\b/g)??[]).length+grouped.length-[...html.matchAll(/data-source-group="1"/g)].length;
    assert.match(html,new RegExp(`출처 ${listed}건 보기`));
    // One link per domain in the source list.
    const section=html.slice(html.indexOf('data-section="sources"'),html.indexOf('data-section="telegram"'));
    const domains=[...section.matchAll(/<a [^>]*href="([^"]+)"/g)].map(match=>linkDomain(match[1]!.replace(/&amp;/g,'&')));
    assert.equal(new Set(domains).size,domains.length,`${item.fixture}: one source link per domain`);
    assert.match(html,/텔레그램 채널 MOTUS 브리핑 구독하기/);assert.match(visible,/motusnova\.blogspot\.com\/feeds\/posts\/default/);
  }
  // Table and paragraph attributions in the body are untouched.
  const korea=text(renderKoreaPressArticle(load<KoreaMarketDailyViewModel>('korea-view-20261222-close')).html);
  assert.match(korea,/한국거래소/);
  const us=text(renderUSPressArticle(load<USMarketDailyViewModel>('us-view-20261222')).html);
  assert.match(us,/야후 파이낸스/);
  const weeklyView=weekly(),weeklyText=text(renderWeeklyEditorialArticle(weeklyView).html);
  for(const source of weeklyView.sources)assert.ok(weeklyText.includes(squash(source.label)),`weekly source named: ${source.label}`);
  for(const section of weeklyView.sections)for(const link of section.links??[])assert.ok(weeklyText.includes(squash(link.label)),`weekly post title kept: ${link.label}`);
  assert.match(weeklyText,/키움증권은 12월 18일 「12\/18 Weekly Macro/,'the quoted broker is still named in its paragraph');
  assert.doesNotMatch(renderWeeklyEditorialArticle(weeklyView).html,/\[리포트 원문\]/,'the paragraph does not link the listed report again');
});

test('#196: the weekly plan keeps the PDF, four or more of the week\'s posts (one per category first) and one link per source domain', () => {
  const plan=weeklyLinkPlan(weekly()),html=renderWeeklyEditorialArticle(weekly()).html;
  assert.ok(plan.internal.size>=4);
  assert.match(html,/href="https:\/\/drive\.google\.com\//);
  const categories=new Set(weekly().sections.flatMap(section=>section.links??[]).filter(link=>plan.internal.has(link.url)).map(link=>link.meta.split('·').at(-1)!.trim()));
  assert.deepEqual([...categories].sort(),['AI 인텔리전스','국내증시','미국증시']);
  assert.deepEqual([...pickLinkedSources([{u:'https://a.com/1'},{u:'https://www.a.com/2'},{u:'https://b.com/1'},{u:''},{u:'https://c.com/'}],item=>item.u||null,2)],[0,2]);
});

test('#196: publish-quality-check (#355) check() passes the link gate on every rendered fixture', async () => {
  const {check}=await loadQualityCheck();
  const htmls=[...daily.map(item=>({name:item.fixture,html:item.render(load<never>(item.fixture)).html})),{name:'weekly',html:renderWeeklyEditorialArticle(weekly()).html}];
  for(const item of htmls){
    const result=check({html:item.html,others:[],mode:'enforce'});
    assert.ok(result.links<=10,`${item.name}: ${result.links}`);
    assert.ok(!result.problems.some(problem=>problem.startsWith('LINKS_')),`${item.name}: ${result.problems.join(',')}`);
    assert.notEqual(result.state,'FAIL',item.name);
  }
});

test('#196: the daily publish path writes a report-mode quality-check.json and never throws', async () => {
  const dir=mkdtempSync(join(tmpdir(),'quality-')),html=renderKoreaPressArticle(load<KoreaMarketDailyViewModel>('korea-view-20261222-close')).html;
  const other='<p>'+'전혀 다른 기사 본문이다. '.repeat(20)+'</p>';
  const feed=(async()=>new Response(JSON.stringify({feed:{entry:[{link:[{rel:'alternate',href:'https://motusnova.blogspot.com/2026/12/x.html'}],title:{$t:'x'},content:{$t:other}}]}}),{status:200})) as unknown as typeof fetch;
  const ok=await writeQualityReport({html,label:'국내증시',outPath:join(dir,'quality-check.json'),fetch:feed});
  const written=JSON.parse(read(join(dir,'quality-check.json'),'utf8'));
  assert.equal(written.mode,'report');assert.equal(written.label,'국내증시');assert.ok(written.links<=10);assert.equal(written.compared,1);assert.equal(ok.state,written.state);
  // A feed failure leaves similarity untested and still writes the file; it is a report, not a gate.
  const down=(async()=>new Response('',{status:503})) as unknown as typeof fetch;
  const failed=await writeQualityReport({html,label:'국내증시',outPath:join(dir,'quality-check.json'),fetch:down});
  assert.equal(failed.state,'NOT_TESTED_SIMILARITY');assert.equal(JSON.parse(read(join(dir,'quality-check.json'),'utf8')).feedError,'FEED_503');
  // Even an unwritable path does not throw.
  await writeQualityReport({html,label:'국내증시',outPath:join(dir,'missing','quality-check.json'),fetch:down});
});

test('#196: the daily publish CLI runs the report before any publish decision', () => {
  const source=readFileSync(new URL('../../src/motus-publish-cli.ts',import.meta.url),'utf8');
  const at=source.indexOf('await writeQualityReport('),gate=source.indexOf('evaluateAutoPublishGate(candidate)');
  assert.ok(at>0&&at<gate,'quality report is written before the gate');
  assert.match(source,/outPath:join\(root,'quality-check\.json'\)/);
  assert.doesNotMatch(source.slice(at,source.indexOf('\n',at)),/enforce/);
});
