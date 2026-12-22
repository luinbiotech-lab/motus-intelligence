// 2026-12-22: in "Google announced X, and Meta released Y" the second verb belongs to another company. It must not be counted
// as the first company's announcement. The same subject continuing (', and NVIDIA today announced Z') still counts.
import test from 'node:test';
import assert from 'node:assert/strict';
import {summarizeAnnouncement} from '../src/operations/ai-announcement.js';

test('another company\'s verb in the same sentence is not the first company\'s announcement',()=>{
  assert.deepEqual(summarizeAnnouncement({title:'x',evidence:'Google announced open models for robots, and Meta released coding agents.'})?.what,['로봇용 공개 모델']);
  assert.deepEqual(summarizeAnnouncement({title:'x',evidence:'NVIDIA announced open models for robots, but OpenAI also launched coding agents.'})?.what,['로봇용 공개 모델']);
});

test('the same subject continuing keeps both items',()=>{
  for(const evidence of ['At GTC, NVIDIA announced open models for robots, and NVIDIA today announced coding agents.','We introduced open models for robots, and we also launched coding agents.','NVIDIA announced open models for robots and is launching coding agents.']){
    const what=summarizeAnnouncement({title:'x',evidence})?.what??[];
    assert.ok(what.includes('로봇용 공개 모델')&&what.includes('코딩 에이전트'),`${evidence} → ${JSON.stringify(what)}`);
  }
});
