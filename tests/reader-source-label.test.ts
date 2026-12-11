import test from 'node:test';
import assert from 'node:assert/strict';
import {readerSourceLabel} from '../src/publishers/press-article.js';

test('reader source labels: internal codes and stale wording are rewritten (12/11 article)', () => {
  assert.equal(readerSourceLabel('YAHOO_FINANCE KOSPI'), '야후 파이낸스 코스피 일별 종가');
  assert.equal(readerSourceLabel('KRX KOSDAQ'), '한국거래소 코스닥 일별 종가');
  assert.equal(readerSourceLabel('네이버금융 KOSPI 전일 마감'), '네이버페이 증권 코스피 일별 시세');
  assert.equal(readerSourceLabel('네이버금융 USD/KRW 현재가'), '네이버페이 증권 원·달러 환율');
  assert.equal(readerSourceLabel('네이버금융 투자자 수급'), '네이버페이 증권 투자자 수급');
  assert.equal(readerSourceLabel('매일경제 증권 공개 시장기사 (2026-12-11)'), '매일경제 증권 시황 기사 (2026-12-11)');
  assert.equal(readerSourceLabel('Yahoo Finance S&P 500'), '야후 파이낸스 S&P 500');
  assert.equal(readerSourceLabel('FRED Dow Jones'), '미국 세인트루이스 연은(FRED) Dow Jones');
  assert.equal(readerSourceLabel('U.S. Treasury U.S. 10Y Treasury Yield (미국 10년물 국채금리)'), '미국 재무부 10년물 국채금리');
});

test('reader source labels: report titles and already-Korean labels are untouched', () => {
  for (const label of ['KB증권 「12/11 KB 리서치 모닝코멘트」 (2026-12-11)', '구글 공식 발표', 'NYSE 공식 거래일 캘린더', '야후 파이낸스 삼성전자 일별 종가(한국거래소 정규장)'])
    assert.equal(readerSourceLabel(label), label);
});
