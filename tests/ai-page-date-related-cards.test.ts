import test from 'node:test';
import assert from 'node:assert/strict';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pagePublishedDateDetail} from '../src/operations/ai-sources.js';
import {RepositoryInternalDailyBuilder} from '../src/operations/internal-live-daily.js';

// Clark M10 12/24 (motus-intelligence#196): since 12/1 OpenAI article pages carry no published_time meta. The article
// date is printed as text ("December 21, 2026") and the related-post cards list their own dates (Dec 18, Nov 24, ...).
// The first weak date on the page was a card's, so the same three OpenAI posts (RSS pubDate 12/21) were rejected as
// AI_PUBLICATION_DATE_MISMATCH on 12/22, 12/23 and 12/24.
const body='OpenAI is introducing a new physics model that solves open research problems with GPT-Ada. The model was evaluated on graduate physics benchmarks and on new problems drafted with university partners across several countries.';
const openAIPage=(articleDate:string)=>`<html><head><meta property="og:title" content="GPT-Ada for physics"></head><body>
<nav><a href="/news/">News</a></nav>
<aside class="related"><a href="/index/oversight"><time datetime="2026-12-18">Dec 18, 2026</time></a><a href="/index/protein"><time datetime="2026-11-24">Nov 24, 2026</time></a></aside>
<article><p>OpenAI</p><p>${articleDate}</p><p>${body}</p><p>${body}</p></article>
<footer>OpenAI © 2015–2026</footer></body></html>`;

test('a related-card date does not reject a page whose own printed date agrees with the feed',()=>{
  const html=openAIPage('December 21, 2026');
  assert.equal(pagePublishedDateDetail(html)?.iso,'2026-12-18T00:00:00.000Z','without a feed date the first weak date is kept (unchanged)');
  assert.deepEqual(pagePublishedDateDetail(html,'Mon, 21 Dec 2026 06:00:00 GMT'),{iso:'2026-12-21T12:00:00.000Z',structured:false});
});

test('a page with no agreeing date is still a mismatch, and structured meta still decides alone',()=>{
  // Re-dated RSS item for an old article: nothing on the page says 12/21, so the first weak date is reported.
  assert.equal(pagePublishedDateDetail(openAIPage('September 2, 2026'),'Mon, 21 Dec 2026 06:00:00 GMT')?.iso,'2026-12-18T00:00:00.000Z');
  // A published_time meta that disagrees is not overridden by a printed date that happens to agree.
  const meta='<html><head><meta property="article:published_time" content="2026-09-02T10:00:00Z"></head><body><p>December 21, 2026</p></body></html>';
  assert.deepEqual(pagePublishedDateDetail(meta,'Mon, 21 Dec 2026 06:00:00 GMT'),{iso:'2026-09-02T10:00:00.000Z',structured:true});
});

test('M10 12/24: OpenAI pages with related cards become candidates; a re-dated old page is still DATE_MISMATCH with both dates logged',async()=>{
  const at='2026-12-22T03:33:00Z';
  const item=(t:string,l:string,d:string)=>`<item><title>${t}</title><link>${l}</link><pubDate>${d}</pubDate><description><![CDATA[${body}]]></description></item>`;
  const fetcher=(async(input:RequestInfo|URL)=>{const url=String(input);
    if(url.includes('openai.com/news/rss.xml'))return new Response(`<rss>${item('Accelerating physics research with GPT-Ada','https://openai.com/index/gpt-ada-physics','Mon, 21 Dec 2026 06:00:00 GMT')}${item('Introducing an AI safety research update','https://openai.com/index/old-redated','Mon, 21 Dec 2026 05:00:00 GMT')}</rss>`);
    if(url.includes('openai.com/index/gpt-ada-physics'))return new Response(openAIPage('December 21, 2026'));
    if(url.includes('openai.com/index/old-redated'))return new Response(openAIPage('September 2, 2026'));
    return new Response('<rss></rss>');}) as typeof fetch;
  const original=console.error,lines:string[]=[];let result;
  try{console.error=(...args:unknown[])=>{lines.push(args.map(String).join(' '))};
    result=await new RepositoryInternalDailyBuilder(fetcher,{},undefined,undefined,undefined,join(tmpdir(),'motus-none-'+Date.now())).build('AI_INTELLIGENCE',at);
  }finally{console.error=original}
  const line=lines.find(value=>value.startsWith('AI_CANDIDATES '));assert.ok(line);
  const log=JSON.parse(line!.slice('AI_CANDIDATES '.length)) as Array<{url:string;result:string;feedDate?:string;pageDate?:string}>;
  const physics=log.find(entry=>entry.url.endsWith('gpt-ada-physics'));
  assert.ok(physics);assert.notEqual(physics!.result,'DATE_MISMATCH');
  const physicsAudit=result!.audit.find(entry=>entry.url==='https://openai.com/index/gpt-ada-physics');
  assert.equal(physicsAudit?.status,'PASS');assert.equal(physicsAudit?.error,null);assert.equal(physicsAudit?.dateField,'rss.pubDate');
  const old=log.find(entry=>entry.url.endsWith('old-redated'));
  assert.equal(old?.result,'DATE_MISMATCH');assert.equal(old?.feedDate,'Mon, 21 Dec 2026 05:00:00 GMT');assert.equal(old?.pageDate,'2026-12-18T00:00:00.000Z');
  assert.equal(result!.audit.find(entry=>entry.url==='https://openai.com/index/old-redated')?.error,'AI_PUBLICATION_DATE_MISMATCH');
});
