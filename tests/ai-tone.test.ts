import test from 'node:test';
import assert from 'node:assert/strict';
import {AI_TONE_PHRASES,aiTonePhrasesIn,assertNoAiTone} from '../src/quality/ai-tone.js';
import {renderDailyReportArticle} from '../src/publishers/editorial-article.js';
import {sessionWord,plainCheckpoint} from '../src/reports/daily-pdf.js';

// Clark OS daily check 2026-12-02 M4: '확인 대상' x3 and '세션' x3 reached the published daily report.
test('the gate finds banned phrases in our own text and stops the render',()=>{
  assert.deepEqual(aiTonePhrasesIn('<p>2026-12-01 세션: 환율이 확인 대상이다. 다음 확인: 금리</p>'),['확인 대상','세션','다음 확인:']);
  assert.throws(()=>assertNoAiTone('<p>환율이 확인 대상이다.</p>'),/AI_TONE: 확인 대상/);
  assert.throws(()=>renderDailyReportArticle({date:'2026-12-02',title:'t',subtitle:'s',lead:'2026-12-01 세션 정리입니다.',sections:[],sources:[]}),/AI_TONE: 세션/);
});
test('source titles in links and quoted words are not ours',()=>{
  assert.deepEqual(aiTonePhrasesIn('<p>A증권은 “다음 세션의 핵심은 금리”라고 말했다. <a href="https://x.example/a">뉴욕 세션 마감</a></p>'),[]);
});
test('the list mirrors the OS daily checklist and the fixes leave nothing behind',()=>{
  for(const phrase of ['관전 포인트','확인 대상','원인 미확인','MOTUS 해석','세션'])assert.ok((AI_TONE_PHRASES as readonly string[]).includes(phrase));
  assert.equal(sessionWord('2026-12-01','KOREA_MARKET'),'12월 1일 마감');
  assert.equal(plainCheckpoint('변동성 점검: 원·달러 환율이 반영되는지가 확인 대상이다.'),'원·달러 환율이 반영되는지가 관심이다.');
  assert.deepEqual(aiTonePhrasesIn(`<p>${sessionWord('2026-12-02','AI_INTELLIGENCE')} ${plainCheckpoint('금리가 함께 확인 대상이다.')}</p>`),[]);
});
test('old labelled FX sentences are dropped from the PDF readings',async()=>{
  const {ownSentences}=await import('../src/reports/daily-pdf.js');
  assert.equal(ownSentences('원·달러 환율은 0.9원 내렸다(원화 강세). 환율 배경: 이유를 설명한 문장은 수집되지 않았다(원인 미확인). MOTUS 해석(추정): 외국인 수급과 환율이 같은 방향으로 움직였다. 다음 거래일 관전 포인트(전망 아님): 1,330원을 넘는지.'),'원·달러 환율은 0.9원 내렸다(원화 강세).');
});

// 12/8 daily report FAILED AI_TONE: '전망 아님' came from the U.S. risks paragraph label (run 48033115065).
test('the Korea-link label of a U.S. risk paragraph is not printed as a checkpoint', () => {
  const text='국내 시장 연결(증권사 아침 리포트 인용, MOTUS 전망 아님): SK증권은 12월 8일 「SK증권 아침에 슥_2026.12.08」에서 “외국인·기관 순매도에 지수가 밀렸다”고 분석했다.';
  const out=plainCheckpoint(text);
  assert.ok(out.startsWith('SK증권은 12월 8일'));
  assert.deepEqual(aiTonePhrasesIn(`<p>${out}</p>`),[]);
});
