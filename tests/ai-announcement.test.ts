// Luin DISAGREE 2026-12-02 on PR #152 (BLOCKING 2): the AI article must say what the official post announced, not the
// keyword type of its background ('미국 AI 컴퓨팅 인프라 확충' for NVIDIA's robot models, chip certification and humanoid).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {summarizeAnnouncement,koreanNounPhrase} from '../src/operations/ai-announcement.js';
import {synthesizeEvidenceBoundAIEvent} from '../src/operations/ai-generic-synthesis.js';
import {buildAIEditorialDecision} from '../src/operations/ai-editorial-synthesis.js';
import {metaDescriptions} from '../src/operations/internal-live-daily.js';

const official=JSON.parse(readFileSync(new URL('../../tests/fixtures/ai-20261202-official-evidence.json',import.meta.url),'utf8')) as {nvidia:string;deepmind:string};
const nvidia=()=>synthesizeEvidenceBoundAIEvent({topicId:'nv',publisher:'NVIDIA',sourceId:'nvidia-blog',title:'NVIDIA’s Rev Lebaredian: America’s Factory Comeback Pairs Humans With Machines',link:'https://blogs.nvidia.com/blog/gtc-washington-dc-rev-lebaredian/',publishedAt:'2026-12-01T23:00:00Z',evidence:official.nvidia,basis:'OFFICIAL_PAGE'})!;
const deepmind=()=>synthesizeEvidenceBoundAIEvent({topicId:'dm',publisher:'Google DeepMind',sourceId:'deepmind',title:'Accurate scientific data curation and citation verification with Google Antigravity',link:'https://deepmind.google/blog/scientific-data-curation-citation-verification-with-google-antigravity/',publishedAt:'2026-12-01T17:00:00Z',evidence:official.deepmind,basis:'OFFICIAL_PAGE'})!;

test('NVIDIA 12/2: the announcement, not the $600 billion background, is the headline and the facts',()=>{
  const event=nvidia();
  assert.equal(event.headline,'엔비디아, 휴머노이드 로봇·내비게이션용 공개 모델과 안전 인증 로봇 칩 발표…Agile ONE SN 2027년 초 예정');
  assert.doesNotMatch(`${event.headline} ${event.topic} ${event.facts.join(' ')}`,/인프라 확충|6000억 달러/);
  const facts=event.facts.join(' ');
  for(const fact of ['GR00T 2는 공개 모델이다.','Alpamayo 2 Edge는 로봇·차량용 내비게이션 모델이다.','IGX Thor는 TÜV Rheinland의 안전 인증을 받았다.','Agile Robots와 함께 만든 Agile ONE SN은 2027년 초 나올 예정이다.'])assert.ok(facts.includes(fact),fact);
  assert.equal(event.watch,'GR00T 2의 실제 공개 범위와 Agile ONE SN의 출시 일정을 확인할 필요가 있다.');
  assert.ok(event.announced!.sources.some(sentence=>sentence.includes('safety certified by TÜV Rheinland')),'each Korean fact keeps its English source sentence');
});

test('DeepMind 12/2: says what Dataset Curator and Citation Checker do, from the page description',()=>{
  const event=deepmind();
  assert.equal(event.headline,'구글 딥마인드, 문헌 작업 기능인 Dataset Curator·Citation Checker 공개…과학자의 데이터셋 정리와 인용 검증 지원');
  assert.match(event.facts.join(' '),/Google Antigravity용 문헌 작업 기능인 Dataset Curator·Citation Checker를 내놓았다\. 과학자의 데이터셋 정리와 인용 검증을 돕는 기능이다\./);
  assert.doesNotMatch(event.headline,/연구 성과 공개/);
});

test('the AI title is the announcement headline when the official text says what was announced',()=>{
  const decision=buildAIEditorialDecision([nvidia(),deepmind()],{orderedTopicIds:['nv','dm'],selectedSecondaryTopicId:'dm'} as never);
  assert.equal(decision.title,'엔비디아, 휴머노이드 로봇·내비게이션용 공개 모델과 안전 인증 로봇 칩 발표…Agile ONE SN 2027년 초 예정');
});

test('words outside the glossary are never translated: the item is named as written or nothing is said (fail closed)',()=>{
  assert.equal(koreanNounPhrase('new open models for humanoid robots and navigation'),'휴머노이드 로봇·내비게이션용 공개 모델');
  assert.equal(koreanNounPhrase('a research humanoid built with Agile Robots'),'연구용 휴머노이드');
  assert.equal(koreanNounPhrase('a quantum lattice accelerator'),null);
  assert.equal(summarizeAnnouncement({title:'A note from our CEO',evidence:'Thanks to everyone who joined us this year. We are grateful for the support.'}),null);
  const unknown=summarizeAnnouncement({title:'x',evidence:'Today we announced a quantum lattice accelerator. The Zeta X9 is now generally available.'})!;
  assert.deepEqual(unknown.what,[]);assert.deepEqual(unknown.facts,['Zeta X9는 이제 정식으로 이용할 수 있다.']);assert.equal(unknown.headline,'Zeta X9 공개');
});

test('meta descriptions are read in either attribute order (DeepMind writes content before name)',()=>{
  assert.deepEqual(metaDescriptions('<meta content="Learn how A helps." name=description><meta property="og:description" content="Learn how A helps.">'),['Learn how A helps.']);
  assert.deepEqual(metaDescriptions("<meta name='description' content='B is here.'>"),['B is here.']);
});
