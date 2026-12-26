import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {clipAtBoundary} from '../src/publishers/text-clip.js';
import {aiPressText,renderAIPressArticle} from '../src/publishers/press-article.js';
import {correctAIView} from '../src/operations/ai-correction.js';
import type {AIIntelligenceDailyViewModel} from '../src/intelligence/daily-masters.js';

// MO-112: the 12/24 AI dek printed '아마존웹서비스(AWS), 앤트로픽 Claude Fable 5.2·Myth' (slice(0,40)).
// ai-view-20261224.json is the stored viewModel of ops-data data/operations/2026-12-24/ai/published-unit.json.
const ai24=JSON.parse(readFileSync(new URL('../../tests/fixtures/ai-view-20261224.json',import.meta.url),'utf8')) as AIIntelligenceDailyViewModel;
const H1224='아마존웹서비스(AWS), 앤트로픽 Claude Fable 5.2·Mythos 5.2 이용 확대';

test('12/24 headline: the trailing list item is dropped whole, never cut inside a model name', () => {
  assert.equal(H1224.slice(0,40),'아마존웹서비스(AWS), 앤트로픽 Claude Fable 5.2·Myth','the fixture reproduces the bug');
  assert.equal(clipAtBoundary(H1224,40),'아마존웹서비스(AWS), 앤트로픽 Claude Fable 5.2');
});

test('12/24 stored unit renders a whole-word dek, also on the rerender (correction) path', () => {
  assert.equal(ai24.issues[0]!.headline,H1224);
  for(const view of [ai24,correctAIView(structuredClone(ai24))?.view??ai24]){
    const dek=aiPressText(view).dek;
    assert.ok(dek.includes('아마존웹서비스(AWS), 앤트로픽 Claude Fable 5.2'),dek.join(' / '));
    const html=renderAIPressArticle(view).html;
    assert.doesNotMatch(html,/Myth<|Myth"|·Myth(?!os)/);
  }
});

test('Korean-only headline is cut at a space between whole words', () => {
  const text='삼성전자, 차세대 고대역폭 메모리 양산 계획과 신규 파운드리 고객 확보 및 설비 투자 발표';
  const out=clipAtBoundary(text,40)!;
  assert.ok(out.length<=40&&out.length>=20,out);
  assert.ok(text.startsWith(out)&&text[out.length]===' ',`ends on a word: ${out}`);
  assert.equal(out,'삼성전자, 차세대 고대역폭 메모리 양산 계획과 신규 파운드리 고객 확보');
  // A connector is never left at the end ('… 고객 확보 및').
  assert.equal(clipAtBoundary(text,43),'삼성전자, 차세대 고대역폭 메모리 양산 계획과 신규 파운드리 고객 확보');
});

test('no usable boundary: null, and the dek line is left out instead of a fragment', () => {
  const solid='가'.repeat(50);
  assert.equal(clipAtBoundary(solid,40),null);
  assert.equal(clipAtBoundary('Supercalifragilisticexpialidocious-AI-Platform-Ultra-Max-2026',40),null);
  // Only a too-short company prefix before the item boundary is not a dek line either.
  assert.equal(clipAtBoundary(`엔비디아, ${'나'.repeat(45)}`,40),null);
  const view=structuredClone(ai24);view.issues[0]={...view.issues[0]!,headline:`엔비디아, ${'나'.repeat(45)}`};
  const dek=aiPressText(view).dek;
  assert.ok(dek.every(line=>!line.startsWith('엔비디아')),dek.join(' / '));
});

test('a name is not split from its version, brackets stay closed, short text is unchanged', () => {
  assert.equal(clipAtBoundary('오픈AI, 새 추론 모델 GPT 6 출시와 함께 엔터프라이즈 요금제 개편 발표',17),'오픈AI, 새 추론 모델');
  assert.equal(clipAtBoundary('구글 클라우드 신규 모델 제미나이(Gemini 4 Ultra) 공개',24),'구글 클라우드 신규 모델');
  assert.equal(clipAtBoundary('  엔비디아, 새 GPU 공개 ',40),'엔비디아, 새 GPU 공개');
  assert.equal(clipAtBoundary(H1224,60),H1224);
});
