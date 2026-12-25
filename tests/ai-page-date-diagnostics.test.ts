import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readdir,readFile,rm} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {datesAgree,pageDateDiagnostics,pagePublishedDate,pagePublishedDateDetail} from '../src/operations/ai-sources.js';
import {RepositoryInternalDailyBuilder} from '../src/operations/internal-live-daily.js';

// Clark M10 12/24 (motus-intelligence#196): OpenAI article pages are rejected as AI_PUBLICATION_DATE_MISMATCH day after
// day. The acceptance rule is unchanged (review DISAGREE on 50f1b66: accepting any agreeing date on the page lets a
// re-dated stale post through via a related card or an "Updated" line); these tests pin that and the diagnostics.
const body='OpenAI is introducing a new physics model that solves open research problems with GPT-Ada. The model was evaluated on graduate physics benchmarks and on new problems drafted with university partners across several countries.';
// The article states an old date; a related card happens to agree with the (re-dated) feed item.
const stalePage=`<html><head><meta property="og:title" content="Old post"></head><body><nav><a href="/news/">News</a></nav>
<article><p>OpenAI</p><time datetime="2026-09-02">Sep 2, 2026</time><p>${body}</p><p>Updated December 21, 2026</p></article>
<aside class="related-posts"><a href="/index/other"><time datetime="2026-12-21">Dec 21, 2026</time></a></aside>
<footer>OpenAI © 2015–2026</footer></body></html>`;

test('a related card or "Updated" line that agrees with the feed does not rescue a page whose own date disagrees',()=>{
  assert.equal(pagePublishedDateDetail(stalePage)?.iso,'2026-09-02T00:00:00.000Z');
  const diagnostics=pageDateDiagnostics(stalePage);
  assert.equal(diagnostics.chosen?.source,'time');assert.equal(diagnostics.chosen?.iso,'2026-09-02T00:00:00.000Z');
  assert.equal(diagnostics.chosen?.offset,stalePage.indexOf('<time datetime="2026-09-02"'));assert.equal(diagnostics.chosen?.offsetBasis,'html');
  assert.ok(diagnostics.candidates.length<=5);
  const card=diagnostics.candidates.find(item=>item.source==='time'&&item.raw==='2026-12-21');
  assert.ok(card);assert.equal(card!.inLink,true);assert.equal(card!.block,'aside');
  const own=diagnostics.candidates.find(item=>item.source==='time'&&item.raw==='2026-09-02');
  assert.equal(own?.inLink,false);assert.equal(own?.block,null);
  assert.ok(diagnostics.candidates.some(item=>item.source==='text'&&item.raw==='December 21, 2026'&&item.iso==='2026-12-21T12:00:00.000Z'));
  const offsets=diagnostics.candidates.map(item=>item.offset);assert.deepEqual(offsets,[...offsets].sort((a,b)=>a-b));
});

test('diagnostics report meta and printed-text choices and keep the 60k scan bound',()=>{
  const meta='<html><head><meta property="article:published_time" content="2026-12-21T06:00:00Z"></head><body></body></html>';
  assert.deepEqual(pageDateDiagnostics(meta).chosen,{source:'meta',raw:'2026-12-21T06:00:00Z',iso:'2026-12-21T06:00:00.000Z',offset:meta.indexOf('<meta'),offsetBasis:'html'});
  const printed='<html><body><p>December 21, 2026</p></body></html>';
  assert.equal(pageDateDiagnostics(printed).chosen?.source,'text');assert.equal(pageDateDiagnostics(printed).chosen?.offset,printed.indexOf('December'));
  const late='<html><body>'+'x'.repeat(61000)+'<time datetime="2026-12-21">Dec 21, 2026</time></body></html>';
  assert.deepEqual(pageDateDiagnostics(late).candidates,[],'nothing past 60k is listed');
});

test('M10 12/24: a stale page stays DATE_MISMATCH; every fetched page logs feed/page dates, source, offset and candidates; one OpenAI page is snapshotted',async()=>{
  const at='2026-12-22T03:33:00Z',dir=await mkdtemp(join(tmpdir(),'motus-ai-snap-'));
  const item=(t:string,l:string,d:string)=>`<item><title>${t}</title><link>${l}</link><pubDate>${d}</pubDate><description><![CDATA[${body}]]></description></item>`;
  const freshPage=`<html><body><article><p>OpenAI</p><p>December 21, 2026</p><p>${body}</p><p>${body}</p></article></body></html>`;
  const fetcher=(async(input:RequestInfo|URL)=>{const url=String(input);
    if(url.includes('openai.com/news/rss.xml'))return new Response(`<rss>${item('Accelerating physics research with GPT-Ada','https://openai.com/index/gpt-ada-physics','Mon, 21 Dec 2026 06:00:00 GMT')}${item('Introducing an AI safety research update','https://openai.com/index/old-redated','Mon, 21 Dec 2026 05:00:00 GMT')}</rss>`);
    if(url.includes('openai.com/index/gpt-ada-physics'))return new Response(freshPage);
    if(url.includes('openai.com/index/old-redated'))return new Response(stalePage);
    return new Response('<rss></rss>');}) as typeof fetch;
  const original=console.error,lines:string[]=[];let result;
  try{console.error=(...args:unknown[])=>{lines.push(args.map(String).join(' '))};
    result=await new RepositoryInternalDailyBuilder(fetcher,{MOTUS_AI_PAGE_SNAPSHOT_DIR:dir},undefined,undefined,undefined,join(tmpdir(),'motus-none-'+Date.now())).build('AI_INTELLIGENCE',at);
  }finally{console.error=original}
  try{
    const parse=(prefix:string)=>{const line=lines.find(value=>value.startsWith(prefix));assert.ok(line,prefix);return JSON.parse(line!.slice(prefix.length)) as Array<Record<string,any>>};
    const candidates=parse('AI_CANDIDATES '),dates=parse('AI_PAGE_DATES ');
    const stale=candidates.find(entry=>entry.url.endsWith('old-redated'));
    assert.equal(stale?.result,'DATE_MISMATCH');assert.equal(stale?.feedDate,'2026-12-21T05:00:00.000Z');assert.equal(stale?.pageDate,'2026-09-02T00:00:00.000Z');
    assert.equal(stale?.pageDateSource,'time');assert.equal(typeof stale?.pageDateOffset,'number');assert.ok(Array.isArray(stale?.dateCandidates)&&stale!.dateCandidates.length>0);
    for(const key of ['source','raw','iso','offset','inLink','block'])assert.ok(key in stale!.dateCandidates[0],key);
    assert.equal(result!.audit.find(entry=>entry.url==='https://openai.com/index/old-redated')?.error,'AI_PUBLICATION_DATE_MISMATCH');
    const fresh=dates.find(entry=>entry.url.endsWith('gpt-ada-physics'));
    assert.equal(fresh?.result,'PAGE_DATE_AGREES');assert.equal(fresh?.feedDate,'2026-12-21T06:00:00.000Z');assert.equal(fresh?.pageDateSource,'text');assert.ok(fresh?.dateCandidates.length);
    assert.ok(dates.some(entry=>entry.url.endsWith('old-redated')&&entry.result==='DATE_MISMATCH'),'accepted and rejected pages are both logged');
    const day=await readdir(dir);assert.deepEqual(day,['2026-12-22']);
    const files=await readdir(join(dir,'2026-12-22'));assert.equal(files.length,1);
    const snapshot=await readFile(join(dir,'2026-12-22',files[0]!),'utf8');
    assert.match(snapshot,/^<!-- MOTUS snapshot of https:\/\/openai\.com\/index\/old-redated/);assert.ok(snapshot.length<=21000);
  }finally{await rm(dir,{recursive:true,force:true})}
});

test('the production workflow uploads page snapshots with the gate artifact, not the ops-data persistence bundle',()=>{
  const workflow=readFileSync(join(process.cwd(),'.github','workflows','motus-daily-production.yml'),'utf8');
  assert.match(workflow,/MOTUS_AI_PAGE_SNAPSHOT_DIR: data\/diagnostics\/ai-pages/);
  const gate=workflow.slice(workflow.indexOf('name: motus-production-gate-'),workflow.indexOf('- name: Upload ops-data merge tool'));
  assert.match(gate,/data\/diagnostics\//);
  const persistence=workflow.slice(workflow.indexOf('name: motus-persistence-'));
  assert.doesNotMatch(persistence.slice(0,persistence.indexOf('retention-days')),/data\/diagnostics/);
});

test('diagnostic date strings are capped at 100 characters in the log record', () => {
  const long='2026-12-20T10:00:00Z'+'x'.repeat(400);
  const html=`<html><head><meta property="article:published_time" content="2026-12-20T10:00:00Z"></head><body><time datetime="${long}">x</time></body></html>`;
  const diagnostics=pageDateDiagnostics(html);
  for(const candidate of diagnostics.candidates)assert.ok(candidate.raw.length<=101,`raw ${candidate.raw.length}`);
  assert.ok(diagnostics.chosen&&diagnostics.chosen.raw.length<=101);
  assert.equal(diagnostics.chosen?.iso,'2026-12-20T10:00:00.000Z');
});

test('snapshot directory comes from the builder environment, not process.env', () => {
  const source=readFileSync(join(process.cwd(),'src','operations','internal-live-daily.ts'),'utf8');
  assert.doesNotMatch(source,/process\.env\.MOTUS_AI_PAGE_SNAPSHOT_DIR/);
  assert.match(source,/this\.environment\.MOTUS_AI_PAGE_SNAPSHOT_DIR/);
  assert.match(source,/safePageDateDiagnostics\(html\)/);
});

// 12/25 AI SKIP: openai.com pages have no meta/JSON-LD date; the first <time> is a related-article card or an
// embedded agent transcript. The page's own publicationDateText (Next.js flight data, escaped) is the article date.
test('openai page date comes from publicationDateText, not a related-card or transcript <time>',()=>{
  const related='<html><head><title>The next generation of game development | OpenAI</title></head><body><main><p>OpenAI December 21, 2026</p>'
    +'<a href="/index/animating-worlds/"><time dateTime="2026-12-23T00:00:00Z">Dec 23, 2026</time></a></main>'
    +'<script>self.__next_f.push([1,"{\\"publicationDateText\\":\\"December 21, 2026\\",\\"pageType\\":\\"Article\\"}"])</script></body></html>';
  assert.equal(pagePublishedDate(related),'2026-12-21T12:00:00.000Z');
  assert.equal(pagePublishedDateDetail(related)?.structured,false);
  assert.ok(datesAgree(pagePublishedDate(related)!,'2026-12-21T05:44:00.000Z'));
  const transcript='<main><div>Subagent “Volta”<time dateTime="2026-12-17T20:58:02-08:00">Dec 17 | 20:58:02 PST</time></div></main>'
    +'<script>self.__next_f.push([1,"{\\"publicationDateText\\":\\"December 23, 2026\\"}"])</script>';
  assert.equal(pagePublishedDate(transcript),'2026-12-23T12:00:00.000Z');
  assert.equal(pageDateDiagnostics(transcript).chosen?.source,'jsonld');
  // A re-dated stale post still fails: its own publicationDateText disagrees even when a related card agrees with the feed.
  const staleOpenAI='<a href="/index/x"><time dateTime="2026-12-21T00:00:00Z">Dec 21</time></a><script>self.__next_f.push([1,"{\\"publicationDateText\\":\\"September 2, 2026\\"}"])</script>';
  assert.equal(datesAgree(pagePublishedDate(staleOpenAI)!,'2026-12-21T05:00:00.000Z'),false);
  // Pages without publicationDateText keep the existing <time> behaviour.
  assert.equal(pagePublishedDate('<time datetime="2026-10-21T10:00:00Z">Oct 21</time>'),'2026-10-21T10:00:00.000Z');
});
