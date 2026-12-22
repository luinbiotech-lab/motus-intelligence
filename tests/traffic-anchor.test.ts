// MOT-040 (3rd time): a same-day re-run overwrote the day's capture, so the next day's baseline moved (12/20: 52 views/16.2h).
import test from 'node:test';
import assert from 'node:assert/strict';
import {anchorOf,closerToSchedule} from '../src/operations/traffic.js';

test('the anchor is the capture closest to 13:40 KST; a later re-run does not replace it',()=>{
  const scheduled={capturedAt:'2026-12-19T04:41:00Z',allTime:1000},rerun={capturedAt:'2026-12-19T12:31:00Z',allTime:1030};
  assert.deepEqual(closerToSchedule('2026-12-19',scheduled,rerun),scheduled);
  const early={capturedAt:'2026-12-19T01:00:00Z',allTime:990};
  assert.deepEqual(closerToSchedule('2026-12-19',early,scheduled),scheduled,'the scheduled run replaces an earlier manual run');
  assert.deepEqual(closerToSchedule('2026-12-19',null,rerun),rerun,'first capture of the day');
});

test('a prior day is read by its anchor, falling back to its own capture (files before this change)',()=>{
  assert.deepEqual(anchorOf({pageviews:{capturedAt:'2026-12-19T12:31:00Z',allTime:1030,anchor:{capturedAt:'2026-12-19T04:41:00Z',allTime:1000}}}),{capturedAt:'2026-12-19T04:41:00Z',allTime:1000});
  assert.deepEqual(anchorOf({pageviews:{capturedAt:'2026-12-19T04:41:00Z',allTime:1000}}),{capturedAt:'2026-12-19T04:41:00Z',allTime:1000});
  assert.equal(anchorOf({pageviews:{}}),null);
  assert.equal(anchorOf(null),null);
});
