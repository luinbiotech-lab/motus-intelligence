import test from 'node:test';
import assert from 'node:assert/strict';
import {usTitleCause} from '../src/operations/market-deep-collect.js';

const DOWN=[-3.1,-2.9,-3.03];
const KB='통화정책 경계감에 이은 물가지표 부담에 AI 기업들에 대한 자금난 우려가 재부각되며 3대 지수 3% 내외 하락';

test('12/10: the KB line that explains the drop gives the title cause', () => {
  assert.equal(usTitleCause(['엔비디아·AMD 급락',KB],DOWN),'자금난 우려');
});

test('no cause on a small, mixed or opposite day', () => {
  assert.equal(usTitleCause([KB],[-0.4,-0.3,-0.5]),null);
  assert.equal(usTitleCause([KB],[-1.2,0.3,-0.5]),null);
  assert.equal(usTitleCause([KB],[1.2,1.3,1.5]),null);
  assert.equal(usTitleCause(['금리 인하 기대감에 3대 지수 상승'],DOWN),null);
});

test('negative cases: other market, forecast, recap, easing, non-noun, no cause clause', () => {
  for(const line of [
    '반도체 우려에 코스피와 3대 지수 하락',
    '자금난 우려에 3대 지수 하락 전망',
    '전일 자금난 우려에 3대 지수 하락',
    '자금난 우려 완화에 3대 지수 하락',
    'AI에 대한 우려가 커지며 3대 지수 하락',
    '3대 지수 하락, 자금난 우려',
    '자금난 우려에 다우케미칼 하락',
  ])assert.equal(usTitleCause([line],DOWN),null,line);
});

test('up day takes a positive noun only', () => {
  assert.equal(usTitleCause(['연준 금리 인하 기대감에 3대 지수 동반 상승'],[1.1,1.4,1.2]),'금리 인하 기대감');
  // No American subject in the clause: a safe miss (re-review 01a5d97).
  assert.equal(usTitleCause(['금리 인하 기대감에 3대 지수 동반 상승'],[1.1,1.4,1.2]),null);
  assert.equal(usTitleCause(['관세 우려에도 3대 지수 상승'],[1.1,1.4,1.2]),null);
});

test('a particle-ending word before the noun is dropped', () => {
  assert.equal(usTitleCause(['AI 실적에 대한 자금난 우려에 3대 지수 하락'],DOWN),'자금난 우려');
  assert.equal(usTitleCause(['연준 긴축 우려에 뉴욕증시 급락'],DOWN),'긴축 우려');
});

test('12/10 title carries the cause and stays within 65 characters', async () => {
  const {usTitle}=await import('../src/operations/market-deep-collect.js');
  const title=usTitle('12월 10일 ','자금난 우려','3대 지수 하락·다우 3.1% 하락','캐터필러 7.8% 급락');
  assert.equal(title,'12월 10일 뉴욕증시 마감, 자금난 우려에 3대 지수 하락·다우 3.1% 하락…캐터필러 7.8% 급락');
  assert.ok(title.length<=65);
  assert.equal(usTitle('12월 10일 ','아주 긴 원인 설명 우려','3대 지수 하락·다우 3.1% 하락','엔비디아 마이크로시스템 12.3% 급락 그리고 더 긴 종목명'),'12월 10일 뉴욕증시 마감, 3대 지수 하락·다우 3.1% 하락…엔비디아 마이크로시스템 12.3% 급락 그리고 더 긴 종목명');
});

test('review 1d67696: broken Korean, concessions, recaps, forecasts and other markets give no cause', () => {
  const D=[-2.1,-1.8,-2.5],U=[1.2,1.5,1.9];
  for(const line of [
    '고용 부진 우려가 아니라 매물 부담에 3대 지수 하락',
    '이달 들어 관세 우려에 3대 지수 하락',
    '연초 이후 금리 부담에 다우 하락',
    '고용 지표로 불거진 우려에 3대 지수 하락',
    '금리 상승으로 높아진 경계감에 3대 지수 하락',
    '변동성이 커진 우려에 3대 지수 하락',
    '변동성이 커질 우려에 3대 지수 하락',
    '관세 우려에도 불구하고 차익실현 매물에 3대 지수 하락',
    '인플레 우려 불식에도 차익실현에 3대 지수 하락',
    '시장은 관세 우려보다 실적에 주목하며 3대 지수 하락',
    '고용 부진 우려가 아닌 차익실현에 3대 지수 하락',
    '지난 5일 관세 우려에 3대 지수 하락',
    '관세 우려에 3대 지수 하락할 수 있어',
    '관세 우려에 3대 지수 하락?',
    'AI 우려에 국내증시와 뉴욕증시 하락',
    '반도체 우려에 KOSPI와 나스닥 하락',
    '한국과 미국 증시 관세 우려에 하락',
    '관세 우려에 S&P500 선물 하락',
    '관세 우려에 다우 운송지수 하락',
  ])assert.equal(usTitleCause([line],D),null,line);
  assert.equal(usTitleCause(['금리 인하 기대감 약화에도 저가 매수에 3대 지수 상승'],U),null);
  // Review a34438b: '관세' is a topic, not an actor; the tariff needs a US subject.
  assert.equal(usTitleCause(['관세 우려에 3대 지수 하락'],D),null);
  assert.equal(usTitleCause(['미국 관세 우려에 3대 지수 하락'],D),'관세 우려');
});

test('re-review 64e84d0: adverbs, time words, forecasts after the move, foreign causes and recaps give no cause', () => {
  const D=[-3.1,-2.9,-3.03],U=[1.2,1.5,1.9];
  for(const line of [
    '간밤 관세 우려에 3대 지수 하락','지난 금요일 관세 우려에 3대 지수 하락','또 다른 우려에 3대 지수 하락',
    '이런 우려에 3대 지수 하락','커다란 우려에 3대 지수 하락',
    '관세 우려에 3대 지수 하락할 듯','관세 우려에 3대 지수 하락할까','관세 우려에 3대 지수 하락한다면',
    '관세 우려에 3대 지수 하락 시 매수 기회','관세 우려에 3대 지수 하락 우려','관세 우려에 3대 지수 하락 압력',
    '지난밤 일본 금리 인상 우려에 미 증시 하락','아시아 증시 하락 부담에 미 증시 하락',
    '11월 관세 우려에 3대 지수 하락','지난 한 주 관세 우려에 3대 지수 하락',
  ])assert.equal(usTitleCause([line],D),null,line);
  // An adverb before the topic is not a US subject or a connective, so the line is dropped (fail safe, re-review 888c0d9).
  for(const line of ['이날 관세 우려에 3대 지수 하락','특히 관세 우려에 3대 지수 하락','여전히 관세 우려에 3대 지수 하락'])assert.equal(usTitleCause([line],D),null,line);
  assert.equal(usTitleCause(['과거 감세 기대감에 3대 지수 상승'],U),null);
  assert.equal(usTitleCause(['미국 관세 우려에 3대 지수 일제히 하락 마감했다.'],D),'관세 우려');
  assert.equal(usTitleCause(['빅테크 실적 우려에 뉴욕증시 2% 넘게 급락'],D),null);
  assert.equal(usTitleCause(['빅테크 실적에 실적 우려에 뉴욕증시 2% 넘게 급락'],D),'실적 우려');
});

test('re-review 888c0d9: a foreign or past word before the topic drops the line; bare 인상/인하 is not a topic', () => {
  const D=[-3.1,-2.9,-3.03],U=[1.2,1.5,1.9];
  for(const line of [
    '日 금리 인상 우려에 미 증시 하락','일銀 금리 인상 우려에 미 증시 하락','엔화 금리 인상 우려에 미 증시 하락','캐나다 금리 인상 우려에 미 증시 하락',
    '中 경기 침체 우려에 뉴욕증시 하락','유로존 경기 침체 우려에 뉴욕증시 하락','英 국채 부담에 3대 지수 하락','홍콩 부채 우려에 3대 지수 하락',
    '작년 관세 우려에 3대 지수 하락','지난해 관세 우려에 3대 지수 하락','2018년 관세 우려에 3대 지수 하락','당시 관세 우려에 3대 지수 하락',
    '트럼프 1기 관세 우려에 3대 지수 하락','만약 관세 우려에 3대 지수 하락',
    '임금 인상 우려에 3대 지수 하락','요금 인상 부담에 3대 지수 하락',
  ])assert.equal(usTitleCause([line],D),null,line);
  for(const line of ['中 부양 기대감에 3대 지수 상승','유로존 금리 인하 기대감에 3대 지수 상승','세율 인하 기대감에 3대 지수 상승'])assert.equal(usTitleCause([line],U),null,line);
  assert.equal(usTitleCause(['연준 금리 인상 우려에 3대 지수 하락'],D),'금리 인상 우려');
  // '속' is no longer a connective (re-review 50086f1): a safe miss.
  assert.equal(usTitleCause(['관세 우려 속 실적 호재에 3대 지수 상승'],U),null);
});

test('re-review c3ad937: a foreign name anywhere in the line, or 미 inside a word, drops the line', () => {
  const D=[-3.1,-2.9,-3.03],U=[1.2,1.5,1.9];
  for(const line of [
    '남미 부채 우려에 3대 지수 하락','중남미 재정 우려에 뉴욕증시 하락','유로존 관련 금리 인상 우려에 3대 지수 하락','일銀 등 금리 인상 우려에 3대 지수 하락',
    '유로존에서 금리 인상 우려에 3대 지수 하락','日 국채 금리 급등 속 금리 인상 우려에 3대 지수 하락','엔화 강세로 금리 인상 우려가 확산되며 3대 지수 하락',
    '英 재정 불안 가운데 국채 부담에 3대 지수 하락','中 관련 부채 우려에 3대 지수 하락','홍콩 및 부채 우려에 3대 지수 하락',
    '이탈리아 등 재정 우려에 3대 지수 하락','브라질과 재정 우려에 3대 지수 하락',
  ])assert.equal(usTitleCause([line],D),null,line);
  assert.equal(usTitleCause(['中 부양책에 이은 부양 기대감에 3대 지수 상승'],U),null);
  assert.equal(usTitleCause(['미 관세 우려에 3대 지수 하락'],D),'관세 우려');
});

test('re-review 50086f1: noun connectives that can attach a foreign subject are not accepted', () => {
  const D=[-3.1,-2.9,-3.03];
  for(const line of ['헝다 관련 부채 우려에 3대 지수 하락','노르웨이 및 금리 인상 우려에 3대 지수 하락','XX 등 재정 우려에 3대 지수 하락','XX와 관세 우려에 3대 지수 하락'])assert.equal(usTitleCause([line],D),null,line);
  assert.equal(usTitleCause(['파월 의장 발언에 금리 인상 우려에 3대 지수 하락'],D),'금리 인상 우려');
});

test('re-review 01a5d97: the cause clause must name something American', () => {
  const D=[-3.1,-2.9,-3.03];
  for(const line of ['헝다에 대한 부채 우려에 3대 지수 하락','헝다 파산에 부채 우려에 3대 지수 하락','노르웨이 중앙은행 결정에 금리 인상 우려에 3대 지수 하락','뉴질랜드 금리 결정으로 금리 인상 우려가 확산되며 3대 지수 하락'])assert.equal(usTitleCause([line],D),null,line);
});

test('#322 follow-up: the US anchor is read from the clause that holds the cause, not from an earlier clause', () => {
  for(const line of [
    '엔비디아 급락 속, 자금난 우려에 3대 지수 3% 내외 하락',
    '트럼프 발언 속. 자금난 우려에 3대 지수 3% 내외 하락',
  ])assert.equal(usTitleCause([line],DOWN),null,line);
  assert.equal(usTitleCause(['엔비디아 급락 속, AI 기업들에 대한 자금난 우려가 재부각되며 3대 지수 3% 내외 하락'],DOWN),'자금난 우려');
  assert.equal(usTitleCause([KB],DOWN),'자금난 우려','no punctuation: the whole line is one clause');
});

test('review fa2cd49: a US subject before the comma still owns the cause; a decimal point is not a clause boundary', () => {
  for(const [line,cause] of [
    ['美, 금리 인상 우려에 3대 지수 3% 내외 하락','금리 인상 우려'],
    ['미국, 금리 인상 우려에 3대 지수 3% 내외 하락','금리 인상 우려'],
    ['미 연준, 금리 인상 우려에 3대 지수 3% 내외 하락','금리 인상 우려'],
    ['연준 매파 발언, 금리 인상 우려에 3대 지수 3% 내외 하락','금리 인상 우려'],
    ['AI 기업들, 자금난 우려에 3대 지수 3% 내외 하락','자금난 우려'],
    ['엔비디아 3.1% 급락에 자금난 우려에 3대 지수 3% 내외 하락','자금난 우려'],
  ] as const)assert.equal(usTitleCause([line],DOWN),cause,line);
  assert.equal(usTitleCause(['엔비디아 급락 속, 자금난 우려에 3대 지수 3% 내외 하락'],DOWN),null,'circumstance clause is not a subject');
});

test('review 49ceb64: a US clause before the comma does not adopt a cause that has its own subject after the comma', () => {
  for(const line of [
    '엔비디아 실적 발표, 노르웨이 중앙은행 결정에 금리 인상 우려에 3대 지수 3% 내외 하락',
    '엔비디아 실적 발표, 헝다 사태에 부채 우려에 3대 지수 3% 내외 하락',
    '트럼프 관세 발언, 뉴질랜드 금리 결정으로 금리 인상 우려가 확산되며 3대 지수 하락',
  ])assert.equal(usTitleCause([line],DOWN),null,line);
  // Deliberate: a bare US event right before the comma owns the cause that follows it directly.
  assert.equal(usTitleCause(['엔비디아 급락, 자금난 우려에 3대 지수 3% 내외 하락'],DOWN),'자금난 우려');
});
