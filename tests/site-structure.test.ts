import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {ARCHIVE_MARKER,WEEKLY_HUB_MARKER,buildWeeklyHubPage,buildArchivePage,consolidationCandidates,linksTo,removeLinksTo,type LivePost} from '../src/operations/site-structure.js';

const posts:LivePost[]=[
  {postId:'1',title:'12월 11일 코스피 마감',url:'https://motusnova.blogspot.com/2026/12/a.html',labels:['국내증시'],publishedAt:'2026-12-11T08:11:00Z'},
  {postId:'2',title:'[데일리 리포트] 2026년 12월 10일',url:'https://motusnova.blogspot.com/2026/12/2026-12-10.html',labels:['리포트'],publishedAt:'2026-12-11T00:00:00Z'},
  {postId:'3',title:'뉴욕증시 <혼조> & 브로드컴',url:'https://motusnova.blogspot.com/2026/12/b.html',labels:['미국증시'],publishedAt:'2026-12-11T21:47:00Z'},
  {postId:'4',title:'10월 AI 글',url:'https://motusnova.blogspot.com/2026/10/c.html',labels:['AI 인텔리전스'],publishedAt:'2026-10-30T03:30:00Z'},
  {postId:'5',title:'주간 증시 전망',url:'https://motusnova.blogspot.com/2026/12/w.html',labels:['주간 증시'],publishedAt:'2026-12-13T11:39:00Z'},
];

test('consolidation targets only the daily report posts', ()=>{
  assert.deepEqual(consolidationCandidates(posts).map(p=>p.postId),['2']);
});

test('archive page links every live article (not reports), by category and KST month, escaped', ()=>{
  const {html,count}=buildArchivePage(posts,'2026-12-13T17:40:00Z');
  assert.equal(count,4);
  assert.ok(html.includes(ARCHIVE_MARKER));
  assert.ok(!html.includes('2026-12-10.html'));
  for(const p of posts.filter(p=>p.postId!=='2'))assert.ok(html.includes(`href="${p.url}"`),p.url);
  assert.ok(html.indexOf('>국내증시<')<html.indexOf('>미국증시<')&&html.indexOf('>미국증시<')<html.indexOf('>AI 인텔리전스<'));
  assert.ok(html.includes('뉴욕증시 &lt;혼조&gt; &amp; 브로드컴'));
  assert.ok(html.includes('2026년 12월')&&html.includes('2026년 10월'));
  assert.ok(html.includes('12/12'),'US post published 21:47Z is 12/12 KST');
  assert.ok(html.includes('2026년 12월 14일 갱신'));
});

test('shipped switch: report posts consolidated, archive page on', ()=>{
  const c=JSON.parse(readFileSync('config/site-structure.json','utf8'));
  assert.equal(c.revertReportPosts,true);assert.equal(c.archivePage,true);
});

test('internal 404 cleanup: removes the list item or link to a reverted report, keeps everything else', ()=>{
  const report='https://motusnova.blogspot.com/2026/12/2026-12-10.html';
  const editorial='<article><ul><li style="x"><a href="https://motusnova.blogspot.com/2026/12/a.html">A</a><span>국내증시</span></li><li style="x"><a href="https://motusnova.blogspot.com/2026/12/2026-12-10.html?m=1">[데일리 리포트]</a><span>리포트</span></li></ul><p>본문 <a href="https://example.com/2026-12-10.html">외부</a></p></article>';
  const r=removeLinksTo(editorial,[report]);
  assert.equal(r.removed,1);assert.ok(!r.html.includes('2026-12-10.html?m=1'));assert.ok(r.html.includes('/2026/12/a.html'));assert.ok(r.html.includes('example.com/2026-12-10.html'));
  assert.ok(r.html.includes('<ul><li style="x"><a href="https://motusnova.blogspot.com/2026/12/a.html">A</a><span>국내증시</span></li></ul>'));
  const press='<div data-section="related"><h3>관련 기사</h3><a href="http://motusnova.blogspot.com/2026/12/2026-12-10.html" style="display:block">리포트</a><a href="https://motusnova.blogspot.com/2026/12/b.html" style="display:block">B</a></div>';
  const p=removeLinksTo(press,[report]);
  assert.equal(p.removed,1);assert.ok(p.html.includes('/2026/12/b.html'));assert.ok(!p.html.includes('2026-12-10'));
  assert.equal(linksTo(p.html,[report]),false);assert.equal(linksTo(press,[report]),true);
  assert.equal(removeLinksTo(editorial,[]).html,editorial);
});

test('weekly hub lists only weekly posts newest first by KST month, escaped, ending with the archive link', ()=>{
  const extra:LivePost[]=[...posts,{postId:'6',title:'주간 증시 전망 <11월> & 델',url:'https://motusnova.blogspot.com/2026/11/w2.html',labels:['주간 증시'],publishedAt:'2026-11-22T11:39:00Z'}];
  const {html,count}=buildWeeklyHubPage(extra,'2026-12-26T12:00:00Z');
  assert.equal(count,2);
  assert.ok(html.startsWith(`<div ${WEEKLY_HUB_MARKER}>`));
  const hrefs=[...html.matchAll(/href="([^"]+)"/g)].map(m=>m[1]);
  assert.deepEqual(hrefs,['https://motusnova.blogspot.com/2026/12/w.html','https://motusnova.blogspot.com/2026/11/w2.html','https://motusnova.blogspot.com/p/motus-archive.html']);
  assert.match(html,/<h3>2026년 12월<\/h3>[\s\S]*<h3>2026년 11월<\/h3>/);
  assert.match(html,/주간 증시 전망 &lt;11월&gt; &amp; 델/);
  assert.match(html,/\(12\/13 발행\)/);
  assert.match(html,/지난 주간 전망 \(2편\)/);
  assert.doesNotMatch(html,/a\.html|b\.html|2026-12-10/);
  assert.match(html,/2026년 12월 26일 갱신/);
});
