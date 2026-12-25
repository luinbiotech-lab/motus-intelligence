import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {renderUSPressArticle,usStockRows} from '../src/publishers/press-article.js';
import type {USMarketDailyViewModel} from '../src/intelligence/daily-masters.js';

// 12/22 (US session) article as published (ops-data data/operations/2026-12-23/us/published-unit.json viewModel; the same
// fixture tests/us-press-fact-restore.test.ts loads as us-view-20261223.json).
// Ledger MO-10: the top '뉴욕증시 마감' posts carry a per-stock table; ours named AMD, Nvidia, TSMC and the search-trend
// movers only in prose (traffic analysis #97, 12/24).
const view=JSON.parse(readFileSync(new URL('../../tests/fixtures/us-view-20261223.json',import.meta.url),'utf8')) as USMarketDailyViewModel;

test('MO-10: the US article prints a stock table with the movers the body already names', () => {
  const rows=usStockRows(view);
  assert.deepEqual(rows.map(row=>[row.name,row.level,row.change,row.up]),[
    ['AMD','475.64달러','▼5.80%',false],
    ['엔비디아 (NVDA)','134.93달러','▼4.60%',false],
    ['TSMC (TSM)','347.09달러','▼3.06%',false],
    ['MP Materials (MP)','40.83달러','▲13.95%',true],
    ['USA Rare Earth (USAR)','5.58달러','▲7.31%',true],
    ['스트래티지 (MSTR)','61.51달러','▲6.09%',true],
  ]);
  const {html,renderedSections}=renderUSPressArticle(view);
  assert.ok(renderedSections.includes('stocks'));
  const table=html.match(/<div data-section="us-stocks-table">[\s\S]*?<\/div>/)?.[0]??'';
  assert.match(table,/<th[^>]*>종목<\/th>/);
  assert.match(table,/엔비디아 \(NVDA\)<\/td><td[^>]*>134\.93달러<\/td><td[^>]*>▼4\.60%<\/td>/);
  assert.match(table,/자료: 야후 파이낸스\. 12월 22일\(현지시간\) 종가\./);
  // The stock table comes after the sector prose and before the index table; the index table is unchanged.
  assert.ok(html.indexOf('data-section="us-sectors"')<html.indexOf('data-section="us-stocks-table"'));
  assert.ok(html.indexOf('data-section="us-stocks-table"')<html.indexOf('data-section="press-table"'));
  assert.match(html,/<div data-section="press-table">[\s\S]*?<th[^>]*>지표<\/th>/);
  assert.equal((html.match(/<table/g)??[]).length,2);
  // Every move in the table is printed in the body; every close is the collected one in the stock paragraph (no new source).
  const body=html.replace(/<div data-section="us-stocks-table">[\s\S]*?<\/div>/,'');
  const collected=view.deepSections!.find(item=>item.key==='us-sectors-stocks')!.paragraphs.map(p=>p.text).join(' ');
  for(const row of rows){
    assert.ok(body.includes(row.change.slice(1)),`${row.name} move in body`);
    assert.ok(collected.includes(`${row.level}로 ${row.change.slice(1)}`),`${row.name} close collected`);
  }
});

test('MO-10: fewer than two movers means no stock table', () => {
  const one=structuredClone(view);
  const section=one.deepSections!.find(item=>item.key==='us-sectors-stocks')!;
  section.paragraphs=section.paragraphs.filter(p=>!/달러로/.test(p.text)||/^AMD\(AMD\)/.test(p.text));
  assert.deepEqual(usStockRows(one),[]);
  const {html,renderedSections}=renderUSPressArticle(one);
  assert.doesNotMatch(html,/us-stocks-table/);
  assert.ok(!renderedSections.includes('stocks'));
  assert.equal((html.match(/<table/g)??[]).length,1);
});

test('MO-10: search-trend names under 5% and untranslated listing names stay out of the table', () => {
  const v=structuredClone(view);
  const section=v.deepSections!.find(item=>item.key==='us-sectors-stocks')!;
  section.paragraphs.push({...section.paragraphs[1]!,text:'오라클(ORCL)는 150.00달러로 2.10% 상승했다(야후 파이낸스 검색 4위).'});
  section.paragraphs.push({...section.paragraphs[1]!,text:'Ace Green Holdings, Inc. Common Stock(AGH)는 3.00달러로 500.00% 급등했다(야후 파이낸스 검색 5위).'});
  const names=usStockRows(v).map(row=>row.name).join(' ');
  assert.doesNotMatch(names,/오라클|Ace Green/);
});
