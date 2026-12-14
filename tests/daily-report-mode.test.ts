import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {dailyReportBlogPost,reportDoneEntry} from '../src/operations/daily-report-mode.js';

test('daily report switch: blogPost=false only when explicitly set; missing or broken config keeps the blog post', () => {
  assert.equal(dailyReportBlogPost('{"blogPost": false}'),false);
  assert.equal(dailyReportBlogPost('{"blogPost": true}'),true);
  assert.equal(dailyReportBlogPost('{}'),true);
  assert.equal(dailyReportBlogPost(null),true);
  assert.equal(dailyReportBlogPost('not json'),true);
});

test('the shipped config stops new daily report blog posts (2026-12-13 indexing fix)', () => {
  assert.equal(dailyReportBlogPost(readFileSync('config/daily-report.json','utf8')),false);
});

test('a PDF_ONLY ledger entry closes the date like PUBLISHED (no second PDF or notice)', () => {
  assert.equal(reportDoneEntry([{event:'FAILED'},{event:'PDF_ONLY'}])?.event,'PDF_ONLY');
  assert.equal(reportDoneEntry([{event:'PUBLISHED'}])?.event,'PUBLISHED');
  assert.equal(reportDoneEntry([{event:'SKIPPED_EXISTING'}])?.event,'SKIPPED_EXISTING');
  assert.equal(reportDoneEntry([{event:'DRAFT_CREATED'},{event:'FAILED'}]),undefined);
});

test('Telegram report notice: title + Drive PDF link only; other links rejected', async () => {
  const path='../../scripts/telegram-announce.mjs';
  const mod=await import(path) as {buildReportMessage:(a:{title:string;url:string})=>string};
  assert.equal(mod.buildReportMessage({title:' [데일리 리포트] 2026년 12월 14일 국내 증시·AI 핵심 정리 ',url:'https://drive.google.com/file/d/abc/view'}),'[MOTUS 데일리 리포트 PDF] [데일리 리포트] 2026년 12월 14일 국내 증시·AI 핵심 정리\nhttps://drive.google.com/file/d/abc/view');
  assert.throws(()=>mod.buildReportMessage({title:'x',url:'https://example.com/a.pdf'}),/BAD_URL/);
  assert.throws(()=>mod.buildReportMessage({title:' ',url:'https://drive.google.com/file/d/abc/view'}),/NO_TITLE/);
});
